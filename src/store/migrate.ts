import type { Derived } from '../script/derive';
import type { PlanSet, Project, ScenePlan, Shot } from '../model/types';
import { derive } from '../script/derive';
import { sceneLocation } from '../schedule/callsheet';
import { setNameFrom, splitScenePlan } from '../visualize/openplot';
import { SCHEMA_VERSION, newProject } from '../model/defaults';
import { moveLegacyFestivals } from '../budget/festivals';
import { parseFeeText } from '../model/units';

/**
 * Project upgrades.
 *
 * A saved project carries the schemaVersion it was written with. Opening it runs, in order, every step
 * in MIGRATIONS whose `to` is above that version (each step exactly once), then `normalize`, which
 * fills any field added since the project was written. Rules for adding a step:
 * - one step per format change, `to` = the new SCHEMA_VERSION (model/defaults.ts); never edit, reorder
 *   or remove a released step;
 * - a step only transforms data it understands and keeps everything else;
 * - add a fixture test (src/migrate.test.ts) for the version it upgrades from.
 * Projects stored in this browser keep an untouched copy before any step runs (store/db.ts).
 */
export interface Migration { to: number; label: string; up: (p: Record<string, unknown>) => void }

export const MIGRATIONS: Migration[] = [
  // Versions 1–5 predate ordered steps; `normalize` below covers them (it is idempotent).
  {
    to: 6,
    label: 'Call sheets get a time zone for sun times',
    // Blank = not set. Safe to repeat: OpenGate 1.0.2 keeps this field but relabels the file as version 5,
    // so a project round-tripped through it runs this step again.
    up: (p) => {
      const sheets = p.callSheets as Record<string, Record<string, unknown>> | undefined;
      if (!sheets || typeof sheets !== 'object') return;
      for (const cs of Object.values(sheets)) if (cs && typeof cs === 'object' && typeof cs.timeZone !== 'string') cs.timeZone = '';
    },
  },
  {
    to: 7,
    label: 'Room for daily production reports',
    // An empty set of reports (one per shoot day, added as they're written). Keeps any reports already
    // there, e.g. after a round trip through OpenGate 1.0.2, which keeps the field but says version 5.
    up: (p) => {
      if (!p.dailyReports || typeof p.dailyReports !== 'object' || Array.isArray(p.dailyReports)) p.dailyReports = {};
    },
  },
  {
    to: 8,
    label: 'OpenPlot: each scene drawing becomes a set (the room) plus one diagram per shot',
    // Walls, doors, windows, props and labels, and the floor plan, move to a set named after the scene's
    // location in its heading; each shot of the scene gets the actors, lights and its own camera. What no
    // shot can take stays as the scene's drawing. Nothing is dropped. A plan that already has a set is
    // left alone, so this is safe to repeat (OpenGate 1.0.2 keeps the new fields but says version 5).
    up: (p) => {
      if (!Array.isArray(p.plans)) return;
      if (!Array.isArray(p.sets)) p.sets = [];
      const sets = p.sets as PlanSet[];
      let scenes: Derived['scenes'] = [];
      try { scenes = derive(p.scriptDoc, !!p.sceneNumbersLocked).scenes; } catch { /* unreadable script: generic names */ }
      const shots = Array.isArray(p.shots) ? (p.shots as Shot[]) : [];
      const proj = p as unknown as Project;
      for (const plan of p.plans as ScenePlan[]) {
        if (!plan || typeof plan !== 'object' || sets.some((s) => s.id === `set-${plan.id}`)) continue;
        const scene = scenes.find((s) => s.id === plan.sceneId);
        const shotIds = shots.filter((s) => s && s.sceneId === plan.sceneId).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((s) => s.id);
        let locationId: string | undefined;
        try { locationId = scene && Array.isArray(proj.locations) ? sceneLocation({ ...proj, sceneMeta: proj.sceneMeta ?? {} }, scene)?.id : undefined; } catch { /* no locations */ }
        const set = splitScenePlan(plan, shotIds, scene ? setNameFrom(scene.set) : 'Set', locationId);
        if (set) sets.push(set);
      }
    },
  },
  {
    to: 9,
    label: 'Furniture shapes and door hinges',
    // New optional fields on plan elements (shape; hinge, swingFlip). Not set means what every element
    // looked like before (a rectangle; a single door hinged on the left), so there is nothing to convert.
    up: () => {},
  },
  {
    to: 10,
    label: 'A colour for each character on plans',
    // A new optional map from character name to colour. Not set means the colour is picked for them, so
    // there is nothing to convert; a map already there (after a round trip through 1.0.2) is kept.
    up: () => {},
  },
  {
    to: 11,
    label: 'Open and shut doors',
    // New optional fields: a door's `closed`, and a shot's `doors` (doors opened or shut for that shot).
    // Not set means open, which is how every door was drawn before, so there is nothing to convert.
    up: () => {},
  },
  {
    to: 12,
    label: 'Crew email addresses',
    // A new optional `email` on crew members (cast and contacts already had one). Nothing to convert.
    up: () => {},
  },
  {
    to: 13,
    label: 'OpenPlot lighting studio fields',
    // New optional lighting, grip, support, power distribution, light meter, window, preset, and shot ambience fields.
    up: () => {},
  },
  {
    to: 14,
    label: 'Script Supervisor take logger and scene continuity notes',
    // New optional takes, sceneContinuity, and scriptSupervisor fields. Nothing to convert.
    up: () => {},
  },
];

/** The format version a saved project says it has (0 when unknown, e.g. very old files). */
export function schemaVersionOf(input: unknown): number {
  const v = (input as { schemaVersion?: unknown } | null)?.schemaVersion;
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** True when the project was saved by a newer version of the app than this one. */
export function isFromNewerVersion(input: unknown): boolean { return schemaVersionOf(input) > SCHEMA_VERSION; }

/** Steps still to run for a project saved at `from`, in order. */
export function pendingMigrations(from: number, steps: Migration[] = MIGRATIONS): Migration[] {
  return [...steps].sort((a, b) => a.to - b.to).filter((m) => m.to > from && m.to <= SCHEMA_VERSION);
}

/** Upgrades a saved project to the current format. Never modifies `input`. */
export function migrate(input: unknown, steps: Migration[] = MIGRATIONS): Project {
  const from = schemaVersionOf(input);
  const todo = pendingMigrations(from, steps);
  let data = input as Record<string, unknown>;
  if (todo.length) {
    data = structuredClone(data);
    for (const step of todo) { step.up(data); data.schemaVersion = step.to; }
  }
  const out = normalize(data as Partial<Project>);
  // A project from a newer app keeps its version number, so this (older) app never relabels it as its own.
  out.schemaVersion = Math.max(from, SCHEMA_VERSION);
  return out;
}

/** Fills fields added over time and repairs shapes from versions 1–5. Idempotent. */
function normalize(p: Partial<Project>): Project {
  const base = newProject(p.title ?? 'Untitled');
  const out: Project = {
    ...base,
    ...p,
    production: { ...base.production, ...p.production },
    titlePage: { ...base.titlePage, ...p.titlePage },
    schedule: { ...base.schedule, ...p.schedule, colors: { ...p.schedule?.colors } },
    schemaVersion: SCHEMA_VERSION,
  } as Project;
  out.categories = p.categories?.length ? p.categories : base.categories;
  // v2: call sheets and storyboard frames
  out.callSheets = p.callSheets && typeof p.callSheets === 'object' ? p.callSheets : {};
  out.storyboard = Array.isArray(p.storyboard) ? p.storyboard : [];
  // v3: plan, docs, A/V scripts, boards
  for (const k of ['contacts', 'tasks', 'docs', 'avScripts', 'boards'] as const) {
    (out as unknown as Record<string, unknown>)[k] = Array.isArray(p[k]) ? p[k] : [];
  }
  // v4: budget
  const b = p.budget as Partial<Project['budget']> | undefined;
  out.budget = b && typeof b === 'object'
    ? { ...base.budget, ...b, accounts: b.accounts?.length ? b.accounts : base.budget.accounts, lines: b.lines ?? [], fringes: b.fringes ?? base.budget.fringes, scenarios: b.scenarios ?? [], expenses: b.expenses ?? [], licenses: b.licenses ?? [], paperwork: b.paperwork ?? [], clearances: b.clearances ?? [], timecards: b.timecards ?? [], agreements: b.agreements ?? [], fundingSources: b.fundingSources ?? [], festivals: b.festivals ?? [], festivalCosts: b.festivalCosts ?? [] }
    : base.budget;
  // v5: character profiles
  out.characters = Array.isArray(p.characters) ? p.characters : [];
  out.relationships = Array.isArray(p.relationships) ? p.relationships : [];
  out.characterMap = p.characterMap && typeof p.characterMap === 'object' ? p.characterMap : {};
  // Release: festivals (moved from the budget for projects that aren't shared), social, distribution.
  for (const k of ['festivals', 'socialPosts', 'deliverables', 'outlets'] as const) {
    (out as unknown as Record<string, unknown>)[k] = Array.isArray(p[k]) ? p[k] : [];
  }
  if (!p.share) moveLegacyFestivals(out);
  // v0.6: location fees typed as text become an amount (per day or flat); other words stay as a note.
  out.locations = out.locations.map((l) => {
    if (l.feeAmount != null || !l.fee?.trim()) return l;
    const f = parseFeeText(l.fee);
    return f ? { ...l, feeAmount: f.amount, feePer: f.per, fee: f.note } : l;
  });
  // Licenses: older numeric-code budgets get the Licensing & Clearances account (skip custom letter charts like AICP).
  if (out.budget.accounts.some((a) => /^\d+$/.test(a.code)) && !out.budget.accounts.some((a) => a.code === '4600')) {
    const acc = { id: 'acc-4600', code: '4600', name: 'Licensing & Clearances', group: 'post' as const };
    const at = out.budget.accounts.findIndex((a) => a.code > '4600');
    out.budget = { ...out.budget, accounts: at < 0 ? [...out.budget.accounts, acc] : [...out.budget.accounts.slice(0, at), acc, ...out.budget.accounts.slice(at)] };
  }
  return out;
}

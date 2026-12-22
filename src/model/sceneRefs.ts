import type { Id, Project } from './types';

// Everything in a project that points at a scene by id. Scenes live in the screenplay text, so a scene
// "disappears" when its heading is deleted or turned into another kind of line; whatever pointed at it
// is then orphaned. Nothing here deletes anything: it only finds and describes, so the app can warn
// (and Undo can bring the scene back with the same id).

export type SceneRefKind =
  | 'shots' | 'strips' | 'elements' | 'details' | 'plans' | 'avRows' | 'boardItems'
  | 'licenses' | 'clearances' | 'continuity' | 'gear' | 'versions' | 'reportEntries'
  | 'takes' | 'continuityNotes';

export type SceneRefCounts = Partial<Record<SceneRefKind, number>>;

/** Plain-language names, singular / plural, in the order they're listed. */
export const SCENE_REF_LABELS: Record<SceneRefKind, [string, string]> = {
  shots: ['shot', 'shots'],
  plans: ['Shot Designer plan', 'Shot Designer plans'],
  strips: ['stripboard strip', 'stripboard strips'],
  reportEntries: ['daily report entry', 'daily report entries'],
  elements: ['breakdown element', 'breakdown elements'],
  details: ['set of scene details (synopsis, notes, estimates)', 'sets of scene details (synopsis, notes, estimates)'],
  continuity: ['continuity photo', 'continuity photos'],
  gear: ['gear item', 'gear items'],
  licenses: ['license', 'licenses'],
  clearances: ['clearance', 'clearances'],
  avRows: ['A/V script row', 'A/V script rows'],
  boardItems: ['board item', 'board items'],
  versions: ['saved scene version', 'saved scene versions'],
  takes: ['logged take', 'logged takes'],
  continuityNotes: ['scene continuity note', 'scene continuity notes'],
};

const ORDER = Object.keys(SCENE_REF_LABELS) as SceneRefKind[];

/** One pass over the project: for every scene id mentioned anywhere, how many things of each kind point at it. */
export function sceneRefIndex(p: Project): Map<Id, SceneRefCounts> {
  const index = new Map<Id, SceneRefCounts>();
  const add = (id: Id | null | undefined, kind: SceneRefKind) => {
    if (!id) return;
    const c = index.get(id) ?? {};
    c[kind] = (c[kind] ?? 0) + 1;
    index.set(id, c);
  };
  const addAll = (ids: Id[] | undefined, kind: SceneRefKind) => { for (const id of new Set(ids ?? [])) add(id, kind); };

  for (const s of p.shots ?? []) add(s.sceneId, 'shots');
  for (const day of p.schedule?.days ?? []) for (const it of day.items ?? []) if (it.kind === 'scene') add(it.sceneId, 'strips');
  for (const e of p.elements ?? []) addAll(e.sceneIds, 'elements');
  for (const [id, m] of Object.entries(p.sceneMeta ?? {})) if (m && Object.values(m).some(hasContent)) add(id, 'details');
  for (const pl of p.plans ?? []) add(pl.sceneId, 'plans');
  for (const av of p.avScripts ?? []) for (const r of av.rows ?? []) add(r.sceneId, 'avRows');
  for (const b of p.boards ?? []) for (const it of b.items ?? []) addAll(it.sceneIds, 'boardItems');
  for (const l of p.budget?.licenses ?? []) addAll(l.sceneIds, 'licenses');
  for (const c of p.budget?.clearances ?? []) addAll(c.sceneIds, 'clearances');
  for (const ch of p.characters ?? []) for (const ph of ch.continuity ?? []) addAll(ph.sceneIds, 'continuity');
  for (const g of p.gear ?? []) addAll(g.sceneIds, 'gear');
  for (const v of p.sceneVariants ?? []) add(v.sceneId, 'versions');
  for (const r of Object.values(p.dailyReports ?? {})) for (const s of r?.scenes ?? []) add(s.sceneId, 'reportEntries');
  for (const t of p.takes ?? []) add(t.sceneId, 'takes');
  for (const [id, c] of Object.entries(p.sceneContinuity ?? {})) if (c && Object.values(c).some(hasContent)) add(id, 'continuityNotes');
  return index;
}

function hasContent(v: unknown): boolean {
  if (v === undefined || v === null || v === '') return false;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

/** Scene ids that things point at but that aren't in the script (`liveIds`), with what points at each. */
export function orphanedSceneRefs(p: Project, liveIds: Set<Id>, index = sceneRefIndex(p)): Map<Id, SceneRefCounts> {
  const out = new Map<Id, SceneRefCounts>();
  for (const [id, c] of index) if (!liveIds.has(id)) out.set(id, c);
  return out;
}

/** Adds counts together (e.g. over several removed scenes). */
export function sumRefs(list: Iterable<SceneRefCounts>): SceneRefCounts {
  const out: SceneRefCounts = {};
  for (const c of list) for (const k of ORDER) if (c[k]) out[k] = (out[k] ?? 0) + c[k]!;
  return out;
}

export function totalRefs(c: SceneRefCounts): number {
  return ORDER.reduce((n, k) => n + (c[k] ?? 0), 0);
}

/**
 * "3 shots, 1 Shot Designer plan and 2 breakdown elements" ('' when nothing). With `maxKinds`, only the
 * first kinds are named: "3 shots, 1 Shot Designer plan and 4 other items".
 */
export function describeRefs(c: SceneRefCounts, maxKinds = Infinity): string {
  const kinds = ORDER.filter((k) => c[k]);
  let parts = kinds.map((k) => `${c[k]} ${SCENE_REF_LABELS[k][c[k] === 1 ? 0 : 1]}`);
  if (kinds.length > maxKinds) {
    const rest = kinds.slice(maxKinds).reduce((n, k) => n + c[k]!, 0);
    parts = [...parts.slice(0, maxKinds), `${rest} other ${rest === 1 ? 'item' : 'items'}`];
  }
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

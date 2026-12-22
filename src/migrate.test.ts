import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { buildSampleProduction } from './model/sampleProduction';
import { SCHEMA_VERSION } from './model/defaults';
import { MIGRATIONS, isFromNewerVersion, migrate, pendingMigrations, schemaVersionOf, type Migration } from './store/migrate';
import { db, deleteProject, listUpgradeBackups, loadProject } from './store/db';

// Phase 1: saved projects must upgrade safely. These tests guard the upgrade engine (store/migrate.ts)
// and the copy kept before upgrades (store/db.ts).

const json = (x: unknown) => JSON.parse(JSON.stringify(x));
// One upgrade step on its own. Each step's test checks only that step, so adding later steps never breaks it.
const step = (to: number) => MIGRATIONS.find((m) => m.to === to)!;

describe('upgrading a current project changes nothing', () => {
  it('sample production: no change, and a second run changes nothing', () => {
    const p = json(buildSampleProduction());
    const once = json(migrate(structuredClone(p)));
    expect(once).toEqual(p);
    expect(json(migrate(once))).toEqual(once);
  });

  // A real production, kept outside the repository (it is private). Run with
  // OPENGATE_REAL_PROJECT=/path/to/project.json npm test
  const real = process.env.OPENGATE_REAL_PROJECT;
  // It may be saved in an older format, so the upgrade is allowed to make exactly the changes its listed
  // steps make (e.g. v6 adds a blank call-sheet time zone), and nothing else.
  it.runIf(!!real && existsSync(real))('a real project: only the listed upgrade steps change it, and a second run changes nothing', () => {
    const p = JSON.parse(readFileSync(real!, 'utf8'));
    const expected = structuredClone(p);
    for (const step of pendingMigrations(schemaVersionOf(p))) step.up(expected);
    expected.schemaVersion = Math.max(schemaVersionOf(p), SCHEMA_VERSION);
    const once = json(migrate(structuredClone(p)));
    expect(once).toEqual(json(expected));
    expect(json(migrate(once))).toEqual(once);
  });
});

describe('upgrading older projects', () => {
  it('an early project without a version gains every newer field and keeps its content', () => {
    const early = { id: 'p1', title: 'Old film', scriptDoc: null, shots: [{ id: 's1', shotNumber: '1A', name: 'Wide' }], locations: [{ id: 'l1', name: 'Diner', fee: '$200 per day' }] };
    const p = migrate(early);
    expect(schemaVersionOf(early)).toBe(0);
    expect(p.schemaVersion).toBe(SCHEMA_VERSION);
    expect(p.title).toBe('Old film');
    expect(p.shots[0]).toMatchObject({ id: 's1', shotNumber: '1A', name: 'Wide' });
    for (const k of ['callSheets', 'storyboard', 'contacts', 'tasks', 'docs', 'boards', 'characters', 'festivals'] as const) expect(p[k]).toBeDefined();
    expect(p.budget.accounts.length).toBeGreaterThan(0);
    expect(p.locations[0]).toMatchObject({ name: 'Diner', feeAmount: 200 }); // a v0.6 repair still runs
    expect(early).not.toHaveProperty('storyboard'); // the input is never modified
  });

  it('runs each pending step once, in order, and only the steps above the saved version', () => {
    const ran: number[] = [];
    const steps: Migration[] = [5, 3, 4].map((to) => ({ to, label: `to ${to}`, up: (p) => { ran.push(to); (p as { trail?: number[] }).trail = [...((p as { trail?: number[] }).trail ?? []), to]; } }));
    const saved = { ...json(buildSampleProduction()), schemaVersion: 2 };
    const out = migrate(saved, steps) as unknown as { trail: number[]; schemaVersion: number };
    expect(ran).toEqual([3, 4, 5]);
    expect(out.trail).toEqual([3, 4, 5]);
    expect(out.schemaVersion).toBe(SCHEMA_VERSION);
    expect(saved).not.toHaveProperty('trail'); // input untouched
    ran.length = 0;
    migrate({ ...saved, schemaVersion: 4 }, steps);
    expect(ran).toEqual([5]);
    expect(pendingMigrations(SCHEMA_VERSION, steps)).toEqual([]);
  });

  it('the list of real steps is in order, unique and never ahead of SCHEMA_VERSION', () => {
    const tos = MIGRATIONS.map((m) => m.to);
    expect(tos).toEqual([...tos].sort((a, b) => a - b));
    expect(new Set(tos).size).toBe(tos.length);
    if (tos.length) expect(tos[tos.length - 1]).toBe(SCHEMA_VERSION);
  });
});

describe('version 5 → 6: call sheets get a time zone', () => {
  // A version-5 project as OpenGate 1.0.2 saves it: call sheets have no timeZone field.
  const v5 = () => {
    const p = json(buildSampleProduction());
    p.schemaVersion = 5;
    const days = p.schedule.days.slice(0, 2);
    p.callSheets = { [days[0].id]: { notes: 'Walkies ch 2', coords: '34.05, -118.24' }, [days[1].id]: { notes: '' } };
    return { p, days };
  };

  it('the step adds a blank (not set) time zone and changes nothing else', () => {
    const { p, days } = v5();
    const out = structuredClone(p);
    step(6).up(out);
    expect(out.callSheets[days[0].id]).toEqual({ notes: 'Walkies ch 2', coords: '34.05, -118.24', timeZone: '' });
    expect(out.callSheets[days[1].id]).toEqual({ notes: '', timeZone: '' });
    const { callSheets: _a, ...restOut } = out;
    const { callSheets: _b, ...restIn } = p;
    expect(restOut).toEqual(restIn);
  });

  it('a full upgrade reaches the current version, adds the time zone and leaves the input alone', () => {
    const { p, days } = v5();
    const out = json(migrate(p));
    expect(out.schemaVersion).toBe(SCHEMA_VERSION);
    expect(out.callSheets[days[0].id].timeZone).toBe('');
    expect(p.callSheets[days[0].id]).not.toHaveProperty('timeZone');
  });

  it('keeps a time zone set earlier when OpenGate 1.0.2 relabelled the file as version 5', () => {
    const { p, days } = v5();
    p.callSheets[days[0].id].timeZone = 'America/Los_Angeles'; // saved by this version, re-saved by 1.0.2
    const out = json(migrate(p));
    expect(out.callSheets[days[0].id].timeZone).toBe('America/Los_Angeles');
    expect(json(migrate({ ...out, schemaVersion: 5 }))).toEqual(out); // running the step again changes nothing
  });
});

describe('version 6 → 7: room for daily production reports', () => {
  const v6 = () => { const p = json(buildSampleProduction()); p.schemaVersion = 6; delete p.dailyReports; return p; };

  it('the step adds an empty set of reports and changes nothing else', () => {
    const p = v6();
    const out = structuredClone(p);
    step(7).up(out);
    const { dailyReports, ...restOut } = out;
    expect(dailyReports).toEqual({});
    expect(restOut).toEqual(p);
  });

  it('a full upgrade reaches the current version and leaves the input alone', () => {
    const p = v6();
    const out = json(migrate(p));
    expect(out.schemaVersion).toBe(SCHEMA_VERSION);
    expect(out.dailyReports).toEqual({});
    expect(p).not.toHaveProperty('dailyReports');
  });

  it('keeps reports written earlier when OpenGate 1.0.2 relabelled the file as version 5', () => {
    const p = v6();
    p.schemaVersion = 5;
    const day = p.schedule.days[0].id;
    p.dailyReports = { [day]: { times: { crewCall: '07:00' }, scenes: [], media: { cards: 2 }, extras: [], notes: 'Rain delay 40 min' } };
    const out = json(migrate(p));
    expect(out.dailyReports[day].notes).toBe('Rain delay 40 min');
    expect(json(migrate({ ...out, schemaVersion: 5 }))).toEqual(out); // running the steps again changes nothing
  });

  it('replaces a damaged value instead of failing', () => {
    expect(json(migrate({ ...v6(), dailyReports: [] })).dailyReports).toEqual({});
  });
});

describe('version 7 → 8: OpenPlot sets and a diagram per shot', () => {
  // A version-7 project as it was saved: scene 17 has one drawing with walls, a prop, actors, lights and two cameras.
  const v7 = () => {
    const p = json(buildSampleProduction());
    p.schemaVersion = 7;
    const plan = p.plans[0];
    const set = p.sets.find((s: { id: string }) => s.id === plan.setId);
    plan.elements = [...set.elements, ...Object.values(plan.shots as Record<string, { elements: { id: string }[] }>).flatMap((d) => d.elements)]
      .filter((e, i, all) => all.findIndex((x) => x.id === e.id) === i);
    plan.backgroundId = 'media-1'; plan.bgWidth = 30; plan.bgOpacity = 0.5;
    delete plan.setId; delete plan.shots; delete p.sets;
    return p;
  };
  const kinds = (els: { kind: string }[]) => els.map((e) => e.kind).sort();

  it('the step moves the room to a set and gives each shot its actors, lights and own camera; nothing is lost', () => {
    const p = v7();
    const before = p.plans[0].elements;
    const out = structuredClone(p);
    step(8).up(out);
    const plan = out.plans[0];
    const set = out.sets[0];
    expect(out.sets).toHaveLength(1);
    expect(plan.setId).toBe(set.id);
    expect(set.name).toBe('Projection Booth');
    expect(set.locationId).toBeTruthy();
    expect(set).toMatchObject({ backgroundId: 'media-1', bgWidth: 30, bgOpacity: 0.5 });
    expect(plan).not.toHaveProperty('backgroundId');
    expect(kinds(set.elements)).toEqual(['door', 'prop', 'wall', 'wall', 'wall', 'wall', 'window']);
    const shots17 = p.shots.filter((s: { sceneId: string }) => s.sceneId === plan.sceneId);
    for (const s of shots17) {
      const d = plan.shots[s.id];
      expect(d.elements.filter((e: { kind: string }) => e.kind === 'camera').every((c: { shotId: string }) => c.shotId === s.id)).toBe(true);
      expect(kinds(d.elements).filter((k) => k !== 'camera')).toEqual(['actor', 'actor', 'light', 'light']);
    }
    expect(plan.elements).toEqual([]); // every camera found its shot
    // Every element is still somewhere.
    const after = new Set([...set.elements, ...Object.values(plan.shots as Record<string, { elements: { id: string }[] }>).flatMap((d) => d.elements)].map((e: { id: string }) => e.id));
    for (const e of before) expect(after.has(e.id)).toBe(true);
    // Nothing else changes.
    const { plans: _a, sets: _b, ...restOut } = out;
    const { plans: _c, ...restIn } = p;
    expect(restOut).toEqual(restIn);
  });

  it('keeps what no shot can take as the scene drawing (no shots, or a camera of a missing shot)', () => {
    const p = v7();
    p.plans[0].elements.find((e: { kind: string }) => e.kind === 'camera').shotId = 'gone';
    const lonely = { id: 'pl2', sceneId: p.plans[0].sceneId === 'x' ? 'y' : 'no-shots-scene', elements: [{ id: 'a1', kind: 'actor', x: 1, y: 1, rot: 0, label: 'A' }, { id: 'w1', kind: 'wall', x: 0, y: 0, rot: 0, label: '' }] };
    p.plans.push(lonely);
    const out = structuredClone(p);
    step(8).up(out);
    const kept = out.plans[0].elements;
    expect(kinds(kept)).toEqual(['actor', 'actor', 'camera', 'light', 'light']);
    expect(kept.find((e: { kind: string }) => e.kind === 'camera').shotId).toBe('gone');
    expect(out.plans[1].elements.map((e: { id: string }) => e.id)).toEqual(['a1']);
    expect(out.sets.find((s: { id: string }) => s.id === out.plans[1].setId).name).toBe('Set'); // scene not in the script
  });

  it('a full upgrade reaches the current version, and running it again (OpenGate 1.0.2 round trip) changes nothing', () => {
    const p = v7();
    const out = json(migrate(p));
    expect(out.schemaVersion).toBe(SCHEMA_VERSION);
    expect(out.sets).toHaveLength(1);
    expect(p).not.toHaveProperty('sets'); // input untouched
    expect(json(migrate({ ...out, schemaVersion: 5 }))).toEqual(out);
  });

  it('an empty drawing or no plans at all is left as it is', () => {
    const p = v7();
    p.plans = [{ id: 'e', sceneId: 's', elements: [] }];
    const out = structuredClone(p);
    step(8).up(out);
    expect(out.plans).toEqual(p.plans);
    expect(out.sets).toEqual([]);
    const none = v7(); delete none.plans;
    const o2 = structuredClone(none); step(8).up(o2);
    expect(o2).toEqual(none);
  });
});

describe('version 8 → 9: furniture shapes and door hinges', () => {
  it('the step changes nothing (not set = rectangle, single door hinged left), and a full upgrade reaches the current version', () => {
    const p = { ...json(buildSampleProduction()), schemaVersion: 8 };
    const out = structuredClone(p);
    step(9).up(out);
    expect(out).toEqual(p);
    expect(json(migrate(p)).schemaVersion).toBe(SCHEMA_VERSION);
  });
});

describe('version 9 → 10: character colours on plans', () => {
  it('the step changes nothing (no colour = picked for them), and keeps colours already there', () => {
    const p = { ...json(buildSampleProduction()), schemaVersion: 9 };
    const out = structuredClone(p);
    step(10).up(out);
    expect(out).toEqual(p);
    const kept = { ...p, characterColors: { MAYA: '#ff0000' } };
    expect(json(migrate(kept)).characterColors).toEqual({ MAYA: '#ff0000' });
  });
});

describe('step 11: open and shut doors', () => {
  it('the step changes nothing (no setting = open, as every door was drawn before)', () => {
    const p = { ...json(buildSampleProduction()), schemaVersion: 10 };
    const out = structuredClone(p);
    step(11).up(out);
    expect(out).toEqual(p);
  });
});

describe('step 12: crew email addresses', () => {
  it('the step changes nothing (a new optional field)', () => {
    const p = { ...json(buildSampleProduction()), schemaVersion: 11 };
    const out = structuredClone(p);
    step(12).up(out);
    expect(out).toEqual(p);
  });
});

describe('step 13: OpenPlot lighting studio fields', () => {
  it('preserves existing diagrams when adding optional OpenPlot studio fields', () => {
    const p = { ...json(buildSampleProduction()), schemaVersion: 12 };
    const out = structuredClone(p);
    step(13).up(out);
    expect(out).toEqual(p);
  });
});

describe('a project saved by a newer version of the app', () => {
  it('keeps its version number and the data this version does not understand', () => {
    const newer = { ...json(buildSampleProduction()), schemaVersion: SCHEMA_VERSION + 3, lightingSetups: [{ id: 'x', name: 'Night key' }] };
    const p = migrate(newer) as unknown as { schemaVersion: number; lightingSetups: unknown };
    expect(isFromNewerVersion(newer)).toBe(true);
    expect(p.schemaVersion).toBe(SCHEMA_VERSION + 3);
    expect(p.lightingSetups).toEqual([{ id: 'x', name: 'Night key' }]);
  });
});

describe('version 13 → 14: Script Supervisor take logger and continuity notes', () => {
  it('upgrades a v13 project cleanly without altering existing fields', () => {
    const v13 = json(buildSampleProduction());
    v13.schemaVersion = 13;
    delete v13.takes;
    delete v13.sceneContinuity;
    delete v13.scriptSupervisor;
    const out = json(migrate(v13));
    expect(out.schemaVersion).toBe(SCHEMA_VERSION);
    expect(out.title).toBe(v13.title);
    expect(out.shots).toEqual(v13.shots);
    expect(out.takes).toBeUndefined();
    expect(out.sceneContinuity).toBeUndefined();
    expect(out.scriptSupervisor).toBeUndefined();
  });
});

describe('copies kept before upgrades', () => {
  it('keeps the untouched original once, lists it, and removes it with the project', async () => {
    const sample = json(buildSampleProduction());
    const old = { ...sample, id: 'old-1', title: 'Older film', schemaVersion: SCHEMA_VERSION - 1 };
    await db.projects.put({ id: old.id, title: old.title, updatedAt: old.updatedAt, data: old });

    const loaded = await loadProject(old.id);
    expect(loaded?.schemaVersion).toBe(SCHEMA_VERSION);
    let copies = (await listUpgradeBackups()).filter((b) => b.projectId === old.id);
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatchObject({ title: 'Older film', fromVersion: SCHEMA_VERSION - 1 });
    expect(json(copies[0].data)).toEqual(old); // exactly as it was stored

    await loadProject(old.id); // opening again doesn't replace the first copy
    copies = (await listUpgradeBackups()).filter((b) => b.projectId === old.id);
    expect(copies).toHaveLength(1);

    const current = { ...sample, id: 'cur-1' };
    await db.projects.put({ id: current.id, title: current.title, updatedAt: current.updatedAt, data: current });
    await loadProject(current.id);
    expect((await listUpgradeBackups()).filter((b) => b.projectId === current.id)).toHaveLength(0); // nothing to upgrade, no copy

    await deleteProject(old.id);
    expect((await listUpgradeBackups()).filter((b) => b.projectId === old.id)).toHaveLength(0);
  });
});

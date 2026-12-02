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

describe('a project saved by a newer version of the app', () => {
  it('keeps its version number and the data this version does not understand', () => {
    const newer = { ...json(buildSampleProduction()), schemaVersion: SCHEMA_VERSION + 3, lightingSetups: [{ id: 'x', name: 'Night key' }] };
    const p = migrate(newer) as unknown as { schemaVersion: number; lightingSetups: unknown };
    expect(isFromNewerVersion(newer)).toBe(true);
    expect(p.schemaVersion).toBe(SCHEMA_VERSION + 3);
    expect(p.lightingSetups).toEqual([{ id: 'x', name: 'Night key' }]);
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

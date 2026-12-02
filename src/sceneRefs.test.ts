import { describe, expect, it } from 'vitest';
import { buildSampleProduction } from './model/sampleProduction';
import { derive } from './script/derive';
import { describeRefs, orphanedSceneRefs, sceneRefIndex, sumRefs, totalRefs } from './model/sceneRefs';

// Deleting a scene must never silently orphan what points at it. These tests guard the inventory.

const setup = () => {
  const p = structuredClone(buildSampleProduction());
  const d = derive(p.scriptDoc, p.sceneNumbersLocked);
  const sc = (n: string) => d.scenes.find((s) => s.number === n)!;
  return { p, d, sc, live: new Set(d.scenes.map((s) => s.id)) };
};

describe('scene reference inventory', () => {
  it('in an untouched project nothing is orphaned', () => {
    const { p, live } = setup();
    expect(orphanedSceneRefs(p, live).size).toBe(0);
  });

  it('finds every kind of thing that points at a scene', () => {
    const { p, sc } = setup();
    const id = sc('17').id; // has shots, a Shot Designer plan, breakdown elements and a strip
    const c = sceneRefIndex(p).get(id)!;
    expect(c.shots).toBe(p.shots.filter((s) => s.sceneId === id).length);
    expect(c.plans).toBe(1);
    expect(c.elements).toBeGreaterThan(0);
    expect(c.strips).toBe(1);

    // Add one of each of the rest by hand.
    p.avScripts.push({ id: 'av', title: 'AV', rows: [{ id: 'r', video: '', audio: '', duration: '', sceneId: id }] } as never);
    p.boards.push({ id: 'b', name: 'Mood', items: [{ id: 'i', sceneIds: [id] }] } as never);
    p.characters.push({ id: 'ch', name: 'MAYA', continuity: [{ id: 'ph', kind: 'wardrobe', imageId: 'x', caption: '', sceneIds: [id] }] } as never);
    (p.sceneVariants ??= []).push({ id: 'v', sceneId: id, name: 'Alt', blocks: [], createdAt: '' });
    p.dailyReports = { day: { times: {}, scenes: [{ sceneId: id, status: 'partial', eighths: 3 }], media: {}, extras: [], notes: '' } };
    const c2 = sceneRefIndex(p).get(id)!;
    expect(c2).toMatchObject({ avRows: 1, boardItems: 1, continuity: 1, versions: 1, reportEntries: 1 });
  });

  it('a scene removed from the script shows up as orphaned, with what pointed at it', () => {
    const { p, sc, live } = setup();
    const gone = sc('17').id;
    live.delete(gone);
    const orphans = orphanedSceneRefs(p, live);
    expect([...orphans.keys()]).toEqual([gone]);
    expect(totalRefs(orphans.get(gone)!)).toBeGreaterThan(3);
    expect(describeRefs(orphans.get(gone)!)).toMatch(/^\d+ shots?, 1 Shot Designer plan, 1 stripboard strip/);
  });

  it('scene details count only when they hold something', () => {
    const { p, live } = setup();
    p.sceneMeta.ghost1 = {};
    p.sceneMeta.ghost2 = { extraCast: [] };
    p.sceneMeta.ghost3 = { synopsis: 'Lost scene' };
    expect([...orphanedSceneRefs(p, live).keys()]).toEqual(['ghost3']);
  });

  it('describes counts in plain language', () => {
    expect(describeRefs({})).toBe('');
    expect(describeRefs({ shots: 1 })).toBe('1 shot');
    expect(describeRefs({ shots: 2, plans: 1 })).toBe('2 shots and 1 Shot Designer plan');
    expect(describeRefs({ shots: 2, plans: 1, gear: 5, clearances: 1 }, 2)).toBe('2 shots, 1 Shot Designer plan and 6 other items');
    expect(describeRefs({ shots: 2, plans: 1 }, 2)).toBe('2 shots and 1 Shot Designer plan');
    expect(describeRefs(sumRefs([{ shots: 1 }, { shots: 2, gear: 1 }, { reportEntries: 1 }]))).toBe('3 shots, 1 daily report entry and 1 gear item');
  });
});

import { describe, expect, it } from 'vitest';
import { buildSampleProduction } from './model/sampleProduction';
import { composedPlan, copyDiagram, diagramOf, placedSetElements, setById, setNameFrom, storyboardPlan } from './visualize/openplot';
import { planGear } from './budget/gear';
import type { Project } from './model/types';

// OpenPlot: a set drawn once, a diagram per shot, furniture each shot can move.

const sample = () => structuredClone(buildSampleProduction()) as Project;
const scene17 = (p: Project) => {
  const plan = p.plans![0];
  const shots = p.shots.filter((s) => s.sceneId === plan.sceneId).sort((a, b) => a.order - b.order);
  return { plan, set: setById(p, plan.setId)!, a: shots[0], b: shots[1] };
};

describe('the sample booth', () => {
  it('is one set at the drive-in, with a diagram for 17A and 17B, each with its own camera', () => {
    const p = sample();
    const { plan, set, a, b } = scene17(p);
    expect(set.name).toBe('Projection Booth');
    expect(set.locationId).toBe(p.locations.find((l) => l.setName === 'DRIVE-IN THEATER')!.id);
    const camOf = (id: string) => plan.shots![id].elements.filter((e) => e.kind === 'camera');
    expect(camOf(a.id).map((c) => c.label)).toEqual(['Camera A']);
    expect(camOf(b.id).map((c) => c.label)).toEqual(['Camera B']);
    expect(plan.elements).toEqual([]);
  });
});

describe('furniture moved in a shot', () => {
  it('moves in that shot only; walls never move', () => {
    const p = sample();
    const { plan, set, a, b } = scene17(p);
    const projector = set.elements.find((e) => e.kind === 'prop')!;
    plan.shots![a.id].moved = { [projector.id]: { x: 1, y: 2, rot: 45 } };
    const inA = placedSetElements(set, plan.shots![a.id].moved).find((e) => e.id === projector.id)!;
    const inB = placedSetElements(set, plan.shots![b.id].moved).find((e) => e.id === projector.id)!;
    expect(inA).toMatchObject({ x: 1, y: 2, rot: 45 });
    expect(inB).toMatchObject({ x: projector.x, y: projector.y });
    const wall = set.elements.find((e) => e.kind === 'wall')!;
    expect(placedSetElements(set, { [wall.id]: { x: 99, y: 99, rot: 0 } }).find((e) => e.id === wall.id)).toEqual(wall);
  });
});

describe('a new shot copied from another', () => {
  it('gets new ids, its cameras belong to the new shot, and furniture moves come along; the original is untouched', () => {
    const p = sample();
    const { plan, a } = scene17(p);
    plan.shots![a.id].moved = { f: { x: 1, y: 1, rot: 0 } };
    const before = structuredClone(plan.shots![a.id]);
    const copy = copyDiagram(plan.shots![a.id], 'new-shot');
    expect(copy.elements).toHaveLength(before.elements.length);
    expect(copy.elements.some((e, i) => e.id === before.elements[i].id)).toBe(false);
    expect(copy.elements.filter((e) => e.kind === 'camera').every((c) => c.shotId === 'new-shot')).toBe(true);
    expect(copy.moved).toEqual({ f: { x: 1, y: 1, rot: 0 } });
    copy.moved!.f.x = 5;
    expect(plan.shots![a.id]).toEqual(before);
  });
});

describe('pictures and the gear list', () => {
  it('a storyboard panel gets its own shot: the set plus that shot, with its camera', () => {
    const p = sample();
    const { set, a, b } = scene17(p);
    const pa = storyboardPlan(p, a)!, pb = storyboardPlan(p, b)!;
    const cam = (x: typeof pa) => x.plan.elements.find((e) => e.id === x.cameraId)!;
    expect(cam(pa).label).toBe('Camera A');
    expect(cam(pb).label).toBe('Camera B');
    expect(pa.plan.elements.filter((e) => e.kind === 'camera')).toHaveLength(1); // 17B's camera isn't in 17A's picture
    expect(pa.plan.elements.filter((e) => e.kind === 'wall')).toHaveLength(set.elements.filter((e) => e.kind === 'wall').length);
  });

  it('a shot with no diagram in a scene with only an old drawing still gets that drawing', () => {
    const p = sample();
    const { plan, a } = scene17(p);
    plan.elements = plan.shots![a.id].elements;
    delete plan.shots;
    const pic = storyboardPlan(p, a)!;
    expect(pic.plan.elements.find((e) => e.id === pic.cameraId)!.label).toBe('Camera A');
    expect(composedPlan(p, plan).elements.length).toBeGreaterThan(plan.elements.length); // plus the set
    expect(diagramOf(p, a.id)).toBeUndefined();
  });

  it('a scene needs as many lights of a type as its busiest shot, not the total over its shots', () => {
    const p = sample();
    const leds = (q: Project) => planGear(q).find((g) => g.key === 'light:LED panel')!.qty;
    expect(leds(p)).toBe(1); // 17A and 17B both use the same LED panel
    const { plan, a } = scene17(p);
    const led = plan.shots![a.id].elements.find((e) => e.lightType === 'LED panel')!;
    plan.shots![a.id].elements.push({ ...led, id: 'led2' });
    expect(leds(p)).toBe(2);
    expect(planGear(p).filter((g) => g.key.startsWith('cam:')).map((g) => g.key).sort()).toEqual(['cam:A', 'cam:B']);
  });
});

describe('set names', () => {
  it('read like names', () => {
    expect(setNameFrom('PROJECTION BOOTH')).toBe('Projection Booth');
    expect(setNameFrom("ANTONIO'S CAR")).toBe("Antonio's Car");
    expect(setNameFrom('Maya’s truck')).toBe('Maya’s truck');
    expect(setNameFrom('  ')).toBe('Set');
  });
});

describe('labels', () => {
  it('sit beside their thing and do not land on a neighbour or its label', async () => {
    const { placeLabels } = await import('./visualize/openplot');
    // Two actors side by side: both labels can't go in the same place.
    const spots = placeLabels([
      { id: 'a', x: 0, y: 0, r: 0.9, text: 'Theo (stool)' },
      { id: 'b', x: 1.5, y: 0.5, r: 0.9, text: 'Maya' },
      { id: 'c', x: 0, y: 2.2, r: 0.9, text: 'Camera B' }, // right below a: a's label must not go below
    ]);
    expect(spots.get('a')!.y).toBeLessThan(0); // above, because below is taken by c
    const [a, b] = [spots.get('a')!, spots.get('b')!];
    expect(a.x === b.x && a.y === b.y).toBe(false);
  });
});

describe('sharing', () => {
  it('sets travel with the Shot Designer, so whoever may edit plans may edit the room', async () => {
    const { channelOf } = await import('./sync/channels');
    expect(channelOf('sets', 2)).toBe(channelOf('plans', 2));
    expect(channelOf('sets', 1)).toBe(channelOf('plans', 1));
  });
});

describe('furniture shapes, doors and resizing', () => {
  it('draws each furniture shape and each kind of door', async () => {
    const { furniturePath, doorSwingPath } = await import('./visualize/planShapes');
    const base = { x: 0, y: 0, w: 4, h: 2 };
    expect(furniturePath(base)).toMatch(/^M -2 -1 H 2 V 1 H -2 Z$/);
    expect(furniturePath({ ...base, shape: 'round' })).toContain(' A 2 1 ');
    expect(furniturePath({ ...base, shape: 'l' }).match(/L/g)).toHaveLength(5);
    const door = { x: 0, y: 0, w: 3 };
    expect(doorSwingPath(door)).toBe('M -1.5 0 L -1.5 -3 A 3 3 0 0 1 1.5 0'); // hinge left, opens up
    expect(doorSwingPath({ ...door, hinge: 'right' })).toBe('M 1.5 0 L 1.5 -3 A 3 3 0 0 0 -1.5 0');
    expect(doorSwingPath({ ...door, swingFlip: true })).toBe('M -1.5 0 L -1.5 3 A 3 3 0 0 0 1.5 0'); // opens down
    const dbl = doorSwingPath({ ...door, hinge: 'double', swingFlip: true });
    expect(dbl.match(/M/g)).toHaveLength(2); // two leaves, both opening the same way
    expect(dbl).toContain('L -1.5 1.5');
    expect(dbl).toContain('L 1.5 1.5');
  });

  it('dragging a length or depth handle resizes from the opposite edge, also when turned', async () => {
    const { resizeTo } = await import('./visualize/planShapes');
    // A 4 x 2 table at the origin: drag the length handle from x=2 to x=3.
    expect(resizeTo({ x: 0, y: 0, w: 4, h: 2, rot: 0 }, 'length', { x: 3, y: 0 })).toEqual({ x: 0.5, y: 0, w: 5, h: 2 });
    // Depth handle from y=1 to y=2: 3 deep, the far edge stays at y=-1.
    expect(resizeTo({ x: 0, y: 0, w: 4, h: 2, rot: 0 }, 'depth', { x: 0, y: 2 })).toEqual({ x: 0, y: 0.5, w: 4, h: 3 });
    // Turned 90°: its length runs down the page.
    const r = resizeTo({ x: 0, y: 0, w: 4, h: 2, rot: 90 }, 'length', { x: 0, y: 3 });
    expect(r.w).toBeCloseTo(5); expect(r.x).toBeCloseTo(0); expect(r.y).toBeCloseTo(0.5);
    // Never smaller than a quarter foot.
    expect(resizeTo({ x: 0, y: 0, w: 4, h: 2, rot: 0 }, 'length', { x: -9, y: 0 }).w).toBe(0.25);
  });
});

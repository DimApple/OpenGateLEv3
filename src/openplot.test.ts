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

describe('drawing rooms and walls', () => {
  it('a dragged room is four walls that close their corners', async () => {
    const { roomWalls, wallEnds } = await import('./visualize/planShapes');
    const ws = roomWalls({ x: 0, y: 0 }, { x: 12, y: 10 });
    expect(ws).toHaveLength(4);
    expect(ws[0]).toEqual({ x: 6, y: 0, w: 12.5, h: 0.5, rot: 0 }); // runs a quarter foot past each corner
    expect(ws[1]).toMatchObject({ x: 12, y: 5, w: 10.5, rot: 90 });
    // Each wall's end is the next wall's start.
    for (let i = 0; i < 4; i++) {
      const [, end] = wallEnds(ws[i]), [start] = wallEnds(ws[(i + 1) % 4]);
      expect(end.x).toBeCloseTo(start.x); expect(end.y).toBeCloseTo(start.y);
    }
    expect(roomWalls({ x: 0, y: 0 }, { x: 0.5, y: 8 })).toEqual([]);
  });

  it('a wall dragged near another wall\'s corner joins it; its length snaps to meet it', async () => {
    const { snapWallMove, snapWallLength, wallBetween } = await import('./visualize/planShapes');
    const a = { ...wallBetween({ x: 0, y: 0 }, { x: 10, y: 0 }) };
    const b = { ...wallBetween({ x: 10.3, y: 0.4 }, { x: 10.3, y: 8 }) }; // a little off the corner
    const moved = snapWallMove(b, [a]);
    expect(moved.x).toBeCloseTo(10); expect(moved.y).toBeCloseTo(b.y - 0.4);
    // Wall a stretched to x≈9.6 snaps to the corner of a wall at x=10.
    const c = { ...wallBetween({ x: 10, y: 0 }, { x: 10, y: 8 }) };
    const short = { ...wallBetween({ x: 0, y: 0 }, { x: 8, y: 0 }) };
    const sized = snapWallLength(short, { x: 4.8, y: 0, w: 9.6 + 0.5, h: 0.5 }, [c]);
    expect(sized.w).toBeCloseTo(10.5); expect(sized.x).toBeCloseTo(5);
  });

  it('a door dropped near a wall goes into it, turned with it, and stays within it', async () => {
    const { snapIntoWall, wallBetween } = await import('./visualize/planShapes');
    const wall = wallBetween({ x: 0, y: 0 }, { x: 0, y: 10 }); // runs down the page (90°)
    const door = { x: 0, y: 0, w: 3, h: 0.2, rot: 0 };
    expect(snapIntoWall(door, { x: 0.8, y: 4 }, [wall])).toEqual({ x: 0, y: 4, rot: 90, h: 0.5 });
    expect(snapIntoWall({ ...door, rot: 265 }, { x: 0.8, y: 4 }, [wall])!.rot).toBe(270); // keeps facing the other way
    expect(snapIntoWall(door, { x: 0.3, y: 9.5 }, [wall])!.y).toBeCloseTo(8.5); // near the end: kept inside the wall
    expect(snapIntoWall(door, { x: 0.3, y: 13 }, [wall])).toBeNull(); // past the end: not snapped
    expect(snapIntoWall(door, { x: 5, y: 4 }, [wall])).toBeNull(); // too far away
  });

  it('a camera\'s line of sight stops at a wall, but not at a door or window in it', async () => {
    const { sightReach, wallBetween } = await import('./visualize/planShapes');
    const wall = wallBetween({ x: 10, y: -10 }, { x: 10, y: 10 });
    expect(sightReach({ x: 0, y: 0 }, 0, 28, [wall])).toBeCloseTo(9.75);
    expect(sightReach({ x: 0, y: 0 }, 180, 28, [wall])).toBe(28);
    const win = { x: 10, y: 0, w: 4, h: 0.5, rot: 90 };
    expect(sightReach({ x: 0, y: 0 }, 0, 28, [wall], [win])).toBe(28);
    expect(sightReach({ x: 0, y: 0 }, 30, 28, [wall], [win])).toBeLessThan(13); // misses the window
    expect(sightReach({ x: 10, y: 0 }, 0, 28, [wall])).toBe(28); // a camera standing in the wall sees out
  });
});

describe('character colours', () => {
  it('a character is one colour everywhere; a new one gets a colour nobody has; one picked wins', async () => {
    const { actorColor, nextCharacterColor, CHARACTER_PALETTE } = await import('./visualize/openplot');
    const p = { characterColors: { MAYA: '#123456' } };
    expect(actorColor(p, { character: 'Maya' })).toBe('#123456');
    expect(actorColor({}, { character: 'THEO' })).toBe(actorColor({}, { character: 'Theo' })); // steady before one is picked
    expect(actorColor({}, { color: '#abcdef' })).toBe('#abcdef');
    expect(nextCharacterColor({ characterColors: { A: CHARACTER_PALETTE[0] } })).toBe(CHARACTER_PALETTE[1]);
  });

  it('travel with the Shot Designer when a project is shared', async () => {
    const { channelOf } = await import('./sync/channels');
    expect(channelOf('characterColors', 2)).toBe(channelOf('plans', 2));
  });
});

describe('labels at any zoom', () => {
  it('make room for bigger labels when zoomed out', async () => {
    const { placeLabels } = await import('./visualize/openplot');
    const near = placeLabels([{ id: 'a', x: 0, y: 0, r: 0.75, text: 'Maya' }], 0.75).get('a')!;
    const far = placeLabels([{ id: 'a', x: 0, y: 0, r: 0.75, text: 'Maya' }], 3).get('a')!;
    expect(far.y).toBeGreaterThan(near.y);
  });
});

describe('the scene\'s shot plans as a PDF', () => {
  it('has the set and a page per shot', async () => {
    const { shotPlansPdf } = await import('./pdf/shotPlansPdf');
    const doc = shotPlansPdf('Film', 'Scene 17. INT. BOOTH', [
      { title: 'Set: Booth', facts: [], lists: [{ head: 'Furniture', items: ['Projector'] }] },
      { title: 'Shot 17A', facts: ['WS', '35mm'], note: 'Maya threads the film.', lists: [{ head: 'Cameras', items: ['Camera A · 35mm'] }] },
    ]);
    expect(doc.getNumberOfPages()).toBe(2);
    const text = new TextDecoder().decode(doc.output('arraybuffer'));
    expect(text).toContain('Shot 17A');
    expect(text).toContain('Projector');
  });
});

describe('colour themes', () => {
  it('reach the redesigned app, which sets its own colours on its shell', async () => {
    const { paletteCss } = await import('./theme');
    const css = paletteCss('dark', { accent: '#15803d', bg: '#000000' });
    expect(css).toContain(':root[data-theme="dark"] .ui2-shell');
    expect(css).toContain('--accent:#15803d');
    expect(css).toContain('--accent-tint:');
    expect(paletteCss('dark', {})).toBe('');
  });
});

describe('light beams', () => {
  it('stop at a wall, and pass through a window in it', async () => {
    const { beamPoints, wallBetween } = await import('./visualize/planShapes');
    const wall = wallBetween({ x: 5, y: -10 }, { x: 5, y: 10 });
    const far = (pts: { x: number }[]) => Math.max(...pts.map((q) => q.x));
    expect(far(beamPoints({ x: 0, y: 0 }, 0, 60, 9, []))).toBeCloseTo(9);
    expect(far(beamPoints({ x: 0, y: 0 }, 0, 60, 9, [wall]))).toBeCloseTo(4.75);
    expect(far(beamPoints({ x: 0, y: 0 }, 0, 60, 9, [wall], [{ x: 5, y: 0, w: 2, h: 0.5, rot: 90 }]))).toBeCloseTo(9);
  });
});

describe('open and closed doors', () => {
  it('a shot can open or close a set door for itself; the set and other shots keep theirs', () => {
    const p = sample();
    const { plan, a, b } = scene17(p);
    const set = setById(p, plan.setId)!;
    const door = set.elements.find((e) => e.kind === 'door')!;
    plan.shots![a.id].doors = { [door.id]: true };
    expect(placedSetElements(set, undefined, plan.shots![a.id].doors).find((e) => e.id === door.id)!.closed).toBe(true);
    expect(placedSetElements(set, undefined, plan.shots![b.id]?.doors).find((e) => e.id === door.id)!.closed).toBeUndefined();
    expect(composedPlan(p, plan, a.id).elements.find((e) => e.id === door.id)!.closed).toBe(true);
    expect(door.closed).toBeUndefined();
    // Shut in the set, opened for one shot.
    door.closed = true;
    expect(placedSetElements(set, undefined, { [door.id]: false }).find((e) => e.id === door.id)!.closed).toBeUndefined();
    // A copy of a shot keeps its doors.
    expect(copyDiagram(plan.shots![a.id], 'new').doors).toEqual({ [door.id]: true });
  });

  it('a closed door stops light and the camera like a wall; an open one lets it through', async () => {
    const { beamPoints, lightStops, sightReach, wallBetween, doorClosedPath } = await import('./visualize/planShapes');
    const wall = { kind: 'wall' as const, ...wallBetween({ x: 5, y: -10 }, { x: 5, y: 10 }) };
    const door = { kind: 'door' as const, x: 5, y: 0, w: 3, h: 0.5, rot: 90 };
    const far = (pts: { x: number; y: number }[]) => Math.max(...pts.map((q) => q.x));
    const open = lightStops([wall, door]);
    expect(far(beamPoints({ x: 0, y: 0 }, 0, 20, 9, open.walls, open.openings))).toBeCloseTo(9);
    expect(sightReach({ x: 0, y: 0 }, 0, 9, open.walls, open.openings)).toBeCloseTo(9);
    const shut = lightStops([wall, { ...door, closed: true }]);
    expect(shut.openings).toHaveLength(0);
    expect(far(beamPoints({ x: 0, y: 0 }, 0, 20, 9, shut.walls, shut.openings))).toBeCloseTo(4.75);
    // A shut door on its own (no wall behind it) still stops the light.
    const alone = lightStops([{ ...door, closed: true }]);
    expect(sightReach({ x: 0, y: 0 }, 0, 9, alone.walls, alone.openings)).toBeCloseTo(4.75);
    expect(doorClosedPath(door)).toBe('M 3.5 0 L 6.5 0');
  });

  it('the printed plan draws a closed door without its swing', async () => {
    const { planSvg } = await import('./visualize/planImage');
    const mk = (closed?: boolean) => planSvg({ id: 'p', sceneId: 's', elements: [{ id: 'd', kind: 'door', label: 'Front', x: 0, y: 0, w: 3, h: 0.5, rot: 0, ...(closed ? { closed } : {}) }] }).svg;
    expect(mk()).toContain('stroke-dasharray="0.3 0.2"');
    expect(mk(true)).not.toContain('stroke-dasharray="0.3 0.2"');
    expect(mk(true)).toContain('stroke-width="0.14"');
  });
});

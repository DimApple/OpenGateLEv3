import { describe, expect, it } from 'vitest';
import { planGear } from './budget/gear';
import type { PlanElement, PlanSet, ScenePlan } from './model/types';
import { effectiveLight } from './visualize/fixtures';
import { formatTStop, measureLightAt } from './visualize/lightMeter';
import { copyDiagram, placedSetElements } from './visualize/openplot';
import { newElement, newPlan, newPresetElement } from './visualize/plan';
import { planSvg } from './visualize/planImage';
import { beamPoints, beamStops, lightStops, wallLengthFt } from './visualize/planShapes';
import { isInfrastructurePower, powerLoadSummary } from './visualize/power';

describe('effectiveLight photometrics & compatibility', () => {
  it('computes modifier, diffusion, eggcrate, and intensity scaling for curated fixtures', () => {
    const cob = newPresetElement('light', 'cob-600', 0, 0);
    const bare = effectiveLight(cob);
    expect(bare.symbol).toBe('cob');
    expect(bare.spread).toBe(55);
    expect(bare.range).toBe(17);
    expect(bare.wattage).toBe(600);
    expect(bare.isOmni).toBe(false);

    const domed = effectiveLight({ ...cob, modifier: 'Dome / Softbox', diffusion: 'Full' });
    expect(domed.spread).toBeGreaterThan(bare.spread);
    expect(domed.range).toBeLessThan(bare.range);
    expect(domed.softness).toBeGreaterThan(bare.softness);

    const gridded = effectiveLight({ ...cob, modifier: 'Dome / Softbox', eggcrate: true });
    expect(gridded.spread).toBeLessThan(domed.spread);
    expect(gridded.specLine).toContain('Dome');
    expect(gridded.specLine).toContain('Grid');

    const dimmed = effectiveLight({ ...cob, intensity: 40 });
    expect(dimmed.range).toBeLessThan(bare.range);
    expect(dimmed.specLine).toContain('40%');

    const lantern = effectiveLight({ ...cob, modifier: 'Lantern' });
    expect(lantern.spread).toBe(360);
    expect(lantern.isOmni).toBe(true);
  });

  it('keeps legacy LIGHT_TYPES strings working cleanly', () => {
    const plan = newPlan('s1');
    const legacy = newElement('light', 4, 4, plan);
    expect(legacy.lightType).toBe('LED panel');
    const eff = effectiveLight(legacy);
    expect(eff.symbol).toBe('panel');
    expect(eff.kelvin).toBe(5600);
    expect(eff.spread).toBeGreaterThan(60);
  });
});

describe('beamStops, beamPoints, and wallLengthFt', () => {
  it('blocks rays behind Neg Fill/Flags and Blackout windows while collecting diffusers separately', () => {
    const neg = { ...newPresetElement('grip', 'neg-fill', 4, 0), rot: 90 };
    const silk = { ...newPresetElement('grip', 'silk-frame', 2, 5), rot: 90 };
    const winBlackout: PlanElement = {
      id: 'w1',
      kind: 'window',
      x: 0,
      y: 4,
      rot: 0,
      w: 6,
      h: 0.5,
      label: 'Win',
      windowDiff: 'Blackout',
    };
    const winClear: PlanElement = {
      id: 'w2',
      kind: 'window',
      x: 0,
      y: -4,
      rot: 0,
      w: 6,
      h: 0.5,
      label: 'Clear Win',
      windowDiff: 'Clear',
    };

    const stops = beamStops([neg, silk, winBlackout, winClear]);
    expect(stops.walls.map((x) => x.id)).toContain(neg.id);
    expect(stops.walls.map((x) => x.id)).toContain('w1');
    expect(stops.openings.map((x) => x.id)).toContain('w2');
    expect(stops.diffusers.map((x) => x.id)).toContain(silk.id);

    const lightStopsRes = lightStops([winBlackout, winClear]);
    expect(lightStopsRes.walls.map((x) => x.id)).toContain('w1');
    expect(lightStopsRes.openings.map((x) => x.id)).toEqual(['w2']);

    // Beam pointing +x hits Neg Fill at x ~ 4 instead of reaching 16ft
    const rayPts = beamPoints({ x: 0, y: 0 }, 0, 30, 16, stops.walls, stops.openings, 8);
    const maxReach = Math.max(...rayPts.slice(1).map((p) => p.x));
    expect(maxReach).toBeLessThan(4.5);

    // 360 degree practical omits origin wedge vertex so polygon closes around perimeter
    const ring = beamPoints({ x: 0, y: 0 }, 0, 360, 6, [], [], 32);
    expect(ring).toHaveLength(32);
    expect(ring.every((pt) => Math.hypot(pt.x, pt.y) > 5.5)).toBe(true);
  });

  it('computes wallLengthFt from the longer side', () => {
    expect(wallLengthFt({ w: 14, h: 0.5 })).toBe(14);
    expect(wallLengthFt({ w: 0.5, h: 9 })).toBe(9);
  });
});

describe('power distribution & daisy-chain load calculation', () => {
  it('computes active/peak watts, 80% warn, >100% overload, daisy-chain rollup, and cycle safety', () => {
    const outlet = newPresetElement('power', 'wall-outlet', 0, 0); // 1800W max
    expect(isInfrastructurePower(outlet)).toBe(true);

    const gen = newPresetElement('power', 'generator-7k', -10, 0); // 6500W max
    expect(isInfrastructurePower(gen)).toBe(false);

    const lunch = { ...newPresetElement('power', 'lunchbox', -2, 4), powerSourceId: gen.id };

    const cob1200a = { ...newPresetElement('light', 'cob-1200', 4, 0), powerSourceId: outlet.id };
    const cob1200b = { ...newPresetElement('light', 'cob-1200', 6, 0), intensity: 75, powerSourceId: outlet.id };
    const cobLunch = { ...newPresetElement('light', 'cob-600', 0, 8), intensity: 50, powerSourceId: lunch.id };
    const unplugged = newPresetElement('light', 'cob-300', 10, 10);

    const summary = powerLoadSummary([outlet, gen, lunch, cob1200a, cob1200b, cobLunch, unplugged]);
    const outletLoad = summary.bySource.get(outlet.id)!;
    expect(outletLoad.watts).toBe(2100); // 1200 + 900
    expect(outletLoad.peakWatts).toBe(2400);
    expect(outletLoad.status).toBe('overload');
    expect(summary.overloadedIds).toContain(outlet.id);

    const lunchLoad = summary.bySource.get(lunch.id)!;
    expect(lunchLoad.watts).toBe(300); // 600W * 50%
    expect(lunchLoad.status).toBe('ok');

    const genLoad = summary.bySource.get(gen.id)!;
    expect(genLoad.watts).toBe(300);
    expect(genLoad.peakWatts).toBe(600);
    expect(genLoad.status).toBe('ok');

    // Warning state (>80% of 1800W = 1440W..1800W)
    const warnLight = { ...newPresetElement('light', 'cob-1200', 3, 0), intensity: 100, powerSourceId: outlet.id };
    const f650 = { ...newPresetElement('light', 'fresnel-650', 3, 2), intensity: 50, powerSourceId: outlet.id }; // 325W -> 1525W (85%)
    const warnSummary = powerLoadSummary([outlet, warnLight, f650]);
    expect(warnSummary.bySource.get(outlet.id)!.status).toBe('warn');

    // Total watts sums root sources without double counting lunchbox + gen
    expect(summary.totalWatts).toBe(2400); // 2100 (outlet) + 300 (gen root)
    expect(summary.unpoweredLights).toEqual([unplugged.id]);
    expect(summary.cables).toHaveLength(4); // 3 light cables + 1 feeder
    expect(summary.stingers25ft).toBeGreaterThanOrEqual(4);

    // Cycle safety guard
    const boxA = newPresetElement('power', 'lunchbox', 0, 0);
    const boxB = { ...newPresetElement('power', 'lunchbox', 2, 0), powerSourceId: boxA.id };
    boxA.powerSourceId = boxB.id;
    const loopLight = { ...newPresetElement('light', 'cob-600', 4, 0), powerSourceId: boxA.id };
    const loopSum = powerLoadSummary([boxA, boxB, loopLight]);
    expect(loopSum.bySource.get(boxA.id)!.watts).toBe(600);
    expect(loopSum.bySource.get(boxB.id)!.watts).toBe(600);
  });

  it('remaps Shot-local powerSourceId in copyDiagram while preserving Set wall outlets', () => {
    const gen = newPresetElement('power', 'generator-2k', -5, 0);
    const setOutletId = 'set-outlet-1';
    const l1 = { ...newPresetElement('light', 'cob-600', 2, 0), powerSourceId: gen.id };
    const l2 = { ...newPresetElement('light', 'cob-300', 4, 0), powerSourceId: setOutletId };

    const copied = copyDiagram({ elements: [gen, l1, l2] }, 'shot-2');
    const cGen = copied.elements.find((x) => x.kind === 'power')!;
    const cL1 = copied.elements.find((x) => x.fixtureId === 'cob-600')!;
    const cL2 = copied.elements.find((x) => x.fixtureId === 'cob-300')!;

    expect(cGen.id).not.toBe(gen.id);
    expect(cL1.powerSourceId).toBe(cGen.id);
    expect(cL2.powerSourceId).toBe(setOutletId);
  });
});

describe('interactive light meter photometrics', () => {
  it('applies inverse-square falloff, wall/Neg blocking, Silk 1-stop attenuation, and contrast ratio', () => {
    const key = { ...newPresetElement('light', 'cob-600', 0, 0), rot: 0 }; // faces +x
    const near = measureLightAt({ x: 5, y: 0 }, [key]);
    const far = measureLightAt({ x: 10, y: 0 }, [key]);
    expect(near.fc).toBeGreaterThan(far.fc * 3.5);
    expect(near.lux).toBeGreaterThan(near.fc * 10);
    expect(near.tStop).toBeGreaterThan(1);

    // Off-axis outside 55 deg cone
    const offCone = measureLightAt({ x: 0, y: 8 }, [key]);
    expect(offCone.fc).toBe(0);
    expect(offCone.contributions[0].status).toBe('out-of-cone');

    // Blocked by 4x4 Neg flag placed between light (0,0) and subject (8,0)
    const neg = { ...newPresetElement('grip', 'neg-fill', 4, 0), rot: 90 };
    const blocked = measureLightAt({ x: 8, y: 0 }, [key, neg]);
    expect(blocked.fc).toBe(0);
    expect(blocked.contributions[0].status).toBe('blocked');

    // Attenuated by ~50% through 4x4 Silk frame
    const raw8 = measureLightAt({ x: 8, y: 0 }, [key]);
    const silk = { ...newPresetElement('grip', 'silk-frame', 4, 0), rot: 90 };
    const diffused = measureLightAt({ x: 8, y: 0 }, [key, silk]);
    expect(diffused.contributions[0].status).toBe('diffused');
    expect(diffused.fc).toBeCloseTo(raw8.fc * 0.5, 0);

    // Fill light creates Key:Fill contrast ratio
    const fill = { ...newPresetElement('light', 'panel-1x1', 8, 5), rot: -90 }; // points up to (8,0)
    const both = measureLightAt({ x: 8, y: 0 }, [key, fill]);
    expect(both.contrastRatio).toBeDefined();
    expect(both.stopsDiff).toBeGreaterThan(0);

    // T-stop formatting checks
    expect(formatTStop(0.5)).toBe('< T1.0');
    expect(formatTStop(2.83)).toBe('T2.8');
    expect(formatTStop(4.0)).toBe('T4');
  });
});

describe('planGear & Set furniture override isolation', () => {
  it('collects portable power gear and 25ft stingers while skipping built-in wall outlets', () => {
    const outlet = newPresetElement('power', 'wall-outlet', 0, 0);
    const set: PlanSet = { id: 'set1', name: 'Room', elements: [outlet] };
    const gen = newPresetElement('power', 'generator-7k', -10, 0);
    const lunch = { ...newPresetElement('power', 'lunchbox', -2, 0), powerSourceId: gen.id };
    const cob = { ...newPresetElement('light', 'cob-600', 8, 0), powerSourceId: lunch.id };
    const prac = { ...newPresetElement('light', 'practical-bulb', 4, 0), powerSourceId: outlet.id };

    const plan: ScenePlan = {
      id: 'p1',
      sceneId: 's1',
      setId: 'set1',
      elements: [],
      shots: {
        sh1: {
          elements: [
            { id: 'c1', kind: 'camera', x: 0, y: 0, rot: -90, label: 'Camera A' },
            { id: 'l1', kind: 'light', x: 2, y: 2, rot: 90, label: 'Key', lightType: 'LED panel' },
            newPresetElement('grip', 'neg-fill', 4, 2),
            newPresetElement('grip', 'neg-fill', 6, 2),
            newPresetElement('support', 'dolly-track', 0, 4),
            gen,
            lunch,
            cob,
            prac,
          ],
        },
      },
    };
    const gear = planGear({ plans: [plan], sets: [set] });
    expect(gear.find((g) => g.key === 'cam:A')?.name).toBe('Camera A package');
    expect(gear.find((g) => g.key === 'light:LED panel')?.category).toBe('lighting');
    expect(gear.find((g) => g.key === 'grip:neg-fill')).toMatchObject({ category: 'grip', qty: 2 });
    expect(gear.find((g) => g.key === 'support:dolly-track')).toMatchObject({ category: 'support', qty: 1 });
    expect(gear.find((g) => g.key === 'power:generator-7k')).toMatchObject({ category: 'power', qty: 1 });
    expect(gear.find((g) => g.key === 'power:lunchbox')).toMatchObject({ category: 'power', qty: 1 });
    expect(gear.find((g) => g.key === 'power:wall-outlet')).toBeUndefined();
    expect(gear.find((g) => g.key === 'power:stinger-25ft')?.qty).toBeGreaterThanOrEqual(3);
  });

  it('keeps Set furniture position isolated when overridden in a Shot diagram', () => {
    const sofa = newPresetElement('prop', 'sofa', 2, 3);
    const set: PlanSet = { id: 'set1', name: 'Room', elements: [sofa] };
    const shotAMoved = { [sofa.id]: { x: 8, y: 6, rot: 45 } };
    const placedA = placedSetElements(set, shotAMoved, undefined);
    const placedB = placedSetElements(set, undefined, undefined);

    expect(placedA[0]).toMatchObject({ x: 8, y: 6, rot: 45 });
    expect(placedB[0]).toMatchObject({ x: 2, y: 3, rot: 0 });
    expect(set.elements[0]).toMatchObject({ x: 2, y: 3, rot: 0 });
  });

  it('renders power sources, cables, and meter readings in planSvg', () => {
    const gen = newPresetElement('power', 'generator-2k', -4, 0);
    const cob = { ...newPresetElement('light', 'cob-600', 0, 0), modifier: 'Dome / Softbox', eggcrate: true, powerSourceId: gen.id };
    const meter = newElement('meter', 6, 0, newPlan('s1'));
    const plan: ScenePlan = {
      id: 'p2',
      sceneId: 's1',
      elements: [
        cob,
        gen,
        meter,
        { ...newPresetElement('grip', 'neg-fill', 4, 4), rot: 90 },
        newPresetElement('support', 'dolly', 0, 5),
        { id: 'wb', kind: 'window', x: 0, y: -4, rot: 0, w: 4, h: 0.5, label: 'Blackout', windowDiff: 'Blackout' },
      ],
    };
    const { svg } = planSvg(plan);
    expect(svg).toContain('4x4 Neg');
    expect(svg).toContain('Dolly');
    expect(svg).toContain('2.2kW Gen');
    expect(svg).toContain('fc');
    expect(svg).toContain('#1f2937');
  });
});

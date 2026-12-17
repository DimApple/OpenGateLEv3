import { describe, expect, it } from 'vitest';
import { planGear } from './budget/gear';
import type { PlanElement, ScenePlan } from './model/types';
import { effectiveLight } from './visualize/fixtures';
import { newElement, newPlan, newPresetElement } from './visualize/plan';
import { planSvg } from './visualize/planImage';
import { beamPoints, beamStops, lightStops, wallLengthFt } from './visualize/planShapes';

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

describe('planGear & planSvg OpenPlot studio elements', () => {
  it('collects grip and support items while keeping camera & lighting keys intact', () => {
    const plan: ScenePlan = {
      id: 'p1',
      sceneId: 's1',
      elements: [],
      shots: {
        sh1: {
          elements: [
            { id: 'c1', kind: 'camera', x: 0, y: 0, rot: -90, label: 'Camera A' },
            { id: 'l1', kind: 'light', x: 2, y: 2, rot: 90, label: 'Key', lightType: 'LED panel' },
            newPresetElement('grip', 'neg-fill', 4, 2),
            newPresetElement('grip', 'neg-fill', 6, 2),
            newPresetElement('support', 'dolly-track', 0, 4),
          ],
        },
      },
    };
    const gear = planGear({ plans: [plan] });
    expect(gear.find((g) => g.key === 'cam:A')?.name).toBe('Camera A package');
    expect(gear.find((g) => g.key === 'light:LED panel')?.category).toBe('lighting');
    expect(gear.find((g) => g.key === 'grip:neg-fill')).toMatchObject({ category: 'grip', qty: 2 });
    expect(gear.find((g) => g.key === 'support:dolly-track')).toMatchObject({ category: 'support', qty: 1 });
  });

  it('renders fixtures, grip flags, support rigs, and blackout windows in planSvg', () => {
    const plan: ScenePlan = {
      id: 'p2',
      sceneId: 's1',
      elements: [
        { ...newPresetElement('light', 'cob-600', 0, 0), modifier: 'Dome / Softbox', eggcrate: true },
        { ...newPresetElement('grip', 'neg-fill', 4, 0), rot: 90 },
        newPresetElement('support', 'dolly', 0, 5),
        { id: 'wb', kind: 'window', x: 0, y: -4, rot: 0, w: 4, h: 0.5, label: 'Blackout', windowDiff: 'Blackout' },
      ],
    };
    const { svg } = planSvg(plan);
    expect(svg).toContain('4x4 Neg');
    expect(svg).toContain('Dolly');
    expect(svg).toContain('#1f2937');
  });
});

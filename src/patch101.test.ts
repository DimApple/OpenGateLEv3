import { describe, expect, it } from 'vitest';
import { produce } from 'immer';
import { exportFrame } from './visualize/designerExport';
import { shootingMinutes, setShootingMinutes } from './schedule/duration';
import { newProject } from './model/defaults';
import { derive, sceneMinutes } from './script/derive';
import { applyImportedScript } from './io/applyImport';
import { parseFountain } from './io/fountain';
import { SAMPLE_FOUNTAIN } from './model/sample';
import { cascade, dayTotals } from './schedule/engine';
import type { ShootDay } from './model/types';

describe('1.0.1 fixes', () => {
  it('pads the artwork and limits resolution while preserving proportions', () => {
    const frame = exportFrame({ x: -50, y: 150, width: 200, height: 100 });
    expect(frame.x).toBe(-58); expect(frame.y).toBe(142);
    expect(frame.pixelsWide).toBe(4096);
    expect(frame.pixelsWide / frame.pixelsHigh).toBeCloseTo(frame.width / frame.height, 2);
    expect(exportFrame({ x: 0, y: 0, width: 0, height: 0 }).pixelsWide).toBeGreaterThan(0);
    expect(() => exportFrame({ x: NaN, y: 0, width: 1, height: 1 })).toThrow();
  });
  it('validates hours and minutes', () => {
    expect(shootingMinutes('2', '30')).toBe(150);
    for (const [h, m] of [['0','0'], ['-1','30'], ['1','60'], ['','3'], ['1.5','0'], ['1','']]) expect(shootingMinutes(h, m)).toBeNull();
  });
  it('updates the schedule cascade and totals, then resets to the original estimate', () => {
    const p = produce(newProject('x'), (dr) => { applyImportedScript(dr, parseFountain(SAMPLE_FOUNTAIN)); });
    const d = derive(p.scriptDoc);
    const [a,b] = d.scenes;
    const day: ShootDay = { id: 'day', date: '2026-11-27', times: { generalCall: '07:00' }, items: [{kind:'scene',sceneId:a.id},{kind:'scene',sceneId:b.id}] };
    const original = sceneMinutes(p, a);
    const custom = produce(p, (dr) => { setShootingMinutes(dr, a.id, 150); });
    expect(cascade(custom, d, day)[1].start).toBe(420 + 150);
    expect(dayTotals(custom, d, day).minutes).toBe(150 + sceneMinutes(p,b));
    const reset = produce(custom, (dr) => { setShootingMinutes(dr, a.id, undefined); });
    expect(sceneMinutes(reset,a)).toBe(original);
    expect(p.sceneMeta[a.id]?.estimatedMinutes).toBeUndefined();
  });
});

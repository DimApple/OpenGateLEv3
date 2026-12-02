import { describe, expect, it } from 'vitest';
import { buildSampleProduction } from './model/sampleProduction';
import { derive, sceneEighths } from './script/derive';
import { emptyDailyReport, plannedSetups, reportProgress } from './schedule/dailyReport';
import { shootDays } from './schedule/dood';
import type { DailyReport, Project } from './model/types';

// The daily production report's worked-out numbers (progress grid, percentage shot, media).

const setup = () => {
  const p = structuredClone(buildSampleProduction()) as Project;
  const d = derive(p.scriptDoc, p.sceneNumbersLocked);
  const days = shootDays(p).map((x) => x.day);
  const [a, b] = d.scenes;
  const report = (r: Partial<DailyReport>): DailyReport => ({ ...emptyDailyReport(), ...r });
  return { p, d, days, a, b, report, total: d.scenes.reduce((n, s) => n + sceneEighths(p, s), 0) };
};

describe('daily report progress', () => {
  it('with no reports, everything is still to shoot', () => {
    const { p, d, days, total } = setup();
    const r = reportProgress(p, d, days[0].id);
    expect(r.dayNumber).toBe(1);
    expect(r.dayCount).toBe(days.length);
    expect(r.scenes).toEqual({ inScript: d.scenes.length, previous: 0, today: 0, toDate: 0, remaining: d.scenes.length });
    expect(r.eighths.remaining).toBe(total);
    expect(r.minutes.inScript).toBeCloseTo(total / 8, 1); // one page ≈ one minute of screen time
    expect(r.percentPages).toEqual({ today: 0, toDate: 0 });
  });

  it('a partial scene finished the next day: pages split across days, scene counted once, when complete', () => {
    const { p, d, days, a, b, report, total } = setup();
    const aE = sceneEighths(p, a), bE = sceneEighths(p, b);
    p.dailyReports = {
      [days[0].id]: report({ scenes: [{ sceneId: a.id, status: 'complete' }, { sceneId: b.id, status: 'partial', eighths: 3 }], setups: 5, media: { cards: 2, gigabytes: 256, backedUp: true } }),
      [days[1].id]: report({ scenes: [{ sceneId: b.id, status: 'complete' }], setups: 4, media: { cards: 1, gigabytes: 128, recordedMinutes: 40 } }),
    };
    const day1 = reportProgress(p, d, days[0].id);
    expect(day1.scenes.today).toBe(1); // the partial one isn't a finished scene yet
    expect(day1.eighths.today).toBe(aE + 3);

    const day2 = reportProgress(p, d, days[1].id);
    expect(day2.dayNumber).toBe(2);
    expect(day2.scenes).toMatchObject({ previous: 1, today: 1, toDate: 2, remaining: d.scenes.length - 2 });
    expect(day2.eighths).toMatchObject({ previous: aE + 3, today: bE - 3, toDate: aE + bE, remaining: total - aE - bE });
    expect(day2.setups).toMatchObject({ previous: 5, today: 4, toDate: 9 });
    expect(day2.percentPages.toDate).toBeCloseTo(((aE + bE) / total) * 100, 0);
    expect(day2.media.today).toEqual({ cards: 1, gigabytes: 128, recordedMinutes: 40 });
    expect(day2.media.toDate).toEqual({ cards: 3, gigabytes: 384, recordedMinutes: 40 });
    expect(day2.daysNotBackedUp).toBe(1); // day 2's cards aren't marked as backed up
  });

  it('later days do not count towards an earlier report', () => {
    const { p, d, days, a, report } = setup();
    p.dailyReports = { [days[1].id]: report({ scenes: [{ sceneId: a.id, status: 'complete' }], setups: 3 }) };
    const day1 = reportProgress(p, d, days[0].id);
    expect(day1.scenes.toDate).toBe(0);
    expect(day1.setups.toDate).toBe(0);
  });

  it('an entry for a scene deleted from the script is left out and counted as missing', () => {
    const { p, d, days, report } = setup();
    p.dailyReports = { [days[0].id]: report({ scenes: [{ sceneId: 'gone', status: 'complete', eighths: 8 }] }) };
    const r = reportProgress(p, d, days[0].id);
    expect(r.eighths.today).toBe(0);
    expect(r.missingScenes).toBe(1);
  });

  it('planned setups: shots sharing a setup label are one setup; unlabelled shots are one each', () => {
    const { p, d, a } = setup();
    const before = plannedSetups(p, d);
    const base = { ...p.shots[0], sceneId: a.id, setup: '' };
    p.shots.push({ ...base, id: 'x1', setup: 'Z wide' }, { ...base, id: 'x2', setup: 'z WIDE ' }, { ...base, id: 'x3', setup: '' });
    expect(plannedSetups(p, d)).toBe(before + 2);
  });
});

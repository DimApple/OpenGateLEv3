import { describe, expect, it } from 'vitest';
import { buildSampleProduction, sampleShootDays } from './model/sampleProduction';
import { derive } from './script/derive';
import { sceneRefIndex } from './model/sceneRefs';
import { mediaIds } from './io/files';
import { channelOf, describeEntry } from './sync/channels';
import {
  dayTakeSummary,
  editorMarkersCsv,
  formatDurationSec,
  incrementRollCode,
  nextSlateForScene,
  nextTakeNumber,
  parseDurationText,
  scriptSupervisorName,
  seedNextTake,
  takeLogCsv,
} from './schedule/scripty';
import { dailyProgressPdf, facingPagePdf, scriptyLogPdf } from './pdf/scriptyPdf';
import { emptyDailyReport } from './schedule/dailyReport';

describe('take logger helpers', () => {
  it('increments roll/clip/file codes preserving zero-padding', () => {
    expect(incrementRollCode('C004')).toBe('C005');
    expect(incrementRollCode('T009')).toBe('T010');
    expect(incrementRollCode('A001')).toBe('A002');
    expect(incrementRollCode('', 'S')).toBe('S001');
  });

  it('formats and parses take durations cleanly', () => {
    expect(formatDurationSec(65)).toBe('1:05');
    expect(formatDurationSec(9)).toBe('0:09');
    expect(formatDurationSec(3661)).toBe('1:01:01');
    expect(formatDurationSec(undefined)).toBe('');
    expect(parseDurationText('1:05')).toBe(65);
    expect(parseDurationText('42')).toBe(42);
    expect(parseDurationText('1:01:01')).toBe(3661);
    expect(parseDurationText('abc')).toBeUndefined();
  });

  it('generates US slating sequence skipping I and O', () => {
    expect(nextSlateForScene('17', [])).toBe('17');
    expect(nextSlateForScene('17', ['17'])).toBe('17A');
    expect(nextSlateForScene('17', ['17', '17A', '17B', '17C', '17D', '17E', '17F', '17G', '17H'])).toBe('17J');
    expect(nextSlateForScene('17', ['17', '17A', '17B', '17C', '17D', '17E', '17F', '17G', '17H', '17J', '17K', '17L', '17M', '17N'])).toBe('17P');
  });

  it('seeds next take with carried rolls, incremented clips, MOS sound skip, and shot lens pre-fill', () => {
    const p = buildSampleProduction();
    const takes = p.takes!;
    const sc17 = derive(p.scriptDoc, p.sceneNumbersLocked).scenes.find((s) => s.number === '17')!;
    const shot = p.shots.find((s) => s.sceneId === sc17.id)!;
    const day2Id = sampleShootDays(p)[1].id;

    expect(nextTakeNumber(takes, '17A')).toBe(4);
    expect(nextTakeNumber(takes, '17C')).toBe(1);

    const seeded = seedNextTake(takes, { dayId: day2Id, sceneId: sc17.id, shot, slate: '17A' });
    expect(seeded.takeNumber).toBe(4);
    expect(seeded.camRoll).toBe('A001');
    expect(seeded.camClip).toBe('C006');
    expect(seeded.soundRoll).toBe('S001');
    expect(seeded.soundFile).toBe('T006');
    expect(seeded.lens).toBe(takes[2].lens);

    // If previous take was MOS, sound file does NOT increment.
    const withMos = [...takes, { ...takes[takes.length - 1], id: 'mos1', mos: true, camClip: 'C006', soundFile: '' }];
    const afterMos = seedNextTake(withMos, { dayId: day2Id, sceneId: sc17.id, shot, slate: '17B' });
    expect(afterMos.camClip).toBe('C007');
    expect(afterMos.soundFile).toBe('T001');
  });

  it('computes accurate day summary metrics and supervisor credit', () => {
    const p = buildSampleProduction();
    const day2Id = sampleShootDays(p)[1].id;
    const sum = dayTakeSummary(p.takes!, day2Id);
    expect(sum.totalTakes).toBe(5);
    expect(sum.circledTakes).toBe(2);
    expect(sum.ngTakes).toBe(1);
    expect(sum.uniqueSetups).toBe(2);
    expect(sum.camRolls).toEqual(['A001']);
    expect(sum.soundRolls).toEqual(['S001']);
    expect(sum.totalDurationSec).toBe(11 + 64 + 61 + 39 + 47);
    expect(sum.circledDurationSec).toBe(61 + 47);
    expect(scriptSupervisorName(p)).toBe('Sam Rivera');
  });

  it('exports RFC-4180 CSV take log and NLE editor markers CSV', () => {
    const p = buildSampleProduction();
    const d = derive(p.scriptDoc, p.sceneNumbersLocked);
    const full = takeLogCsv(p, d);
    expect(full.startsWith('\uFEFF')).toBe(true);
    expect(full).toContain('17A');
    expect(full).toContain('17B');
    const circled = takeLogCsv(p, d, { circledOnly: true });
    expect(circled.trim().split('\r\n')).toHaveLength(3); // header + 2 circled takes

    const markers = editorMarkersCsv(p, d, { circledOnly: true });
    expect(markers).toContain('A001_C003');
    expect(markers).toContain('S001_T003');
    expect(markers).toContain('Yellow');
  });
});

describe('Scripty PDFs and OpenGate integration', () => {
  it('builds valid PDF bytes for Editor Log, DPR, and Facing Page', () => {
    const p = structuredClone(buildSampleProduction());
    const d = derive(p.scriptDoc, p.sceneNumbersLocked);
    const day2 = sampleShootDays(p)[1];
    const sc17 = d.scenes.find((s) => s.number === '17')!;
    p.dailyReports = {
      [day2.id]: {
        ...emptyDailyReport(),
        times: { crewCall: '16:00', shootingCall: '17:00', firstShot: '17:18', cameraWrap: '05:45' },
        scenes: [{ sceneId: sc17.id, status: 'complete' }],
        setups: 2,
        media: { cards: 1, gigabytes: 182, recordedMinutes: 3.7, backedUp: true },
        notes: 'Clean night shoot.',
      },
    };

    const logFull = scriptyLogPdf(p, d, { dayId: day2.id, includeContinuity: true }).output();
    expect(logFull.startsWith('%PDF-')).toBe(true);
    expect(logFull.length).toBeGreaterThan(2000);

    const logCircled = scriptyLogPdf(p, d, { dayId: day2.id, circledOnly: true }).output();
    expect(logCircled.startsWith('%PDF-')).toBe(true);

    const dpr = dailyProgressPdf(p, d, day2.id).output();
    expect(dpr.startsWith('%PDF-')).toBe(true);
    expect(dpr.length).toBeGreaterThan(2000);

    const fp = facingPagePdf(p, d, sc17.id).output();
    expect(fp.startsWith('%PDF-')).toBe(true);
    expect(fp.length).toBeGreaterThan(1500);

    // Simple-mode takes (no rolls/optics/duration) export cleanly with Sync/MOS and Bad labels.
    p.takes = [
      {
        id: 'simple-1',
        dayId: day2.id,
        sceneId: sc17.id,
        slate: '17A',
        takeNumber: 1,
        recordedAt: '2026-12-22T12:00:00.000Z',
        status: 'ng',
        circled: false,
        mos: true,
        camRoll: '',
        camClip: '',
        soundRoll: 'MOS',
        soundFile: '',
        notes: 'Camera bumped on pan',
      },
    ];
    const simpleCsv = takeLogCsv(p, d, { dayId: day2.id });
    expect(simpleCsv).toContain('MOS');
    expect(simpleCsv).toContain('Bad');
    const simplePdf = scriptyLogPdf(p, d, { dayId: day2.id }).output();
    expect(simplePdf.startsWith('%PDF-')).toBe(true);
    expect(simplePdf.length).toBeGreaterThan(1500);
  });

  it('registers scene refs, media IDs, and sync channels (v1 and v2)', () => {
    const p = structuredClone(buildSampleProduction());
    const sc17 = derive(p.scriptDoc, p.sceneNumbersLocked).scenes.find((s) => s.number === '17')!;
    const refs = sceneRefIndex(p).get(sc17.id)!;
    expect(refs.takes).toBe(5);
    expect(refs.continuityNotes).toBe(1);

    p.takes![0].photoId = 'take-photo-1';
    p.sceneContinuity![sc17.id].photoIds = ['cont-photo-1'];
    const ids = mediaIds(p);
    expect(ids).toContain('take-photo-1');
    expect(ids).toContain('cont-photo-1');

    for (const k of ['takes', 'sceneContinuity', 'dailyReports', 'scriptSupervisor']) {
      expect(channelOf(k, 1)).toBe('shoot');
      expect(channelOf(k, 2)).toBe('callsheets');
    }
    expect(describeEntry('takes/t1', { shotNumber: '17A' })).toContain('Logged takes');
    expect(describeEntry('sceneContinuity/s1', {})).toContain('Scene continuity notes');
    expect(describeEntry('dailyReports/d1', {})).toContain('Daily production reports');
  });
});

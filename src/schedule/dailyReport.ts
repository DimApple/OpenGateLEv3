import type { DailyReport, Id, Project } from '../model/types';
import { sceneEighths, type Derived } from '../script/derive';
import { shootDays } from './dood';

// The numbers on a daily production report that the app works out itself: the progress grid
// (in script · previous · today · to date · remaining) for scenes, pages, screen minutes and setups,
// the percentage shot, and what was recorded. People only type what happened on the day (DailyReport).
//
// Screen minutes use the industry rule of thumb, one page ≈ one minute of screen time (8 eighths = 1 min).
// That is not the scene's *shooting* estimate (SceneMeta.estimatedMinutes, minutes per eighth), which
// is how long it takes to shoot, not how long it plays.

export function emptyDailyReport(): DailyReport {
  return { times: {}, scenes: [], media: {}, extras: [], notes: '' };
}

export interface ProgressRow { inScript: number; previous: number; today: number; toDate: number; remaining: number }

export interface MediaTotals { cards: number; gigabytes: number; recordedMinutes: number }

export interface ReportProgress {
  /** "Day 4 of 12" (shoot days only); 0 when the day isn't a shoot day. */
  dayNumber: number;
  dayCount: number;
  scenes: ProgressRow;
  /** Pages, in eighths. */
  eighths: ProgressRow;
  /** Screen time, minutes (pages ÷ 1). */
  minutes: ProgressRow;
  setups: ProgressRow;
  /** Pages shot as a share of the script, 0–100+ (can pass 100 if more is reported than the script has). */
  percentPages: { today: number; toDate: number };
  media: { today: MediaTotals; toDate: MediaTotals };
  /** Days up to and including this one whose media isn't marked as backed up. */
  daysNotBackedUp: number;
  /** Report entries for scenes no longer in the script (left out of the numbers). */
  missingScenes: number;
}

/**
 * Planned camera setups: within each scene, shots that share a setup label are one setup; a shot with
 * no setup label is its own setup.
 */
export function plannedSetups(p: Project, d: Derived): number {
  let n = 0;
  for (const s of d.scenes) {
    const shots = p.shots.filter((x) => x.sceneId === s.id);
    const labels = new Set<string>();
    for (const sh of shots) {
      const label = sh.setup?.trim().toLowerCase();
      if (label) labels.add(label); else n++;
    }
    n += labels.size;
  }
  return n;
}

const row = (inScript: number, previous: number, today: number): ProgressRow =>
  ({ inScript, previous, today, toDate: previous + today, remaining: Math.max(0, inScript - previous - today) });
const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);
const addMedia = (t: MediaTotals, r: DailyReport | undefined) => {
  t.cards += r?.media?.cards ?? 0;
  t.gigabytes += r?.media?.gigabytes ?? 0;
  t.recordedMinutes += r?.media?.recordedMinutes ?? 0;
};
const hasMedia = (r: DailyReport | undefined) => !!(r?.media && (r.media.cards || r.media.gigabytes || r.media.recordedMinutes));

/** The worked-out numbers for the report of `dayId` (a ShootDay id). */
export function reportProgress(p: Project, d: Derived, dayId: Id): ReportProgress {
  const reports = p.dailyReports ?? {};
  const target = p.schedule.days.find((x) => x.id === dayId);
  const numbered = shootDays(p);
  const totalEighths = d.scenes.reduce((n, s) => n + sceneEighths(p, s), 0);

  // Walk the days in date order up to the target, tracking how much of each scene has been shot.
  const days = [...p.schedule.days].filter((x) => target && x.date <= target.date).sort((a, b) => a.date.localeCompare(b.date));
  const shotSoFar = new Map<Id, number>();
  const completed = new Set<Id>();
  const prev = { scenes: 0, eighths: 0, setups: 0 }, today = { scenes: 0, eighths: 0, setups: 0 };
  const mediaPrev: MediaTotals = { cards: 0, gigabytes: 0, recordedMinutes: 0 };
  const mediaToday: MediaTotals = { cards: 0, gigabytes: 0, recordedMinutes: 0 };
  let missing = 0, notBackedUp = 0;
  for (const day of days) {
    const r = reports[day.id];
    if (!r) continue;
    const bucket = day.id === dayId ? today : prev;
    for (const e of r.scenes ?? []) {
      const s = d.sceneById.get(e.sceneId);
      if (!s) { if (day.id === dayId) missing++; continue; }
      const total = sceneEighths(p, s), done = shotSoFar.get(s.id) ?? 0;
      const eighths = Math.max(0, e.eighths ?? (e.status === 'complete' ? total - done : 0));
      shotSoFar.set(s.id, done + eighths);
      bucket.eighths += eighths;
      if (e.status === 'complete' && !completed.has(s.id)) { completed.add(s.id); bucket.scenes++; }
    }
    bucket.setups += r.setups ?? 0;
    addMedia(day.id === dayId ? mediaToday : mediaPrev, r);
    if (hasMedia(r) && !r.media.backedUp) notBackedUp++;
  }

  const eighths = row(totalEighths, prev.eighths, today.eighths);
  const minutes = (x: number) => Math.round((x / 8) * 10) / 10;
  return {
    dayNumber: numbered.find((x) => x.day.id === dayId)?.number ?? 0,
    dayCount: numbered.length,
    scenes: row(d.scenes.length, prev.scenes, today.scenes),
    eighths,
    minutes: { inScript: minutes(eighths.inScript), previous: minutes(eighths.previous), today: minutes(eighths.today), toDate: minutes(eighths.toDate), remaining: minutes(eighths.remaining) },
    setups: row(plannedSetups(p, d), prev.setups, today.setups),
    percentPages: { today: pct(eighths.today, totalEighths), toDate: pct(eighths.toDate, totalEighths) },
    media: { today: mediaToday, toDate: { cards: mediaPrev.cards + mediaToday.cards, gigabytes: mediaPrev.gigabytes + mediaToday.gigabytes, recordedMinutes: mediaPrev.recordedMinutes + mediaToday.recordedMinutes } },
    daysNotBackedUp: notBackedUp,
    missingScenes: missing,
  };
}

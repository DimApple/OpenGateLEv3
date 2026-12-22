import type { Id, Project, ScreenDirection, Shot, TakeEntry, TakeStatus } from '../model/types';
import type { Derived } from '../script/derive';
import { shootDays } from './dood';

export interface TakeStatusOption {
  value: TakeStatus;
  label: string;
  short: string;
  color: string;
}

export const TAKE_STATUS_OPTIONS: TakeStatusOption[] = [
  { value: 'circle', label: 'Circle / Best', short: 'CIRCLE', color: '#d97706' },
  { value: 'good', label: 'Good', short: 'GOOD', color: '#16a34a' },
  { value: 'ng', label: 'Bad', short: 'BAD', color: '#dc2626' },
  { value: 'hold', label: 'Hold', short: 'HOLD', color: '#2563eb' },
  { value: 'fs', label: 'False Start', short: 'FS', color: '#ea580c' },
  { value: 'inc', label: 'Incomplete', short: 'INC', color: '#ca8a04' },
  { value: 'tech', label: 'Tech Issue', short: 'TECH', color: '#64748b' },
];

export const TAKE_STATUS_MAP: Record<TakeStatus, TakeStatusOption> = Object.fromEntries(
  TAKE_STATUS_OPTIONS.map((o) => [o.value, o]),
) as Record<TakeStatus, TakeStatusOption>;

export const QUICK_NOTE_CHIPS: string[] = [
  'Great perf',
  'Best end',
  'Line flub',
  'Stumble',
  'Boom in frame',
  'Soft focus',
  'Plane / Sound',
  'Action match',
  'Camera bump',
  'Alt line',
  'Eye match',
  'Check gate',
];

export const SCREEN_DIRECTIONS: ScreenDirection[] = ['', 'L→R', 'R→L', 'Center', 'Neutral'];

/** Increments the trailing numeric digits while preserving zero-padding ("C004" → "C005", "" → "C001"). */
export function incrementRollCode(code: string, fallbackPrefix = 'C'): string {
  const trimmed = code.trim();
  if (!trimmed) return `${fallbackPrefix}001`;
  const m = trimmed.match(/^(.*?)(\d+)$/);
  if (!m) return `${trimmed}001`;
  const next = String(Number(m[2]) + 1).padStart(m[2].length, '0');
  return `${m[1]}${next}`;
}

/** Formats seconds into "M:SS" (or "H:MM:SS" for >= 1 hour). Returns "" when undefined/invalid. */
export function formatDurationSec(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec) || sec < 0) return '';
  const total = Math.round(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Parses "MM:SS", "HH:MM:SS", or bare seconds ("42") into seconds. */
export function parseDurationText(raw: string): number | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  if (/^\d+(?:\.\d+)?$/.test(t)) return Math.max(0, Math.round(Number(t)));
  const parts = t.split(':').map((x) => x.trim());
  if (parts.some((x) => !/^\d+$/.test(x))) return undefined;
  if (parts.length === 2) return Number(parts[0]) * 60 + Number(parts[1]);
  if (parts.length === 3) return Number(parts[0]) * 3600 + Number(parts[1]) * 60 + Number(parts[2]);
  return undefined;
}

const SLATE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // skips I and O per US slating convention

/** Next available slate for a scene following US slating (17 → 17A → 17B … skipping I and O). */
export function nextSlateForScene(sceneNumber: string, existingSlates: string[]): string {
  const base = (sceneNumber || '').trim().toUpperCase() || '1';
  const used = new Set(existingSlates.map((s) => s.trim().toUpperCase()).filter(Boolean));
  if (!used.has(base)) return base;
  for (const ch of SLATE_LETTERS) {
    const candidate = `${base}${ch}`;
    if (!used.has(candidate)) return candidate;
  }
  for (let i = 1; i < 100; i++) {
    const candidate = `${base}Z${i}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}X`;
}

export function nextTakeNumber(takes: TakeEntry[], slate: string): number {
  const target = slate.trim().toUpperCase();
  if (!target) return 1;
  let max = 0;
  for (const t of takes) {
    if (t.slate.trim().toUpperCase() === target && t.takeNumber > max) max = t.takeNumber;
  }
  return max + 1;
}

export interface SeededTakeDraft {
  slate: string;
  takeNumber: number;
  camRoll: string;
  camClip: string;
  bCamRoll: string;
  bCamClip: string;
  soundRoll: string;
  soundFile: string;
  lens: string;
  tStop: string;
  fps: string;
  filter: string;
  shotType: string;
  move: string;
  screenDirection: ScreenDirection;
  mos: boolean;
}

/**
 * Seeds the live slate console for the next take:
 * - carries forward camera/sound roll, FPS, T-stop, filter from the most recent take;
 * - auto-increments clip and sound file (skipping sound file bump if previous take was MOS);
 * - pre-fills lens/shot size/move from the linked Shot or the previous take on the same slate.
 */
export function seedNextTake(
  takes: TakeEntry[],
  opts: { dayId?: Id | null; sceneId: Id | null; shot?: Shot | null; slate: string; mos?: boolean },
): SeededTakeDraft {
  const sameDay = opts.dayId ? takes.filter((t) => t.dayId === opts.dayId) : takes;
  const latest = sameDay.length ? sameDay[sameDay.length - 1] : (takes.length ? takes[takes.length - 1] : undefined);
  const slateUpper = opts.slate.trim().toUpperCase();
  const prevOnSlate = [...takes].reverse().find((t) => t.slate.trim().toUpperCase() === slateUpper);

  const camRoll = latest?.camRoll || 'A001';
  const camClip = latest?.camClip ? incrementRollCode(latest.camClip, 'C') : 'C001';
  const bCamRoll = latest?.bCamRoll || '';
  const bCamClip = latest?.bCamRoll ? (latest.bCamClip ? incrementRollCode(latest.bCamClip, 'B') : 'B001') : '';
  const soundRoll = latest?.soundRoll || 'S001';
  const soundFile = latest?.soundFile
    ? (latest.mos ? latest.soundFile : incrementRollCode(latest.soundFile, 'T'))
    : 'T001';

  return {
    slate: opts.slate,
    takeNumber: nextTakeNumber(takes, opts.slate),
    camRoll,
    camClip,
    bCamRoll,
    bCamClip,
    soundRoll,
    soundFile,
    lens: prevOnSlate?.lens || opts.shot?.lens || latest?.lens || '',
    tStop: prevOnSlate?.tStop || latest?.tStop || '',
    fps: prevOnSlate?.fps || latest?.fps || '24',
    filter: prevOnSlate?.filter || latest?.filter || '',
    shotType: prevOnSlate?.shotType || opts.shot?.shotType || '',
    move: prevOnSlate?.move || opts.shot?.move || '',
    screenDirection: prevOnSlate?.screenDirection || '',
    mos: !!opts.mos,
  };
}

export interface SlateGroupSummary {
  slate: string;
  sceneId: Id | null;
  shotId?: Id | null;
  total: number;
  circled: number;
  latestTake: TakeEntry;
}

export interface DayTakeSummary {
  totalTakes: number;
  circledTakes: number;
  ngTakes: number;
  uniqueSetups: number;
  camRolls: string[];
  bCamRolls: string[];
  soundRolls: string[];
  totalDurationSec: number;
  circledDurationSec: number;
  slates: SlateGroupSummary[];
}

export function filterTakes(
  takes: TakeEntry[],
  opts: { dayId?: Id | null; circledOnly?: boolean } = {},
): TakeEntry[] {
  return takes.filter((t) => {
    if (opts.dayId && t.dayId !== opts.dayId) return false;
    if (opts.circledOnly && !t.circled) return false;
    return true;
  });
}

export function dayTakeSummary(takes: TakeEntry[], dayId?: Id | null): DayTakeSummary {
  const list = filterTakes(takes, { dayId });
  const camSet = new Set<string>();
  const bCamSet = new Set<string>();
  const soundSet = new Set<string>();
  const slateMap = new Map<string, SlateGroupSummary>();
  let circledTakes = 0;
  let ngTakes = 0;
  let totalDurationSec = 0;
  let circledDurationSec = 0;

  for (const t of list) {
    if (t.camRoll.trim()) camSet.add(t.camRoll.trim());
    if (t.bCamRoll?.trim()) bCamSet.add(t.bCamRoll.trim());
    if (!t.mos && t.soundRoll.trim()) soundSet.add(t.soundRoll.trim());
    if (t.circled) {
      circledTakes++;
      circledDurationSec += t.durationSec ?? 0;
    }
    if (t.status === 'ng') ngTakes++;
    totalDurationSec += t.durationSec ?? 0;

    const key = t.slate.trim().toUpperCase() || '(UNSLATED)';
    const existing = slateMap.get(key);
    if (!existing) {
      slateMap.set(key, {
        slate: t.slate || '(Unslated)',
        sceneId: t.sceneId,
        shotId: t.shotId,
        total: 1,
        circled: t.circled ? 1 : 0,
        latestTake: t,
      });
    } else {
      existing.total++;
      if (t.circled) existing.circled++;
      existing.latestTake = t;
    }
  }

  return {
    totalTakes: list.length,
    circledTakes,
    ngTakes,
    uniqueSetups: slateMap.size,
    camRolls: [...camSet],
    bCamRolls: [...bCamSet],
    soundRolls: [...soundSet],
    totalDurationSec,
    circledDurationSec,
    slates: [...slateMap.values()],
  };
}

export function scriptSupervisorName(p: Project): string {
  if (p.scriptSupervisor?.trim()) return p.scriptSupervisor.trim();
  const match = (p.crew ?? []).find((c) => /script\s*sup|continuity/i.test(c.role));
  return match?.name?.trim() || '';
}

export function takeFlagsText(t: TakeEntry): string {
  const f: string[] = [];
  if (t.mos) f.push('MOS');
  if (t.wild) f.push('WILD');
  if (t.pickup) f.push('PU');
  if (t.series) f.push('SER');
  return f.join(' · ');
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function dayLookup(p: Project): Map<Id, { number: number; date: string }> {
  const map = new Map<Id, { number: number; date: string }>();
  for (const x of shootDays(p)) map.set(x.day.id, { number: x.number, date: x.day.date });
  return map;
}

export function takeLogCsv(
  p: Project,
  d: Derived,
  opts: { dayId?: Id | null; circledOnly?: boolean } = {},
): string {
  const takes = filterTakes(p.takes ?? [], opts);
  const days = dayLookup(p);
  const header = [
    'Shoot Day', 'Date', 'Scene', 'Heading', 'Shot', 'Take', 'Audio', 'Rating', 'Circled', 'Notes',
    'Flags', 'Cam Roll', 'Cam Clip', 'B-Cam Roll', 'B-Cam Clip', 'Sound Roll', 'Sound File',
    'Duration', 'Lens', 'T-Stop', 'FPS', 'Filter', 'Shot Size', 'Screen Dir',
  ];
  const rows = takes.map((t) => {
    const day = t.dayId ? days.get(t.dayId) : undefined;
    const sc = t.sceneId ? d.sceneById.get(t.sceneId) : undefined;
    return [
      day ? `Day ${day.number}` : '',
      day?.date ?? '',
      sc?.number ?? '',
      sc?.heading ?? '',
      t.slate,
      t.takeNumber,
      t.mos ? 'MOS' : 'Sync',
      TAKE_STATUS_MAP[t.status]?.label ?? t.status,
      t.circled ? 'YES' : 'NO',
      t.notes,
      takeFlagsText(t),
      t.camRoll,
      t.camClip,
      t.bCamRoll ?? '',
      t.bCamClip ?? '',
      t.mos ? 'MOS' : t.soundRoll,
      t.mos ? '' : t.soundFile,
      formatDurationSec(t.durationSec),
      t.lens ?? '',
      t.tStop ?? '',
      t.fps ?? '',
      t.filter ?? '',
      t.shotType ?? '',
      t.screenDirection ?? '',
    ].map(csvCell).join(',');
  });
  return `\uFEFF${[header.map(csvCell).join(','), ...rows].join('\r\n')}\r\n`;
}

/** NLE-friendly marker/ingest CSV (DaVinci Resolve, Premiere Pro, Avid). */
export function editorMarkersCsv(
  p: Project,
  d: Derived,
  opts: { dayId?: Id | null; circledOnly?: boolean } = {},
): string {
  const takes = filterTakes(p.takes ?? [], opts);
  const header = ['Name', 'Color', 'Clip Name', 'Sound File', 'Scene', 'Slate', 'Take', 'Circled', 'Duration', 'Notes'];
  const rows = takes.map((t) => {
    const sc = t.sceneId ? d.sceneById.get(t.sceneId) : undefined;
    const color = t.circled ? 'Yellow' : t.status === 'good' ? 'Green' : t.status === 'ng' ? 'Red' : t.status === 'hold' ? 'Blue' : 'Cyan';
    const label = `${t.slate} T${t.takeNumber}${t.circled ? ' ★' : ''}`;
    const comment = [takeFlagsText(t), t.lens, t.screenDirection, t.notes].filter(Boolean).join(' | ');
    return [
      label,
      color,
      t.camClip ? `${t.camRoll}_${t.camClip}` : t.camRoll,
      t.mos ? 'MOS' : (t.soundFile ? `${t.soundRoll}_${t.soundFile}` : t.soundRoll),
      sc?.number ?? '',
      t.slate,
      t.takeNumber,
      t.circled ? 'CIRCLE' : (TAKE_STATUS_MAP[t.status]?.short ?? t.status),
      formatDurationSec(t.durationSec),
      comment,
    ].map(csvCell).join(',');
  });
  return `\uFEFF${[header.map(csvCell).join(','), ...rows].join('\r\n')}\r\n`;
}

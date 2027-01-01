import { useMemo, useState } from 'react';
import { LongPress, openActions, type Action } from '../components/ActionSheet';
import { Empty, toast } from '../components/common';
import { askText } from '../components/dialogs';
import { BannerDialog, getDrag, setDrag, type DragPayload } from '../components/scheduleBits';
import { formatClock12, formatDate, formatEighths, parseClock } from '../model/dates';
import type { DerivedScene, ShootDay } from '../model/types';
import { cascade, dayNumbers, dayTotals, moveBanner, moveScenes, stripColor, unschedule } from '../schedule/engine';
import { sceneTime } from '../script/derive';
import { useDerived, useProject, useStore } from '../store/project';
import { canEdit, useSync } from '../sync/state';
import { SceneDurationDialog, ScheduleTab } from './ScheduleTab';

// Shoot, one day at a time (new look): matches docs/design/new-look/target-shoot.png.
// Every time and total comes from cascade() and dayTotals() in schedule/engine.ts.
// Scene colours come from stripColor() with dark ink (#111) on every strip.

/** Turns ALL-CAPS set names into plain sentence case while keeping mixed-case names as typed. */
export function plainSet(name: string): string {
  const s = name.trim();
  if (!s) return 'Untitled scene';
  if (/[A-Z]/.test(s) && s === s.toUpperCase()) {
    const low = s.toLowerCase();
    return low.charAt(0).toUpperCase() + low.slice(1);
  }
  return s;
}

/** Formats INT/EXT and time of day in plain words (e.g. "Outside, dusk"). */
export function plainSetting(intExt: string, time: string, timeLabel?: string): string {
  const ie = intExt === 'INT' ? 'Inside' : intExt === 'EXT' ? 'Outside' : intExt === 'INT/EXT' ? 'Inside / outside' : intExt.trim();
  const rawTime = time === 'CUSTOM' ? (timeLabel ?? '').trim() : time.trim();
  const t = rawTime ? rawTime.toLowerCase() : '';
  if (ie && t) return `${ie}, ${t}`;
  return ie || t;
}

/** Formats a minute count in plain words (e.g. "1h 45m", "45m", "1h"). */
export function plainDuration(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

export function FilmDay() {
  const p = useProject();
  const d = useDerived();
  const update = useStore((s) => s.update);
  useSync((s) => s.write);
  const mayEditDuration = canEdit('sceneMeta');

  const nums = useMemo(() => dayNumbers(p.schedule), [p.schedule]);
  const shootDays = useMemo(() => p.schedule.days.filter((day) => nums.has(day.id)), [p.schedule.days, nums]);
  const [selectedId, setSelectedId] = useState<string | undefined>(() => shootDays[0]?.id);
  const [board, setBoard] = useState(false);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [durationScene, setDurationScene] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ day: ShootDay; id?: string } | null>(null);

  const activeDay = shootDays.find((day) => day.id === selectedId) ?? shootDays[0];
  const durationTarget = durationScene ? d.sceneById.get(durationScene) : undefined;

  if (board) {
    return (
      <div className="film-board">
        <button type="button" className="film-text-btn" onClick={() => setBoard(false)}>← Back to one day</button>
        <ScheduleTab />
      </div>
    );
  }

  if (!activeDay) {
    return (
      <div className="film-day">
        <div className="film-daybar">
          <span className="spacer" />
          <button type="button" className="film-text-btn" onClick={() => setBoard(true)}>Full board</button>
        </div>
        <Empty title="No shoot days scheduled yet.">
          <button type="button" className="primary" onClick={() => setBoard(true)}>Open full board</button>
        </Empty>
      </div>
    );
  }

  const timed = cascade(p, d, activeDay);
  const totals = dayTotals(p, d, activeDay);
  const callMin = parseClock(activeDay.times.generalCall) ?? parseClock(activeDay.times.readyToShoot) ?? parseClock(p.production.defaultCall);
  const summaryTimes = [
    callMin !== null ? `Call ${formatClock12(callMin)}` : null,
    totals.wrap !== null ? `wrap ${formatClock12(totals.wrap)}` : null,
  ].filter(Boolean).join(', ');
  const countPart = `${totals.scenes} ${totals.scenes === 1 ? 'scene' : 'scenes'}, ${formatEighths(totals.eighths)} ${totals.eighths === 8 ? 'page' : 'pages'}.`;
  const summary = summaryTimes ? `${summaryTimes}. ${countPart}` : countPart;

  const drop = (payload: DragPayload | null, index?: number) => {
    setDropIndex(null);
    if (!payload) return;
    if (payload.kind === 'scenes') update((dr) => moveScenes(dr.schedule, payload.ids, activeDay.id, index), `Schedule ${payload.ids.length} scene(s)`);
    if (payload.kind === 'banner') update((dr) => moveBanner(dr.schedule, payload.id, activeDay.id, index), 'Move banner');
  };

  const rowDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const at = e.clientY > r.top + r.height / 2 ? index + 1 : index;
    if (dropIndex !== at) setDropIndex(at);
  };

  const stripActions = (idx: number, sc: DerivedScene, completed?: boolean): Action[] => [
    { label: 'Move to day…', items: p.schedule.days.filter((x) => !x.blackout).map((x) => ({
      label: `${formatDate(x.date, { weekday: 'short', month: 'short', day: 'numeric' })}${nums.get(x.id) ? ` · Day ${nums.get(x.id)}` : ''}`,
      current: x.id === activeDay.id,
      run: () => update((dr) => moveScenes(dr.schedule, [sc.id], x.id), 'Move scene to day'),
    })) },
    { label: 'Move earlier', disabled: idx === 0, run: () => update((dr) => moveScenes(dr.schedule, [sc.id], activeDay.id, idx - 1), 'Move strip') },
    { label: 'Move later', disabled: idx >= activeDay.items.length - 1, run: () => update((dr) => moveScenes(dr.schedule, [sc.id], activeDay.id, idx + 2), 'Move strip') },
    { label: 'Edit shooting duration…', disabled: !mayEditDuration, run: () => setDurationScene(sc.id) },
    { label: 'Set a fixed start time…', run: async () => {
      const v = await askText('Fixed start time', { placeholder: '07:30', message: 'Leave blank to follow the day’s timeline.', confirmLabel: 'Set time' });
      if (v === null) return;
      const t = v.trim();
      if (t && !/^\d{1,2}:\d{2}$/.test(t)) { toast('Use a time like 07:30'); return; }
      update((dr) => {
        const x = dr.schedule.days.find((y) => y.id === activeDay.id)!.items[idx];
        if (x?.kind === 'scene') x.customStart = t ? t.padStart(5, '0') : undefined;
      }, 'Set strip time');
    } },
    { label: completed ? 'Mark not shot' : 'Mark shot / completed', run: () => update((dr) => {
      const x = dr.schedule.days.find((y) => y.id === activeDay.id)!.items[idx];
      if (x?.kind === 'scene') x.completed = !x.completed;
    }, 'Toggle completed') },
    { label: 'Back to boneyard', danger: true, run: () => update((dr) => unschedule(dr.schedule, [sc.id]), 'Unschedule') },
  ];

  const bannerActions = (idx: number, id: string): Action[] => [
    { label: 'Move earlier', disabled: idx === 0, run: () => update((dr) => moveBanner(dr.schedule, id, activeDay.id, idx - 1), 'Move banner') },
    { label: 'Move later', disabled: idx >= activeDay.items.length - 1, run: () => update((dr) => moveBanner(dr.schedule, id, activeDay.id, idx + 2), 'Move banner') },
    { label: 'Edit banner…', run: () => setBanner({ day: activeDay, id }) },
    { label: 'Delete banner', danger: true, run: () => update((dr) => {
      const dd = dr.schedule.days.find((y) => y.id === activeDay.id)!;
      dd.items = dd.items.filter((i) => !(i.kind === 'banner' && i.id === id));
    }, 'Delete banner') },
  ];

  const openMenu = (e: React.MouseEvent<HTMLButtonElement>, title: string, actions: Action[]) => {
    e.stopPropagation();
    const r = e.currentTarget.getBoundingClientRect();
    openActions(title, actions, { x: r.right, y: r.bottom });
  };

  return (
    <div className="film-day">
      <div className="film-daybar">
        <div className="film-day-tabs" role="tablist" aria-label="Shoot days">
          {shootDays.map((day) => (
            <button
              key={day.id}
              type="button"
              role="tab"
              aria-selected={day.id === activeDay.id}
              aria-current={day.id === activeDay.id ? 'true' : undefined}
              onClick={() => { setSelectedId(day.id); setDropIndex(null); }}
            >
              Day {nums.get(day.id)}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <button type="button" className="film-text-btn" onClick={() => setBoard(true)} title="Boneyard, dates, locking, conflicts and PDFs">Full board</button>
      </div>

      <header className="film-day-head">
        <h1>{formatDate(activeDay.date, { weekday: 'long', month: 'long', day: 'numeric' })}</h1>
        <p className="film-day-summary">{summary}</p>
      </header>

      <div
        className="film-day-list"
        onDragOver={(e) => { e.preventDefault(); if (dropIndex === null) setDropIndex(activeDay.items.length); }}
        onDragLeave={(e) => { if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) setDropIndex(null); }}
        onDrop={(e) => { e.preventDefault(); drop(getDrag(e), dropIndex ?? undefined); }}
      >
        {timed.map((t, idx) => {
          const it = t.item;
          const line = dropIndex === idx ? <div className="film-drop-line" aria-hidden="true" /> : null;

          if (it.kind === 'banner') {
            const title = it.title + (it.note ? ` — ${it.note}` : '');
            const actions = bannerActions(idx, it.id);
            return (
              <div key={it.id} onDragOver={(e) => rowDragOver(e, idx)}>
                {line}
                <LongPress
                  className="film-strip-row film-banner-row"
                  title={it.title}
                  actions={() => actions}
                  draggable
                  onDragStart={(e) => { e.stopPropagation(); setDrag(e, { kind: 'banner', id: it.id }); }}
                  onDoubleClick={() => setBanner({ day: activeDay, id: it.id })}
                >
                  <span className="film-strip-time">{formatClock12(t.start)}</span>
                  <span className="film-strip-set">{title}</span>
                  {it.minutes ? <span className="film-strip-dur">{plainDuration(it.minutes)}</span> : null}
                  <button
                    type="button"
                    className="film-strip-more"
                    aria-label={`Actions for ${it.title}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => openMenu(e, it.title, actions)}
                  >
                    ⋯
                  </button>
                </LongPress>
              </div>
            );
          }

          const sc = d.sceneById.get(it.sceneId);
          if (!sc) {
            return (
              <div key={it.sceneId} onDragOver={(e) => rowDragOver(e, idx)}>
                {line}
                <div className="film-strip-row film-banner-row">
                  <span className="film-strip-set">Deleted scene</span>
                  <button type="button" className="film-text-btn" onClick={() => update((dr) => unschedule(dr.schedule, [it.sceneId]), 'Remove deleted scene')}>Remove</button>
                </div>
              </div>
            );
          }

          const bg = it.completed ? '#9CA3AF' : stripColor(p, sc);
          const actions = stripActions(idx, sc, it.completed);
          const label = `Scene ${sc.number} — ${plainSet(sc.set || sc.heading)}`;

          return (
            <div key={it.sceneId} onDragOver={(e) => rowDragOver(e, idx)}>
              {line}
              <LongPress
                className={`film-strip-row${it.completed ? ' is-done' : ''}`}
                style={{ background: bg }}
                title={label}
                actions={() => actions}
                draggable
                onDragStart={(e) => { e.stopPropagation(); setDrag(e, { kind: 'scenes', ids: [sc.id] }); }}
              >
                <span className={`film-strip-time${it.customStart ? ' is-fixed' : ''}`} title={it.customStart ? 'Fixed start time' : undefined}>{formatClock12(t.start)}</span>
                <span className="film-strip-num">{sc.number}</span>
                <span className="film-strip-set">{plainSet(sc.set || sc.heading)}</span>
                <span className="film-strip-meta">{plainSetting(sc.intExt, sceneTime(p, sc), sc.timeLabel)}</span>
                <span className="film-strip-dur">{plainDuration(t.minutes)}</span>
                <button
                  type="button"
                  className="film-strip-more"
                  aria-label={`Actions for scene ${sc.number}`}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => openMenu(e, label, actions)}
                >
                  ⋯
                </button>
              </LongPress>
            </div>
          );
        })}
        {dropIndex !== null && dropIndex >= timed.length && <div className="film-drop-line" aria-hidden="true" />}
      </div>

      {durationTarget && mayEditDuration && <SceneDurationDialog key={durationTarget.id} scene={durationTarget} onClose={() => setDurationScene(null)} />}
      {banner && <BannerDialog day={banner.day} bannerId={banner.id} onClose={() => setBanner(null)} />}
    </div>
  );
}

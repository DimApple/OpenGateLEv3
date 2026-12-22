import { useEffect, useMemo, useRef, useState } from 'react';
import { useDerived, useProject, useStore } from '../store/project';
import { useTabLock } from '../store/tabLock';
import { canEdit } from '../sync/state';
import { newId } from '../model/ids';
import { formatDate, formatEighths } from '../model/dates';
import type {
  DailyReport,
  DerivedScene,
  Id,
  SceneContinuityNote,
  ScreenDirection,
  TakeEntry,
  TakeStatus,
} from '../model/types';
import { sceneEighths } from '../script/derive';
import { shootDays } from '../schedule/dood';
import { stripColor } from '../schedule/engine';
import { emptyDailyReport, reportProgress } from '../schedule/dailyReport';
import {
  QUICK_NOTE_CHIPS,
  SCREEN_DIRECTIONS,
  TAKE_STATUS_MAP,
  TAKE_STATUS_OPTIONS,
  dayTakeSummary,
  editorMarkersCsv,
  filterTakes,
  formatDurationSec,
  incrementRollCode,
  nextSlateForScene,
  parseDurationText,
  scriptSupervisorName,
  seedNextTake,
  takeFlagsText,
  takeLogCsv,
} from '../schedule/scripty';
import { download, safeName } from '../io/files';
import { putMedia, useMediaUrl } from '../store/media';
import { prepareImage } from './storyboard/images';
import { toast } from '../components/common';

type SubView = 'logger' | 'continuity' | 'dpr';
type TakeFilter = 'all' | 'circled' | 'slate';

const TIME_FIELDS: { key: keyof DailyReport['times']; label: string }[] = [
  { key: 'crewCall', label: 'Crew Call' },
  { key: 'shootingCall', label: 'Shooting Call' },
  { key: 'firstShot', label: '1st Shot' },
  { key: 'lunchStart', label: 'Lunch Out' },
  { key: 'lunchEnd', label: 'Lunch In' },
  { key: 'firstShotAfterLunch', label: '1st Shot Post' },
  { key: 'cameraWrap', label: 'Camera Wrap' },
  { key: 'crewWrap', label: 'Crew Wrap' },
  { key: 'lastOut', label: 'Last Out' },
];

function nowHHMM(): string {
  const n = new Date();
  return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
}

function MediaThumb({ id, alt, onClick, onRemove }: { id: string; alt: string; onClick?: () => void; onRemove?: () => void }) {
  const url = useMediaUrl(id);
  return (
    <div className="sc-photo-card">
      {url ? (
        <button type="button" className="sc-photo-btn" onClick={onClick} title="Preview photo">
          <img src={url} alt={alt} />
        </button>
      ) : (
        <div className="sc-photo-loading">Loading…</div>
      )}
      {onRemove && (
        <button type="button" className="sc-photo-del" onClick={onRemove} aria-label="Remove photo" title="Remove photo">×</button>
      )}
    </div>
  );
}

function InlineTakeThumb({ id, onClick }: { id: string; onClick: () => void }) {
  const url = useMediaUrl(id);
  if (!url) return null;
  return (
    <button type="button" className="sc-take-thumb" onClick={onClick} title="View continuity photo">
      <img src={url} alt="Take reference" />
    </button>
  );
}

function PhotoModal({ id, onClose }: { id: string; onClose: () => void }) {
  const url = useMediaUrl(id);
  return (
    <div className="sc-modal-backdrop" role="dialog" aria-modal="true" aria-label="Continuity photo preview" onClick={onClose}>
      <div className="sc-modal-card" onClick={(e) => e.stopPropagation()}>
        {url && <img src={url} alt="Continuity preview" />}
        <button type="button" className="btn sc-modal-close" onClick={onClose}>Close</button>
      </div>
    </div>
  );
}

export function ScriptyTab() {
  const p = useProject();
  const d = useDerived();
  const update = useStore((s) => s.update);
  const tabReadOnly = useTabLock((s) => s.readOnly);
  const editable = !tabReadOnly && canEdit('callsheets');

  const days = useMemo(() => shootDays(p), [p]);
  const [selectedDayId, setSelectedDayId] = useState<string>(() => {
    const firstWithTakes = p.takes?.[0]?.dayId;
    if (firstWithTakes && days.some((x) => x.day.id === firstWithTakes)) return firstWithTakes;
    return days[0]?.day.id ?? 'all';
  });
  const [view, setView] = useState<SubView>('logger');
  const [railScope, setRailScope] = useState<'day' | 'all'>(() => (days.length ? 'day' : 'all'));
  const [railQuery, setRailQuery] = useState('');
  const [circledOnlyExport, setCircledOnlyExport] = useState(false);
  const [takeFilter, setTakeFilter] = useState<TakeFilter>('all');
  const [showDetails, setShowDetails] = useState(false);
  const [showBCam, setShowBCam] = useState(false);
  const [previewPhotoId, setPreviewPhotoId] = useState<string | null>(null);

  const activeDayId: Id | null = selectedDayId === 'all' ? null : selectedDayId;
  const effectiveDprDayId: Id | null = activeDayId ?? days[0]?.day.id ?? null;

  const daySceneIds = useMemo(() => {
    if (!activeDayId) return null;
    const day = days.find((x) => x.day.id === activeDayId)?.day;
    if (!day) return new Set<Id>();
    return new Set(day.items.filter((i) => i.kind === 'scene').map((i) => (i as { sceneId: Id }).sceneId));
  }, [activeDayId, days]);

  const railScenes = useMemo(() => {
    const q = railQuery.trim().toLowerCase();
    return d.scenes.filter((s) => {
      if (railScope === 'day' && daySceneIds && !daySceneIds.has(s.id)) return false;
      if (q && !`${s.number} ${s.heading}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [d.scenes, railScope, daySceneIds, railQuery]);

  const [selectedSceneId, setSelectedSceneId] = useState<Id | null>(() => {
    return p.takes?.[0]?.sceneId ?? d.scenes[0]?.id ?? null;
  });
  const selectedScene: DerivedScene | null = selectedSceneId ? (d.sceneById.get(selectedSceneId) ?? null) : null;

  const allTakes = p.takes ?? [];
  const summary = useMemo(() => dayTakeSummary(allTakes, activeDayId), [allTakes, activeDayId]);

  const seedDraft = (sceneId: Id | null, slate: string, shotId?: Id | null, mos?: boolean) => {
    const shot = shotId ? p.shots.find((x) => x.id === shotId) ?? null : null;
    return {
      ...seedNextTake(allTakes, { dayId: activeDayId, sceneId, shot, slate, mos }),
      shotId: shotId ?? null,
      wild: false,
      pickup: false,
      series: false,
      notes: '',
      photoId: undefined as Id | undefined,
    };
  };

  const [draft, setDraft] = useState(() => {
    const initScene = p.takes?.[0]?.sceneId ?? d.scenes[0]?.id ?? null;
    const sc = initScene ? d.sceneById.get(initScene) : undefined;
    const scTakes = allTakes.filter((t) => t.sceneId === initScene);
    const lastSlate = scTakes[scTakes.length - 1]?.slate || nextSlateForScene(sc?.number ?? '1', []);
    return seedDraft(initScene, lastSlate, scTakes[scTakes.length - 1]?.shotId ?? null);
  });

  // Live stopwatch state (shown inside optional More details drawer)
  const [swRunning, setSwRunning] = useState(false);
  const [swElapsedSec, setSwElapsedSec] = useState(0);
  const [manualDurText, setManualDurText] = useState('');
  const swStartRef = useRef<{ startedAt: number; baseSec: number } | null>(null);

  useEffect(() => {
    if (!swRunning) return;
    const id = setInterval(() => {
      if (!swStartRef.current) return;
      setSwElapsedSec(swStartRef.current.baseSec + Math.floor((Date.now() - swStartRef.current.startedAt) / 1000));
    }, 250);
    return () => clearInterval(id);
  }, [swRunning]);

  const toggleStopwatch = () => {
    if (swRunning) {
      const elapsed = swStartRef.current ? swStartRef.current.baseSec + Math.round((Date.now() - swStartRef.current.startedAt) / 1000) : swElapsedSec;
      swStartRef.current = null;
      setSwRunning(false);
      setSwElapsedSec(elapsed);
      setManualDurText(formatDurationSec(elapsed));
    } else {
      swStartRef.current = { startedAt: Date.now(), baseSec: swElapsedSec };
      setSwRunning(true);
    }
  };

  const resetStopwatch = () => {
    swStartRef.current = null;
    setSwRunning(false);
    setSwElapsedSec(0);
    setManualDurText('');
  };

  const slatesForScene = (sceneId: Id | null) => {
    if (!sceneId) return [];
    const scShots = p.shots.filter((sh) => sh.sceneId === sceneId);
    const scTakes = allTakes.filter((t) => t.sceneId === sceneId);
    const map = new Map<string, { slate: string; shotId?: Id | null; label: string; count: number; circled: number }>();
    for (const sh of scShots) {
      const sl = (sh.setup || sh.shotNumber || '').trim();
      if (!sl) continue;
      const k = sl.toUpperCase();
      if (!map.has(k)) map.set(k, { slate: sl, shotId: sh.id, label: sh.shotType || sh.name || '', count: 0, circled: 0 });
    }
    for (const t of scTakes) {
      const k = t.slate.trim().toUpperCase();
      const cur = map.get(k);
      if (cur) { cur.count++; if (t.circled) cur.circled++; }
      else map.set(k, { slate: t.slate, shotId: t.shotId, label: t.shotType || '', count: 1, circled: t.circled ? 1 : 0 });
    }
    return [...map.values()];
  };

  const currentSceneSlates = useMemo(
    () => slatesForScene(selectedScene?.id ?? null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedScene?.id, p.shots, allTakes],
  );

  const selectSlate = (sceneId: Id | null, slate: string, shotId?: Id | null) => {
    setSelectedSceneId(sceneId);
    setDraft((prev) => seedDraft(sceneId, slate, shotId, prev.mos));
  };

  const handleSceneChange = (sceneId: Id | null) => {
    if (!sceneId) {
      const wilds = allTakes.filter((t) => !t.sceneId || t.slate.toUpperCase().startsWith('W')).map((t) => t.slate);
      const next = nextSlateForScene('W', wilds);
      setSelectedSceneId(null);
      setDraft((prev) => ({ ...seedDraft(null, next, null, prev.mos), wild: true }));
      return;
    }
    const sc = d.sceneById.get(sceneId);
    const slates = slatesForScene(sceneId);
    const latestOnScene = [...allTakes].reverse().find((t) => t.sceneId === sceneId);
    if (latestOnScene) {
      selectSlate(sceneId, latestOnScene.slate, latestOnScene.shotId ?? null);
    } else if (slates.length > 0) {
      selectSlate(sceneId, slates[0].slate, slates[0].shotId ?? null);
    } else {
      selectSlate(sceneId, nextSlateForScene(sc?.number ?? '1', []), null);
    }
  };

  const handleNextShot = () => {
    if (!selectedScene) {
      const wilds = allTakes.filter((t) => !t.sceneId || t.slate.toUpperCase().startsWith('W')).map((t) => t.slate);
      const next = nextSlateForScene('W', [...wilds, draft.slate]);
      selectSlate(null, next, null);
      return;
    }
    const existing = [
      ...allTakes.filter((t) => t.sceneId === selectedScene.id).map((t) => t.slate),
      ...p.shots.filter((s) => s.sceneId === selectedScene.id).map((s) => s.setup || s.shotNumber),
      draft.slate,
    ];
    const next = nextSlateForScene(selectedScene.number, existing);
    selectSlate(selectedScene.id, next, null);
  };

  const logTake = (status: TakeStatus, circled: boolean) => {
    if (!editable) return;
    const liveDur = showDetails
      ? (swRunning
        ? (swStartRef.current ? swStartRef.current.baseSec + Math.round((Date.now() - swStartRef.current.startedAt) / 1000) : swElapsedSec)
        : (parseDurationText(manualDurText) ?? (swElapsedSec > 0 ? swElapsedSec : undefined)))
      : undefined;

    const entry: TakeEntry = {
      id: newId(),
      dayId: activeDayId ?? days[0]?.day.id ?? null,
      sceneId: selectedScene?.id ?? null,
      shotId: draft.shotId ?? null,
      slate: draft.slate.trim() || nextSlateForScene(selectedScene?.number ?? '1', []),
      takeNumber: Math.max(1, Math.floor(Number(draft.takeNumber) || 1)),
      recordedAt: new Date().toISOString(),
      status,
      circled,
      ...(draft.mos ? { mos: true } : {}),
      ...(showDetails && draft.wild ? { wild: true } : {}),
      ...(showDetails && draft.pickup ? { pickup: true } : {}),
      ...(showDetails && draft.series ? { series: true } : {}),
      ...(liveDur !== undefined ? { durationSec: liveDur } : {}),
      camRoll: showDetails ? (draft.camRoll.trim() || 'A001') : '',
      camClip: showDetails ? (draft.camClip.trim() || 'C001') : '',
      ...(showDetails && draft.bCamRoll.trim() ? { bCamRoll: draft.bCamRoll.trim(), bCamClip: draft.bCamClip.trim() || 'B001' } : {}),
      soundRoll: draft.mos ? 'MOS' : (showDetails ? (draft.soundRoll.trim() || 'S001') : ''),
      soundFile: draft.mos ? '' : (showDetails ? (draft.soundFile.trim() || 'T001') : ''),
      ...(showDetails && draft.lens.trim() ? { lens: draft.lens.trim() } : {}),
      ...(showDetails && draft.tStop.trim() ? { tStop: draft.tStop.trim() } : {}),
      ...(showDetails && draft.fps.trim() ? { fps: draft.fps.trim() } : {}),
      ...(showDetails && draft.filter.trim() ? { filter: draft.filter.trim() } : {}),
      ...(showDetails && draft.shotType.trim() ? { shotType: draft.shotType.trim() } : {}),
      ...(showDetails && draft.move.trim() ? { move: draft.move.trim() } : {}),
      ...(showDetails && draft.screenDirection ? { screenDirection: draft.screenDirection } : {}),
      notes: draft.notes.trim(),
      ...(draft.photoId ? { photoId: draft.photoId } : {}),
    };

    const nextList = [...allTakes, entry];
    update((dr) => {
      (dr.takes ??= []).push(entry);
    }, `Log ${entry.slate} T${entry.takeNumber}`);

    resetStopwatch();
    const shot = entry.shotId ? p.shots.find((x) => x.id === entry.shotId) ?? null : null;
    setDraft({
      ...seedNextTake(nextList, { dayId: entry.dayId, sceneId: entry.sceneId, shot, slate: entry.slate, mos: entry.mos }),
      shotId: entry.shotId ?? null,
      wild: false,
      pickup: false,
      series: false,
      notes: '',
      photoId: undefined,
    });
    const ratingText = circled ? '★ Circle' : (TAKE_STATUS_MAP[status]?.label ?? status);
    toast(`Logged ${entry.slate} T${entry.takeNumber} (${ratingText})`);
  };

  const appendNoteChip = (chip: string) => {
    setDraft((prev) => {
      const cur = prev.notes.trim();
      if (cur.toLowerCase().includes(chip.toLowerCase())) return prev;
      return { ...prev, notes: cur ? `${cur}; ${chip}` : chip };
    });
  };

  const attachDraftPhoto = async (file: File | undefined) => {
    if (!file || !editable) return;
    try {
      const id = await putMedia(p.id, await prepareImage(file));
      setDraft((prev) => ({ ...prev, photoId: id }));
    } catch {
      toast('Could not attach photo');
    }
  };

  const updateTake = (id: Id, patch: Partial<TakeEntry>, label: string | null = 'Update take') => {
    if (!editable) return;
    update((dr) => {
      const t = (dr.takes ?? []).find((x) => x.id === id);
      if (t) Object.assign(t, patch);
    }, label);
  };

  const deleteTake = (t: TakeEntry) => {
    if (!editable) return;
    update((dr) => {
      dr.takes = (dr.takes ?? []).filter((x) => x.id !== t.id);
    }, `Delete ${t.slate} T${t.takeNumber}`);
  };

  const updateContinuity = (sceneId: Id, patch: Partial<SceneContinuityNote>) => {
    if (!editable) return;
    update((dr) => {
      const map = (dr.sceneContinuity ??= {});
      map[sceneId] = { ...(map[sceneId] ?? {}), ...patch };
    }, null);
  };

  const addContinuityPhoto = async (sceneId: Id, file: File | undefined) => {
    if (!file || !editable) return;
    try {
      const id = await putMedia(p.id, await prepareImage(file));
      update((dr) => {
        const map = (dr.sceneContinuity ??= {});
        const cur = map[sceneId] ?? {};
        map[sceneId] = { ...cur, photoIds: [...(cur.photoIds ?? []), id] };
      }, 'Add continuity photo');
    } catch {
      toast('Could not save continuity photo');
    }
  };

  const removeContinuityPhoto = (sceneId: Id, photoId: Id) => {
    if (!editable) return;
    update((dr) => {
      const map = (dr.sceneContinuity ??= {});
      const cur = map[sceneId];
      if (!cur) return;
      cur.photoIds = (cur.photoIds ?? []).filter((x) => x !== photoId);
    }, 'Remove continuity photo');
  };

  const ensureDayReport = (dr: typeof p, dayId: Id): DailyReport => {
    const reports = (dr.dailyReports ??= {});
    if (!reports[dayId]) reports[dayId] = emptyDailyReport();
    return reports[dayId];
  };

  const setReportSceneStatus = (dayId: Id, sceneId: Id, status: 'none' | 'partial' | 'complete', eighths?: number) => {
    if (!editable) return;
    update((dr) => {
      const rep = ensureDayReport(dr, dayId);
      const rest = (rep.scenes ?? []).filter((s) => s.sceneId !== sceneId);
      if (status === 'none') rep.scenes = rest;
      else rep.scenes = [...rest, { sceneId, status, ...(eighths !== undefined ? { eighths } : {}) }];
      const day = dr.schedule.days.find((x) => x.id === dayId);
      if (day) {
        for (const it of day.items) {
          if (it.kind === 'scene' && it.sceneId === sceneId) it.completed = status === 'complete';
        }
      }
    }, 'Update daily report scene');
  };

  const visibleTakes = useMemo(() => {
    const base = filterTakes(allTakes, { dayId: activeDayId, circledOnly: takeFilter === 'circled' });
    if (takeFilter === 'slate') {
      const sl = draft.slate.trim().toUpperCase();
      return base.filter((t) => t.slate.trim().toUpperCase() === sl);
    }
    return base;
  }, [allTakes, activeDayId, takeFilter, draft.slate]);

  // Exports
  const titleSafe = safeName(p.title);
  const exportLogPdf = async () => {
    const { scriptyLogPdf } = await import('../pdf/scriptyPdf');
    const suffix = activeDayId ? `day ${days.find((x) => x.day.id === activeDayId)?.number ?? ''}` : 'all days';
    download(`${titleSafe} - take log ${suffix}.pdf`, scriptyLogPdf(p, d, { dayId: activeDayId, circledOnly: circledOnlyExport, includeContinuity: true }).output('blob'));
  };
  const exportLogCsv = () => {
    download(`${titleSafe} - ${circledOnlyExport ? 'circled takes' : 'take log'}.csv`, takeLogCsv(p, d, { dayId: activeDayId, circledOnly: circledOnlyExport }), 'text/csv');
  };
  const exportMarkers = () => {
    download(`${titleSafe} - editor markers.csv`, editorMarkersCsv(p, d, { dayId: activeDayId, circledOnly: circledOnlyExport }), 'text/csv');
  };
  const exportDprPdf = async () => {
    if (!effectiveDprDayId) { toast('Schedule a shoot day in Stripboard first'); return; }
    const { dailyProgressPdf } = await import('../pdf/scriptyPdf');
    const dayNum = days.find((x) => x.day.id === effectiveDprDayId)?.number ?? '';
    download(`${titleSafe} - DPR day ${dayNum}.pdf`, dailyProgressPdf(p, d, effectiveDprDayId).output('blob'));
  };
  const exportFacingPdf = async () => {
    if (!selectedScene) return;
    const { facingPagePdfAsync } = await import('../pdf/scriptyPdf');
    const pdf = await facingPagePdfAsync(p, d, selectedScene.id);
    download(`${titleSafe} - continuity sc ${selectedScene.number}.pdf`, pdf.output('blob'));
  };

  // DPR derived values
  const dprReport = effectiveDprDayId ? p.dailyReports?.[effectiveDprDayId] ?? emptyDailyReport() : emptyDailyReport();
  const dprProg = effectiveDprDayId ? reportProgress(p, d, effectiveDprDayId) : null;
  const dprTakeSum = useMemo(() => dayTakeSummary(allTakes, effectiveDprDayId), [allTakes, effectiveDprDayId]);
  const dprDay = effectiveDprDayId ? days.find((x) => x.day.id === effectiveDprDayId)?.day : undefined;
  const dprSceneIds = useMemo(() => {
    const out: Id[] = [];
    const push = (id: Id) => { if (!out.includes(id) && d.sceneById.has(id)) out.push(id); };
    for (const it of dprDay?.items ?? []) if (it.kind === 'scene') push(it.sceneId);
    for (const e of dprReport.scenes ?? []) push(e.sceneId);
    return out;
  }, [dprDay, dprReport.scenes, d.sceneById]);

  const unscheduledDprScenes = d.scenes.filter((s) => !dprSceneIds.includes(s.id));

  const dayScenes = useMemo(
    () => (daySceneIds ? d.scenes.filter((s) => daySceneIds.has(s.id)) : []),
    [d.scenes, daySceneIds],
  );
  const otherScenes = useMemo(
    () => (daySceneIds ? d.scenes.filter((s) => !daySceneIds.has(s.id)) : d.scenes),
    [d.scenes, daySceneIds],
  );
  const selectedDayNum = activeDayId ? days.find((x) => x.day.id === activeDayId)?.number : undefined;

  const verdictButtons: { value: TakeStatus; label: string }[] = [
    { value: 'good', label: 'Good' },
    { value: 'ng', label: 'Bad' },
    { value: 'hold', label: 'Hold' },
    { value: 'fs', label: 'False Start' },
    { value: 'inc', label: 'Incomplete' },
  ];

  return (
    <div className="sc-tab">
      {previewPhotoId && <PhotoModal id={previewPhotoId} onClose={() => setPreviewPhotoId(null)} />}

      <header className="sc-header">
        <div className="sc-header-left">
          <h1>Take Logger</h1>
          <select
            className="sc-day-select"
            aria-label="Shoot day"
            value={selectedDayId}
            onChange={(e) => setSelectedDayId(e.target.value)}
          >
            {days.map((x) => (
              <option key={x.day.id} value={x.day.id}>
                Day {x.number} — {formatDate(x.day.date)}
              </option>
            ))}
            <option value="all">All Days</option>
          </select>
        </div>

        <div className="sc-view-switch" role="tablist" aria-label="Scripty view">
          <button type="button" role="tab" aria-selected={view === 'logger'} className={view === 'logger' ? 'active' : ''} onClick={() => setView('logger')}>Takes</button>
          <button type="button" role="tab" aria-selected={view === 'continuity'} className={view === 'continuity' ? 'active' : ''} onClick={() => setView('continuity')}>Continuity</button>
          <button type="button" role="tab" aria-selected={view === 'dpr'} className={view === 'dpr' ? 'active' : ''} onClick={() => setView('dpr')}>Daily Report</button>
        </div>

        <div className="sc-export-bar">
          {view === 'logger' && (
            <>
              <label className="sc-check">
                <input type="checkbox" checked={circledOnlyExport} onChange={(e) => setCircledOnlyExport(e.target.checked)} />
                <span>Circled only</span>
              </label>
              <button type="button" className="btn-sm" onClick={() => void exportLogPdf()}>PDF</button>
              <button type="button" className="btn-sm" onClick={exportLogCsv}>CSV</button>
            </>
          )}
        </div>
      </header>

      {view === 'logger' && (
        <main className="sc-simple-wrap">
          <section className="sc-console" aria-label="Log a take">
            {/* Row 1: Scene · Shot · Take · Audio (Sync / MOS) */}
            <div className="sc-simple-row">
              <label className="sc-field sc-scene-field">
                <span>Scene</span>
                <select
                  aria-label="Scene"
                  value={selectedScene?.id ?? ''}
                  disabled={!editable}
                  onChange={(e) => handleSceneChange(e.target.value || null)}
                >
                  {dayScenes.length > 0 && (
                    <optgroup label={`Day ${selectedDayNum ?? ''} scenes`}>
                      {dayScenes.map((s) => (
                        <option key={s.id} value={s.id}>Sc {s.number} — {s.heading}</option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label={dayScenes.length > 0 ? 'Other scenes' : 'Scenes'}>
                    {otherScenes.map((s) => (
                      <option key={s.id} value={s.id}>Sc {s.number} — {s.heading}</option>
                    ))}
                  </optgroup>
                  <option value="">Wild / No scene</option>
                </select>
              </label>

              <label className="sc-field sc-shot-field">
                <span>Shot</span>
                <div className="sc-inline-action">
                  <input
                    type="text"
                    aria-label="Shot"
                    placeholder="1A"
                    value={draft.slate}
                    disabled={!editable}
                    onChange={(e) => {
                      const nextSlate = e.target.value.toUpperCase();
                      const nextTk = nextSlate.trim()
                        ? Math.max(1, allTakes.reduce((m, t) => (t.slate.trim().toUpperCase() === nextSlate.trim() && t.takeNumber > m ? t.takeNumber : m), 0) + 1)
                        : 1;
                      setDraft((prev) => ({ ...prev, slate: nextSlate, takeNumber: nextTk }));
                    }}
                  />
                  <button type="button" className="sc-bump-btn" disabled={!editable} title="Next shot letter" onClick={handleNextShot}>+ Next</button>
                </div>
              </label>

              <label className="sc-field sc-take-field">
                <span>Take</span>
                <div className="sc-stepper">
                  <button
                    type="button"
                    className="sc-step-btn"
                    disabled={!editable || draft.takeNumber <= 1}
                    aria-label="Previous take number"
                    onClick={() => setDraft((prev) => ({ ...prev, takeNumber: Math.max(1, prev.takeNumber - 1) }))}
                  >−</button>
                  <input
                    type="number"
                    min={1}
                    aria-label="Take number"
                    value={draft.takeNumber}
                    disabled={!editable}
                    onChange={(e) => setDraft((prev) => ({ ...prev, takeNumber: Math.max(1, Number(e.target.value) || 1) }))}
                  />
                  <button
                    type="button"
                    className="sc-step-btn"
                    disabled={!editable}
                    aria-label="Next take number"
                    onClick={() => setDraft((prev) => ({ ...prev, takeNumber: prev.takeNumber + 1 }))}
                  >+</button>
                </div>
              </label>

              <div className="sc-field sc-audio-field">
                <span>Audio</span>
                <div className="sc-audio-toggle" role="group" aria-label="Audio type">
                  <button
                    type="button"
                    className={!draft.mos ? 'active is-sync' : ''}
                    disabled={!editable}
                    aria-pressed={!draft.mos}
                    onClick={() => setDraft((prev) => ({ ...prev, mos: false }))}
                  >Sync</button>
                  <button
                    type="button"
                    className={draft.mos ? 'active is-mos' : ''}
                    disabled={!editable}
                    aria-pressed={draft.mos}
                    onClick={() => setDraft((prev) => ({ ...prev, mos: true }))}
                  >MOS</button>
                </div>
              </div>
            </div>

            {/* Quick shot pills for the selected scene */}
            {currentSceneSlates.length > 0 && (
              <div className="sc-quick-shots" aria-label="Shots in scene">
                <span className="sc-quick-label">Shots:</span>
                {currentSceneSlates.map((sl) => {
                  const active = draft.slate.trim().toUpperCase() === sl.slate.trim().toUpperCase();
                  return (
                    <button
                      key={sl.slate}
                      type="button"
                      className={`sc-slate-chip${active ? ' active' : ''}`}
                      onClick={() => selectSlate(selectedScene?.id ?? null, sl.slate, sl.shotId)}
                    >
                      <b>{sl.slate}</b>
                      {sl.label && <span className="sc-slate-sub">{sl.label}</span>}
                      {sl.count > 0 && <span className="sc-slate-cnt">{sl.count}{sl.circled > 0 ? ` · ★${sl.circled}` : ''}</span>}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Row 2: Notes */}
            <div className="sc-notes-row">
              <input
                type="text"
                className="sc-notes-input"
                aria-label="Take notes"
                placeholder="Notes (performance, continuity, sound, focus…)"
                value={draft.notes}
                disabled={!editable}
                onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
              />
              <label className="btn-sm sc-upload-btn" title="Attach reference photo">
                <span>{draft.photoId ? 'Photo ✓' : '+ Photo'}</span>
                <input type="file" accept="image/*" hidden disabled={!editable} onChange={(e) => void attachDraftPhoto(e.target.files?.[0])} />
              </label>
              {draft.photoId && <InlineTakeThumb id={draft.photoId} onClick={() => setPreviewPhotoId(draft.photoId!)} />}
            </div>

            {/* Row 3: Verdict buttons */}
            <div className="sc-verdict-row">
              <button type="button" className="sc-circle-btn" disabled={!editable} onClick={() => logTake('circle', true)}>
                ★ Circle
              </button>
              {verdictButtons.map((v) => (
                <button key={v.value} type="button" className={`sc-verdict-btn st-${v.value}`} disabled={!editable} onClick={() => logTake(v.value, false)}>
                  {v.label}
                </button>
              ))}
              <button
                type="button"
                className="sc-details-toggle"
                aria-expanded={showDetails}
                onClick={() => setShowDetails((s) => !s)}
              >
                {showDetails ? 'Hide details ▴' : 'More details ▸'}
              </button>
            </div>

            {/* Optional collapsible pro details (rolls, timer, lens, quick chips) */}
            {showDetails && (
              <div className="sc-details-drawer">
                <div className="sc-details-top">
                  <div className="sc-stopwatch" role="group" aria-label="Take stopwatch">
                    <span className={`sc-sw-readout${swRunning ? ' is-running' : ''}`}>{formatDurationSec(swElapsedSec) || '0:00'}</span>
                    <button type="button" className={`sc-sw-btn${swRunning ? ' is-stop' : ''}`} onClick={toggleStopwatch}>
                      {swRunning ? 'Stop' : 'Start'}
                    </button>
                    <button type="button" className="btn-sm" onClick={resetStopwatch} disabled={!swRunning && !swElapsedSec && !manualDurText}>Reset</button>
                    <input
                      type="text"
                      className="sc-dur-input"
                      placeholder="mm:ss"
                      aria-label="Manual duration"
                      value={manualDurText}
                      onChange={(e) => setManualDurText(e.target.value)}
                    />
                  </div>
                  <label className="sc-field">
                    <span>Script Supervisor</span>
                    <input
                      type="text"
                      className="sc-scripty-input"
                      aria-label="Script Supervisor name"
                      placeholder="Name…"
                      value={p.scriptSupervisor ?? scriptSupervisorName(p)}
                      disabled={!editable}
                      onChange={(e) => update((dr) => { dr.scriptSupervisor = e.target.value; }, null)}
                    />
                  </label>
                  <button type="button" className="btn-sm" onClick={exportMarkers}>NLE Markers CSV</button>
                </div>

                <div className="sc-roll-row">
                  <label className="sc-field">
                    <span>Cam Roll</span>
                    <div className="sc-inline-action">
                      <input type="text" value={draft.camRoll} disabled={!editable} onChange={(e) => setDraft((prev) => ({ ...prev, camRoll: e.target.value }))} />
                      <button type="button" className="sc-bump-btn" disabled={!editable} onClick={() => setDraft((prev) => ({ ...prev, camRoll: incrementRollCode(prev.camRoll, 'A'), camClip: 'C001' }))}>New</button>
                    </div>
                  </label>
                  <label className="sc-field sc-field-xs">
                    <span>Clip</span>
                    <input type="text" value={draft.camClip} disabled={!editable} onChange={(e) => setDraft((prev) => ({ ...prev, camClip: e.target.value }))} />
                  </label>
                  <label className="sc-field">
                    <span>Sound Roll</span>
                    <div className="sc-inline-action">
                      <input type="text" value={draft.soundRoll} disabled={!editable || draft.mos} onChange={(e) => setDraft((prev) => ({ ...prev, soundRoll: e.target.value }))} />
                      <button type="button" className="sc-bump-btn" disabled={!editable || draft.mos} onClick={() => setDraft((prev) => ({ ...prev, soundRoll: incrementRollCode(prev.soundRoll, 'S'), soundFile: 'T001' }))}>New</button>
                    </div>
                  </label>
                  <label className="sc-field sc-field-xs">
                    <span>Sound File</span>
                    <input type="text" value={draft.mos ? 'MOS' : draft.soundFile} disabled={!editable || draft.mos} onChange={(e) => setDraft((prev) => ({ ...prev, soundFile: e.target.value }))} />
                  </label>
                  <button type="button" className={`sc-flag-chip${showBCam || draft.bCamRoll ? ' active' : ''}`} onClick={() => {
                    const next = !(showBCam || draft.bCamRoll);
                    setShowBCam(next);
                    if (next && !draft.bCamRoll) setDraft((prev) => ({ ...prev, bCamRoll: 'B001', bCamClip: 'B001' }));
                    if (!next) setDraft((prev) => ({ ...prev, bCamRoll: '', bCamClip: '' }));
                  }}>B-Cam</button>
                </div>

                {(showBCam || draft.bCamRoll) && (
                  <div className="sc-roll-row sc-bcam-row">
                    <label className="sc-field">
                      <span>B-Cam Roll</span>
                      <div className="sc-inline-action">
                        <input type="text" value={draft.bCamRoll} disabled={!editable} onChange={(e) => setDraft((prev) => ({ ...prev, bCamRoll: e.target.value }))} />
                        <button type="button" className="sc-bump-btn" disabled={!editable} onClick={() => setDraft((prev) => ({ ...prev, bCamRoll: incrementRollCode(prev.bCamRoll, 'B'), bCamClip: 'B001' }))}>New</button>
                      </div>
                    </label>
                    <label className="sc-field sc-field-xs">
                      <span>B-Cam Clip</span>
                      <input type="text" value={draft.bCamClip} disabled={!editable} onChange={(e) => setDraft((prev) => ({ ...prev, bCamClip: e.target.value }))} />
                    </label>
                  </div>
                )}

                <div className="sc-meta-row">
                  <div className="sc-flags">
                    {(['wild', 'pickup', 'series'] as const).map((flag) => (
                      <button
                        key={flag}
                        type="button"
                        className={`sc-flag-chip${draft[flag] ? ' active' : ''}`}
                        disabled={!editable}
                        aria-pressed={draft[flag]}
                        onClick={() => setDraft((prev) => ({ ...prev, [flag]: !prev[flag] }))}
                      >
                        {flag === 'pickup' ? 'Pick-up' : flag[0].toUpperCase() + flag.slice(1)}
                      </button>
                    ))}
                  </div>
                  <label className="sc-field sc-field-xs"><span>Lens</span><input type="text" placeholder="35mm" value={draft.lens} disabled={!editable} onChange={(e) => setDraft((prev) => ({ ...prev, lens: e.target.value }))} /></label>
                  <label className="sc-field sc-field-xs"><span>T-Stop</span><input type="text" placeholder="T2.8" value={draft.tStop} disabled={!editable} onChange={(e) => setDraft((prev) => ({ ...prev, tStop: e.target.value }))} /></label>
                  <label className="sc-field sc-field-xs"><span>FPS</span><input type="text" placeholder="24" value={draft.fps} disabled={!editable} onChange={(e) => setDraft((prev) => ({ ...prev, fps: e.target.value }))} /></label>
                  <label className="sc-field sc-field-xs"><span>Filter</span><input type="text" placeholder="ND 0.6" value={draft.filter} disabled={!editable} onChange={(e) => setDraft((prev) => ({ ...prev, filter: e.target.value }))} /></label>
                  <label className="sc-field sc-field-xs">
                    <span>Dir</span>
                    <select value={draft.screenDirection} disabled={!editable} onChange={(e) => setDraft((prev) => ({ ...prev, screenDirection: e.target.value as ScreenDirection }))}>
                      {SCREEN_DIRECTIONS.map((dir) => <option key={dir || 'none'} value={dir}>{dir || '—'}</option>)}
                    </select>
                  </label>
                </div>

                <div className="sc-note-chips" role="group" aria-label="Quick notes">
                  {QUICK_NOTE_CHIPS.map((chip) => (
                    <button key={chip} type="button" className="sc-note-chip" disabled={!editable} onClick={() => appendNoteChip(chip)}>
                      + {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Clean Logged Takes Table */}
          <section className="sc-log-section" aria-label="Logged takes">
            <div className="sc-stats-bar">
              <span className="sc-summary-line">
                <b>{summary.totalTakes}</b> {summary.totalTakes === 1 ? 'take' : 'takes'}
                {' · '}
                <b className="sc-circle-txt">★ {summary.circledTakes}</b> circled
                {' · '}
                <b>{summary.uniqueSetups}</b> {summary.uniqueSetups === 1 ? 'shot' : 'shots'}
              </span>
              <div className="sc-filter-pills">
                {(['all', 'circled', 'slate'] as TakeFilter[]).map((f) => (
                  <button key={f} type="button" className={takeFilter === f ? 'active' : ''} onClick={() => setTakeFilter(f)}>
                    {f === 'all' ? 'All' : f === 'circled' ? '★ Circled' : `Shot ${draft.slate}`}
                  </button>
                ))}
              </div>
            </div>

            <div className="sc-table-wrap">
              <table className="sc-table">
                <thead>
                  <tr>
                    <th aria-label="Circle" />
                    <th>Scene</th>
                    <th>Shot</th>
                    <th>Take</th>
                    <th>Audio</th>
                    <th>Notes</th>
                    <th>Rating</th>
                    {showDetails && <th>Details</th>}
                    <th aria-label="Delete" />
                  </tr>
                </thead>
                <tbody>
                  {[...visibleTakes].reverse().map((t) => {
                    const sc = t.sceneId ? d.sceneById.get(t.sceneId) : undefined;
                    const flags = takeFlagsText({ ...t, mos: false });
                    const detailBits = [
                      t.camRoll || t.camClip ? [t.camRoll, t.camClip].filter(Boolean).join('/') : '',
                      !t.mos && (t.soundRoll || t.soundFile) ? [t.soundRoll, t.soundFile].filter(Boolean).join('/') : '',
                      formatDurationSec(t.durationSec),
                      t.lens ?? '',
                    ].filter(Boolean).join(' · ');
                    return (
                      <tr key={t.id} className={t.circled ? 'is-circled' : ''}>
                        <td>
                          <button
                            type="button"
                            className={`sc-star-toggle${t.circled ? ' on' : ''}`}
                            disabled={!editable}
                            aria-label={t.circled ? 'Uncircle take' : 'Circle take'}
                            aria-pressed={t.circled}
                            onClick={() => updateTake(t.id, { circled: !t.circled, status: !t.circled ? 'circle' : (t.status === 'circle' ? 'good' : t.status) }, 'Toggle circle take')}
                          >
                            {t.circled ? '★' : '☆'}
                          </button>
                        </td>
                        <td className="sc-scene-cell">
                          {sc ? (
                            <span className="sc-scene-pill">
                              <span className="sc-strip-dot" style={{ background: stripColor(p, sc) }} />
                              <span>Sc {sc.number}</span>
                            </span>
                          ) : (
                            <span className="muted">Wild</span>
                          )}
                        </td>
                        <td className="sc-mono"><b>{t.slate}</b></td>
                        <td className="sc-mono">T{t.takeNumber}</td>
                        <td>
                          <button
                            type="button"
                            className={`sc-audio-badge ${t.mos ? 'is-mos' : 'is-sync'}`}
                            disabled={!editable}
                            title="Click to toggle Sync / MOS"
                            onClick={() => updateTake(t.id, { mos: !t.mos }, 'Toggle audio Sync/MOS')}
                          >
                            {t.mos ? 'MOS' : 'Sync'}
                          </button>
                        </td>
                        <td>
                          <div className="sc-row-note">
                            {flags && <span className="sc-flags-badge">{flags}</span>}
                            <input
                              type="text"
                              value={t.notes}
                              disabled={!editable}
                              placeholder="Add note…"
                              aria-label={`Notes for ${t.slate} take ${t.takeNumber}`}
                              onChange={(e) => updateTake(t.id, { notes: e.target.value }, null)}
                            />
                            {t.photoId && <InlineTakeThumb id={t.photoId} onClick={() => setPreviewPhotoId(t.photoId!)} />}
                          </div>
                        </td>
                        <td>
                          <select
                            value={t.status}
                            disabled={!editable}
                            className={`sc-status-sel st-${t.status}`}
                            aria-label={`Rating for ${t.slate} take ${t.takeNumber}`}
                            onChange={(e) => {
                              const st = e.target.value as TakeStatus;
                              updateTake(t.id, { status: st, circled: st === 'circle' ? true : (st === 'ng' || st === 'fs' ? false : t.circled) });
                            }}
                          >
                            {TAKE_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{TAKE_STATUS_MAP[o.value].label}</option>)}
                          </select>
                        </td>
                        {showDetails && <td className="sc-mono small muted">{detailBits || '—'}</td>}
                        <td>
                          <button type="button" className="sc-del-btn" disabled={!editable} aria-label={`Delete ${t.slate} take ${t.takeNumber}`} onClick={() => deleteTake(t)}>×</button>
                        </td>
                      </tr>
                    );
                  })}
                  {visibleTakes.length === 0 && (
                    <tr><td colSpan={showDetails ? 9 : 8} className="muted center pad">No takes logged yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      )}

      {view === 'continuity' && (
        <div className="sc-body">
          <aside className="sc-rail" aria-label="Scenes">
            <div className="sc-rail-head">
              <div className="sc-seg">
                <button type="button" className={railScope === 'day' ? 'active' : ''} disabled={!activeDayId} onClick={() => setRailScope('day')}>Day scenes</button>
                <button type="button" className={railScope === 'all' ? 'active' : ''} onClick={() => setRailScope('all')}>All scenes</button>
              </div>
              <input type="search" placeholder="Find scene…" value={railQuery} onChange={(e) => setRailQuery(e.target.value)} />
            </div>
            <div className="sc-rail-list">
              {railScenes.map((sc) => {
                const hasNote = !!p.sceneContinuity?.[sc.id] && Object.values(p.sceneContinuity[sc.id]).some((v) => (Array.isArray(v) ? v.length > 0 : !!v));
                return (
                  <button
                    key={sc.id}
                    type="button"
                    className={`sc-cont-scene-btn${selectedScene?.id === sc.id ? ' is-selected' : ''}`}
                    onClick={() => setSelectedSceneId(sc.id)}
                  >
                    <span className="sc-strip-dot" style={{ background: stripColor(p, sc) }} />
                    <span className="sc-scene-num">{sc.number}</span>
                    <span className="sc-scene-title">{sc.heading}</span>
                    {hasNote && <span className="sc-dot-accent" title="Has continuity notes" />}
                  </button>
                );
              })}
            </div>
          </aside>

          <main className="sc-main sc-pad">
            {selectedScene ? (() => {
              const cont = p.sceneContinuity?.[selectedScene.id] ?? {};
              const scTakes = allTakes.filter((t) => t.sceneId === selectedScene.id);
              return (
                <>
                  <div className="sc-cont-head">
                    <div>
                      <h2>Scene {selectedScene.number} — {selectedScene.heading}</h2>
                      <p className="muted small">
                        {formatEighths(sceneEighths(p, selectedScene))} pages · {scTakes.length} logged takes · {scTakes.filter((t) => t.circled).length} circled
                      </p>
                    </div>
                    <button type="button" className="btn-sm primary" onClick={() => void exportFacingPdf()}>Download Facing Page PDF</button>
                  </div>

                  <div className="sc-cont-grid">
                    <label className="sc-field"><span>Story Day</span><input type="text" placeholder="e.g. Night 2" value={cont.storyDay ?? ''} disabled={!editable} onChange={(e) => updateContinuity(selectedScene.id, { storyDay: e.target.value })} /></label>
                    <label className="sc-field"><span>Time / Lighting Note</span><input type="text" placeholder="21:15 — tungsten bounce" value={cont.timeNote ?? ''} disabled={!editable} onChange={(e) => updateContinuity(selectedScene.id, { timeNote: e.target.value })} /></label>
                    <label className="sc-field sc-span-2"><span>Eyeline & Screen Direction</span><input type="text" placeholder="Maya looks R→L toward projector; Theo looks L→R" value={cont.eyeline ?? ''} disabled={!editable} onChange={(e) => updateContinuity(selectedScene.id, { eyeline: e.target.value })} /></label>
                    <label className="sc-field"><span>Wardrobe</span><textarea rows={3} placeholder="Jacket zipped/unzipped, sleeves, stains…" value={cont.wardrobe ?? ''} disabled={!editable} onChange={(e) => updateContinuity(selectedScene.id, { wardrobe: e.target.value })} /></label>
                    <label className="sc-field"><span>Hair & Makeup</span><textarea rows={3} placeholder="Sweat, blood, rain mist, scuffs…" value={cont.hairMakeup ?? ''} disabled={!editable} onChange={(e) => updateContinuity(selectedScene.id, { hairMakeup: e.target.value })} /></label>
                    <label className="sc-field"><span>Props & Action Match</span><textarea rows={3} placeholder="Hand holding glass, door ajar, cigarette length…" value={cont.props ?? ''} disabled={!editable} onChange={(e) => updateContinuity(selectedScene.id, { props: e.target.value })} /></label>
                    <label className="sc-field"><span>Dialogue Changes / Ad-libs</span><textarea rows={3} placeholder="Approved line trims or alt reads…" value={cont.dialogueChanges ?? ''} disabled={!editable} onChange={(e) => updateContinuity(selectedScene.id, { dialogueChanges: e.target.value })} /></label>
                    <label className="sc-field sc-span-2"><span>General Continuity Notes</span><textarea rows={3} placeholder="Matches into/out of adjacent scenes…" value={cont.notes ?? ''} disabled={!editable} onChange={(e) => updateContinuity(selectedScene.id, { notes: e.target.value })} /></label>
                  </div>

                  <section className="sc-card">
                    <div className="sc-card-head">
                      <h3>Continuity Reference Photos</h3>
                      <label className="btn-sm sc-upload-btn">
                        <span>+ Upload photo</span>
                        <input type="file" accept="image/*" hidden disabled={!editable} onChange={(e) => void addContinuityPhoto(selectedScene.id, e.target.files?.[0])} />
                      </label>
                    </div>
                    <div className="sc-photo-grid">
                      {(cont.photoIds ?? []).map((id) => (
                        <MediaThumb
                          key={id}
                          id={id}
                          alt={`Scene ${selectedScene.number} continuity`}
                          onClick={() => setPreviewPhotoId(id)}
                          onRemove={editable ? () => removeContinuityPhoto(selectedScene.id, id) : undefined}
                        />
                      ))}
                      {!(cont.photoIds?.length) && <p className="muted small">No continuity photos attached yet.</p>}
                    </div>
                  </section>

                  <section className="sc-card">
                    <h3>Logged Takes</h3>
                    <table className="sc-table">
                      <thead>
                        <tr><th>Shot</th><th>Take</th><th>Audio</th><th>Notes</th><th>Rating</th></tr>
                      </thead>
                      <tbody>
                        {scTakes.map((t) => (
                          <tr key={t.id} className={t.circled ? 'is-circled' : ''}>
                            <td className="sc-mono"><b>{t.slate}</b></td>
                            <td className="sc-mono">T{t.takeNumber}</td>
                            <td><span className={`sc-audio-badge ${t.mos ? 'is-mos' : 'is-sync'}`}>{t.mos ? 'MOS' : 'Sync'}</span></td>
                            <td className="small">{t.notes || '—'}</td>
                            <td>{t.circled ? '★ Circle' : (TAKE_STATUS_MAP[t.status]?.label ?? t.status)}</td>
                          </tr>
                        ))}
                        {!scTakes.length && <tr><td colSpan={5} className="muted center pad">No takes logged for Scene {selectedScene.number} yet.</td></tr>}
                      </tbody>
                    </table>
                  </section>
                </>
              );
            })() : <p className="muted pad">Select a scene to edit continuity notes.</p>}
          </main>
        </div>
      )}

      {view === 'dpr' && (
        <main className="sc-dpr-wrap">
          {!effectiveDprDayId || !dprProg ? (
            <p className="muted pad">Schedule at least one shoot day in the Stripboard to fill out a Daily Production Report.</p>
          ) : (
            <>
              <div className="sc-cont-head">
                <div>
                  <h2>Daily Progress Report — Day {dprProg.dayNumber} of {dprProg.dayCount}</h2>
                  <p className="muted small">{dprDay ? formatDate(dprDay.date) : ''} · {dprProg.percentPages.toDate}% of script pages shot to date</p>
                </div>
                <div className="sc-dpr-top-actions">
                  <button type="button" className="btn-sm primary" onClick={() => void exportDprPdf()}>Download DPR PDF</button>
                </div>
              </div>

              <section className="sc-card">
                <div className="sc-card-head">
                  <h3>Script & Shoot Progress</h3>
                  <button
                    type="button"
                    className="btn-sm"
                    disabled={!editable || !dprTakeSum.uniqueSetups}
                    onClick={() => update((dr) => { ensureDayReport(dr, effectiveDprDayId).setups = dprTakeSum.uniqueSetups; }, 'Sync setups from take log')}
                  >
                    Sync setups from today’s takes ({dprTakeSum.uniqueSetups})
                  </button>
                </div>
                <table className="sc-table sc-prog-table">
                  <thead>
                    <tr><th>Metric</th><th>In Script</th><th>Previous</th><th>Today</th><th>To Date</th><th>Remaining</th></tr>
                  </thead>
                  <tbody>
                    <tr><td><b>Scenes</b></td><td>{dprProg.scenes.inScript}</td><td>{dprProg.scenes.previous}</td><td className="sc-today">{dprProg.scenes.today}</td><td>{dprProg.scenes.toDate}</td><td>{dprProg.scenes.remaining}</td></tr>
                    <tr><td><b>Pages (eighths)</b></td><td>{formatEighths(dprProg.eighths.inScript)}</td><td>{formatEighths(dprProg.eighths.previous)}</td><td className="sc-today">{formatEighths(dprProg.eighths.today)}</td><td>{formatEighths(dprProg.eighths.toDate)}</td><td>{formatEighths(dprProg.eighths.remaining)}</td></tr>
                    <tr><td><b>Est. Screen Time (min)</b></td><td>{dprProg.minutes.inScript}</td><td>{dprProg.minutes.previous}</td><td className="sc-today">{dprProg.minutes.today}</td><td>{dprProg.minutes.toDate}</td><td>{dprProg.minutes.remaining}</td></tr>
                    <tr>
                      <td><b>Setups</b></td><td>{dprProg.setups.inScript}</td><td>{dprProg.setups.previous}</td>
                      <td className="sc-today">
                        <input
                          type="number"
                          min={0}
                          className="sc-num-sm"
                          disabled={!editable}
                          aria-label="Setups completed today"
                          value={dprReport.setups ?? 0}
                          onChange={(e) => update((dr) => { ensureDayReport(dr, effectiveDprDayId).setups = Math.max(0, Number(e.target.value) || 0); }, null)}
                        />
                      </td>
                      <td>{dprProg.setups.toDate}</td><td>{dprProg.setups.remaining}</td>
                    </tr>
                  </tbody>
                </table>
                <div className="sc-callout">
                  <strong>Est. Screen Time Today:</strong> {dprProg.minutes.today} min &nbsp;·&nbsp;
                  <strong>Actual Circled Runtime Today:</strong> {formatDurationSec(dprTakeSum.circledDurationSec) || '0:00'} ({dprTakeSum.circledTakes} circled / {dprTakeSum.totalTakes} total takes)
                </div>
              </section>

              <section className="sc-card">
                <h3>Actual Day Times</h3>
                <div className="sc-times-grid">
                  {TIME_FIELDS.map(({ key, label }) => (
                    <label key={key} className="sc-field">
                      <span>{label}</span>
                      <div className="sc-inline-action">
                        <input
                          type="time"
                          disabled={!editable}
                          value={dprReport.times?.[key] ?? ''}
                          onChange={(e) => update((dr) => { ensureDayReport(dr, effectiveDprDayId).times[key] = e.target.value; }, null)}
                        />
                        <button
                          type="button"
                          className="sc-bump-btn"
                          disabled={!editable}
                          onClick={() => update((dr) => { ensureDayReport(dr, effectiveDprDayId).times[key] = nowHHMM(); }, `Stamp ${label}`)}
                        >
                          Now
                        </button>
                      </div>
                    </label>
                  ))}
                </div>
              </section>

              <section className="sc-card">
                <div className="sc-card-head">
                  <h3>Scenes Worked Today</h3>
                  {unscheduledDprScenes.length > 0 && editable && (
                    <select
                      className="sc-add-scene-sel"
                      value=""
                      aria-label="Add unscheduled scene"
                      onChange={(e) => { if (e.target.value) setReportSceneStatus(effectiveDprDayId, e.target.value, 'partial', 1); }}
                    >
                      <option value="">+ Add unscheduled scene…</option>
                      {unscheduledDprScenes.map((s) => <option key={s.id} value={s.id}>Sc {s.number} — {s.heading}</option>)}
                    </select>
                  )}
                </div>
                <div className="sc-dpr-scenes">
                  {dprSceneIds.map((sid) => {
                    const sc = d.sceneById.get(sid);
                    if (!sc) return null;
                    const entry = (dprReport.scenes ?? []).find((x) => x.sceneId === sid);
                    const status: 'none' | 'partial' | 'complete' = entry?.status ?? 'none';
                    const fullE = sceneEighths(p, sc);
                    return (
                      <div key={sid} className="sc-dpr-scene-row">
                        <div className="sc-dpr-scene-info">
                          <span className="sc-strip-dot" style={{ background: stripColor(p, sc) }} />
                          <b>Sc {sc.number}</b>
                          <span>{sc.heading}</span>
                          <span className="muted small">({formatEighths(fullE)} pgs)</span>
                        </div>
                        <div className="sc-dpr-scene-ctrls">
                          {status === 'partial' && (
                            <label className="sc-eighths-edit">
                              <span>Eighths:</span>
                              <input
                                type="number"
                                min={1}
                                max={Math.max(fullE, 64)}
                                disabled={!editable}
                                value={entry?.eighths ?? 1}
                                onChange={(e) => setReportSceneStatus(effectiveDprDayId, sid, 'partial', Math.max(1, Number(e.target.value) || 1))}
                              />
                            </label>
                          )}
                          <div className="sc-seg">
                            <button type="button" className={status === 'none' ? 'active' : ''} disabled={!editable} onClick={() => setReportSceneStatus(effectiveDprDayId, sid, 'none')}>Not Shot</button>
                            <button type="button" className={status === 'partial' ? 'active' : ''} disabled={!editable} onClick={() => setReportSceneStatus(effectiveDprDayId, sid, 'partial', entry?.eighths ?? Math.max(1, Math.floor(fullE / 2)))}>Partial</button>
                            <button type="button" className={status === 'complete' ? 'active' : ''} disabled={!editable} onClick={() => setReportSceneStatus(effectiveDprDayId, sid, 'complete')}>Complete</button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  {dprSceneIds.length === 0 && <p className="muted small">No scenes assigned to this day yet.</p>}
                </div>
              </section>

              <section className="sc-card">
                <div className="sc-card-head">
                  <h3>Digital Media & DIT Backup</h3>
                  <button
                    type="button"
                    className="btn-sm"
                    disabled={!editable || !dprTakeSum.totalTakes}
                    onClick={() => update((dr) => {
                      const rep = ensureDayReport(dr, effectiveDprDayId);
                      const rolls = dprTakeSum.camRolls.length + dprTakeSum.bCamRolls.length;
                      rep.media = {
                        ...rep.media,
                        cards: rolls || dprTakeSum.soundRolls.length || rep.media.cards,
                        recordedMinutes: Math.round((dprTakeSum.totalDurationSec / 60) * 10) / 10,
                        notes: [
                          dprTakeSum.camRolls.length ? `Cam: ${dprTakeSum.camRolls.join(', ')}` : '',
                          dprTakeSum.bCamRolls.length ? `B-Cam: ${dprTakeSum.bCamRolls.join(', ')}` : '',
                          dprTakeSum.soundRolls.length ? `Sound: ${dprTakeSum.soundRolls.join(', ')}` : '',
                        ].filter(Boolean).join(' · ') || rep.media.notes,
                      };
                    }, 'Fill media from take log')}
                  >
                    Fill from today’s Take Log
                  </button>
                </div>
                <div className="sc-media-grid">
                  <label className="sc-field"><span>Cards</span><input type="number" min={0} disabled={!editable} value={dprReport.media?.cards ?? ''} onChange={(e) => update((dr) => { ensureDayReport(dr, effectiveDprDayId).media.cards = e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)); }, null)} /></label>
                  <label className="sc-field"><span>Gigabytes (GB)</span><input type="number" min={0} step="0.1" disabled={!editable} value={dprReport.media?.gigabytes ?? ''} onChange={(e) => update((dr) => { ensureDayReport(dr, effectiveDprDayId).media.gigabytes = e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)); }, null)} /></label>
                  <label className="sc-field"><span>Recorded Min</span><input type="number" min={0} step="0.1" disabled={!editable} value={dprReport.media?.recordedMinutes ?? ''} onChange={(e) => update((dr) => { ensureDayReport(dr, effectiveDprDayId).media.recordedMinutes = e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)); }, null)} /></label>
                  <label className="sc-check sc-backup-toggle">
                    <input type="checkbox" disabled={!editable} checked={!!dprReport.media?.backedUp} onChange={(e) => update((dr) => { ensureDayReport(dr, effectiveDprDayId).media.backedUp = e.target.checked; }, 'Toggle media backup status')} />
                    <span>Backed up ✓ (DIT verified)</span>
                  </label>
                </div>
                <label className="sc-field" style={{ marginTop: 8 }}>
                  <span>Media / Roll Notes</span>
                  <input type="text" disabled={!editable} placeholder="Dual RAID checksum verified, LTO copy pending…" value={dprReport.media?.notes ?? ''} onChange={(e) => update((dr) => { ensureDayReport(dr, effectiveDprDayId).media.notes = e.target.value; }, null)} />
                </label>
              </section>

              <section className="sc-card">
                <div className="sc-card-head">
                  <h3>Background / Extras</h3>
                  <button
                    type="button"
                    className="btn-sm"
                    disabled={!editable}
                    onClick={() => update((dr) => { ensureDayReport(dr, effectiveDprDayId).extras.push({ id: newId(), description: '', count: 1 }); }, 'Add extras row')}
                  >
                    + Add Extras
                  </button>
                </div>
                {(dprReport.extras ?? []).map((ex) => (
                  <div key={ex.id} className="sc-extras-row">
                    <input type="text" placeholder="Group (e.g. Diner patrons)" disabled={!editable} value={ex.description} onChange={(e) => update((dr) => { const row = ensureDayReport(dr, effectiveDprDayId).extras.find((x) => x.id === ex.id); if (row) row.description = e.target.value; }, null)} />
                    <input type="number" min={1} className="sc-num-sm" disabled={!editable} value={ex.count} onChange={(e) => update((dr) => { const row = ensureDayReport(dr, effectiveDprDayId).extras.find((x) => x.id === ex.id); if (row) row.count = Math.max(1, Number(e.target.value) || 1); }, null)} />
                    <button type="button" className="sc-del-btn" disabled={!editable} onClick={() => update((dr) => { const rep = ensureDayReport(dr, effectiveDprDayId); rep.extras = rep.extras.filter((x) => x.id !== ex.id); }, 'Remove extras row')}>×</button>
                  </div>
                ))}
                {!(dprReport.extras?.length) && <p className="muted small">No extras recorded.</p>}
              </section>

              <section className="sc-card">
                <h3>Delays, Injuries & Production Notes</h3>
                <textarea
                  rows={4}
                  disabled={!editable}
                  placeholder="Weather holds, meal penalties, equipment swaps, safety incidents, pickups needed…"
                  value={dprReport.notes ?? ''}
                  onChange={(e) => update((dr) => { ensureDayReport(dr, effectiveDprDayId).notes = e.target.value; }, null)}
                />
              </section>
            </>
          )}
        </main>
      )}
    </div>
  );
}

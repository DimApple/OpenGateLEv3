import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Draft } from 'immer';
import type {
  DerivedScene,
  PlanElement,
  PlanElementKind,
  PlanKey,
  PlanSet,
  Project,
  ScenePlan,
  ShotDiagram,
} from '../../model/types';
import { newId } from '../../model/ids';
import { showDistance, storeDistance } from '../../model/units';
import { useDerived, useProject, useStore } from '../../store/project';
import { getMedia, putMedia, useMediaUrl } from '../../store/media';
import { canEdit, useSync } from '../../sync/state';
import { sceneCast } from '../../script/derive';
import { sceneLocation } from '../../schedule/callsheet';
import { syncPlanGear } from '../../budget/gear';
import { download, safeName } from '../../io/files';
import { isPdf, pdfFirstPageImage } from '../../io/pdfImage';
import { prepareImage } from '../storyboard/images';
import { blankShot } from '../ShotsTab';
import { shotPlansPdf, type PlanPage } from '../../pdf/shotPlansPdf';
import { designerPng } from '../../visualize/designerExport';
import { planPng, scaleBar } from '../../visualize/planImage';
import {
  KIND_LABEL,
  fovDeg,
  newElement,
  newPlan,
  newPresetElement,
  nextCameraLetter,
  sensorOf,
  shotTypeFor,
  syncMoveFrames,
} from '../../visualize/plan';
import {
  actorColor,
  actorSize,
  characterKey,
  copyDiagram,
  diagramOf,
  footprint,
  isFurniture,
  newSet,
  nextCharacterColor,
  placeLabels,
  placedSetElements,
  planOf,
  setById,
  setNameFrom,
  storyboardPlan,
} from '../../visualize/openplot';
import {
  beamPoints,
  beamStops,
  doorClosedPath,
  doorSwingPath,
  isSized,
  lightStops,
  nearestCorner,
  resizeTo,
  roomWalls,
  sightReach,
  snapIntoWall,
  snapWallLength,
  snapWallMove,
  wallBetween,
  wallLengthFt,
} from '../../visualize/planShapes';
import { effectiveLight } from '../../visualize/fixtures';
import { isInfrastructurePower, powerLoadSummary } from '../../visualize/power';
import { DEFAULT_METER_SETTINGS, measureLightAt } from '../../visualize/lightMeter';
import {
  GripSymbolGraphic,
  LightSymbolGraphic,
  MeterSymbolGraphic,
  PowerSymbolGraphic,
  PropSymbolGraphic,
  SupportSymbolGraphic,
} from '../../visualize/planSymbols';
import { useUnits } from '../../components/NumberInput';
import { openActions } from '../../components/ActionSheet';
import { askConfirm, askText } from '../../components/dialogs';
import { Empty, Modal, toast } from '../../components/common';
import { MoreMenu } from '../../components/More';
import { usePhone } from '../../ui/responsive';
import { isPalm, notePointer } from '../../ui/pen';
import { OpenPlotPalette, layerOf, type CanvasMode, type LayerKey, type PaletteTab } from './OpenPlotPalette';
import { OpenPlotInspector, SetPanel, ShotPanel } from './OpenPlotInspector';

interface Pt { x: number; y: number }
interface ViewBox { x: number; y: number; w: number; h: number }

const DEFAULT_VB: ViewBox = { x: -12, y: -9, w: 36, h: 24 };
const snapFt = (n: number, on: boolean) => (on ? Math.round(n * 2) / 2 : Math.round(n * 10) / 10);
const degBetween = (a: Pt, b: Pt) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
const cleanSvgId = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '');

type DragState =
  | { kind: 'pan'; startClient: Pt; startVb: ViewBox }
  | { kind: 'el'; id: string; source: 'set' | 'shot'; offset: Pt; movedProp: boolean }
  | { kind: 'rot'; id: string; source: 'set' | 'shot'; center: Pt; movedProp: boolean }
  | { kind: 'size'; id: string; source: 'set' | 'shot'; side: 'length' | 'depth'; orig: { x: number; y: number; w: number; h: number; rot: number } }
  | { kind: 'key'; id: string; index: number }
  | { kind: 'bg'; startPt: Pt; startPos: Pt }
  | { kind: 'wall'; a: Pt; b: Pt }
  | { kind: 'measure'; a: Pt; b: Pt };

type DragUndoSnapshot =
  | {
      kind: 'el';
      id: string;
      source: 'set' | 'shot';
      label: string;
      before: { x: number; y: number; rot: number; w?: number; h?: number; path?: PlanKey[] };
    }
  | {
      kind: 'furniture';
      id: string;
      label: string;
      before: { x: number; y: number; rot: number };
      hadMoved: boolean;
    }
  | {
      kind: 'bg';
      label: string;
      before: { x: number; y: number };
    };

export function ShotDesignerTab() {
  const p = useProject();
  const d = useDerived();
  const update = useStore((s) => s.update);
  useSync();
  const ro = !canEdit('plans');
  const phone = usePhone();
  const dist = useUnits().distance;

  if (!d.scenes.length) {
    return (
      <Empty title="No scenes yet">
        <p className="muted">Write or import a script, then block each scene here.</p>
      </Empty>
    );
  }

  return <ShotDesignerStudio p={p} d={d} update={update} ro={ro} phone={phone} dist={dist} />;
}

function ShotDesignerStudio({
  p,
  d,
  update,
  ro,
  phone,
  dist,
}: {
  p: Project;
  d: { scenes: DerivedScene[]; sceneById: Map<string, DerivedScene> };
  update: (recipe: (draft: Draft<Project>) => void, label?: string | null) => void;
  ro: boolean;
  phone: boolean;
  dist: 'ft' | 'm';
}) {
  const [sceneId, setSceneId] = useState<string>(() => d.scenes[0]?.id ?? '');
  const scene = useMemo(
    () => d.sceneById.get(sceneId) ?? d.scenes[0],
    [d.sceneById, d.scenes, sceneId],
  );
  useEffect(() => {
    if (scene && scene.id !== sceneId) setSceneId(scene.id);
  }, [scene, sceneId]);

  const shots = useMemo(() => (p.shots ?? []).filter((s) => s.sceneId === scene.id), [p.shots, scene.id]);
  const [shotId, setShotId] = useState<string>('');
  const [layer, setLayer] = useState<'shot' | 'set' | 'scene'>('shot');

  useEffect(() => {
    if (layer === 'shot') {
      if (!shots.length) setShotId('');
      else if (!shots.some((s) => s.id === shotId)) setShotId(shots[0].id);
    }
  }, [shots, shotId, layer]);

  const plan = useMemo(() => planOf(p, scene.id), [p, scene.id]);
  const set = useMemo(() => (plan?.setId ? setById(p, plan.setId) : undefined), [p, plan?.setId]);
  const activeShot = useMemo(() => shots.find((s) => s.id === shotId) ?? shots[0], [shots, shotId]);
  const foundDiagram = useMemo(
    () => (activeShot ? diagramOf(p, activeShot.id, plan) : undefined),
    [p, activeShot, plan],
  );
  const diagram = foundDiagram?.diagram;
  const onSet = layer === 'set';
  const onSceneLegacy = layer === 'scene';

  // Studio panels & canvas tool state
  const [leftOpen, setLeftOpen] = useState(!phone);
  const [paletteTab, setPaletteTab] = useState<PaletteTab>('add');
  const [rightOpen, setRightOpen] = useState(!phone);
  const [mode, setMode] = useState<CanvasMode>('select');
  const [hiddenLayers, setHiddenLayers] = useState<Set<LayerKey>>(() => new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedSource, setSelectedSource] = useState<'set' | 'shot'>('shot');
  const [movePos, setMovePos] = useState(0);

  // Canvas View Options
  const [showBeams, setShowBeams] = useState(true);
  const [showPower, setShowPower] = useState(true);
  const [showMeters, setShowMeters] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [snap, setSnap] = useState(true);
  const [showSpecs, setShowSpecs] = useState(true);
  const [showWallDims, setShowWallDims] = useState(true);
  const [showCompass, setShowCompass] = useState(true);

  // Cable & Live Meter tool state
  const [cablePickId, setCablePickId] = useState<string | null>(null);
  const [cableHoverPt, setCableHoverPt] = useState<Pt | null>(null);
  const [meterHoverPt, setMeterHoverPt] = useState<Pt | null>(null);

  // Day/Night canvas ambience (persisted on ShotDiagram or ScenePlan; default Day)
  const ambience: 'day' | 'night' = onSet
    ? (plan?.ambience ?? 'day')
    : (diagram?.ambience ?? plan?.ambience ?? 'day');

  // Room builder modal & New shot modal
  const [roomModalOpen, setRoomModalOpen] = useState(false);
  const [roomW, setRoomW] = useState(18);
  const [roomH, setRoomH] = useState(14);
  const [newShotOpen, setNewShotOpen] = useState(false);
  const [newShotNum, setNewShotNum] = useState('');
  const [copyShotFrom, setCopyShotFrom] = useState('');

  // Floor plan measurement / move state
  const [measuringBg, setMeasuringBg] = useState(false);
  const [bgMeasurePts, setBgMeasurePts] = useState<Pt[]>([]);
  const [movingBg, setMovingBg] = useState(false);
  const [liveMeasure, setLiveMeasure] = useState<{ a: Pt; b: Pt } | null>(null);
  const [wallPreview, setWallPreview] = useState<{ a: Pt; b: Pt } | null>(null);

  // SVG viewport state
  const [vb, setVb] = useState<ViewBox>(DEFAULT_VB);
  const zoomPct = Math.round((DEFAULT_VB.w / Math.max(1, vb.w)) * 100);
  const svgRef = useRef<SVGSVGElement>(null);
  const bgInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const dragUndoRef = useRef<DragUndoSnapshot | null>(null);
  const hasDraggedRef = useRef(false);
  const pinchRef = useRef<{ dist: number; vb: ViewBox } | null>(null);
  const touchPtsRef = useRef<Map<number, Pt>>(new Map());
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Clear transient selections when switching scene/shot/layer
  useEffect(() => {
    setSelectedId(null);
    setMovePos(0);
    setLiveMeasure(null);
    setWallPreview(null);
    setCablePickId(null);
    setCableHoverPt(null);
    setMeterHoverPt(null);
    if (onSet && (mode === 'cable' || mode === 'meter')) setMode('select');
  }, [scene.id, shotId, layer]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (mode !== 'cable') {
      setCablePickId(null);
      setCableHoverPt(null);
    }
    if (mode !== 'meter') {
      setMeterHoverPt(null);
    }
  }, [mode]);

  const bgId = set?.backgroundId ?? plan?.backgroundId;
  const bgWidth = set?.bgWidth ?? plan?.bgWidth ?? 40;
  const bgOpacity = set?.bgOpacity ?? plan?.bgOpacity ?? 0.6;
  const bgPos = {
    x: set?.bgX ?? 0,
    y: set?.bgY ?? 0,
  };
  const bgUrl = useMediaUrl(bgId);
  const [bgAspect, setBgAspect] = useState(0.75);
  useEffect(() => {
    if (!bgUrl) return;
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0) setBgAspect(img.naturalHeight / img.naturalWidth);
    };
    img.src = bgUrl;
  }, [bgUrl]);

  // Elements visible on current layer
  const setPlaced = useMemo(() => {
    if (!set) return [] as PlanElement[];
    return onSet ? set.elements : placedSetElements(set, diagram?.moved, diagram?.doors);
  }, [set, diagram, onSet]);

  const setIds = useMemo(() => new Set((set?.elements ?? []).map((x) => x.id)), [set?.elements]);

  const shotElements = useMemo(() => {
    if (onSet) return [] as PlanElement[];
    if (onSceneLegacy) return plan?.elements ?? [];
    return diagram?.elements ?? [];
  }, [onSet, onSceneLegacy, plan?.elements, diagram?.elements]);

  const allElements = useMemo(() => {
    if (onSet) return setPlaced;
    return [...setPlaced, ...shotElements];
  }, [onSet, setPlaced, shotElements]);

  const visibleElements = useMemo(
    () => allElements.filter((e) => !hiddenLayers.has(layerOf(e.kind))),
    [allElements, hiddenLayers],
  );

  // Power distribution summary & Light meter probe readings
  const powerSummary = useMemo(() => powerLoadSummary(allElements), [allElements]);

  const meterReadings = useMemo(() => {
    const map = new Map<string, ReturnType<typeof measureLightAt>>();
    for (const el of allElements) {
      if (el.kind === 'meter') {
        map.set(
          el.id,
          measureLightAt(el, allElements, {
            iso: el.meterIso ?? DEFAULT_METER_SETTINGS.iso,
            shutterDenom: el.meterShutter ?? DEFAULT_METER_SETTINGS.shutterDenom,
            unit: el.meterUnit ?? DEFAULT_METER_SETTINGS.unit,
          }),
        );
      }
    }
    return map;
  }, [allElements]);

  const liveHoverReading = useMemo(() => {
    if (mode !== 'meter' || !meterHoverPt) return null;
    return measureLightAt(meterHoverPt, allElements, DEFAULT_METER_SETTINGS);
  }, [mode, meterHoverPt, allElements]);

  const cablePickEl = useMemo(
    () => (cablePickId ? allElements.find((x) => x.id === cablePickId) : undefined),
    [cablePickId, allElements],
  );

  const colors = p.characterColors ?? {};
  const characters = useMemo(() => sceneCast(p, scene), [p, scene]);

  const selectedEl = useMemo(() => {
    if (!selectedId) return undefined;
    if (onSet) return setPlaced.find((x) => x.id === selectedId);
    if (selectedSource === 'shot') return shotElements.find((x) => x.id === selectedId) ?? setPlaced.find((x) => x.id === selectedId);
    return setPlaced.find((x) => x.id === selectedId) ?? shotElements.find((x) => x.id === selectedId);
  }, [selectedId, selectedSource, onSet, shotElements, setPlaced]);

  const selectedFromSet = useMemo(() => {
    if (!selectedEl) return false;
    return onSet || setIds.has(selectedEl.id);
  }, [selectedEl, onSet, setIds]);

  // Ensure plan & set exist inside Immer mutations
  const ensurePlan = (dDraft: Draft<Project>): ScenePlan => {
    const list = (dDraft.plans ??= []);
    let pl = list.find((x) => x.sceneId === scene.id);
    if (!pl) {
      pl = newPlan(scene.id);
      list.push(pl);
    }
    return pl;
  };

  const ensureSet = (dDraft: Draft<Project>, pl: ScenePlan): PlanSet => {
    const sets = (dDraft.sets ??= []);
    let st = pl.setId ? sets.find((s) => s.id === pl.setId) : undefined;
    if (!st) {
      const loc = sceneLocation(dDraft as Project, scene);
      st = newSet(setNameFrom(scene.set) || `Scene ${scene.number} Set`, loc?.id);
      sets.push(st);
      pl.setId = st.id;
    }
    return st;
  };

  const ensureShotDiagram = (pl: ScenePlan, sid: string): ShotDiagram => {
    const map = (pl.shots ??= {});
    if (!map[sid]) map[sid] = { elements: [] };
    return map[sid];
  };

  const ensureActiveShotId = useCallback(
    (dDraft: Draft<Project>): string => {
      if (activeShot) return activeShot.id;
      const list = (dDraft.shots ??= []);
      const existing = list.find((s) => s.sceneId === scene.id);
      if (existing) return existing.id;
      const created = blankShot(scene.id, list.length, `${scene.number}A`);
      list.push(created);
      return created.id;
    },
    [activeShot, scene.id, scene.number],
  );

  const editTarget = (
    fn: (args: { draft: Draft<Project>; plan: ScenePlan; set?: PlanSet; diagram?: ShotDiagram; sid?: string }) => void,
    label: string | null = 'Edit plan',
  ) => {
    if (ro) return;
    let createdShotId: string | null = null;
    update((draft) => {
      const pl = ensurePlan(draft);
      const st = pl.setId ? (draft.sets ?? []).find((s) => s.id === pl.setId) : undefined;
      if (onSet) {
        const ensured = ensureSet(draft, pl);
        fn({ draft, plan: pl, set: ensured });
      } else if (onSceneLegacy) {
        fn({ draft, plan: pl, set: st });
      } else {
        const sid = ensureActiveShotId(draft);
        if (!activeShot) createdShotId = sid;
        const dg = ensureShotDiagram(pl, sid);
        fn({ draft, plan: pl, set: st, diagram: dg, sid });
      }
      syncPlanGear(draft);
    }, label);
    if (createdShotId) setShotId(createdShotId);
  };

  const centerOfView = (): Pt => ({
    x: snapFt(vb.x + vb.w / 2, snap),
    y: snapFt(vb.y + vb.h / 2, snap),
  });

  const addElement = (kind: PlanElementKind, at?: Pt, presetId?: string) => {
    if (ro) return;
    const pt = at ?? centerOfView();
    const isInfra = kind === 'power' && isInfrastructurePower({ kind: 'power', preset: presetId, powerType: presetId });
    const goesToSet = onSet || kind === 'wall' || kind === 'door' || kind === 'window' || isInfra;

    let newItem: PlanElement | null = null;
    let autoCreatedShot: string | null = null;

    update((draft) => {
      const pl = ensurePlan(draft);
      if (goesToSet) {
        const st = ensureSet(draft, pl);
        const created = presetId && (kind === 'prop' || kind === 'power')
          ? newPresetElement(kind, presetId, pt.x, pt.y)
          : newElement(kind, pt.x, pt.y, { ...pl, elements: st.elements });
        if (created.kind === 'door' || created.kind === 'window') {
          const into = snapIntoWall(created, pt, st.elements.filter((x) => x.kind === 'wall'));
          if (into) Object.assign(created, into);
        }
        newItem = created;
        st.elements.push(created);
      } else if (onSceneLegacy) {
        const created = presetId && (kind === 'light' || kind === 'grip' || kind === 'support' || kind === 'power' || kind === 'prop')
          ? newPresetElement(kind, presetId, pt.x, pt.y)
          : newElement(kind, pt.x, pt.y, pl);
        if (created.kind === 'camera') {
          created.label = `Camera ${nextCameraLetter(pl)}`;
        }
        newItem = created;
        pl.elements.push(created);
      } else {
        const sid = ensureActiveShotId(draft);
        if (!activeShot) autoCreatedShot = sid;
        const dg = ensureShotDiagram(pl, sid);
        const created = presetId && (kind === 'light' || kind === 'grip' || kind === 'support' || kind === 'power' || kind === 'prop')
          ? newPresetElement(kind, presetId, pt.x, pt.y)
          : newElement(kind, pt.x, pt.y, { ...pl, elements: dg.elements });
        if (created.kind === 'camera') {
          created.label = `Camera ${nextCameraLetter(pl, dg.elements)}`;
          created.shotId = sid;
          const s = (draft.shots ?? []).find((x) => x.id === sid);
          if (s && !s.lens) {
            s.lens = `${created.focal}mm`;
            s.shotType ||= shotTypeFor(created.focal ?? 35);
          }
        }
        if (created.kind === 'actor' && characters.length) {
          const usedChars = new Set(dg.elements.filter((x) => x.kind === 'actor').map((x) => x.character));
          const ch = characters.find((c) => !usedChars.has(c)) ?? characters[0];
          if (ch) {
            created.character = ch;
            created.label = ch;
            if (!draft.characterColors?.[characterKey(ch)]) {
              (draft.characterColors ??= {})[characterKey(ch)] = nextCharacterColor(draft);
            }
          }
        }
        newItem = created;
        dg.elements.push(created);
      }
      syncPlanGear(draft);
    }, `Add ${KIND_LABEL[kind]}`);

    if (autoCreatedShot) setShotId(autoCreatedShot);
    if (newItem) {
      const added: PlanElement = newItem;
      setSelectedId(added.id);
      setSelectedSource(goesToSet ? 'set' : 'shot');
      if (!phone) setRightOpen(true);
      if (goesToSet && !onSet) {
        toast(`Added ${added.label || KIND_LABEL[kind]} to Set`);
      }
      const lk = layerOf(added.kind);
      if (hiddenLayers.has(lk)) {
        setHiddenLayers((prev) => {
          const next = new Set(prev);
          next.delete(lk);
          return next;
        });
      }
    }
  };

  const updateElement = (id: string, source: 'set' | 'shot', patch: Partial<PlanElement>, label: string | null = 'Edit element') => {
    if (ro) return;
    editTarget(({ draft, set: st, plan: pl, diagram: dg, sid }) => {
      if (onSet) {
        if (!st) return;
        const target = st.elements.find((e) => e.id === id);
        if (target) Object.assign(target, patch);
        return;
      }
      if (onSceneLegacy) {
        const target = pl.elements.find((e) => e.id === id);
        if (target) Object.assign(target, patch);
        return;
      }
      if (!dg) return;
      if (source === 'set') {
        const base = st?.elements.find((e) => e.id === id);
        if (base && isFurniture(base) && (patch.x !== undefined || patch.y !== undefined || patch.rot !== undefined)) {
          const cur = dg.moved?.[id] ?? { x: base.x, y: base.y, rot: base.rot };
          (dg.moved ??= {})[id] = {
            x: patch.x ?? cur.x,
            y: patch.y ?? cur.y,
            rot: patch.rot ?? cur.rot,
          };
        }
        return;
      }
      const target = dg.elements.find((e) => e.id === id);
      if (target) {
        Object.assign(target, patch);
        if (target.kind === 'camera') {
          const sidToSync = target.shotId ?? sid;
          const s = sidToSync ? (draft.shots ?? []).find((x) => x.id === sidToSync) : undefined;
          if (s) {
            if ('focal' in patch && target.focal) {
              s.lens = `${target.focal}mm`;
              s.shotType = s.shotType || shotTypeFor(target.focal);
            }
            if ('path' in patch && target.path?.length && !s.move) s.move = 'Track';
            if ('path' in patch) syncMoveFrames(draft, s.id, (target.path?.length ?? 0) + 1);
          }
        }
      }
    }, label);
  };

  const deleteElement = (id: string, source: 'set' | 'shot') => {
    if (ro) return;
    editTarget(({ draft, set: st, plan: pl, diagram: dg, sid }) => {
      const clearDanglingPower = (els?: PlanElement[]) => {
        if (!els) return;
        for (const el of els) {
          if (el.powerSourceId === id) el.powerSourceId = undefined;
        }
      };

      if ((source === 'set' || onSet) && st) {
        st.elements = st.elements.filter((e) => e.id !== id);
        clearDanglingPower(st.elements);
        clearDanglingPower(pl.elements);
        for (const dItem of Object.values(pl.shots ?? {})) clearDanglingPower(dItem.elements);
      } else if (onSceneLegacy) {
        pl.elements = pl.elements.filter((e) => e.id !== id);
        clearDanglingPower(pl.elements);
      } else if (dg) {
        const target = dg.elements.find((e) => e.id === id);
        dg.elements = dg.elements.filter((e) => e.id !== id);
        clearDanglingPower(dg.elements);
        if (target?.kind === 'camera' && (target.shotId ?? sid)) {
          syncMoveFrames(draft, (target.shotId ?? sid)!, 1);
        }
      }
    }, 'Delete element');
    if (selectedId === id) setSelectedId(null);
    if (cablePickId === id) setCablePickId(null);
  };

  const duplicateSelected = () => {
    if (ro || !selectedEl) return;
    if (selectedFromSet && !onSet) {
      toast('Switch to Set to duplicate walls or set furniture');
      return;
    }
    const copy: PlanElement = {
      ...selectedEl,
      id: newId(),
      x: snapFt(selectedEl.x + 1.5, snap),
      y: snapFt(selectedEl.y + 1.5, snap),
      path: undefined,
      label: selectedEl.kind === 'camera'
        ? `Camera ${nextCameraLetter(plan ?? newPlan(scene.id), shotElements)}`
        : selectedEl.label,
    };
    editTarget(({ set: st, plan: pl, diagram: dg }) => {
      if (onSet && st) st.elements.push(copy);
      else if (onSceneLegacy) pl.elements.push(copy);
      else if (dg) dg.elements.push(copy);
    }, 'Duplicate');
    setSelectedId(copy.id);
    setSelectedSource(onSet ? 'set' : 'shot');
  };

  // Toggle Day / Night canvas ambience
  const toggleAmbience = () => {
    const next: 'day' | 'night' = ambience === 'night' ? 'day' : 'night';
    if (ro) return;
    update((draft) => {
      const pl = ensurePlan(draft);
      if (onSet) {
        pl.ambience = next;
      } else {
        const sid = ensureActiveShotId(draft);
        const dg = ensureShotDiagram(pl, sid);
        dg.ambience = next;
      }
    }, `${next === 'night' ? 'Night' : 'Day'} ambience`);
  };

  // Fit viewport cleanly around all visible elements + floorplan
  const fitToView = useCallback(() => {
    const pts = visibleElements.flatMap((e) => [
      { x: e.x - (e.w ?? 2) / 2, y: e.y - (e.h ?? 2) / 2 },
      { x: e.x + (e.w ?? 2) / 2, y: e.y + (e.h ?? 2) / 2 },
      ...(e.path ?? []),
    ]);
    if (bgId) {
      pts.push(bgPos, { x: bgPos.x + bgWidth, y: bgPos.y + bgWidth * bgAspect });
    }
    if (!pts.length) {
      setVb(DEFAULT_VB);
      return;
    }
    const xs = pts.map((q) => q.x);
    const ys = pts.map((q) => q.y);
    const pad = 6;
    const minX = Math.min(...xs) - pad;
    const maxX = Math.max(...xs) + pad;
    const minY = Math.min(...ys) - pad;
    const maxY = Math.max(...ys) + pad;
    const w = Math.max(18, maxX - minX);
    const h = Math.max(12, maxY - minY);
    const aspect = svgRef.current ? svgRef.current.clientWidth / Math.max(1, svgRef.current.clientHeight) : 1.5;
    if (w / h < aspect) {
      const nw = h * aspect;
      setVb({ x: minX - (nw - w) / 2, y: minY, w: nw, h });
    } else {
      const nh = w / aspect;
      setVb({ x: minX, y: minY - (nh - h) / 2, w, h: nh });
    }
  }, [visibleElements, bgId, bgPos, bgWidth, bgAspect]);

  const zoomBy = (factor: number, focalPt?: Pt) => {
    setVb((cur) => {
      const nw = Math.max(6, Math.min(180, cur.w * factor));
      const nh = (cur.h / cur.w) * nw;
      const cx = focalPt ? focalPt.x : cur.x + cur.w / 2;
      const cy = focalPt ? focalPt.y : cur.y + cur.h / 2;
      const rx = (cx - cur.x) / cur.w;
      const ry = (cy - cur.y) / cur.h;
      return { x: cx - rx * nw, y: cy - ry * nh, w: nw, h: nh };
    });
  };

  // Screen client coords -> SVG world coords (feet)
  const clientToSvg = (cx: number, cy: number): Pt => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return {
      x: vb.x + ((cx - rect.left) / Math.max(1, rect.width)) * vb.w,
      y: vb.y + ((cy - rect.top) / Math.max(1, rect.height)) * vb.h,
    };
  };

  // Cable connection handler in Cable (C) mode
  const handleCableClick = (el: PlanElement) => {
    if (ro || onSet) return;
    if (el.kind !== 'light' && el.kind !== 'power') {
      toast('Cable tool connects Lights or Distros to Power Sources');
      return;
    }
    if (!cablePickEl) {
      setCablePickId(el.id);
      return;
    }
    if (cablePickEl.id === el.id) {
      setCablePickId(null);
      return;
    }

    let sourceEl: PlanElement | undefined;
    let loadEl: PlanElement | undefined;
    if (cablePickEl.kind === 'light' && el.kind === 'power') {
      loadEl = cablePickEl;
      sourceEl = el;
    } else if (cablePickEl.kind === 'power' && el.kind === 'light') {
      sourceEl = cablePickEl;
      loadEl = el;
    } else if (cablePickEl.kind === 'power' && el.kind === 'power') {
      // Connect child distro/lunchbox to clicked upstream power source (or vice versa if child is infra? don't plug wall outlet into distro)
      if (!isInfrastructurePower(cablePickEl)) {
        loadEl = cablePickEl;
        sourceEl = el;
      } else if (!isInfrastructurePower(el)) {
        loadEl = el;
        sourceEl = cablePickEl;
      }
    }

    if (!sourceEl || !loadEl) {
      toast('Pick one light/distro and one power source');
      setCablePickId(el.id);
      return;
    }

    // Prevent cycles when daisy-chaining power elements
    if (loadEl.kind === 'power') {
      const seen = new Set<string>([loadEl.id]);
      let curId = sourceEl.powerSourceId;
      while (curId) {
        if (seen.has(curId)) {
          toast('Cannot create a circular power loop');
          return;
        }
        seen.add(curId);
        curId = allElements.find((x) => x.id === curId)?.powerSourceId;
      }
      if (setIds.has(loadEl.id) && !onSet) {
        toast('Built-in set outlets cannot be fed from shot generators');
        return;
      }
    }

    updateElement(loadEl.id, setIds.has(loadEl.id) ? 'set' : 'shot', { powerSourceId: sourceEl.id }, 'Connect power cable');
    toast(`Plugged ${loadEl.label} into ${sourceEl.label}`);
    // Keep source selected if user started from power source so they can plug multiple lights rapidly
    if (cablePickEl.kind === 'light') setCablePickId(null);
  };

  // Pointer handlers on canvas
  const onCanvasPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    notePointer(e);
    if (isPalm(e)) return;
    if (e.button === 2) return;

    const pt = clientToSvg(e.clientX, e.clientY);

    if (e.pointerType === 'touch') {
      touchPtsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPtsRef.current.size === 2) {
        const [p1, p2] = [...touchPtsRef.current.values()];
        pinchRef.current = { dist: Math.hypot(p2.x - p1.x, p2.y - p1.y), vb };
        dragRef.current = null;
        dragUndoRef.current = null;
        clearTimeout(longPressTimerRef.current);
        return;
      }
    }

    if (measuringBg) {
      const nextPts = [...bgMeasurePts, pt];
      if (nextPts.length >= 2) {
        const measuredFt = Math.hypot(nextPts[1].x - nextPts[0].x, nextPts[1].y - nextPts[0].y);
        setMeasuringBg(false);
        setBgMeasurePts([]);
        if (measuredFt > 0.2) {
          void askText('Real length of that line?', {
            placeholder: dist === 'm' ? 'e.g. 3.5' : 'e.g. 12',
            confirmLabel: 'Scale floor plan',
          }).then((val) => {
            const num = val ? Number(val) : NaN;
            if (!Number.isFinite(num) || num <= 0) return;
            const targetFt = storeDistance(num, dist);
            const scale = targetFt / measuredFt;
            editTarget(({ set: st, plan: pl }) => {
              if (st) st.bgWidth = (st.bgWidth ?? 40) * scale;
              else pl.bgWidth = (pl.bgWidth ?? 40) * scale;
            }, 'Calibrate floor plan');
          });
        }
      } else {
        setBgMeasurePts(nextPts);
      }
      return;
    }

    if (movingBg && bgId) {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragUndoRef.current = { kind: 'bg', label: 'Move floor plan', before: { x: bgPos.x, y: bgPos.y } };
      dragRef.current = { kind: 'bg', startPt: pt, startPos: bgPos };
      hasDraggedRef.current = false;
      return;
    }

    if (mode === 'cable') {
      setCablePickId(null);
      return;
    }

    if (mode === 'meter') {
      if (!ro && !onSet) {
        const snapped = { x: snapFt(pt.x, snap), y: snapFt(pt.y, snap) };
        addElement('meter', snapped);
      }
      return;
    }

    if (mode === 'measure') {
      e.currentTarget.setPointerCapture(e.pointerId);
      const snapped = snap ? { x: snapFt(pt.x, true), y: snapFt(pt.y, true) } : pt;
      dragRef.current = { kind: 'measure', a: snapped, b: snapped };
      setLiveMeasure({ a: snapped, b: snapped });
      return;
    }

    if (mode === 'wall' && !ro) {
      e.currentTarget.setPointerCapture(e.pointerId);
      const wallsNow = (set?.elements ?? []).filter((x) => x.kind === 'wall');
      const snappedPt = nearestCorner(pt, wallsNow) ?? { x: snapFt(pt.x, snap), y: snapFt(pt.y, snap) };
      dragRef.current = { kind: 'wall', a: snappedPt, b: snappedPt };
      setWallPreview({ a: snappedPt, b: snappedPt });
      return;
    }

    // Background click -> pan + deselect on click release
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { kind: 'pan', startClient: { x: e.clientX, y: e.clientY }, startVb: vb };
    hasDraggedRef.current = false;
  };

  const onElementPointerDown = (e: React.PointerEvent, el: PlanElement, source: 'set' | 'shot') => {
    notePointer(e);
    if (isPalm(e)) return;
    if (movingBg || measuringBg) return;

    if (mode === 'wall' || mode === 'measure' || mode === 'meter') return;

    e.stopPropagation();

    if (mode === 'cable') {
      handleCableClick(el);
      return;
    }

    if (mode !== 'select') return;

    setSelectedId(el.id);
    setSelectedSource(source);
    if (!phone) setRightOpen(true);

    if (e.button === 2) {
      openElementMenu(el, source, { x: e.clientX, y: e.clientY });
      return;
    }

    if (e.pointerType === 'touch') {
      const cx = e.clientX;
      const cy = e.clientY;
      longPressTimerRef.current = setTimeout(() => {
        dragRef.current = null;
        dragUndoRef.current = null;
        openElementMenu(el, source, { x: cx, y: cy });
      }, 480);
    }

    const lockDrag = ro || (source === 'set' && !onSet && !isFurniture(el));
    if (lockDrag) return;

    const pt = clientToSvg(e.clientX, e.clientY);
    svgRef.current?.setPointerCapture(e.pointerId);
    const movedProp = source === 'set' && !onSet && isFurniture(el);
    dragUndoRef.current = movedProp
      ? {
          kind: 'furniture',
          id: el.id,
          label: 'Move furniture',
          before: { x: el.x, y: el.y, rot: el.rot },
          hadMoved: !!diagram?.moved?.[el.id],
        }
      : {
          kind: 'el',
          id: el.id,
          source,
          label: 'Move',
          before: { x: el.x, y: el.y, rot: el.rot, w: el.w, h: el.h },
        };
    dragRef.current = {
      kind: 'el',
      id: el.id,
      source,
      offset: { x: pt.x - el.x, y: pt.y - el.y },
      movedProp,
    };
    hasDraggedRef.current = false;
  };

  const openElementMenu = (el: PlanElement, source: 'set' | 'shot', pos: { x: number; y: number }) => {
    openActions(el.label || KIND_LABEL[el.kind], [
      ...(source === 'set' && !onSet && el.kind === 'door'
        ? [{
            label: el.closed ? 'Open door in this shot' : 'Shut door in this shot',
            run: () => toggleShotDoor(el.id),
          }]
        : []),
      ...(!ro && !(source === 'set' && !onSet)
        ? [
            { label: 'Rotate +45°', run: () => updateElement(el.id, source, { rot: ((el.rot ?? 0) + 45) % 360 }, 'Rotate') },
            ...(el.kind === 'light' && el.powerSourceId
              ? [{ label: 'Unplug power', run: () => updateElement(el.id, source, { powerSourceId: undefined }, 'Unplug') }]
              : []),
            { label: 'Duplicate', run: duplicateSelected },
            { label: 'Delete', danger: true, run: () => deleteElement(el.id, source) },
          ]
        : []),
      ...(source === 'set' && !onSet
        ? [{ label: 'Edit on Set layer', run: () => { setLayer('set'); setSelectedId(el.id); setSelectedSource('set'); } }]
        : []),
    ], pos);
  };

  const toggleShotDoor = (doorId: string) => {
    if (ro) return;
    editTarget(({ set: st, diagram: dg }) => {
      if (onSet && st) {
        const dEl = st.elements.find((x) => x.id === doorId);
        if (dEl) dEl.closed = !dEl.closed;
      } else if (dg) {
        const base = st?.elements.find((x) => x.id === doorId);
        const cur = dg.doors?.[doorId] ?? base?.closed ?? false;
        (dg.doors ??= {})[doorId] = !cur;
      }
    }, 'Toggle door');
  };

  const onCanvasPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToSvg(e.clientX, e.clientY);

    if (mode === 'meter') setMeterHoverPt(pt);
    if (mode === 'cable' && cablePickId) setCableHoverPt(pt);

    if (e.pointerType === 'touch' && touchPtsRef.current.has(e.pointerId)) {
      touchPtsRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touchPtsRef.current.size === 2 && pinchRef.current) {
        const [p1, p2] = [...touchPtsRef.current.values()];
        const dNow = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        if (dNow > 5) {
          const factor = pinchRef.current.dist / dNow;
          const start = pinchRef.current.vb;
          const nw = Math.max(6, Math.min(180, start.w * factor));
          const nh = (start.h / start.w) * nw;
          setVb({
            x: start.x + (start.w - nw) / 2,
            y: start.y + (start.h - nh) / 2,
            w: nw,
            h: nh,
          });
        }
        return;
      }
    }

    const dr = dragRef.current;
    if (!dr) return;
    clearTimeout(longPressTimerRef.current);
    hasDraggedRef.current = true;
    const useSnap = snap && !e.shiftKey;

    if (dr.kind === 'pan') {
      const svg = svgRef.current;
      if (!svg) return;
      const dx = ((e.clientX - dr.startClient.x) / Math.max(1, svg.clientWidth)) * dr.startVb.w;
      const dy = ((e.clientY - dr.startClient.y) / Math.max(1, svg.clientHeight)) * dr.startVb.h;
      setVb({ ...dr.startVb, x: dr.startVb.x - dx, y: dr.startVb.y - dy });
      return;
    }

    if (dr.kind === 'bg') {
      const nx = snapFt(dr.startPos.x + (pt.x - dr.startPt.x), useSnap);
      const ny = snapFt(dr.startPos.y + (pt.y - dr.startPt.y), useSnap);
      update((draft) => {
        const pl = ensurePlan(draft);
        const st = pl.setId ? (draft.sets ?? []).find((s) => s.id === pl.setId) : undefined;
        if (st) {
          st.bgX = nx;
          st.bgY = ny;
        }
      }, null);
      return;
    }

    if (dr.kind === 'measure') {
      const b = useSnap ? { x: snapFt(pt.x, true), y: snapFt(pt.y, true) } : pt;
      dr.b = b;
      setLiveMeasure({ a: dr.a, b });
      return;
    }

    if (dr.kind === 'wall') {
      const wallsNow = (set?.elements ?? []).filter((x) => x.kind === 'wall');
      const end = nearestCorner(pt, wallsNow) ?? { x: snapFt(pt.x, useSnap), y: snapFt(pt.y, useSnap) };
      dr.b = end;
      setWallPreview({ a: dr.a, b: end });
      return;
    }

    if (dr.kind === 'rot') {
      const deg = Math.round(degBetween(dr.center, pt));
      updateElement(dr.id, dr.source, { rot: useSnap ? Math.round(deg / 5) * 5 : deg }, null);
      return;
    }

    if (dr.kind === 'size') {
      const el = allElements.find((x) => x.id === dr.id);
      if (!el) return;
      let resized = resizeTo(dr.orig, dr.side, pt, (n) => snapFt(n, useSnap));
      if (el.kind === 'wall' && dr.side === 'length' && onSet) {
        const otherWalls = (set?.elements ?? []).filter((w) => w.kind === 'wall' && w.id !== el.id);
        resized = snapWallLength(dr.orig, resized, otherWalls);
      }
      updateElement(dr.id, dr.source, resized, null);
      return;
    }

    if (dr.kind === 'key') {
      const el = shotElements.find((x) => x.id === dr.id);
      if (!el?.path) return;
      const next = el.path.map((k, i) => (i === dr.index ? { ...k, x: snapFt(pt.x, useSnap), y: snapFt(pt.y, useSnap) } : k));
      updateElement(dr.id, 'shot', { path: next }, null);
      return;
    }

    if (dr.kind === 'el') {
      const el = allElements.find((x) => x.id === dr.id);
      if (!el) return;
      const nx = snapFt(pt.x - dr.offset.x, useSnap);
      const ny = snapFt(pt.y - dr.offset.y, useSnap);
      let patch: Partial<PlanElement> = { x: nx, y: ny };
      const wallsNow = (set?.elements ?? []).filter((x) => x.kind === 'wall');
      if (el.kind === 'wall' && onSet) {
        const s = snapWallMove({ ...el, x: nx, y: ny }, wallsNow.filter((w) => w.id !== el.id));
        patch = { x: s.x, y: s.y };
      } else if ((el.kind === 'door' || el.kind === 'window') && onSet) {
        const snapped = snapIntoWall(el, { x: nx, y: ny }, wallsNow);
        if (snapped) patch = snapped;
      }
      updateElement(dr.id, dr.source, patch, null);
    }
  };

  const commitDragUndo = () => {
    const snapBefore = dragUndoRef.current;
    dragUndoRef.current = null;
    if (!snapBefore || !hasDraggedRef.current || ro) return;

    if (snapBefore.kind === 'bg') {
      const after = { x: bgPos.x, y: bgPos.y };
      if (after.x === snapBefore.before.x && after.y === snapBefore.before.y) return;
      update((draft) => {
        const st = plan?.setId ? (draft.sets ?? []).find((s) => s.id === plan.setId) : undefined;
        if (st) { st.bgX = snapBefore.before.x; st.bgY = snapBefore.before.y; }
      }, null);
      update((draft) => {
        const st = plan?.setId ? (draft.sets ?? []).find((s) => s.id === plan.setId) : undefined;
        if (st) { st.bgX = after.x; st.bgY = after.y; }
      }, snapBefore.label);
      return;
    }

    if (snapBefore.kind === 'furniture') {
      const cur = allElements.find((x) => x.id === snapBefore.id);
      if (!cur || (cur.x === snapBefore.before.x && cur.y === snapBefore.before.y && cur.rot === snapBefore.before.rot)) return;
      const after = { x: cur.x, y: cur.y, rot: cur.rot };
      editTarget(({ diagram: dg }) => {
        if (!dg) return;
        if (!snapBefore.hadMoved) { if (dg.moved) delete dg.moved[snapBefore.id]; }
        else (dg.moved ??= {})[snapBefore.id] = { ...snapBefore.before };
      }, null);
      editTarget(({ diagram: dg }) => {
        if (!dg) return;
        (dg.moved ??= {})[snapBefore.id] = after;
      }, snapBefore.label);
      return;
    }

    const cur = allElements.find((x) => x.id === snapBefore.id);
    if (!cur) return;
    const after = {
      x: cur.x,
      y: cur.y,
      rot: cur.rot,
      w: cur.w,
      h: cur.h,
      ...(cur.path ? { path: cur.path.map((q) => ({ ...q })) } : {}),
    };
    const same =
      after.x === snapBefore.before.x &&
      after.y === snapBefore.before.y &&
      after.rot === snapBefore.before.rot &&
      after.w === snapBefore.before.w &&
      after.h === snapBefore.before.h &&
      JSON.stringify(after.path) === JSON.stringify(snapBefore.before.path);
    if (same) return;

    updateElement(snapBefore.id, snapBefore.source, snapBefore.before, null);
    updateElement(snapBefore.id, snapBefore.source, after, snapBefore.label);
  };

  const onCanvasPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    notePointer(e);
    clearTimeout(longPressTimerRef.current);
    touchPtsRef.current.delete(e.pointerId);
    if (touchPtsRef.current.size < 2) pinchRef.current = null;

    const dr = dragRef.current;
    dragRef.current = null;
    if (!dr) {
      dragUndoRef.current = null;
      return;
    }

    if (dr.kind === 'wall') {
      setWallPreview(null);
      const len = Math.hypot(dr.b.x - dr.a.x, dr.b.y - dr.a.y);
      if (len >= 0.8 && !ro) {
        const g = wallBetween(dr.a, dr.b);
        const created: PlanElement = {
          ...newElement('wall', g.x, g.y, plan ?? newPlan(scene.id)),
          ...g,
        };
        update((draft) => {
          const pl = ensurePlan(draft);
          const st = ensureSet(draft, pl);
          st.elements.push(created);
        }, 'Draw wall');
        if (!onSet) toast('Added wall to Set');
        setSelectedId(created.id);
        setSelectedSource('set');
      }
      return;
    }

    if (dr.kind === 'measure') {
      const len = Math.hypot(dr.b.x - dr.a.x, dr.b.y - dr.a.y);
      if (len < 0.25) setLiveMeasure(null);
      return;
    }

    if (dr.kind === 'pan' && !hasDraggedRef.current) {
      setSelectedId(null);
      return;
    }

    commitDragUndo();
  };

  const onWheelCanvas = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.1 : 0.9;
    zoomBy(factor, clientToSvg(e.clientX, e.clientY));
  };

  // Drag & drop from left palette onto canvas
  const onDropCanvas = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (ro) return;
    const kind = e.dataTransfer.getData('application/x-op-kind') as PlanElementKind;
    const presetId = e.dataTransfer.getData('application/x-op-preset') || undefined;
    if (!kind) return;
    const pt = clientToSvg(e.clientX, e.clientY);
    addElement(kind, { x: snapFt(pt.x, snap), y: snapFt(pt.y, snap) }, presetId);
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }
      const k = ev.key.toLowerCase();
      if ((ev.ctrlKey || ev.metaKey) && k === 'd') {
        ev.preventDefault();
        duplicateSelected();
        return;
      }
      if (ev.key === 'Delete' || ev.key === 'Backspace') {
        if (selectedEl && !ro && (!selectedFromSet || onSet)) {
          ev.preventDefault();
          deleteElement(selectedEl.id, selectedFromSet ? 'set' : 'shot');
        }
        return;
      }
      if (ev.key === 'Escape') {
        setMode('select');
        setWallPreview(null);
        setLiveMeasure(null);
        setMeasuringBg(false);
        setCablePickId(null);
        setCableHoverPt(null);
        setMeterHoverPt(null);
        setSelectedId(null);
        return;
      }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      if (k === 'v') setMode('select');
      else if (k === 'w' && !ro) {
        if (!onSet) { setLayer('set'); toast('Switched to Set to draw walls'); }
        setMode((m) => (m === 'wall' ? 'select' : 'wall'));
      }
      else if (k === 'm') setMode((m) => (m === 'measure' ? 'select' : 'measure'));
      else if (k === 'c' && !ro && !onSet) setMode((m) => (m === 'cable' ? 'select' : 'cable'));
      else if (k === 'l' && !onSet) setMode((m) => (m === 'meter' ? 'select' : 'meter'));
      else if (k === 'r' && !ro) setRoomModalOpen(true);
      else if (k === 'g') setShowGrid((x) => !x);
      else if (k === 's') setSnap((x) => !x);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Quick Room 4-wall generator
  const createRoomWalls = () => {
    if (ro) return;
    const w = Math.max(4, roomW);
    const h = Math.max(4, roomH);
    const c = centerOfView();
    const geoms = roomWalls({ x: c.x - w / 2, y: c.y - h / 2 }, { x: c.x + w / 2, y: c.y + h / 2 });
    const basePlan = plan ?? newPlan(scene.id);
    const walls = geoms.map((g) => ({ ...newElement('wall', g.x, g.y, basePlan), ...g }));
    update((draft) => {
      const pl = ensurePlan(draft);
      const st = ensureSet(draft, pl);
      st.elements.push(...walls);
    }, 'Create room');
    setRoomModalOpen(false);
    if (!onSet) toast('Created room walls on Set');
  };

  // Floor plan image / PDF import
  const onPickFloorFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || ro) return;
    try {
      const blob = isPdf(file) ? await pdfFirstPageImage(file) : await prepareImage(file);
      const mediaId = newId();
      await putMedia(mediaId, blob);
      update((draft) => {
        const pl = ensurePlan(draft);
        const st = ensureSet(draft, pl);
        st.backgroundId = mediaId;
        st.bgWidth = 40;
        st.bgOpacity = 0.6;
      }, 'Add floor plan');
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not import floor plan.');
    }
  };

  // Export PNG of active canvas
  const exportCanvasPng = async () => {
    if (!svgRef.current) return;
    try {
      const bgBlob = bgId ? getMedia(bgId) : Promise.resolve(null);
      const blob = await designerPng(svgRef.current, bgBlob, showGrid);
      download(`${safeName(p.title)}-sc${scene.number}-${onSet ? 'set' : activeShot?.shotNumber ?? 'plan'}.png`, blob, 'image/png', { asIs: true });
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not export PNG.');
    }
  };

  // Print Shot Plans PDF
  const printPlans = async () => {
    try {
      const pages: PlanPage[] = [];
      if (set) {
        const setPlan: ScenePlan = { id: 'set', sceneId: scene.id, elements: set.elements, backgroundId: set.backgroundId, bgWidth: set.bgWidth, bgOpacity: set.bgOpacity };
        const png = await planPng(setPlan, undefined, 0, 1600, dist, p, { fitFloor: true });
        const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(png); });
        pages.push({
          title: `Set: ${set.name}`,
          facts: [scene.heading || scene.set || ''],
          lists: [
            { head: 'Walls & openings', items: [`${set.elements.filter((e) => e.kind === 'wall').length} walls`, `${set.elements.filter((e) => e.kind === 'door').length} doors`, `${set.elements.filter((e) => e.kind === 'window').length} windows`] },
            { head: 'Furniture', items: set.elements.filter(isFurniture).map((e) => e.label) },
          ],
          image: { data, w: 1600, h: 900 },
        });
      }
      for (const s of shots) {
        const dg = plan?.shots?.[s.id];
        if (!dg) continue;
        const pic = storyboardPlan(p, s);
        if (!pic) continue;
        const png = await planPng(pic.plan, pic.cameraId, 0, 1600, dist, p);
        const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(png); });
        const combinedEls = pic.plan.elements;
        const pwr = powerLoadSummary(combinedEls);
        const lights = dg.elements.filter((e) => e.kind === 'light').map((e) => `${e.label} (${effectiveLight(e).specLine})`);
        const grip = dg.elements.filter((e) => e.kind === 'grip' || e.kind === 'support').map((e) => e.label);
        const powerItems = combinedEls
          .filter((e) => e.kind === 'power')
          .map((e) => {
            const ld = pwr.bySource.get(e.id);
            return ld ? `${e.label}: ${ld.watts}/${ld.maxWatts}W (${ld.amps}A${ld.status === 'overload' ? ' OVERLOAD' : ''})` : e.label;
          });
        const meterItems = dg.elements
          .filter((e) => e.kind === 'meter')
          .map((e) => {
            const mr = measureLightAt(e, combinedEls, { iso: e.meterIso ?? 800, shutterDenom: e.meterShutter ?? 48, unit: e.meterUnit ?? 'fc' });
            return `${e.label}: ${mr.tStopLabel} · ${mr.fc} fc (${mr.kelvin}K)`;
          });
        pages.push({
          title: `Shot ${s.shotNumber}`,
          facts: [s.shotType, s.lens, s.move].filter(Boolean) as string[],
          note: s.name || s.action || s.subject || undefined,
          lists: [
            { head: 'Cameras', items: dg.elements.filter((e) => e.kind === 'camera').map((e) => `${e.label} (${e.focal ?? 35}mm)`) },
            { head: 'Lighting', items: lights },
            { head: 'Grip & Support', items: grip },
            ...(powerItems.length ? [{ head: 'Power & Load', items: powerItems }] : []),
            ...(meterItems.length ? [{ head: 'Meter Readings', items: meterItems }] : []),
            { head: 'Actors', items: dg.elements.filter((e) => e.kind === 'actor').map((e) => e.label) },
          ],
          image: { data, w: 1600, h: 900 },
        });
      }
      const doc = shotPlansPdf(p.title, `Scene ${scene.number}`, pages);
      doc.save(`${safeName(p.title)}-sc${scene.number}-plans.pdf`);
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not build PDF.');
    }
  };

  // New / Copy Shot confirm
  const createShot = () => {
    if (ro) return;
    const num = (newShotNum.trim() || `${scene.number}${String.fromCharCode(65 + shots.length)}`).toUpperCase();
    const s = blankShot(scene.id, shots.length, num);
    update((draft) => {
      (draft.shots ??= []).push(s);
      const pl = ensurePlan(draft);
      if (copyShotFrom && pl.shots?.[copyShotFrom]) {
        const src = pl.shots[copyShotFrom];
        const copied = copyDiagram(src, s.id);
        (pl.shots ??= {})[s.id] = copied;
        const cam = copied.elements.find((e) => e.kind === 'camera');
        if (cam) {
          s.lens = `${cam.focal ?? 35}mm`;
          s.shotType = shotTypeFor(cam.focal ?? 35);
          if (cam.path?.length) {
            s.move = 'Track';
            syncMoveFrames(draft, s.id, cam.path.length + 1);
          }
        }
      }
      syncPlanGear(draft);
    }, `Add shot ${num}`);
    setShotId(s.id);
    setLayer('shot');
    setNewShotOpen(false);
    setNewShotNum('');
    setCopyShotFrom('');
  };

  // Geometry & lighting computation for canvas SVG
  const stops = useMemo(() => beamStops(visibleElements), [visibleElements]);
  const camStops = useMemo(() => lightStops(visibleElements), [visibleElements]);
  const bar = scaleBar(dist);
  const gridStep = 1;
  const labelSize = Math.max(0.46, Math.min(0.88, vb.w / 38));

  // Smart canvas label placement
  const labelSpots = useMemo(() => {
    const labelable = visibleElements.filter((e) => {
      if (e.hideLabel) return false;
      if (e.kind === 'wall' || e.kind === 'text' || e.kind === 'light') return false;
      return true;
    });
    return placeLabels(
      labelable.map((e) => ({
        id: e.id,
        x: e.x,
        y: e.y,
        r: footprint(e),
        text:
          e.kind === 'camera'
            ? `${e.label.replace(/^Camera\s+/i, '')} · ${e.focal ?? 35}mm`
            : e.kind === 'meter'
              ? `${meterReadings.get(e.id)?.tStopLabel ?? 'Meter'} · ${meterReadings.get(e.id)?.fc ?? 0} fc`
              : e.kind === 'power'
                ? `${e.label} (${powerSummary.bySource.get(e.id)?.watts ?? 0}W)`
                : e.label,
      })),
      labelSize,
    );
  }, [visibleElements, labelSize, meterReadings, powerSummary]);

  const counts = useMemo(() => {
    const c = { cam: 0, light: 0, grip: 0, power: 0, actor: 0, set: 0 };
    for (const e of allElements) {
      if (e.kind === 'camera') c.cam++;
      else if (e.kind === 'light') c.light++;
      else if (e.kind === 'grip' || e.kind === 'support') c.grip++;
      else if (e.kind === 'power') c.power++;
      else if (e.kind === 'actor') c.actor++;
      else c.set++;
    }
    return c;
  }, [allElements]);

  const posOf = (e: PlanElement) => {
    if (!movePos || !e.path?.length) return { x: e.x, y: e.y, rot: e.rot };
    const k = e.path[Math.min(movePos, e.path.length) - 1];
    return { x: k.x, y: k.y, rot: k.rot ?? e.rot };
  };

  const toggleLayer = (lk: LayerKey) => {
    setHiddenLayers((prev) => {
      const next = new Set(prev);
      if (next.has(lk)) next.delete(lk);
      else next.add(lk);
      return next;
    });
  };

  return (
    <div className={`designer op-studio${ambience === 'night' ? ' is-night' : ''}`}>
      {/* Hidden image input for floor plan import */}
      <input
        ref={bgInputRef}
        type="file"
        accept="image/*,application/pdf,.pdf"
        hidden
        onChange={onPickFloorFile}
      />

      {/* TOP BAR */}
      <div className="op-topbar">
        <div className="op-top-left">
          <div className="op-scene">
            <select
              aria-label="Scene"
              value={scene.id}
              onChange={(e) => setSceneId(e.target.value)}
            >
              {d.scenes.map((sc) => (
                <option key={sc.id} value={sc.id}>
                  Scene {sc.number} — {sc.heading || sc.set || 'Untitled'}
                </option>
              ))}
            </select>
          </div>

          <div className="seg" role="tablist" aria-label="Plan layer">
            <button
              type="button"
              role="tab"
              aria-selected={onSet}
              className={onSet ? 'on' : ''}
              onClick={() => setLayer('set')}
            >
              Set
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={layer === 'shot'}
              className={layer === 'shot' ? 'on' : ''}
              onClick={() => setLayer('shot')}
            >
              {activeShot ? `Shot ${activeShot.shotNumber}` : 'Shot'}
            </button>
            {(plan?.elements?.length ?? 0) > 0 && (
              <button
                type="button"
                role="tab"
                aria-selected={onSceneLegacy}
                className={onSceneLegacy ? 'on' : ''}
                onClick={() => setLayer('scene')}
              >
                Scene drawing
              </button>
            )}
          </div>

          {/* Quick Shot Chips */}
          {!onSet && !onSceneLegacy && !phone && (
            <div className="op-shot-pills" aria-label="Shots in scene">
              {shots.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`op-shot-chip${activeShot?.id === s.id ? ' on' : ''}`}
                  onClick={() => setShotId(s.id)}
                  title={s.subject || `Shot ${s.shotNumber}`}
                >
                  {s.shotNumber}
                </button>
              ))}
              {!ro && (
                <button
                  type="button"
                  className="op-shot-chip add"
                  onClick={() => {
                    setNewShotNum(`${scene.number}${String.fromCharCode(65 + shots.length)}`);
                    setCopyShotFrom(activeShot?.id ?? '');
                    setNewShotOpen(true);
                  }}
                  title="New shot setup"
                >
                  ＋
                </button>
              )}
            </div>
          )}
        </div>

        <div className="op-top-right">
          {/* Day / Night Studio Ambience Toggle */}
          <button
            type="button"
            disabled={ro}
            className={`small op-ambience-btn${ambience === 'night' ? ' night' : ''}`}
            onClick={toggleAmbience}
            title={ambience === 'night' ? 'Night Studio Backdrop (beams pop) — Click for Day' : 'Day Ambience — Click for Night Studio Mode'}
            aria-label={`Canvas ambience: ${ambience === 'night' ? 'Night' : 'Day'}`}
          >
            {ambience === 'night' ? '☾ Night' : '☀ Day'}
          </button>

          {/* Zoom Controls */}
          <div className="op-zoom-group" aria-label="Zoom controls">
            <button type="button" className="small ghost" onClick={() => zoomBy(1.2)} title="Zoom out">−</button>
            <button type="button" className="small ghost op-zoom-pct" onClick={() => setVb(DEFAULT_VB)} title="Reset zoom">
              {zoomPct}%
            </button>
            <button type="button" className="small ghost" onClick={() => zoomBy(0.8)} title="Zoom in">+</button>
            <button type="button" className="small ghost" onClick={fitToView} title="Fit all to canvas">Fit</button>
          </div>

          {/* View Popover */}
          <MoreMenu label="View options" icon="View ▾" buttonClassName="small op-view-btn">
            <div className="keep-open op-view-menu">
              <label className="check"><input type="checkbox" checked={showBeams} onChange={(e) => setShowBeams(e.target.checked)} /> Light Beams</label>
              <label className="check"><input type="checkbox" checked={showPower} onChange={(e) => setShowPower(e.target.checked)} /> Power Cables & Load</label>
              <label className="check"><input type="checkbox" checked={showMeters} onChange={(e) => setShowMeters(e.target.checked)} /> Light Meter Probes</label>
              <label className="check"><input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} /> Grid ({dist === 'm' ? '0.3m' : '1ft'})</label>
              <label className="check"><input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> Snap to Grid (S)</label>
              <label className="check"><input type="checkbox" checked={showSpecs} onChange={(e) => setShowSpecs(e.target.checked)} /> Light Spec Labels</label>
              <label className="check"><input type="checkbox" checked={showWallDims} onChange={(e) => setShowWallDims(e.target.checked)} /> Wall Dimensions</label>
              <label className="check"><input type="checkbox" checked={showCompass} onChange={(e) => setShowCompass(e.target.checked)} /> Compass Overlay</label>
            </div>
          </MoreMenu>

          {/* Export / Actions Menu */}
          <MoreMenu label="Plot actions & exports" icon="Export ⋯" buttonClassName="small">
            <button type="button" onClick={exportCanvasPng}>Export PNG…</button>
            <button type="button" onClick={printPlans}>Print Shot Plans PDF…</button>
            {selectedEl && !ro && (!selectedFromSet || onSet) && (
              <button type="button" onClick={duplicateSelected}>Duplicate Selected (Ctrl+D)</button>
            )}
            {onSceneLegacy && !ro && (
              <button
                type="button"
                className="danger-text"
                onClick={async () => {
                  if (await askConfirm('Clear legacy scene drawing?')) {
                    update((draft) => {
                      const pl = ensurePlan(draft);
                      pl.elements = [];
                    }, 'Clear legacy drawing');
                  }
                }}
              >
                Clear legacy drawing
              </button>
            )}
          </MoreMenu>

          <button
            type="button"
            className={`small ghost op-insp-toggle${rightOpen ? ' on' : ''}`}
            onClick={() => setRightOpen((o) => !o)}
            title={rightOpen ? 'Collapse inspector panel' : 'Open inspector panel'}
            aria-label={rightOpen ? 'Collapse inspector' : 'Open inspector'}
          >
            {rightOpen ? 'Panel »' : '« Panel'}
          </button>
        </div>
      </div>

      {/* STUDIO 3-PANE WORKSPACE */}
      <div className={`op-body${rightOpen ? ' has-right' : ''}`}>
        {/* Left Add / Layers Rail */}
        <OpenPlotPalette
          open={leftOpen}
          onToggleOpen={() => setLeftOpen((o) => !o)}
          tab={paletteTab}
          onTab={setPaletteTab}
          mode={mode}
          onMode={(m) => {
            if (m === 'wall' && !onSet && !ro) {
              setLayer('set');
              toast('Switched to Set to draw walls');
            }
            setMode(m);
          }}
          onSet={onSet}
          ro={ro}
          onAddElement={(k) => addElement(k)}
          onAddPreset={(k, pid) => addElement(k, undefined, pid)}
          onOpenRoomModal={() => setRoomModalOpen(true)}
          onDragPresetStart={(ev, payload) => {
            ev.dataTransfer.setData('application/x-op-kind', payload.kind);
            if (payload.presetId) ev.dataTransfer.setData('application/x-op-preset', payload.presetId);
          }}
          hiddenLayers={hiddenLayers}
          onToggleLayer={toggleLayer}
          setElements={setPlaced}
          shotElements={shotElements}
          movedIds={diagram?.moved}
          powerLoadBySource={powerSummary.bySource}
          selectedId={selectedId}
          onSelect={(id, src) => {
            setSelectedId(id);
            setSelectedSource(src);
            if (!phone) setRightOpen(true);
          }}
          onDelete={deleteElement}
          colors={colors}
        />

        {/* Center Canvas */}
        <div
          className={`designer-canvas${ambience === 'night' ? ' op-night' : ''}${mode !== 'select' ? ' mode-crosshair' : ''}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDropCanvas}
        >
          {showCompass && (
            <div className="op-compass" aria-hidden title="Plan North">
              <svg viewBox="0 0 28 28" width="24" height="24">
                <circle cx="14" cy="14" r="11" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.2" />
                <polygon points="14,4 17,15 14,13 11,15" fill="var(--accent)" />
                <polygon points="14,24 17,15 14,17 11,15" fill="currentColor" fillOpacity="0.35" />
                <text x="14" y="27" fontSize="6" textAnchor="middle" fill="currentColor" fontWeight="700">N</text>
              </svg>
            </div>
          )}

          {mode !== 'select' && (
            <div className="op-mode-banner">
              {mode === 'wall'
                ? 'Draw Wall: Drag two points to draw a wall · Esc to cancel'
                : mode === 'measure'
                  ? 'Measure Tool: Drag anywhere to measure real distance · Esc to exit'
                  : mode === 'cable'
                    ? cablePickEl
                      ? `Cable: Pick target to connect with ${cablePickEl.label} · Esc to cancel`
                      : 'Cable Tool: Click a Light or Distro, then a Power Source · Esc to exit'
                    : 'Light Meter: Hover to read live exposure · Click to pin probe · Esc to exit'}
            </div>
          )}

          {/* Interactive Live Light Meter HUD */}
          {mode === 'meter' && liveHoverReading && (
            <div className="op-meter-hud" role="status" aria-label="Live light meter reading">
              <div className="op-meter-hud-top">
                <strong>{liveHoverReading.tStopLabel}</strong>
                <span>{liveHoverReading.fc} fc · {liveHoverReading.lux} lux</span>
              </div>
              <div className="op-meter-hud-sub">
                <span>ISO {DEFAULT_METER_SETTINGS.iso} · 1/{DEFAULT_METER_SETTINGS.shutterDenom}s</span>
                <span>{liveHoverReading.kelvin}K{liveHoverReading.contrastRatio ? ` · ${liveHoverReading.contrastRatio}` : ''}</span>
              </div>
            </div>
          )}

          <svg
            ref={svgRef}
            className="op-svg"
            viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
            onPointerDown={onCanvasPointerDown}
            onPointerMove={onCanvasPointerMove}
            onPointerUp={onCanvasPointerUp}
            onPointerCancel={onCanvasPointerUp}
            onWheel={onWheelCanvas}
            onContextMenu={(e) => e.preventDefault()}
          >
            {/* Dynamic Gradients & Soft Feather Filter */}
            <defs>
              <filter id="op-beam-blur" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="0.45" />
              </filter>
              {showBeams &&
                visibleElements
                  .filter((e) => e.kind === 'light')
                  .map((e) => {
                    const eff = effectiveLight(e);
                    const gid = `op-beam-${cleanSvgId(e.id)}`;
                    const peak = Math.min(0.68, (ambience === 'night' ? 0.56 : 0.4) * (eff.intensity / 100));
                    const mid = peak * 0.42;
                    return (
                      <radialGradient
                        key={gid}
                        id={gid}
                        gradientUnits="userSpaceOnUse"
                        cx={e.x}
                        cy={e.y}
                        r={eff.range}
                      >
                        <stop offset="0%" stopColor={eff.color} stopOpacity={peak} />
                        <stop offset="55%" stopColor={eff.color} stopOpacity={mid} />
                        <stop offset="100%" stopColor={eff.color} stopOpacity={0} />
                      </radialGradient>
                    );
                  })}
            </defs>

            {/* Grid */}
            {showGrid && (
              <g className="grid">
                {(() => {
                  const lines: React.ReactNode[] = [];
                  const x0 = Math.floor(vb.x / gridStep) * gridStep;
                  const y0 = Math.floor(vb.y / gridStep) * gridStep;
                  const step = vb.w > 70 ? 5 : 1;
                  for (let x = Math.floor(x0 / step) * step; x <= vb.x + vb.w; x += step) {
                    const major = x % 5 === 0;
                    lines.push(
                      <line
                        key={`gx${x}`}
                        x1={x}
                        y1={vb.y}
                        x2={x}
                        y2={vb.y + vb.h}
                        className={major ? 'major' : 'minor'}
                      />,
                    );
                  }
                  for (let y = Math.floor(y0 / step) * step; y <= vb.y + vb.h; y += step) {
                    const major = y % 5 === 0;
                    lines.push(
                      <line
                        key={`gy${y}`}
                        x1={vb.x}
                        y1={y}
                        x2={vb.x + vb.w}
                        y2={y}
                        className={major ? 'major' : 'minor'}
                      />,
                    );
                  }
                  return lines;
                })()}
              </g>
            )}

            {/* Floor plan underlay */}
            {bgUrl && (
              <image
                className="bg"
                href={bgUrl}
                x={bgPos.x}
                y={bgPos.y}
                width={bgWidth}
                height={bgWidth * bgAspect}
                opacity={bgOpacity}
                preserveAspectRatio="none"
              />
            )}

            {/* Volumetric Light Beams */}
            {showBeams &&
              visibleElements
                .filter((e) => e.kind === 'light')
                .map((e) => {
                  const eff = effectiveLight(e);
                  const gid = `op-beam-${cleanSvgId(e.id)}`;
                  const pts = beamPoints(e, e.rot, eff.spread, eff.range, stops.walls, stops.openings, eff.isOmni ? 40 : 32);
                  const ptsStr = pts.map((q) => `${q.x},${q.y}`).join(' ');
                  return (
                    <g key={`beam-${e.id}`} className="op-beam-group">
                      <polygon
                        className="op-beam"
                        points={ptsStr}
                        fill={`url(#${gid})`}
                        filter={eff.softness >= 0.42 ? 'url(#op-beam-blur)' : undefined}
                        style={{ pointerEvents: 'none' }}
                      />
                    </g>
                  );
                })}

            {/* Power Stinger & Feeder Cables */}
            {showPower &&
              !hiddenLayers.has('power') &&
              powerSummary.cables.map((c) => {
                const mx = (c.from.x + c.to.x) / 2;
                const my = (c.from.y + c.to.y) / 2 + Math.min(1.6, c.lengthFt * 0.14);
                return (
                  <g key={`cable-${c.fromId}-${c.toId}`} className={`op-cable-group ${c.status}`}>
                    <path
                      className={`op-cable ${c.status}${c.isFeeder ? ' feeder' : ''}`}
                      d={`M ${c.from.x} ${c.from.y} Q ${mx} ${my} ${c.to.x} ${c.to.y}`}
                    />
                    {c.lengthFt >= 8 && (
                      <text
                        x={mx}
                        y={(c.from.y + c.to.y) / 2 + Math.min(0.85, c.lengthFt * 0.08)}
                        fontSize={Math.max(0.4, labelSize * 0.62)}
                        textAnchor="middle"
                        className="op-cable-label"
                      >
                        {c.watts}W · {c.lengthFt}ft
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Walls, Doors, Windows & Room Furniture */}
            {visibleElements
              .filter((e) => e.kind === 'wall' || e.kind === 'door' || e.kind === 'window' || e.kind === 'prop')
              .map((e) => {
                const isSetEl = setIds.has(e.id);
                const src: 'set' | 'shot' = isSetEl ? 'set' : 'shot';
                const sel = e.id === selectedId;
                const w = e.w ?? 3;
                const h = e.h ?? 0.5;
                const wallFill = ambience === 'night' ? '#334155' : '#1f2937';
                const propFill = ambience === 'night' ? '#1e293b' : '#cbd5e1';
                const winFill = e.windowDiff === 'Blackout' ? '#18181b' : e.windowDiff && e.windowDiff !== 'Clear' ? '#bae6fd' : '#60a5fa';
                const strokeInk = ambience === 'night' ? '#cbd5e1' : '#1f2937';

                return (
                  <g
                    key={e.id}
                    className={`op-el${sel ? ' sel' : ''}`}
                    onPointerDown={(ev) => onElementPointerDown(ev, e, src)}
                  >
                    <g transform={`translate(${e.x} ${e.y}) rotate(${e.rot})`}>
                      {e.kind === 'prop' ? (
                        <PropSymbolGraphic e={e} fill={propFill} ink={strokeInk} />
                      ) : (
                        <rect
                          x={-w / 2}
                          y={-h / 2}
                          width={w}
                          height={h}
                          fill={e.kind === 'wall' ? wallFill : e.kind === 'window' ? winFill : '#94a3b8'}
                          stroke={sel ? 'var(--accent)' : strokeInk}
                          strokeWidth={sel ? 0.12 : 0.06}
                        />
                      )}
                      {e.kind === 'door' && (
                        e.closed
                          ? <path d={doorClosedPath({ ...e, x: 0, y: 0 })} fill="none" stroke={strokeInk} strokeWidth={0.14} />
                          : <path d={doorSwingPath({ ...e, x: 0, y: 0 })} fill="none" stroke={strokeInk} strokeWidth={0.06} strokeDasharray="0.28 0.18" />
                      )}
                    </g>

                    {/* Wall Length Dimension Pill */}
                    {e.kind === 'wall' && showWallDims && wallLengthFt(e) >= 1.5 && (
                      <text
                        x={e.x}
                        y={e.y}
                        dy={-0.75}
                        className="op-dim-badge"
                        fontSize={Math.max(0.42, labelSize * 0.65)}
                        textAnchor="middle"
                        transform={`rotate(${Math.abs(e.rot % 180) > 90 ? e.rot + 180 : e.rot} ${e.x} ${e.y})`}
                      >
                        {showDistance(wallLengthFt(e), dist).toFixed(1)} {dist}
                      </text>
                    )}

                    {/* Placement label for Prop / Door / Window */}
                    {e.kind !== 'wall' && !e.hideLabel && labelSpots.get(e.id) && (
                      <text
                        x={labelSpots.get(e.id)!.x}
                        y={labelSpots.get(e.id)!.y}
                        fontSize={labelSize * 0.85}
                        textAnchor={labelSpots.get(e.id)!.anchor}
                        className="op-el-label"
                      >
                        {e.label}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Grip & Camera Support items */}
            {visibleElements
              .filter((e) => e.kind === 'grip' || e.kind === 'support')
              .map((e) => {
                const sel = e.id === selectedId;
                const ink = sel ? 'var(--accent)' : ambience === 'night' ? '#e2e8f0' : '#1e293b';
                const sp = labelSpots.get(e.id);
                return (
                  <g
                    key={e.id}
                    className={`op-el${sel ? ' sel' : ''}`}
                    onPointerDown={(ev) => onElementPointerDown(ev, e, 'shot')}
                  >
                    <g transform={`translate(${e.x} ${e.y}) rotate(${e.rot})`}>
                      {e.kind === 'grip' ? (
                        <GripSymbolGraphic e={e} ink={ink} />
                      ) : (
                        <SupportSymbolGraphic e={e} ink={ink} />
                      )}
                    </g>
                    {sp && !e.hideLabel && (
                      <text x={sp.x} y={sp.y} fontSize={labelSize * 0.82} textAnchor={sp.anchor} className="op-el-label">
                        {e.label}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Power Sources & Distro */}
            {visibleElements
              .filter((e) => e.kind === 'power')
              .map((e) => {
                const isSetEl = setIds.has(e.id);
                const sel = e.id === selectedId || e.id === cablePickId;
                const ld = powerSummary.bySource.get(e.id);
                const sp = labelSpots.get(e.id);
                const ink = sel ? 'var(--accent)' : ambience === 'night' ? '#e2e8f0' : '#1e293b';
                return (
                  <g
                    key={e.id}
                    className={`op-el${sel ? ' sel' : ''}`}
                    onPointerDown={(ev) => onElementPointerDown(ev, e, isSetEl ? 'set' : 'shot')}
                  >
                    <g transform={`translate(${e.x} ${e.y}) rotate(${e.rot})`}>
                      <PowerSymbolGraphic e={e} status={ld?.status ?? 'ok'} ink={ink} />
                    </g>
                    {sp && !e.hideLabel && (
                      <text
                        x={sp.x}
                        y={sp.y}
                        fontSize={labelSize * 0.82}
                        textAnchor={sp.anchor}
                        className={`op-el-label${ld?.status === 'overload' ? ' op-overload-text' : ''}`}
                      >
                        {e.label} ({ld?.watts ?? 0}W)
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Pinned Light Meter Probes */}
            {showMeters &&
              visibleElements
                .filter((e) => e.kind === 'meter')
                .map((e) => {
                  const sel = e.id === selectedId;
                  const mr = meterReadings.get(e.id);
                  const sp = labelSpots.get(e.id);
                  const unit = e.meterUnit ?? 'fc';
                  const badge = mr ? `${mr.tStopLabel} · ${unit === 'lux' ? `${mr.lux} lx` : `${mr.fc} fc`}` : e.label;
                  const ink = sel ? 'var(--accent)' : ambience === 'night' ? '#f8fafc' : '#0f172a';
                  return (
                    <g
                      key={e.id}
                      className={`op-el${sel ? ' sel' : ''}`}
                      onPointerDown={(ev) => onElementPointerDown(ev, e, 'shot')}
                    >
                      <g transform={`translate(${e.x} ${e.y})`}>
                        <MeterSymbolGraphic ink={ink} />
                      </g>
                      {sp && !e.hideLabel && (
                        <text x={sp.x} y={sp.y} fontSize={labelSize * 0.84} textAnchor={sp.anchor} className="op-el-label op-meter-svg-label">
                          {badge}
                        </text>
                      )}
                    </g>
                  );
                })}

            {/* Blocking Motion Paths for Cameras & Actors */}
            {visibleElements
              .filter((e) => e.path?.length)
              .map((e) => {
                const pts = [{ x: e.x, y: e.y }, ...e.path!];
                const col = e.kind === 'camera' ? 'var(--accent)' : actorColor(p, e);
                return (
                  <g key={`path-${e.id}`}>
                    <polyline
                      points={pts.map((q) => `${q.x},${q.y}`).join(' ')}
                      fill="none"
                      stroke={col}
                      strokeWidth={0.11}
                      strokeDasharray="0.45 0.25"
                    />
                    {e.path!.map((k: PlanKey, idx: number) => (
                      <circle
                        key={idx}
                        cx={k.x}
                        cy={k.y}
                        r={0.32}
                        fill={col}
                        stroke="#ffffff"
                        strokeWidth={0.08}
                        style={{ cursor: ro ? 'default' : 'grab' }}
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          if (ro) return;
                          svgRef.current?.setPointerCapture(ev.pointerId);
                          dragUndoRef.current = {
                            kind: 'el',
                            id: e.id,
                            source: 'shot',
                            label: 'Move path',
                            before: {
                              x: e.x,
                              y: e.y,
                              rot: e.rot,
                              path: e.path!.map((q) => ({ ...q })),
                            },
                          };
                          dragRef.current = { kind: 'key', id: e.id, index: idx };
                          hasDraggedRef.current = false;
                        }}
                      />
                    ))}
                  </g>
                );
              })}

            {/* Light Fixtures & Two-line Specs */}
            {visibleElements
              .filter((e) => e.kind === 'light')
              .map((e) => {
                const eff = effectiveLight(e);
                const sel = e.id === selectedId || e.id === cablePickId;
                const ink = sel ? 'var(--accent)' : ambience === 'night' ? '#f8fafc' : '#1e293b';
                return (
                  <g
                    key={e.id}
                    className={`op-el${sel ? ' sel' : ''}`}
                    onPointerDown={(ev) => onElementPointerDown(ev, e, 'shot')}
                  >
                    <g transform={`translate(${e.x} ${e.y}) rotate(${e.rot})`}>
                      <LightSymbolGraphic e={e} ink={ink} />
                    </g>
                    {!e.hideLabel && (
                      <g className="op-light-label" transform={`translate(${e.x} ${e.y + 1.25})`}>
                        <text x={0} y={0} fontSize={labelSize * 0.85} textAnchor="middle" className="op-el-label op-el-title">
                          {e.label}
                        </text>
                        {showSpecs && (
                          <text x={0} y={labelSize * 0.85} fontSize={labelSize * 0.66} textAnchor="middle" className="op-spec-line">
                            {eff.specLine}
                          </text>
                        )}
                      </g>
                    )}
                  </g>
                );
              })}

            {/* Actors */}
            {visibleElements
              .filter((e) => e.kind === 'actor')
              .map((e) => {
                const pNow = posOf(e);
                const r = actorSize(e) / 2;
                const col = actorColor(p, e);
                const sel = e.id === selectedId;
                const rad = (pNow.rot * Math.PI) / 180;
                const sp = labelSpots.get(e.id);
                return (
                  <g
                    key={e.id}
                    className={`op-el${sel ? ' sel' : ''}`}
                    onPointerDown={(ev) => onElementPointerDown(ev, e, 'shot')}
                  >
                    <circle cx={pNow.x} cy={pNow.y} r={r} fill={col} stroke={sel ? 'var(--accent)' : '#ffffff'} strokeWidth={sel ? 0.16 : 0.1} />
                    <line
                      x1={pNow.x}
                      y1={pNow.y}
                      x2={pNow.x + Math.cos(rad) * r * 1.4}
                      y2={pNow.y + Math.sin(rad) * r * 1.4}
                      stroke="#ffffff"
                      strokeWidth={0.18}
                      strokeLinecap="round"
                    />
                    {sp && !e.hideLabel && (
                      <text x={sp.x} y={sp.y} fontSize={labelSize * 0.92} textAnchor={sp.anchor} className="op-el-label op-el-title">
                        {e.label}
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Cameras */}
            {visibleElements
              .filter((e) => e.kind === 'camera')
              .map((e) => {
                const pNow = posOf(e);
                const fov = fovDeg(e.focal ?? 35, sensorOf(e.sensor).w);
                const sel = e.id === selectedId;
                const sp = labelSpots.get(e.id);
                return (
                  <g
                    key={e.id}
                    className={`op-el${sel ? ' sel' : ''}`}
                    onPointerDown={(ev) => onElementPointerDown(ev, e, 'shot')}
                  >
                    {[pNow.rot - fov / 2, pNow.rot + fov / 2].map((deg, idx) => {
                      const r = sightReach(pNow, deg, Math.max(vb.w, vb.h), camStops.walls, camStops.openings);
                      const a = (deg * Math.PI) / 180;
                      return (
                        <line
                          key={idx}
                          x1={pNow.x}
                          y1={pNow.y}
                          x2={pNow.x + Math.cos(a) * r}
                          y2={pNow.y + Math.sin(a) * r}
                          stroke="var(--accent)"
                          strokeWidth={sel ? 0.14 : 0.09}
                          strokeDasharray="0.18 0.28"
                          strokeLinecap="round"
                        />
                      );
                    })}
                    <g transform={`translate(${pNow.x} ${pNow.y}) rotate(${pNow.rot})`}>
                      <rect
                        x={-0.85}
                        y={-0.55}
                        width={1.25}
                        height={1.1}
                        rx={0.16}
                        fill={ambience === 'night' ? '#0f172a' : '#1f2937'}
                        stroke={sel ? 'var(--accent)' : '#ffffff'}
                        strokeWidth={0.09}
                      />
                      <polygon points="0.4,-0.32 0.9,-0.52 0.9,0.52 0.4,0.32" fill="var(--accent)" />
                    </g>
                    {sp && !e.hideLabel && (
                      <text x={sp.x} y={sp.y} fontSize={labelSize * 0.9} textAnchor={sp.anchor} className="op-el-label op-cam-label">
                        {e.label.replace(/^Camera\s+/i, '')} · {e.focal ?? 35}mm
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Text Annotations */}
            {visibleElements
              .filter((e) => e.kind === 'text')
              .map((e) => {
                const isSetEl = setIds.has(e.id);
                const sel = e.id === selectedId;
                return (
                  <text
                    key={e.id}
                    x={e.x}
                    y={e.y}
                    fontSize={labelSize}
                    textAnchor="middle"
                    className={`op-text-note${sel ? ' sel' : ''}`}
                    onPointerDown={(ev) => onElementPointerDown(ev, e, isSetEl ? 'set' : 'shot')}
                  >
                    {e.label}
                  </text>
                );
              })}

            {/* Live Cable Preview while picking */}
            {mode === 'cable' && cablePickEl && cableHoverPt && (
              <line
                className="draw-preview"
                x1={cablePickEl.x}
                y1={cablePickEl.y}
                x2={cableHoverPt.x}
                y2={cableHoverPt.y}
                stroke="#f59e0b"
                strokeWidth={0.14}
                strokeDasharray="0.35 0.2"
              />
            )}

            {/* Rotation & Size Handles on Selected Element */}
            {selectedEl && !ro && (!selectedFromSet || onSet || isFurniture(selectedEl)) && (
              <g className="op-handles">
                {selectedEl.kind !== 'meter' && (() => {
                  const rotRad = (selectedEl.rot * Math.PI) / 180;
                  const distHandle = selectedEl.kind === 'light' || selectedEl.kind === 'camera' || selectedEl.kind === 'actor' || selectedEl.kind === 'power'
                    ? 1.9
                    : Math.max((selectedEl.w ?? 3) / 2 + 1.1, 1.8);
                  const hx = selectedEl.x + Math.cos(rotRad) * distHandle;
                  const hy = selectedEl.y + Math.sin(rotRad) * distHandle;
                  const movedProp = selectedFromSet && !onSet && isFurniture(selectedEl);
                  return (
                    <>
                      <line className="rot-handle" x1={selectedEl.x} y1={selectedEl.y} x2={hx} y2={hy} stroke="var(--accent)" strokeWidth={0.08} strokeDasharray="0.16 0.14" />
                      <circle
                        className="rot-handle"
                        cx={hx}
                        cy={hy}
                        r={0.34}
                        fill="var(--accent)"
                        stroke="#ffffff"
                        strokeWidth={0.08}
                        style={{ cursor: 'grab' }}
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          svgRef.current?.setPointerCapture(ev.pointerId);
                          dragUndoRef.current = movedProp
                            ? {
                                kind: 'furniture',
                                id: selectedEl.id,
                                label: 'Rotate furniture',
                                before: { x: selectedEl.x, y: selectedEl.y, rot: selectedEl.rot },
                                hadMoved: !!diagram?.moved?.[selectedEl.id],
                              }
                            : {
                                kind: 'el',
                                id: selectedEl.id,
                                source: selectedFromSet ? 'set' : 'shot',
                                label: 'Rotate',
                                before: { x: selectedEl.x, y: selectedEl.y, rot: selectedEl.rot },
                              };
                          dragRef.current = {
                            kind: 'rot',
                            id: selectedEl.id,
                            source: selectedFromSet ? 'set' : 'shot',
                            center: { x: selectedEl.x, y: selectedEl.y },
                            movedProp,
                          };
                          hasDraggedRef.current = false;
                        }}
                      />
                    </>
                  );
                })()}

                {isSized(selectedEl) &&
                  (!selectedFromSet || onSet) &&
                  (['length', ...(selectedEl.kind !== 'wall' ? (['depth'] as const) : [])] as ('length' | 'depth')[]).map((side) => {
                    const rad = (selectedEl.rot * Math.PI) / 180;
                    const ux = Math.cos(rad);
                    const uy = Math.sin(rad);
                    const hw = (selectedEl.w ?? 3) / 2;
                    const hh = (selectedEl.h ?? 0.5) / 2;
                    const dx = side === 'length' ? ux * hw : -uy * hh;
                    const dy = side === 'length' ? uy * hw : ux * hh;
                    return (
                      <circle
                        key={side}
                        className="size-handle"
                        cx={selectedEl.x + dx}
                        cy={selectedEl.y + dy}
                        r={0.28}
                        fill="#ffffff"
                        stroke="var(--accent)"
                        strokeWidth={0.1}
                        style={{ cursor: side === 'length' ? 'ew-resize' : 'ns-resize' }}
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          svgRef.current?.setPointerCapture(ev.pointerId);
                          const orig = {
                            x: selectedEl.x,
                            y: selectedEl.y,
                            w: selectedEl.w ?? 3,
                            h: selectedEl.h ?? 0.5,
                            rot: selectedEl.rot,
                          };
                          dragUndoRef.current = {
                            kind: 'el',
                            id: selectedEl.id,
                            source: selectedFromSet ? 'set' : 'shot',
                            label: 'Resize',
                            before: orig,
                          };
                          dragRef.current = {
                            kind: 'size',
                            id: selectedEl.id,
                            source: selectedFromSet ? 'set' : 'shot',
                            side,
                            orig,
                          };
                          hasDraggedRef.current = false;
                        }}
                      />
                    );
                  })}
              </g>
            )}

            {/* Live Draw Wall Preview */}
            {wallPreview && (
              <g className="draw-preview">
                <line
                  x1={wallPreview.a.x}
                  y1={wallPreview.a.y}
                  x2={wallPreview.b.x}
                  y2={wallPreview.b.y}
                  stroke="var(--accent)"
                  strokeWidth={0.45}
                  strokeOpacity={0.65}
                  strokeLinecap="round"
                />
                <circle className="draw-dot" cx={wallPreview.a.x} cy={wallPreview.a.y} r={0.28} fill="var(--accent)" />
                <circle className="draw-dot" cx={wallPreview.b.x} cy={wallPreview.b.y} r={0.28} fill="var(--accent)" />
                <text
                  className="draw-size"
                  x={(wallPreview.a.x + wallPreview.b.x) / 2}
                  y={(wallPreview.a.y + wallPreview.b.y) / 2 - 0.7}
                  fontSize={labelSize * 0.9}
                  textAnchor="middle"
                >
                  {showDistance(Math.hypot(wallPreview.b.x - wallPreview.a.x, wallPreview.b.y - wallPreview.a.y), dist).toFixed(1)} {dist}
                </text>
              </g>
            )}

            {/* Background calibration measure points */}
            {bgMeasurePts.length > 0 && (
              <g className="measure">
                <circle cx={bgMeasurePts[0].x} cy={bgMeasurePts[0].y} r={0.35} fill="var(--accent)" />
              </g>
            )}

            {/* Interactive Measure Tool Overlay */}
            {liveMeasure && (
              <g className="op-measure-live">
                <line
                  x1={liveMeasure.a.x}
                  y1={liveMeasure.a.y}
                  x2={liveMeasure.b.x}
                  y2={liveMeasure.b.y}
                  stroke="var(--accent)"
                  strokeWidth={0.14}
                  strokeDasharray="0.35 0.2"
                />
                <circle cx={liveMeasure.a.x} cy={liveMeasure.a.y} r={0.24} fill="var(--accent)" />
                <circle cx={liveMeasure.b.x} cy={liveMeasure.b.y} r={0.24} fill="var(--accent)" />
                <text
                  x={(liveMeasure.a.x + liveMeasure.b.x) / 2}
                  y={(liveMeasure.a.y + liveMeasure.b.y) / 2 - 0.7}
                  fontSize={labelSize * 0.95}
                  textAnchor="middle"
                  className="op-measure-text"
                >
                  {showDistance(Math.hypot(liveMeasure.b.x - liveMeasure.a.x, liveMeasure.b.y - liveMeasure.a.y), dist).toFixed(1)} {dist}
                </text>
              </g>
            )}

            {/* Scale Bar (Bottom-Left) */}
            <g className="scale-bar">
              <line
                x1={vb.x + 1.2}
                y1={vb.y + vb.h - 1.1}
                x2={vb.x + 1.2 + bar.len}
                y2={vb.y + vb.h - 1.1}
                stroke={ambience === 'night' ? '#cbd5e1' : 'var(--text)'}
                strokeWidth={0.12}
              />
              <text
                x={vb.x + 1.2 + bar.len / 2}
                y={vb.y + vb.h - 1.6}
                fontSize={Math.max(0.5, labelSize * 0.7)}
                textAnchor="middle"
                fill={ambience === 'night' ? '#cbd5e1' : 'var(--text)'}
              >
                {bar.label}
              </text>
            </g>
          </svg>
        </div>

        {/* Right Contextual Inspector */}
        {rightOpen && (
          <aside className="designer-side op-inspector-pane" aria-label="Properties inspector">
            {selectedEl ? (
              <OpenPlotInspector
                e={selectedEl}
                fromSet={selectedFromSet}
                onSet={onSet}
                ro={ro}
                shots={shots}
                characters={characters}
                allElements={allElements}
                setIds={setIds}
                powerSummary={powerSummary}
                moved={!!diagram?.moved?.[selectedEl.id]}
                doorClosed={
                  selectedEl.kind === 'door'
                    ? (onSet ? !!selectedEl.closed : (diagram?.doors?.[selectedEl.id] ?? !!selectedEl.closed))
                    : undefined
                }
                onToggleDoor={selectedEl.kind === 'door' ? () => toggleShotDoor(selectedEl.id) : undefined}
                onResetMove={() => {
                  if (!ro) {
                    editTarget(({ diagram: dg }) => {
                      if (dg?.moved) delete dg.moved[selectedEl.id];
                    }, 'Reset furniture');
                  }
                }}
                onEditSet={() => {
                  setLayer('set');
                  setSelectedSource('set');
                }}
                onChange={(patch, label) => updateElement(selectedEl.id, selectedFromSet ? 'set' : 'shot', patch, label)}
                onUpdateOther={(id, src, patch, label) => updateElement(id, src, patch, label)}
                onSelectElement={(id, src) => {
                  setSelectedId(id);
                  setSelectedSource(src);
                }}
                onColor={(ch, hex, label) => {
                  if (ro) return;
                  update((draft) => {
                    (draft.characterColors ??= {})[characterKey(ch)] = hex;
                  }, label);
                }}
                onMovePoint={() => {
                  if (ro) return;
                  const last = selectedEl.path?.length ? selectedEl.path[selectedEl.path.length - 1] : selectedEl;
                  const next = [...(selectedEl.path ?? []), { x: snapFt(last.x + 2, snap), y: snapFt(last.y, snap), rot: selectedEl.rot }];
                  updateElement(selectedEl.id, selectedFromSet ? 'set' : 'shot', { path: next }, 'Add move point');
                }}
                onDelete={() => deleteElement(selectedEl.id, selectedFromSet ? 'set' : 'shot')}
                onDuplicate={duplicateSelected}
                onSelectNone={() => setSelectedId(null)}
              />
            ) : onSet ? (
              <SetPanel
                set={set}
                scene={scene}
                usedIn={(p.plans ?? []).filter((pl) => pl.setId === set?.id).length}
                ro={ro}
                bg={{ id: bgId, width: bgWidth, opacity: bgOpacity }}
                onPick={(id) => {
                  if (ro) return;
                  if (id === null) {
                    update((draft) => {
                      const pl = ensurePlan(draft);
                      const loc = sceneLocation(draft as Project, scene);
                      const created = newSet(setNameFrom(scene.set) || `Scene ${scene.number} Set`, loc?.id);
                      (draft.sets ??= []).push(created);
                      pl.setId = created.id;
                    }, 'New set');
                  } else {
                    update((draft) => {
                      const pl = ensurePlan(draft);
                      pl.setId = id || undefined;
                    }, 'Choose set');
                  }
                }}
                onChange={(patch, label) => {
                  if (ro) return;
                  editTarget(({ set: st }) => {
                    if (st) Object.assign(st, patch);
                  }, label ?? 'Edit set');
                }}
                onImport={() => bgInputRef.current?.click()}
                onMeasure={() => {
                  setBgMeasurePts([]);
                  setMeasuringBg(true);
                  toast('Click two points of known distance on the floor plan');
                }}
                measuring={measuringBg}
                movingBg={movingBg}
                onMoveBg={() => setMovingBg((m) => !m)}
                onSelect={(id) => {
                  setSelectedId(id);
                  setSelectedSource('set');
                }}
              />
            ) : activeShot ? (
              <ShotPanel
                shot={activeShot}
                els={shotElements}
                set={set}
                ro={ro}
                shots={shots}
                onEditSet={() => setLayer('set')}
                onSelectShot={(id) => setShotId(id)}
                onNewShot={() => {
                  setNewShotNum(`${scene.number}${String.fromCharCode(65 + shots.length)}`);
                  setCopyShotFrom(activeShot.id);
                  setNewShotOpen(true);
                }}
                onSelect={(id) => {
                  setSelectedId(id);
                  setSelectedSource('shot');
                }}
                pos={movePos}
                onPos={setMovePos}
              />
            ) : (
              <div className="inspector pad">
                <div className="side-head">
                  <b>Shot Diagram</b>
                  {!ro && (
                    <button
                      type="button"
                      className="small link"
                      onClick={() => {
                        setNewShotNum(`${scene.number}A`);
                        setNewShotOpen(true);
                      }}
                    >
                      ＋ Shot
                    </button>
                  )}
                </div>
                <p className="muted small">Add a camera, light, power source, grip item, or create a shot setup to begin plotting.</p>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* BOTTOM STATUS BAR */}
      <footer className="op-statusbar">
        <div className="op-status-left">
          {selectedEl ? (
            <span>
              Selected: <b>{selectedEl.label || KIND_LABEL[selectedEl.kind]}</b>
              {selectedEl.kind === 'light' && ` · ${effectiveLight(selectedEl).specLine}`}
              {selectedEl.kind === 'camera' && ` · ${selectedEl.focal ?? 35}mm`}
              {selectedEl.kind === 'meter' && meterReadings.get(selectedEl.id) && ` · ${meterReadings.get(selectedEl.id)!.tStopLabel}`}
            </span>
          ) : (
            <span>{onSet ? `Set: ${set?.name ?? 'Untitled'}` : `Shot ${activeShot?.shotNumber ?? '—'}`} · Snap {snap ? 'On' : 'Off'}</span>
          )}
        </div>
        <div className="op-status-center">
          <span>Cam {counts.cam}</span>
          <span>Lights {counts.light}</span>
          <span>Grip {counts.grip}</span>
          {(counts.power > 0 || powerSummary.totalWatts > 0) && (
            <span>
              Power {powerSummary.totalWatts}W ({powerSummary.totalAmps}A)
            </span>
          )}
          {powerSummary.overloadedIds.length > 0 && (
            <button
              type="button"
              className="op-status-overload"
              onClick={() => {
                const badId = powerSummary.overloadedIds[0];
                setSelectedId(badId);
                setSelectedSource(setIds.has(badId) ? 'set' : 'shot');
                if (!phone) setRightOpen(true);
              }}
              title="Click to inspect overloaded circuit"
            >
              ⚠ Overload ({powerSummary.overloadedIds.length})
            </button>
          )}
        </div>
        {!phone && (
          <div className="op-status-right muted">
            V Select · W Wall · M Measure · C Cable · L Meter · R Room
          </div>
        )}
      </footer>

      {/* QUICK ROOM BUILDER MODAL */}
      {roomModalOpen && (
        <Modal
          title="Quick Room Builder"
          onClose={() => setRoomModalOpen(false)}
          footer={
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setRoomModalOpen(false)}>Cancel</button>
              <button type="button" className="primary" onClick={createRoomWalls}>Create 4 Walls</button>
            </div>
          }
        >
          <p className="muted small">Creates a four-wall rectangular room centered in the viewport on the scene set.</p>
          <div className="op-row-2">
            <label className="field">
              <span>Width ({dist})</span>
              <input
                type="number"
                min={4}
                max={120}
                step={1}
                value={Math.round(showDistance(roomW, dist))}
                onChange={(e) => setRoomW(storeDistance(Math.max(4, Number(e.target.value) || 12), dist))}
              />
            </label>
            <label className="field">
              <span>Depth ({dist})</span>
              <input
                type="number"
                min={4}
                max={120}
                step={1}
                value={Math.round(showDistance(roomH, dist))}
                onChange={(e) => setRoomH(storeDistance(Math.max(4, Number(e.target.value) || 12), dist))}
              />
            </label>
          </div>
        </Modal>
      )}

      {/* NEW / COPY SHOT MODAL */}
      {newShotOpen && (
        <Modal
          title="New Shot Setup"
          onClose={() => setNewShotOpen(false)}
          footer={
            <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" onClick={() => setNewShotOpen(false)}>Cancel</button>
              <button type="button" className="primary" onClick={createShot}>Create Shot</button>
            </div>
          }
        >
          <label className="field">
            <span>Shot number</span>
            <input
              value={newShotNum}
              onChange={(e) => setNewShotNum(e.target.value)}
              placeholder={`${scene.number}A`}
            />
          </label>
          {shots.length > 0 && (
            <label className="field">
              <span>Copy lighting & blocking from</span>
              <select value={copyShotFrom} onChange={(e) => setCopyShotFrom(e.target.value)}>
                <option value="">Start blank on set</option>
                {shots.map((s) => (
                  <option key={s.id} value={s.id}>
                    Shot {s.shotNumber}{s.subject ? ` — ${s.subject}` : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
        </Modal>
      )}
    </div>
  );
}

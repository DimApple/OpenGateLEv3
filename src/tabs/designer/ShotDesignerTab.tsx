import { useEffect, useMemo, useRef, useState } from 'react';
import { designerPng } from '../../visualize/designerExport';
import { download, safeName } from '../../io/files';
import { planPng, scaleBar } from '../../visualize/planImage';
import { shotPlansPdf, type PlanPage } from '../../pdf/shotPlansPdf';
import { NumberInput, useUnits } from '../../components/NumberInput';
import { showDistance, storeDistance } from '../../model/units';
import type { Draft } from 'immer';
import { useDerived, useProject, useStore } from '../../store/project';
import type { DerivedScene, PlanElement, PlanElementKind, PlanSet, Project, ScenePlan, Shot, ShotDiagram } from '../../model/types';
import { sceneCast } from '../../script/derive';
import { sceneLocation } from '../../schedule/callsheet';
import { getMedia, putMedia, useMediaUrl } from '../../store/media';
import { prepareImage } from '../storyboard/images';
import { isPdf, pdfFirstPageImage } from '../../io/pdfImage';
import { blankShot } from '../ShotsTab';
import { FOCALS, KIND_LABEL, LIGHT_TYPES, SENSORS, fovDeg, kelvinColor, newElement, newPlan, sensorOf, shotTypeFor, syncMoveFrames } from '../../visualize/plan';
import { DOOR_HINGES, FURNITURE_SHAPES, doorClosedPath, doorSwingPath, lightStops, furniturePath, beamPoints, isSized, nearestCorner, resizeTo, roomWalls, sightReach, snapIntoWall, snapWallLength, snapWallMove, wallBetween } from '../../visualize/planShapes';
import { actorColor, actorSize, characterKey, copyDiagram, diagramOf, footprint, storyboardPlan, isFurniture, newSet, nextCharacterColor, placeLabels, placedSetElements, planOf, setById, setNameFrom, type LabelSpot } from '../../visualize/openplot';
import { ColorMixer } from '../../components/ColorMixer';
import { newId } from '../../model/ids';
import { syncPlanGear } from '../../budget/gear';
import { openActions } from '../../components/ActionSheet';
import { askConfirm, askText } from '../../components/dialogs';
import { Empty, Modal, toast } from '../../components/common';
import { More } from '../../components/More';
import { Hint } from '../../components/Hint';
import { canEdit, useSync } from '../../sync/state';
import { isPalm, notePointer } from '../../ui/pen';
import { RefLink } from '../ReferenceTab';

// OpenPlot (the Shot Designer, extended): a top-down plan in feet. A scene is played in a *set* (the
// room, drawn once on the Set tab: walls, doors, windows, labels, a floor plan underneath, and where the
// furniture starts), and every *shot* has its own diagram on top of it: cameras with lens-accurate
// angles of view, lights, actors and props. Any shot can move the set's furniture for itself. Shot tabs
// are the Shot List's shots; cameras and lights fill the gear manifest.

const SET_KINDS_ADD: PlanElementKind[] = ['door', 'window', 'prop', 'wall', 'text'];
const SHOT_KINDS_ADD: PlanElementKind[] = ['actor', 'camera', 'light', 'prop', 'text'];
const CONE = 28; // feet the angle-of-view cone is drawn out to
const DRAG_KIND = 'application/x-opengate-plan-kind';

type View = { x: number; y: number; w: number };
type Pt = { x: number; y: number };
/** Drawing walls: a room (drag a rectangle) or walls corner by corner (click each corner). */
type Draw = { mode: 'room' | 'walls'; a?: Pt; pts?: Pt[]; hover?: Pt };
type DragKind = 'move' | 'rotate' | 'key' | 'pan' | 'bg' | 'length' | 'depth' | 'size';
const coarsePointer = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
/** 'set', 'scene' (the scene's drawing from before shots had their own) or a shot id. */
type Tab = string;

const kindName = (k: PlanElementKind, onSet: boolean) => (onSet && k === 'prop' ? 'Furniture' : KIND_LABEL[k]);

/** The next free shot number in a scene: 17A, 17B… skipping ones already used. */
function nextShotNumber(sceneNo: string, used: string[]): string {
  const taken = new Set(used.map((x) => x.trim().toUpperCase()));
  for (let i = 0; i < 26 * 27; i++) {
    const l = i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(64 + Math.floor(i / 26)) + String.fromCharCode(65 + (i % 26));
    if (!taken.has(`${sceneNo}${l}`.toUpperCase())) return `${sceneNo}${l}`;
  }
  return `${sceneNo}-${used.length + 1}`;
}

export function ShotDesignerTab() {
  const distance = useUnits().distance;
  const p = useProject();
  const d = useDerived();
  const update = useStore((s) => s.update);
  useSync((s) => s.write);
  const ro = !canEdit('plans');
  const [sceneId, setSceneId] = useState<string>(() => d.scenes[0]?.id ?? '');
  const scene = d.sceneById.get(sceneId) ?? d.scenes[0];
  const plan = planOf(p, scene?.id);
  const sceneShots = useMemo(() => p.shots.filter((s) => s.sceneId === scene?.id).sort((a, b) => a.order - b.order), [p.shots, scene?.id]);
  // A scene without a set of its own uses a set of the same name, if there is one (drawn once, shared).
  const autoSet = !plan?.setId && scene ? (p.sets ?? []).find((s) => s.name.trim().toLowerCase() === setNameFrom(scene.set).toLowerCase()) : undefined;
  const set = setById(p, plan?.setId) ?? autoSet;

  const defaultTab = (): Tab => sceneShots[0]?.id ?? (plan?.elements.length ? 'scene' : 'set');
  const [tabState, setTab] = useState<Tab>(defaultTab);
  const tab: Tab = tabState === 'set' || (tabState === 'scene' && plan?.elements.length) || sceneShots.some((s) => s.id === tabState) ? tabState : defaultTab();
  const onSet = tab === 'set', onScene = tab === 'scene';
  const shot = sceneShots.find((s) => s.id === tab);
  const found = shot ? diagramOf(p, shot.id, plan) : undefined;
  /** What this tab edits. */
  const own: PlanElement[] = onSet ? set?.elements ?? [] : onScene ? plan?.elements ?? [] : found?.diagram.elements ?? [];
  /** The set, shown under a shot (with that shot's furniture moves). */
  const backdrop: PlanElement[] = onSet ? [] : placedSetElements(set, shot ? found?.diagram.moved : undefined, shot ? found?.diagram.doors : undefined);
  const movable = (el: PlanElement) => !!shot && isFurniture(el);
  const bgId = set?.backgroundId ?? plan?.backgroundId;
  const bgWidth = (set?.backgroundId ? set.bgWidth : plan?.bgWidth) ?? 40;
  const bgOpacity = (set?.backgroundId ? set.bgOpacity : plan?.bgOpacity) ?? 0.6;
  const bgX = set?.backgroundId ? set.bgX ?? 0 : 0, bgY = set?.backgroundId ? set.bgY ?? 0 : 0;
  const [movingBg, setMovingBg] = useState(false);

  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<View>({ x: -4, y: -4, w: 44 });
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<null | { kind: DragKind; id?: string; key?: number; start: { x: number; y: number }; orig: { x: number; y: number; rot: number; w?: number; h?: number }; moved: boolean }>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const press = useRef<ReturnType<typeof setTimeout>>();
  const pinch = useRef<{ d0: number; w0: number } | null>(null);
  const bgUrl = useMediaUrl(bgId);
  const fileRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState(false);
  const [measure, setMeasure] = useState<null | { a?: { x: number; y: number }; b?: { x: number; y: number } }>(null);
  const [adding, setAdding] = useState<null | { from: string }>(null);
  const [draw, setDraw] = useState<Draw | null>(null);
  // Feet per screen pixel: labels, handles and lines keep one size on screen whatever the zoom.
  const [pxWide, setPxWide] = useState(900);
  const u = view.w / Math.max(100, pxWide);
  const coarse = useMemo(coarsePointer, []);

  const all = [...backdrop, ...own];
  const exportPng = async (grid: boolean) => {
    if (!svg.current || (!all.length && !bgId)) { toast('Add content to the plan before exporting.'); return; }
    const source = svg.current;
    setExporting(true);
    try {
      if (bgId && !bgUrl) throw new Error('Wait for the floor plan to load before exporting.');
      const background = bgId ? getMedia(bgId).then((b) => { if (!b) throw new Error('The floor plan is unavailable.'); return b; }) : null;
      const blob = await designerPng(source, background, grid);
      const what = shot ? `Shot ${safeName(shot.shotNumber)}` : onSet ? `Set ${safeName(set?.name ?? '')}` : `Scene ${safeName(scene?.number ?? '')}`;
      download(`${safeName(p.title)} - ${what} - shot design.png`, blob);
    } catch (err) { toast((err as Error).message); }
    finally { setExporting(false); }
  };

  /** The scene's shot plans as a PDF: the set, then a page per shot. */
  const printPlans = async () => {
    if (!scene) return;
    setExporting(true);
    try {
      const toUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(new Error('Could not draw the plan.')); r.readAsDataURL(b); });
      const picture = async (pl: ScenePlan, fitFloor = false) => {
        if (!pl.elements.length && !pl.backgroundId) return undefined;
        const blob = await planPng(pl, undefined, 0, 2000, distance, p, { pad: 2.5, aspect: 1.1, fitFloor }); // about the shape of the box on the page
        const img = await createImageBitmap(blob);
        return { data: await toUrl(blob), w: img.width, h: img.height };
      };
      const pages: PlanPage[] = [];
      const name = (e: PlanElement, onSetPage = false) => e.label || kindName(e.kind, onSetPage);
      if (set && (set.elements.length || set.backgroundId)) {
        const furn = set.elements.filter(isFurniture);
        pages.push({
          title: `Set: ${set.name}`, facts: [p.locations.find((l) => l.id === set.locationId)?.setName ?? ''].filter(Boolean),
          lists: [{ head: 'Furniture', items: furn.map((e) => name(e, true)) }, { head: 'Doors and windows', items: set.elements.filter((e) => e.kind === 'door' || e.kind === 'window').map((e) => name(e, true)) }],
          image: await picture({ ...newPlan(scene.id), elements: set.elements, backgroundId: set.backgroundId, bgWidth: set.bgWidth, bgOpacity: set.bgOpacity, ...(set.bgX || set.bgY ? { bgX: set.bgX ?? 0, bgY: set.bgY ?? 0 } : {}) } as ScenePlan, true),
        });
      }
      for (const s of sceneShots) {
        const pic = storyboardPlan(p, s);
        const dg = diagramOf(p, s.id, plan)?.diagram;
        const els = dg?.elements ?? [];
        const cams = els.filter((e) => e.kind === 'camera'), actors = els.filter((e) => e.kind === 'actor');
        pages.push({
          title: `Shot ${s.shotNumber}`, facts: [s.shotType, s.lens, s.move].filter(Boolean), note: s.name || s.action || undefined,
          lists: [
            { head: 'Cameras', items: cams.map((c) => `${c.label} · ${c.focal ?? 35}mm${c.path?.length ? ` · moves (${c.path.length} point${c.path.length > 1 ? 's' : ''})` : ''}`) },
            { head: 'Actors', items: actors.map((a) => `${a.label || 'Actor'}${cams[0] ? ` · ${fmtDist(Math.hypot(a.x - cams[0].x, a.y - cams[0].y), distance)} from ${cams[0].label.replace(/^Camera\s+/i, 'cam ')}` : ''}`) },
            { head: 'Lights', items: els.filter((e) => e.kind === 'light').map((l) => `${l.lightType ?? 'Light'}${l.kelvin ? ` · ${l.kelvin}K` : ''}${l.label && l.label !== 'Light' ? ` · ${l.label}` : ''}`) },
            { head: 'Props', items: els.filter((e) => e.kind === 'prop').map((e) => name(e)) },
            { head: 'Furniture moved', items: (set?.elements ?? []).filter((e) => dg?.moved?.[e.id]).map((e) => name(e, true)) },
            { head: 'Doors', items: (set?.elements ?? []).filter((e) => e.kind === 'door' && dg?.doors && e.id in dg.doors).map((e) => `${name(e, true)} · ${dg!.doors![e.id] ? 'closed' : 'open'}`) },
          ],
          image: pic ? await picture(pic.plan) : undefined,
        });
      }
      if (!pages.length) { toast('Draw the set or a shot first.'); return; }
      download(`${safeName(p.title)} - Scene ${safeName(scene.number)} shot plans.pdf`, shotPlansPdf(p.title, `Scene ${scene.number}. ${scene.heading}`, pages).output('blob'));
    } catch (err) { toast((err as Error).message || 'Could not make the PDF.'); }
    finally { setExporting(false); }
  };

  /** Frames everything on the plan (or a default 40-foot area when it's empty). */
  const fit = (els = all, asp = aspectRef.current) => {
    const pts = els.flatMap((e) => [{ x: e.x, y: e.y }, ...(e.path ?? [])]);
    if (!pts.length) { setView({ x: -4, y: -4, w: bgId ? bgWidth + 8 : 44 }); return; }
    const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
    const x0 = Math.min(...xs) - 6, x1 = Math.max(...xs) + 6, y0 = Math.min(...ys) - 6, y1 = Math.max(...ys) + 6;
    const w = Math.max(16, x1 - x0, (y1 - y0) / asp);
    setView({ x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - (w * asp) / 2, w });
  };
  const aspectRef = useRef(0.7);
  useEffect(() => { setSel(null); setMeasure(null); setDraw(null); setTab(defaultTab()); }, [scene?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { fit(); }, [scene?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setSel(null); setMeasure(null); setMovingBg(false); setDraw(null); }, [tab]);

  // ---- writing ----
  /** Edits the project for this scene: makes its plan on first use, links the shared set, keeps the gear list in step. */
  const write = (fn: (dr: Draft<Project>, pl: Draft<ScenePlan>) => void, label: string | null = 'Edit plan') => {
    if (!scene || ro) return;
    update((dr) => {
      dr.plans ??= [];
      let pl = dr.plans.find((x) => x.sceneId === scene.id);
      if (!pl) { dr.plans.push(newPlan(scene.id) as Draft<ScenePlan>); pl = dr.plans[dr.plans.length - 1]; }
      if (!pl.setId && autoSet) pl.setId = autoSet.id;
      fn(dr, pl);
      syncPlanGear(dr);
    }, label);
  };
  const ensureSet = (dr: Draft<Project>, pl: Draft<ScenePlan>): Draft<PlanSet> => {
    dr.sets ??= [];
    const have = pl.setId ? dr.sets.find((x) => x.id === pl.setId) : undefined;
    if (have) return have;
    const s = newSet(setNameFrom(scene!.set), sceneLocation(dr as Project, scene!)?.id);
    dr.sets.push(s);
    pl.setId = s.id;
    return dr.sets[dr.sets.length - 1];
  };
  const ensureDiagram = (dr: Draft<Project>, pl: Draft<ScenePlan>, shotId: string): Draft<ShotDiagram> => {
    for (const x of dr.plans ?? []) if (x.shots?.[shotId]) return x.shots[shotId];
    pl.shots ??= {};
    pl.shots[shotId] = { elements: [] };
    return pl.shots[shotId];
  };
  /** Edits what this tab holds: the set, a shot's diagram, or the scene's old drawing. */
  const editLayer = (fn: (h: { elements: PlanElement[] }, dr: Draft<Project>) => void, label: string | null = 'Edit plan') => write((dr, pl) => {
    const h = onSet ? ensureSet(dr, pl) : onScene ? pl : ensureDiagram(dr, pl, tab);
    fn(h as { elements: PlanElement[] }, dr);
  }, label);

  const toFeet = (clientX: number, clientY: number) => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const pt = new DOMPoint(clientX, clientY).matrixTransform(m);
    return { x: pt.x, y: pt.y };
  };
  const center = () => ({ x: view.x + view.w / 2, y: view.y + (view.w * aspect) / 2 });

  const add = (kind: PlanElementKind, place?: { x: number; y: number }) => {
    if (!scene) return;
    // Added with a button: start in the middle and step aside from anything already there.
    let at = place ?? center();
    for (let i = 0; !place && i < 40 && all.some((e) => Math.hypot(e.x - at.x, e.y - at.y) < 1.5); i++) at = { x: at.x + 2.5, y: at.y + (i % 4 === 3 ? 2.5 : 0) };
    const el = newElement(kind, Math.round(at.x * 2) / 2, Math.round(at.y * 2) / 2, { elements: own } as ScenePlan);
    if (kind === 'prop' && onSet) el.label = 'Furniture';
    // A door or window put down near a wall goes into it.
    if (kind === 'door' || kind === 'window') { const into = snapIntoWall(el, at, walls); if (into) Object.assign(el, into); }
    if (kind === 'actor') {
      const cast = sceneCast(p, scene);
      const used = new Set(own.filter((e) => e.kind === 'actor').map((e) => e.character));
      const who = cast.find((c) => !used.has(c));
      if (who) { el.character = who; el.label = who; }
    }
    if (kind === 'camera' && shot) el.shotId = shot.id;
    editLayer((h, dr) => {
      h.elements.push(el);
      if (el.character) giveColor(dr, el.character);
      // The shot's lens follows its first camera.
      const s = el.shotId ? dr.shots.find((x) => x.id === el.shotId) : undefined;
      if (s && !s.lens) { s.lens = `${el.focal}mm`; s.shotType ||= shotTypeFor(el.focal ?? 35); }
    }, `Add ${kindName(kind, onSet).toLowerCase()}`);
    setSel(el.id);
  };

  /** A character placed for the first time gets the next colour of their own (the same in every shot). */
  const giveColor = (dr: Draft<Project>, name: string) => {
    const k = characterKey(name);
    if (!k || dr.characterColors?.[k]) return;
    dr.characterColors ??= {};
    dr.characterColors[k] = nextCharacterColor(dr as Project);
  };
  /** An actor's colour: their character's everywhere, or this one actor's if it has no character. */
  const setActorColor = (el: PlanElement, hex: string, label: string | null) => {
    if (!el.character) { setEl(el.id, { color: hex }, label); return; }
    write((dr) => { dr.characterColors ??= {}; dr.characterColors[characterKey(el.character!)] = hex; }, label);
  };
  // Walls and shut doors stop light and the camera's view; windows and open doors let it through.
  const { walls, openings } = useMemo(() => lightStops([...backdrop, ...own]), [backdrop, own]); // eslint-disable-line react-hooks/exhaustive-deps
  // Structural walls only (exclude closed doors so windows/doors/walls don't snap into closed doors).
  const structWalls = useMemo(() => walls.filter((w) => w.kind === 'wall'), [walls]);

  /** Adds walls drawn with the room or wall tool (corners on the walls' centre lines). */
  const addWalls = (corners: Pt[], closed: boolean) => {
    const segs: { x: number; y: number; w: number; h: number; rot: number }[] = [];
    for (let i = 0; i + 1 < corners.length; i++) if (Math.hypot(corners[i + 1].x - corners[i].x, corners[i + 1].y - corners[i].y) >= 0.5) segs.push(wallBetween(corners[i], corners[i + 1]));
    if (closed && corners.length > 2) segs.push(wallBetween(corners[corners.length - 1], corners[0]));
    if (!segs.length) return;
    editLayer((h) => { for (const g of segs) h.elements.push({ ...newElement('wall', g.x, g.y, { elements: [] } as unknown as ScenePlan), ...g }); }, closed && segs.length === 4 && corners.length === 4 ? 'Draw room' : `Draw ${segs.length} wall${segs.length > 1 ? 's' : ''}`);
  };
  /** Where a click lands when drawing walls: on a nearby wall corner, else on the half-foot grid, kept straight when nearly so. */
  const drawPoint = (raw: Pt, free: boolean, from?: Pt): Pt => {
    const corner = free ? null : nearestCorner(raw, structWalls, Math.max(0.5, 10 * u)) ?? (draw?.pts?.length ? nearestCorner(raw, draw.pts.map((q) => ({ x: q.x, y: q.y, w: 0.5, h: 0.5, rot: 0 })), Math.max(0.5, 10 * u)) : null);
    if (corner) return corner;
    let q = free ? raw : { x: Math.round(raw.x * 2) / 2, y: Math.round(raw.y * 2) / 2 };
    if (from && !free) {
      const ang = Math.abs((Math.atan2(q.y - from.y, q.x - from.x) * 180) / Math.PI) % 90;
      if (ang < 6 || ang > 84) q = Math.abs(q.x - from.x) > Math.abs(q.y - from.y) ? { x: q.x, y: from.y } : { x: from.x, y: q.y };
    }
    return q;
  };
  const finishWalls = (closed = false) => {
    if (draw?.mode === 'walls' && draw.pts && draw.pts.length > 1) addWalls(draw.pts, closed);
    setDraw(null);
  };

  /** Moves a piece of the set's furniture for this shot only. */
  const moveFurniture = (id: string, patch: Partial<PlanElement>, label: string | null = null) => {
    if (!shot) return;
    const cur = backdrop.find((x) => x.id === id);
    if (!cur) return;
    write((dr, pl) => {
      const dg = ensureDiagram(dr, pl, shot.id);
      dg.moved ??= {};
      dg.moved[id] = { x: patch.x ?? cur.x, y: patch.y ?? cur.y, rot: patch.rot ?? cur.rot };
    }, label);
  };
  const putBack = (id: string) => shot && write((dr, pl) => { const dg = ensureDiagram(dr, pl, shot.id); if (dg.moved) delete dg.moved[id]; }, 'Put furniture back');
  /** Opens or shuts a set door for this shot only. Back to how the set has it, the shot keeps nothing. */
  const setShotDoor = (id: string, closed: boolean) => {
    const inSet = set?.elements.find((x) => x.id === id);
    if (!shot || !inSet) return;
    write((dr, pl) => {
      const dg = ensureDiagram(dr, pl, shot.id);
      if (closed === !!inSet.closed) { if (dg.doors) delete dg.doors[id]; }
      else (dg.doors ??= {})[id] = closed;
      if (dg.doors && !Object.keys(dg.doors).length) delete dg.doors;
    }, closed ? 'Close door' : 'Open door');
  };

  /** Right-click / long-press menu for an item on the plan. */
  const itemMenu = (el: PlanElement, at: { x: number; y: number }) => {
    if (ro) return;
    setSel(el.id);
    if (!own.some((x) => x.id === el.id)) {
      if (el.kind === 'door' && shot) {
        openActions(el.label || 'Door', [{ label: el.closed ? 'Open it for this shot' : 'Close it for this shot', run: () => setShotDoor(el.id, !el.closed) }], at);
        return;
      }
      if (!movable(el)) return;
      openActions(el.label || 'Furniture', [
        { label: 'Turn left 15°', run: () => moveFurniture(el.id, { rot: el.rot - 15 }, 'Rotate') },
        { label: 'Turn right 15°', run: () => moveFurniture(el.id, { rot: el.rot + 15 }, 'Rotate') },
        ...(found?.diagram.moved?.[el.id] ? [{ label: 'Put back where the set has it', run: () => putBack(el.id) }] : []),
      ], at);
      return;
    }
    openActions(el.label || kindName(el.kind, onSet), [
      { label: 'Turn left 15°', run: () => setEl(el.id, { rot: el.rot - 15 }, 'Rotate') },
      { label: 'Turn right 15°', run: () => setEl(el.id, { rot: el.rot + 15 }, 'Rotate') },
      ...(el.kind === 'camera' || el.kind === 'actor' ? [{ label: '＋ Move point', run: () => addMovePoint(el) }] : []),
      ...(el.path?.length ? [{ label: 'Clear move', run: () => setEl(el.id, { path: undefined }, 'Clear move') }] : []),
      ...(el.kind !== 'camera' ? [{ label: 'Duplicate', run: () => { const copy = { ...el, id: newId(), x: el.x + 2, y: el.y + 2, path: undefined }; editLayer((h) => { h.elements.push(copy); }, 'Duplicate'); setSel(copy.id); } }] : []),
      { label: 'Remove', danger: true, run: () => remove(el) },
    ], at);
  };

  const addMovePoint = (el: PlanElement) => {
    const last = el.path?.[el.path.length - 1] ?? { x: el.x, y: el.y };
    const a = (el.rot * Math.PI) / 180;
    setEl(el.id, { path: [...(el.path ?? []), { x: Math.round((last.x + Math.cos(a) * 4) * 4) / 4, y: Math.round((last.y + Math.sin(a) * 4) * 4) / 4 }] }, 'Add move point');
  };

  const remove = (el: PlanElement) => {
    if (!own.some((x) => x.id === el.id)) return;
    editLayer((h) => { h.elements = h.elements.filter((x) => x.id !== el.id); }, `Remove ${kindName(el.kind, onSet).toLowerCase()}`);
    setSel(null);
  };

  const setEl = (id: string, patch: Partial<PlanElement>, label: string | null = null) => {
    if (!own.some((x) => x.id === id)) { if (backdrop.some((x) => x.id === id && movable(x))) moveFurniture(id, patch, label); return; }
    editLayer((h, dr) => {
      const e = h.elements.find((x) => x.id === id);
      if (!e) return;
      Object.assign(e, patch);
      if (patch.character) giveColor(dr, patch.character);
      // Keep the camera's shot in step with its lens and movement.
      if (e.kind === 'camera' && e.shotId) {
        const s = dr.shots.find((x) => x.id === e.shotId);
        if (s) {
          if ('focal' in patch) { s.lens = `${e.focal}mm`; s.shotType = s.shotType || shotTypeFor(e.focal ?? 35); }
          if ('path' in patch && e.path?.length && !s.move) s.move = 'Track';
          // A moving camera gets a storyboard panel at its start, each move point and its end.
          if ('path' in patch) syncMoveFrames(dr, s.id, (e.path?.length ?? 0) + 1);
        }
      }
    }, label);
  };

  // ---- shots ----
  const sourcesFor = () => [
    ...sceneShots.filter((s) => {
      const dg = diagramOf(p, s.id, plan)?.diagram;
      return !!(dg?.elements.length || dg?.moved || dg?.doors);
    }).map((s) => ({ id: s.id, label: `Copy of ${s.shotNumber}`, note: 'Same cameras, lights, actors and furniture. Move what changes.' })),
    ...(plan?.elements.length ? [{ id: 'scene', label: 'Copy of the scene drawing', note: 'The drawing this scene had before shots had their own.' }] : []),
    { id: 'empty', label: 'Empty', note: 'Just the set.' },
  ];
  const startAdding = () => {
    const src = sourcesFor();
    const pick = shot && src.some((x) => x.id === shot.id) ? shot.id : src.length > 1 ? src[src.length - 2].id : 'empty';
    setAdding({ from: pick });
  };
  const sourceDiagram = (dr: Draft<Project>, pl: Draft<ScenePlan>, from: string) =>
    from === 'empty' ? undefined : from === 'scene' ? { elements: pl.elements } : diagramOf(dr as Project, from, pl as ScenePlan)?.diagram;
  const createShot = (from: string) => {
    if (!scene) return;
    const s = blankShot(scene.id, sceneShots.reduce((n, x) => Math.max(n, x.order + 1), 0), nextShotNumber(scene.number, sceneShots.map((x) => x.shotNumber)));
    write((dr, pl) => {
      const copy = copyDiagram(sourceDiagram(dr, pl, from), s.id);
      const cam = copy.elements.find((e) => e.kind === 'camera');
      if (cam) { s.lens = `${cam.focal}mm`; s.shotType = shotTypeFor(cam.focal ?? 35); }
      dr.shots.push(s);
      pl.shots ??= {};
      pl.shots[s.id] = copy;
    }, `Add shot ${s.shotNumber}`);
    setAdding(null);
    setTab(s.id);
  };
  const startFrom = (from: string) => shot && write((dr, pl) => {
    const copy = copyDiagram(sourceDiagram(dr, pl, from), shot.id);
    const dg = ensureDiagram(dr, pl, shot.id);
    dg.elements = copy.elements;
    if (copy.moved) dg.moved = copy.moved; else delete dg.moved;
    if (copy.doors) dg.doors = copy.doors; else delete dg.doors;
    const cam = copy.elements.find((e) => e.kind === 'camera');
    const sh = dr.shots.find((x) => x.id === shot.id);
    if (cam && sh && !sh.lens) { sh.lens = `${cam.focal}mm`; sh.shotType = sh.shotType || shotTypeFor(cam.focal ?? 35); }
  }, `Start ${shot.shotNumber} from another shot`);

  // ---- floor plan ----
  const importFloorPlan = async (f: File) => {
    try {
      const img = isPdf(f) ? await pdfFirstPageImage(f) : await prepareImage(f);
      const id = await putMedia(p.id, img);
      write((dr, pl) => { const s = ensureSet(dr, pl); s.backgroundId = id; s.bgWidth ??= 40; s.bgOpacity ??= 0.6; }, 'Floor plan');
      setView({ x: -2, y: -2, w: (set?.bgWidth ?? 40) + 4 }); // show the whole drawing
      toast(isPdf(f) ? 'Floor plan added (first page of the PDF). Measure a wall to put it to scale.' : 'Floor plan added. Measure a wall to put it to scale.');
    } catch (err) { toast((err as Error).message || 'That file could not be read.'); }
  };
  const finishMeasure = async (a: { x: number; y: number }, b: { x: number; y: number }) => {
    const feet = Math.hypot(b.x - a.x, b.y - a.y);
    if (feet < 0.05) { setMeasure(null); return; }
    const answer = await askText('How long is that, really?', { message: `Type the real length of the line you drew, in ${distance === 'm' ? 'metres' : 'feet'}. The floor plan is resized so it's to scale.`, placeholder: distance === 'm' ? '4.2' : '14', confirmLabel: 'Scale the floor plan' });
    setMeasure(null);
    const n = answer ? parseFloat(answer.replace(',', '.')) : NaN;
    if (!Number.isFinite(n) || n <= 0) return;
    const real = storeDistance(n, distance);
    const k = real / feet;
    // Scale around the first point clicked, so that point of the drawing stays where it is.
    write((dr, pl) => { const s = ensureSet(dr, pl); const x0 = s.bgX ?? 0, y0 = s.bgY ?? 0; s.bgWidth = Math.round((s.bgWidth ?? 40) * k * 100) / 100; s.bgX = Math.round((a.x - (a.x - x0) * k) * 100) / 100; s.bgY = Math.round((a.y - (a.y - y0) * k) * 100) / 100; }, 'Scale floor plan');
    toast(`Floor plan to scale: that line is ${n} ${distance}.`);
  };

  // Remember the pre-drag element or floor-plan coordinates so finishing a drag records one clean undo step.
  const dragUndoRef = useRef<{
    kind: 'el' | 'furniture' | 'bg';
    id?: string;
    label: string;
    before: Record<string, unknown>;
    hadMoved?: boolean;
  } | null>(null);

  // ---- pointer handling ----
  const onDown = (e: React.PointerEvent, target?: { id: string; kind: 'move' | 'rotate' | 'key' | 'length' | 'depth' | 'size'; key?: number }) => {
    notePointer(e);
    if (isPalm(e)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      clearTimeout(press.current);
      try { svg.current?.setPointerCapture(e.pointerId); } catch { /* gone */ }
      const [a, b] = [...pointers.current.values()];
      pinch.current = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, w0: view.w };
      setDrag(null);
      dragUndoRef.current = null;
      return;
    }
    e.stopPropagation();
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* gone */ }
    const pt = toFeet(e.clientX, e.clientY);
    if (draw && !ro) {
      try { svg.current?.setPointerCapture(e.pointerId); } catch { /* gone */ }
      if (draw.mode === 'room') { const a = drawPoint(pt, e.shiftKey); setDraw({ mode: 'room', a, hover: a }); return; }
      const pts = draw.pts ?? [];
      const q = drawPoint(pt, e.shiftKey, pts[pts.length - 1]);
      const last = pts[pts.length - 1];
      // Clicking the last corner again finishes; clicking the first one closes the room.
      if (last && Math.hypot(q.x - last.x, q.y - last.y) < 0.1) { finishWalls(); return; }
      if (pts.length > 2 && Math.hypot(q.x - pts[0].x, q.y - pts[0].y) < 0.1) { addWalls(pts, true); setDraw(null); return; }
      setDraw({ mode: 'walls', pts: [...pts, q], hover: q });
      return;
    }
    if (measure) {
      if (!measure.a) setMeasure({ a: pt });
      else { setMeasure({ a: measure.a, b: pt }); void finishMeasure(measure.a, pt); }
      return;
    }
    if (target && !ro) {
      const el = all.find((x) => x.id === target.id);
      if (!el) return;
      setSel(el.id);
      // Touch: hold still on an item for its menu (the touch version of right-click).
      clearTimeout(press.current);
      if (e.pointerType !== 'mouse' && target.kind === 'move') {
        const at = { x: e.clientX, y: e.clientY };
        press.current = setTimeout(() => { setDrag(null); dragUndoRef.current = null; itemMenu(el, at); }, 500);
      }
      const k = target.key != null ? el.path?.[target.key] : undefined;
      const undoLabel = target.kind === 'rotate' ? 'Rotate' : target.kind === 'length' || target.kind === 'depth' || target.kind === 'size' ? 'Resize' : target.kind === 'key' ? 'Move path' : 'Move';
      const isOwnEl = own.some((x) => x.id === el.id);
      dragUndoRef.current = isOwnEl
        ? { kind: 'el', id: el.id, label: undoLabel, before: { x: el.x, y: el.y, rot: el.rot, w: el.w, h: el.h, ...(el.path ? { path: el.path.map((q) => ({ ...q })) } : {}) } }
        : { kind: 'furniture', id: el.id, label: undoLabel, before: { x: el.x, y: el.y, rot: el.rot }, hadMoved: !!found?.diagram.moved?.[el.id] };
      setDrag({ kind: target.kind, id: el.id, key: target.key, start: pt, orig: { x: k?.x ?? el.x, y: k?.y ?? el.y, rot: el.rot, w: el.w, h: el.h }, moved: false });
      return;
    }
    if (target) { setSel(target.id); return; }
    setSel(null);
    if (movingBg && !ro) {
      dragUndoRef.current = { kind: 'bg', label: 'Move floor plan', before: { x: bgX, y: bgY } };
      setDrag({ kind: 'bg', start: pt, orig: { x: bgX, y: bgY, rot: 0 }, moved: false });
      return;
    }
    setDrag({ kind: 'pan', start: { x: e.clientX, y: e.clientY }, orig: { x: view.x, y: view.y, rot: 0 }, moved: false });
  };
  const onMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const w = Math.max(8, Math.min(200, pinch.current.w0 * (pinch.current.d0 / (Math.hypot(a.x - b.x, a.y - b.y) || 1))));
      setView((v) => ({ x: v.x + (v.w - w) / 2, y: v.y + ((v.w - w) * aspect) / 2, w }));
      return;
    }
    if (measure?.a && !measure.b) { setMeasureHover(toFeet(e.clientX, e.clientY)); return; }
    if (draw) {
      const raw = toFeet(e.clientX, e.clientY);
      const from = draw.mode === 'walls' ? draw.pts?.[draw.pts.length - 1] : undefined;
      setDraw({ ...draw, hover: drawPoint(raw, e.shiftKey, from) });
      return;
    }
    if (!drag) return;
    if (drag.kind === 'pan') {
      const r = svg.current!.getBoundingClientRect();
      const k = view.w / r.width;
      setView((v) => ({ ...v, x: drag.orig.x - (e.clientX - drag.start.x) * k, y: drag.orig.y - (e.clientY - drag.start.y) * k }));
      return;
    }
    const pt = toFeet(e.clientX, e.clientY);
    const snap = (n: number) => (e.shiftKey ? n : Math.round(n * 4) / 4);
    if (drag.kind === 'bg') {
      const x = Math.round((drag.orig.x + pt.x - drag.start.x) * 20) / 20, y = Math.round((drag.orig.y + pt.y - drag.start.y) * 20) / 20;
      if (!drag.moved) setDrag({ ...drag, moved: true });
      write((dr, pl) => { const s = ensureSet(dr, pl); s.bgX = x; s.bgY = y; }, null);
      return;
    }
    if (!drag.moved && Math.hypot(pt.x - drag.start.x, pt.y - drag.start.y) < 0.15) return;
    clearTimeout(press.current);
    const live = { ...drag, moved: true };
    setDrag(live);
    const el = all.find((x) => x.id === drag.id);
    if (!el) return;
    if (drag.kind === 'move') {
      const to = { x: snap(drag.orig.x + pt.x - drag.start.x), y: snap(drag.orig.y + pt.y - drag.start.y) };
      const others = structWalls.filter((w) => w.id !== el.id);
      // Walls join up at corners; doors and windows go into the wall they're dragged onto (Shift: neither).
      if (!e.shiftKey && el.kind === 'wall') { setEl(el.id, snapWallMove({ ...el, ...to }, others, Math.max(0.5, 10 * u))); return; }
      if (!e.shiftKey && (el.kind === 'door' || el.kind === 'window')) {
        const into = snapIntoWall(el, { x: drag.orig.x + pt.x - drag.start.x, y: drag.orig.y + pt.y - drag.start.y }, others);
        if (into) { setEl(el.id, into); return; }
      }
      setEl(el.id, to);
    }
    if (drag.kind === 'length' || drag.kind === 'depth') {
      // The edge follows the pointer by as much as it has moved (the handle sits a little outside the edge).
      const ang = (drag.orig.rot * Math.PI) / 180, cos = Math.cos(ang), sin = Math.sin(ang);
      const edge = drag.kind === 'length' ? { x: drag.orig.x + cos * (drag.orig.w ?? 3) / 2, y: drag.orig.y + sin * (drag.orig.w ?? 3) / 2 } : { x: drag.orig.x - sin * (drag.orig.h ?? 0.5) / 2, y: drag.orig.y + cos * (drag.orig.h ?? 0.5) / 2 };
      const sized = resizeTo(drag.orig, drag.kind, { x: edge.x + pt.x - drag.start.x, y: edge.y + pt.y - drag.start.y }, snap);
      setEl(el.id, el.kind === 'wall' && drag.kind === 'length' && !e.shiftKey ? snapWallLength({ ...el, ...drag.orig }, sized, structWalls.filter((w) => w.id !== el.id), Math.max(0.5, 10 * u)) : sized);
      return;
    }
    if (drag.kind === 'size') { const w = Math.max(0.5, Math.min(10, 2 * Math.hypot(pt.x - el.x, pt.y - el.y))); setEl(el.id, { w: e.shiftKey ? Math.round(w * 100) / 100 : Math.round(w * 4) / 4 }); return; }
    if (drag.kind === 'rotate') {
      // Sized things have their turn handle above them (their length handle is in front).
      let deg = (Math.atan2(pt.y - el.y, pt.x - el.x) * 180) / Math.PI + (isSized(el) ? 90 : 0);
      if (!e.shiftKey) deg = Math.round(deg / 15) * 15;
      setEl(el.id, { rot: deg });
    }
    if (drag.kind === 'key') {
      const path = [...(el.path ?? [])];
      path[drag.key!] = { ...path[drag.key!], x: snap(drag.orig.x + pt.x - drag.start.x), y: snap(drag.orig.y + pt.y - drag.start.y) };
      setEl(el.id, { path });
    }
  };
  const [measureHover, setMeasureHover] = useState<{ x: number; y: number } | null>(null);
  const onUp = (e: React.PointerEvent) => {
    notePointer(e);
    if (draw?.mode === 'room' && draw.a && draw.hover) {
      const corners = roomWalls(draw.a, draw.hover).length ? [draw.a, { x: draw.hover.x, y: draw.a.y }, draw.hover, { x: draw.a.x, y: draw.hover.y }] : [];
      if (corners.length) addWalls(corners, true);
      setDraw(null);
    }
    // Commit one coalesced undo entry spanning the entire drag (pre-drag -> post-drag).
    const du = dragUndoRef.current;
    dragUndoRef.current = null;
    if (drag?.moved && du) {
      if (du.kind === 'bg') {
        const after = { x: bgX, y: bgY };
        if (after.x !== du.before.x || after.y !== du.before.y) {
          write((dr, pl) => { const s = ensureSet(dr, pl); s.bgX = du.before.x as number; s.bgY = du.before.y as number; }, null);
          write((dr, pl) => { const s = ensureSet(dr, pl); s.bgX = after.x; s.bgY = after.y; }, du.label);
        }
      } else if (du.kind === 'el' && du.id) {
        const curEl = own.find((x) => x.id === du.id);
        if (curEl) {
          const after: Partial<PlanElement> = { x: curEl.x, y: curEl.y, rot: curEl.rot, w: curEl.w, h: curEl.h, ...(curEl.path ? { path: curEl.path.map((q) => ({ ...q })) } : {}) };
          setEl(du.id, du.before as Partial<PlanElement>, null);
          setEl(du.id, after, du.label);
        }
      } else if (du.kind === 'furniture' && du.id && shot) {
        const curMoved = found?.diagram.moved?.[du.id];
        if (curMoved) {
          const after = { ...curMoved };
          write((dr, pl) => {
            const dg = ensureDiagram(dr, pl, shot.id);
            if (!du.hadMoved) { if (dg.moved) delete dg.moved[du.id!]; }
            else { dg.moved ??= {}; dg.moved[du.id!] = { x: du.before.x as number, y: du.before.y as number, rot: du.before.rot as number }; }
          }, null);
          write((dr, pl) => { const dg = ensureDiagram(dr, pl, shot.id); dg.moved ??= {}; dg.moved[du.id!] = after; }, du.label);
        }
      }
    }
    clearTimeout(press.current);
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    setDrag(null);
  };
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const pt = toFeet(e.clientX, e.clientY);
        setView((v) => {
          const w = Math.max(8, Math.min(200, v.w * Math.exp(e.deltaY * 0.004)));
          const k = w / v.w;
          return { x: pt.x - (pt.x - v.x) * k, y: pt.y - (pt.y - v.y) * k, w };
        });
      } else {
        const r = el.getBoundingClientRect();
        setView((v) => ({ ...v, x: v.x + e.deltaX * (v.w / r.width), y: v.y + e.deltaY * (v.w / r.width) }));
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'Escape' && measure) { setMeasure(null); return; }
      if (draw && (e.key === 'Escape' || e.key === 'Enter')) { e.preventDefault(); finishWalls(); return; }
      if (!sel) return;
      const el = all.find((x) => x.id === sel);
      if (!el) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && own.some((x) => x.id === el.id)) { e.preventDefault(); remove(el); }
      if (e.key.toLowerCase() === 'r') setEl(el.id, { rot: el.rot + (e.shiftKey ? -15 : 15) }, 'Rotate');
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // The plan's shape follows the canvas (tall on a phone held upright, wide on a desktop).
  const [aspect, setAspect] = useState(0.7);
  const fitRef = useRef(fit);
  fitRef.current = fit;
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width > 0) setPxWide(width);
      if (width > 0 && height > 0) {
        const a = Math.max(0.4, Math.min(2.2, height / width));
        if (Math.abs(a - aspectRef.current) > 0.05) { aspectRef.current = a; setAspect(a); fitRef.current(undefined, a); }
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [d.scenes.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const selected = all.find((x) => x.id === sel);
  const selectedIsOwn = !!selected && own.some((x) => x.id === selected.id);
  const grid = useMemo(() => {
    const lines: JSX.Element[] = [];
    const x0 = Math.floor(view.x), x1 = Math.ceil(view.x + view.w), y0 = Math.floor(view.y), y1 = Math.ceil(view.y + view.w * aspect);
    const step = view.w > 90 ? 5 : 1;
    for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) lines.push(<line key={`x${x}`} x1={x} y1={y0} x2={x} y2={y1} className={x % 5 === 0 ? 'g5' : 'g1'} />);
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) lines.push(<line key={`y${y}`} x1={x0} y1={y} x2={x1} y2={y} className={y % 5 === 0 ? 'g5' : 'g1'} />);
    return lines;
  }, [view, aspect]);
  // Labels sit beside things, clear of other things and other labels.
  const labelH = 15 * u;
  const labels = useMemo(() => placeLabels(all.filter((e) => e.kind !== 'wall' && e.kind !== 'text').map((e) => ({ id: e.id, x: e.x, y: e.y, r: footprint(e), text: labelText(e) })), labelH), [all, labelH]); // eslint-disable-line react-hooks/exhaustive-deps
  const sight = (o: Pt, deg: number) => sightReach(o, deg, CONE, walls, openings);
  const beam = (o: Pt, deg: number) => beamPoints(o, deg, 60, 9, walls, openings).map((q) => `${q.x},${q.y}`).join(' ');
  const sceneIdx = d.scenes.findIndex((s) => s.id === scene?.id);

  if (!d.scenes.length) return <Empty title="No scenes yet"><p className="muted">Write or import a script, then block each scene here.</p></Empty>;

  const addKinds = onSet ? SET_KINDS_ADD : SHOT_KINDS_ADD;
  const [main, extra] = onSet ? [addKinds.slice(0, 4), addKinds.slice(4)] : [addKinds.slice(0, 3), addKinds.slice(3)];
  const canAdd = !ro && (onSet || onScene || !!shot);
  const prevWithDiagram = shot ? [...sceneShots.slice(0, sceneShots.indexOf(shot))].reverse().find((s) => diagramOf(p, s.id, plan)?.diagram.elements.length) : undefined;
  const usedIn = set ? (p.plans ?? []).filter((x) => x.setId === set.id || (!x.setId && x.sceneId === scene?.id && autoSet?.id === set.id)).length : 0;

  return (
    <div className="designer with-side">
      <section className="main designer-main">
        <div className="toolbar op-toolbar">
          <span className="op-scene">
            <button className="icon-btn" disabled={sceneIdx <= 0} onClick={() => setSceneId(d.scenes[sceneIdx - 1].id)} title="Previous scene" aria-label="Previous scene">‹</button>
            <select value={scene?.id} onChange={(e) => setSceneId(e.target.value)} aria-label="Scene">
              {d.scenes.map((s) => <option key={s.id} value={s.id}>{s.number}. {s.heading}{(p.plans ?? []).some((x) => x.sceneId === s.id && (x.elements.length || Object.keys(x.shots ?? {}).length)) ? ' ●' : ''}</option>)}
            </select>
            <button className="icon-btn" disabled={sceneIdx < 0 || sceneIdx >= d.scenes.length - 1} onClick={() => setSceneId(d.scenes[sceneIdx + 1].id)} title="Next scene" aria-label="Next scene">›</button>
          </span>
          <div className="op-tabs" role="tablist" aria-label="Set and shots">
            <button role="tab" aria-selected={onSet} className={onSet ? 'on' : ''} onClick={() => setTab('set')} title="The room: walls, doors, windows, furniture and the floor plan, shared by every shot">Set</button>
            <span className="op-div" />
            {sceneShots.map((s) => (
              <button key={s.id} role="tab" aria-selected={tab === s.id} className={tab === s.id ? 'on' : ''} onClick={() => setTab(s.id)} title={s.name || s.action || `Shot ${s.shotNumber}`}>
                {s.shotNumber}{s.shotType ? <small>{s.shotType}</small> : null}
              </button>
            ))}
            {!!plan?.elements.length && <button role="tab" aria-selected={onScene} className={onScene ? 'on' : ''} onClick={() => setTab('scene')} title="This scene's drawing from before each shot had its own">Scene drawing</button>}
            {!ro && <button className="op-add" onClick={startAdding}>＋ Shot</button>}
          </div>
          <span className="spacer" />
          {canAdd && <span className="designer-add">
            {onSet && <>
              <button className={draw?.mode === 'room' ? 'on' : ''} onClick={() => { setSel(null); setMeasure(null); setDraw(draw?.mode === 'room' ? null : { mode: 'room' }); }} title="Drag a rectangle on the plan: four walls, joined at the corners">▭ Room</button>
              <button className={draw?.mode === 'walls' ? 'on' : ''} onClick={() => { setSel(null); setMeasure(null); if (draw?.mode === 'walls') finishWalls(); else setDraw({ mode: 'walls' }); }} title="Click each corner; click the first corner to close the room">⌐ Walls</button>
            </>}
            {main.map((k) => <button key={k} draggable title={`Add ${kindName(k, onSet).toLowerCase()} (or drag it onto the plan)`} onDragStart={(e) => { e.dataTransfer.setData(DRAG_KIND, k); e.dataTransfer.effectAllowed = 'copy'; }} onClick={() => add(k)}>＋ {kindName(k, onSet)}</button>)}
            <More label="More to add">
              {extra.map((k) => <button key={k} draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_KIND, k); e.dataTransfer.effectAllowed = 'copy'; }} onClick={() => add(k)}>＋ {kindName(k, onSet)}</button>)}
            </More>
          </span>}
          <More label="Plan options" always>
            <button onClick={() => fit()}>Fit to plan</button>
            <button disabled={exporting} onClick={() => void exportPng(false)}>Export PNG — fit to content</button>
            <button disabled={exporting} onClick={() => void exportPng(true)}>Export PNG with grid</button>
            {!ro && <button onClick={() => fileRef.current?.click()}>{bgId ? 'Replace' : 'Add'} floor plan…</button>}
            <button disabled={exporting} onClick={() => void printPlans()}>Print this scene's shot plans (PDF)</button>
          </More>
          <input ref={fileRef} type="file" accept="image/*,application/pdf,.pdf" hidden onChange={(e) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (f) void importFloorPlan(f);
          }} />
        </div>
        <div className={`designer-canvas${measure || draw ? ' measuring' : ''}${movingBg ? ' moving-bg' : ''}`}>
          <svg ref={svg} viewBox={`${view.x} ${view.y} ${view.w} ${view.w * aspect}`} preserveAspectRatio="xMidYMid meet"
            onPointerDown={(e) => onDown(e)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            onDragOver={(e) => { if (canAdd && e.dataTransfer.types.includes(DRAG_KIND)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }}
            onDrop={(e) => { const k = e.dataTransfer.getData(DRAG_KIND) as PlanElementKind; if (!k || !canAdd) return; e.preventDefault(); add(k, toFeet(e.clientX, e.clientY)); }}
            onDoubleClick={(e) => {
              if (!canAdd || measure || draw || (e.target !== svg.current && !(e.target as Element).classList.contains('bg'))) return;
              const at = toFeet(e.clientX, e.clientY);
              openActions('Add here', addKinds.map((k) => ({ label: kindName(k, onSet), run: () => add(k, at) })), { x: e.clientX, y: e.clientY });
            }}>
            <style>{zoomCss(u, coarse)}</style>
            {bgUrl && <image className="bg" href={bgUrl} x={bgX} y={bgY} width={bgWidth} opacity={bgOpacity} preserveAspectRatio="xMinYMin meet" />}
            <g className="grid">{grid}</g>
            {backdrop.map((el) => {
              const canMove = movable(el) && !ro;
              // A set door can be picked in a shot, to open or shut it for that shot (not moved).
              const pick = !canMove && !!shot && el.kind === 'door';
              return <ElementView key={`s${el.id}`} el={el} spot={labels.get(el.id)} u={u} coarse={coarse} sight={sight} beam={beam} color={actorColor(p, el)} onSet={false} locked={!canMove && !pick} still={pick} fromSet selected={el.id === sel}
                moved={!!found?.diagram.moved?.[el.id] || (found?.diagram.doors ? el.id in found.diagram.doors : false)}
                onDown={(e, kind) => { if (pick) { e.stopPropagation(); setSel(el.id); return; } if (canMove && kind !== 'length' && kind !== 'depth') onDown(e, { id: el.id, kind }); }}
                onMenu={(at) => (canMove || pick) && itemMenu(el, at)} />;
            })}
            {own.filter((x) => x.path?.length).map((el) => (
              <g key={`p${el.id}`} className="path">
                <polyline points={[{ x: el.x, y: el.y }, ...el.path!].map((k) => `${k.x},${k.y}`).join(' ')} />
                {el.path!.map((k, i) => (
                  <g key={i} className="key" onPointerDown={(e) => onDown(e, { id: el.id, kind: 'key', key: i })}>
                    <circle cx={k.x} cy={k.y} r={Math.max(0.3, (coarse ? 13 : 9) * u)} />
                    <text x={k.x} y={k.y + 3.5 * u} textAnchor="middle">{i + 1}</text>
                  </g>
                ))}
              </g>
            ))}
            {selected?.kind === 'camera' && selectedIsOwn && own.filter((a) => a.kind === 'actor').map((a) => {
              const ft = Math.hypot(a.x - selected.x, a.y - selected.y);
              return (
                <g key={`d${a.id}`} className="dist">
                  <line x1={selected.x} y1={selected.y} x2={a.x} y2={a.y} />
                  <text x={(selected.x + a.x) / 2} y={(selected.y + a.y) / 2 - 4 * u} textAnchor="middle">{fmtDist(ft, distance)}</text>
                </g>
              );
            })}
            {own.map((el) => <ElementView key={el.id} el={el} spot={labels.get(el.id)} u={u} coarse={coarse} sight={sight} beam={beam} color={actorColor(p, el)} onSet={onSet} selected={el.id === sel} resizable={!ro} onDown={(e, kind) => onDown(e, { id: el.id, kind })} onMenu={(at) => itemMenu(el, at)} />)}
            {measure?.a && (() => { const b = measure.b ?? measureHover ?? measure.a; return (
              <g className="measure">
                <line x1={measure.a.x} y1={measure.a.y} x2={b.x} y2={b.y} />
                <circle cx={measure.a.x} cy={measure.a.y} r={0.3} /><circle cx={b.x} cy={b.y} r={0.3} />
              </g>
            ); })()}
            {draw?.mode === 'room' && draw.a && draw.hover && (
              <rect className="draw-preview" x={Math.min(draw.a.x, draw.hover.x)} y={Math.min(draw.a.y, draw.hover.y)} width={Math.abs(draw.hover.x - draw.a.x)} height={Math.abs(draw.hover.y - draw.a.y)} />
            )}
            {draw?.mode === 'walls' && !!draw.pts?.length && (
              <polyline className="draw-preview" points={[...draw.pts, ...(draw.hover ? [draw.hover] : [])].map((q) => `${q.x},${q.y}`).join(' ')} />
            )}
            {draw?.hover && <circle className="draw-dot" cx={draw.hover.x} cy={draw.hover.y} r={5 * u} />}
            {draw?.mode === 'room' && draw.a && draw.hover && <text className="draw-size" x={Math.max(draw.a.x, draw.hover.x) + 6 * u} y={Math.max(draw.a.y, draw.hover.y) + 14 * u}>{fmtDist(Math.abs(draw.hover.x - draw.a.x), distance)} × {fmtDist(Math.abs(draw.hover.y - draw.a.y), distance)}</text>}
            <g className="scale-bar" transform={`translate(${view.x + 16 * u} ${view.y + view.w * aspect - 18 * u})`}>
              <line x1={0} y1={0} x2={scaleBar(distance).len} y2={0} /><text x={scaleBar(distance).len / 2} y={-5 * u} textAnchor="middle">{scaleBar(distance).label}</text>
            </g>
          </svg>
          {draw ? (
            <div className="designer-hint op-start small">
              <span>{draw.mode === 'room' ? 'Drag a rectangle where the room\'s walls are.' : !draw.pts?.length ? 'Click the first corner.' : draw.pts.length < 3 ? 'Click the next corner.' : 'Click the next corner, or the first one to close the room.'} <span className="muted">Corners snap to walls already there; Shift draws freely.</span></span>
              <button className="small" onClick={() => finishWalls()}>{draw.mode === 'walls' && (draw.pts?.length ?? 0) > 1 ? 'Done' : 'Cancel'}</button>
            </div>
          ) : movingBg && !measure ? (
            <div className="designer-hint op-start small"><span>Drag anywhere to move the floor plan under the set.</span><button className="small" onClick={() => setMovingBg(false)}>Done</button></div>
          ) : measure ? (
            <p className="designer-hint small">{measure.a ? 'Now click the other end.' : 'Click one end of something you know the length of, like a wall on the floor plan.'} <span className="muted">Esc cancels.</span></p>
          ) : shot && !own.length && prevWithDiagram && !ro ? (
            <div className="designer-hint op-start small">
              <span>{shot.shotNumber} has no diagram yet.</span>
              <button className="small" onClick={() => startFrom(prevWithDiagram.id)}>Start from {prevWithDiagram.shotNumber}</button>
              <span className="muted">or add things with the buttons above.</span>
            </div>
          ) : !all.length ? (
            <p className="designer-hint muted small"><Hint>{onSet
              ? 'Draw the room once here: ▭ Room drags out four walls, ⌐ Walls draws them corner by corner. Doors and windows dropped on a wall go into it. Or bring in a floor plan (Plan options ⋯). Every shot in this set is drawn on top of it.'
              : sceneShots.length ? 'Add actors, cameras and lights with the buttons above, or double-click the grid. Drag to move, use the round handle to turn.'
              : 'This scene has no shots yet. Add one with ＋ Shot, then place its camera, lights and actors.'}</Hint></p>
          ) : null}
        </div>
      </section>
      <aside className="side designer-side" data-panel="Inspector">
        {selected && selectedIsOwn ? (
          <Inspector el={selected} ro={ro} scene={scene!} onSet={onSet} color={actorColor(p, selected)} onColor={(hex, label) => setActorColor(selected, hex, label)}
            actors={own.filter((a) => a.kind === 'actor')} onChange={(patch, label) => setEl(selected.id, patch, label)} onRemove={() => remove(selected)} onAddPoint={() => addMovePoint(selected)} />
        ) : selected && shot && selected.kind === 'door' ? (
          <div className="inspector pad">
            <div className="side-head"><b>{selected.label || 'Door'}</b></div>
            <DoorState closed={!!selected.closed} ro={ro} onChange={(closed) => setShotDoor(selected.id, closed)} />
            <p className="muted small">Door from the set{found?.diagram.doors && selected.id in found.diagram.doors ? `, ${selected.closed ? 'closed' : 'opened'} for this shot.` : '. Open or close it here for this shot only.'} A closed door stops light and the camera's frame lines.</p>
            <button className="small link" onClick={() => setTab('set')}>Edit it on the Set tab</button>
          </div>
        ) : selected && shot ? (
          <div className="inspector pad">
            <div className="side-head"><b>{selected.label || 'Furniture'}</b></div>
            <p className="muted small">Furniture from the set{found?.diagram.moved?.[selected.id] ? ', moved for this shot.' : '. Drag it to move it for this shot only.'}</p>
            {!ro && found?.diagram.moved?.[selected.id] && <button className="small" onClick={() => putBack(selected.id)}>Put back where the set has it</button>}
            <button className="small link" onClick={() => setTab('set')}>Edit it on the Set tab</button>
          </div>
        ) : onSet ? (
          <SetPanel set={set} scene={scene!} usedIn={usedIn} ro={ro} bg={{ id: bgId, width: bgWidth, opacity: bgOpacity }} onSelect={setSel}
            onPick={(id) => write((dr, pl) => { if (id) pl.setId = id; else { dr.sets ??= []; const s = newSet(setNameFrom(scene!.set), sceneLocation(dr as Project, scene!)?.id); dr.sets.push(s); pl.setId = s.id; } }, 'Choose set')}
            onChange={(patch, label) => write((dr, pl) => { Object.assign(ensureSet(dr, pl), patch); }, label)}
            onImport={() => fileRef.current?.click()}
            onMeasure={() => { setSel(null); setMovingBg(false); setMeasure({}); }} measuring={!!measure}
            movingBg={movingBg} onMoveBg={() => { setMeasure(null); setMovingBg((v) => !v); }} />
        ) : onScene ? (
          <div className="inspector pad">
            <div className="side-head"><b>Scene drawing</b></div>
            <p className="muted small">This scene's drawing from before each shot had its own diagram. What's here didn't belong to a particular shot, so it was kept. Use it as the start of a shot (＋ Shot → Copy of the scene drawing), then remove it.</p>
            <ElementList els={own} onSet={false} onSelect={setSel} />
            {!ro && <button className="small danger-text" onClick={async () => { if (await askConfirm('Remove the scene drawing?', { message: 'Shots and the set are not affected. Undo brings it back.', confirmLabel: 'Remove', danger: true })) write((_, pl) => { pl.elements = []; }, 'Remove scene drawing'); }}>Remove scene drawing</button>}
          </div>
        ) : shot ? (
          <ShotPanel shot={shot} ro={ro} own={own} set={set} moved={found?.diagram.moved} onSelect={setSel} onEditSet={() => setTab('set')} onPutBack={putBack} />
        ) : (
          <div className="inspector pad"><p className="muted small">Add a shot (＋ Shot) to block it.</p></div>
        )}
      </aside>
      {adding && (
        <Modal title={`New shot ${scene ? nextShotNumber(scene.number, sceneShots.map((x) => x.shotNumber)) : ''}`} onClose={() => setAdding(null)} footer={
          <>
            <button onClick={() => setAdding(null)}>Cancel</button>
            <button className="primary" onClick={() => createShot(adding.from)}>Add shot</button>
          </>
        }>
          <p className="muted">What should it start with?</p>
          <div className="op-choices" role="radiogroup">
            {sourcesFor().map((o) => (
              <button key={o.id} role="radio" aria-checked={adding.from === o.id} className={adding.from === o.id ? 'on' : ''} onClick={() => setAdding({ from: o.id })} onDoubleClick={() => createShot(o.id)}>
                <span>{o.label}</span><small>{o.note}</small>
              </button>
            ))}
          </div>
        </Modal>
      )}
    </div>
  );
}

function labelText(el: PlanElement): string {
  if (el.kind === 'camera') return `${el.label.replace(/^Camera\s+/i, '')} · ${el.focal}mm`;
  if (el.kind === 'light') return `${el.lightType ?? 'Light'}${el.kelvin ? ` ${el.kelvin}K` : ''}`;
  return el.label;
}

/** Sizes that stay the same on screen at any zoom (the plan itself is in feet). */
function zoomCss(u: number, coarse: boolean): string {
  const px = (n: number) => `${(n * u).toFixed(4)}px`;
  return `.designer-canvas .el-label{font-size:${px(12)};stroke-width:${px(3)}}`
    + `.designer-canvas .el-note{font-size:${px(14)}}`
    + `.designer-canvas .scale-bar text{font-size:${px(11)}}.designer-canvas .scale-bar line{stroke-width:${px(1.5)}}`
    + `.designer-canvas .path .key text{font-size:${px(coarse ? 12 : 10)}}.designer-canvas .path .key circle{stroke-width:${px(1.5)}}`
    + `.designer-canvas .path polyline{stroke-width:${px(1.5)};stroke-dasharray:${px(6)} ${px(4)}}`
    + `.designer-canvas .cone-line{stroke-width:${px(1.5)};stroke-dasharray:${px(2)} ${px(4)}}`
    + `.designer-canvas .el.sel .cone-line{stroke-width:${px(2)}}`
    + `.designer-canvas .rot-handle line{stroke-width:${px(1)};stroke-dasharray:${px(3)} ${px(3)}}`
    + `.designer-canvas .size-handle{stroke-width:${px(1.5)}}`
    + `.designer-canvas .dist line{stroke-width:${px(1)};stroke-dasharray:${px(2)} ${px(3)}}.designer-canvas .dist text{font-size:${px(11)};stroke-width:${px(3)}}`
    + `.designer-canvas .draw-preview{stroke-width:${px(2)};stroke-dasharray:${px(6)} ${px(4)}}.designer-canvas .draw-size{font-size:${px(12)}}`
    + `.designer-canvas .measure line{stroke-width:${px(2)}}`;
}

/** A distance for the plan: 8.5 ft, or 2.6 m. */
const fmtDist = (ft: number, unit: 'ft' | 'm') => `${Math.round(showDistance(ft, unit) * 10) / 10} ${unit}`;

function ElementView({ el, spot, selected, onDown, onMenu, onSet, locked, still, fromSet, moved, resizable, u, coarse, sight, beam, color }: {
  /** `still`: can be picked but not moved or turned (a set door in a shot). */
  el: PlanElement; spot?: LabelSpot; selected: boolean; onSet: boolean; locked?: boolean; still?: boolean; fromSet?: boolean; moved?: boolean; resizable?: boolean;
  u: number; coarse: boolean; sight: (o: { x: number; y: number }, deg: number) => number; beam: (o: { x: number; y: number }, deg: number) => string; color: string;
  onDown: (e: React.PointerEvent, kind: 'move' | 'rotate' | 'length' | 'depth' | 'size') => void; onMenu: (at: { x: number; y: number }) => void;
}) {
  const rot = el.rot;
  const hr = (coarse ? 14 : 8) * u; // handle size on screen
  // The turn handle: in front of people, cameras and lights; above things with a length and depth (whose length handle is in front).
  const ha = ((isSized(el) ? rot - 90 : rot) * Math.PI) / 180, hd = isSized(el) ? (el.h ?? 0.5) / 2 + 26 * u : footprint(el) + 30 * u;
  const handle = { x: el.x + Math.cos(ha) * hd, y: el.y + Math.sin(ha) * hd };
  const label = spot && labelText(el) ? <text className="el-label" x={spot.x} y={spot.y} textAnchor={spot.anchor}>{labelText(el)}</text> : null;
  const sq = (x: number, y: number, kind: 'length' | 'depth' | 'size', title: string) => {
    const s = (coarse ? 20 : 11) * u;
    return <rect className={`size-handle ${kind}`} x={x - s / 2} y={y - s / 2} width={s} height={s} rx={s * 0.2} onPointerDown={(e) => { e.stopPropagation(); onDown(e, kind); }}><title>{title}</title></rect>;
  };
  let body: JSX.Element;
  if (el.kind === 'camera') {
    // What the lens sees: two dotted lines at the edges of the frame, stopped by walls.
    const fov = fovDeg(el.focal ?? 35, sensorOf(el.sensor).w);
    const edge = (deg: number) => { const r = sight(el, deg), a = (deg * Math.PI) / 180; return <line className="cone-line" x1={el.x} y1={el.y} x2={el.x + Math.cos(a) * r} y2={el.y + Math.sin(a) * r} />; };
    body = (
      <>
        {edge(rot - fov / 2)}{edge(rot + fov / 2)}
        <g transform={`rotate(${rot} ${el.x} ${el.y})`}>
          <rect className="cam-body" x={el.x - 0.9} y={el.y - 0.6} width={1.3} height={1.2} rx={0.15} />
          <polygon className="cam-lens" points={`${el.x + 0.4},${el.y - 0.35} ${el.x + 0.9},${el.y - 0.55} ${el.x + 0.9},${el.y + 0.55} ${el.x + 0.4},${el.y + 0.35}`} />
        </g>
      </>
    );
  } else if (el.kind === 'actor') {
    const r = actorSize(el) / 2, a = (rot * Math.PI) / 180, side = ((rot + 90) * Math.PI) / 180;
    body = (
      <>
        <circle className="actor" cx={el.x} cy={el.y} r={r} style={{ fill: color }} />
        <line className="facing" x1={el.x} y1={el.y} x2={el.x + Math.cos(a) * r * 1.45} y2={el.y + Math.sin(a) * r * 1.45} style={{ strokeWidth: Math.min(0.18, r * 0.25) }} />
        {selected && !locked && resizable && sq(el.x + Math.cos(side) * r, el.y + Math.sin(side) * r, 'size', 'Drag to make the circle bigger or smaller')}
      </>
    );
  } else if (el.kind === 'light') {
    const c = kelvinColor(el.kelvin);
    body = (
      <>
        {/* The beam stops where a wall is in the way (it passes through doors and windows). */}
        <polygon className="beam" style={{ fill: c }} points={beam(el, rot)} />
        <circle className="light" cx={el.x} cy={el.y} r={0.6} style={{ fill: c }} />
      </>
    );
  } else if (el.kind === 'text') {
    body = <text className="el-note" x={el.x} y={el.y} textAnchor="middle" transform={`rotate(${rot} ${el.x} ${el.y})`}>{el.label}</text>;
  } else {
    const w = el.w ?? 3, h = el.h ?? 0.5;
    body = (
      <g transform={`rotate(${rot} ${el.x} ${el.y})`}>
        {el.kind === 'prop'
          ? <path className="shape prop" d={furniturePath(el)} style={{ fill: el.color }} />
          : <rect className={`shape ${el.kind}`} x={el.x - w / 2} y={el.y - h / 2} width={w} height={h} style={{ fill: el.color }} />}
        {el.kind === 'door' && (el.closed ? <path className="door-leaf" d={doorClosedPath(el)} /> : <path className="door-swing" d={doorSwingPath(el)} />)}
        {selected && !locked && resizable && isSized(el) && <>
          {/* Just outside the edges, so the middle of a thin wall or door is still for moving it. */}
          {sq(el.x + w / 2 + (coarse ? 14 : 9) * u, el.y, 'length', 'Drag to change the length')}
          {sq(el.x, el.y + h / 2 + (coarse ? 14 : 9) * u, 'depth', 'Drag to change the depth')}
        </>}
      </g>
    );
  }
  const title = onSet && el.kind === 'prop' ? 'Furniture' : KIND_LABEL[el.kind];
  return (
    <g className={`el el-${el.kind}${selected ? ' sel' : ''}${locked ? ' locked' : ''}${fromSet ? ' from-set' : ''}${moved ? ' moved' : ''}`}
      onPointerDown={locked ? undefined : (e) => onDown(e, 'move')}
      onContextMenu={locked ? undefined : (e) => { e.preventDefault(); e.stopPropagation(); onMenu({ x: e.clientX, y: e.clientY }); }}>
      <title>{el.label ? `${el.label} (${title})` : title}{locked && fromSet ? ' · part of the set' : ''}</title>
      {body}
      {label}
      {selected && !locked && !still && el.kind !== 'text' && (
        <g className="rot-handle" onPointerDown={(e) => { e.stopPropagation(); onDown(e, 'rotate'); }}>
          <line x1={el.x} y1={el.y} x2={handle.x} y2={handle.y} />
          <circle cx={handle.x} cy={handle.y} r={hr} />
        </g>
      )}
    </g>
  );
}

/** Open or closed, as two buttons side by side. */
function DoorState({ closed, ro, onChange }: { closed: boolean; ro: boolean; onChange: (closed: boolean) => void }) {
  return (
    <div className="op-door-state" role="group" aria-label="Door open or closed">
      <button className={!closed ? 'on' : ''} aria-pressed={!closed} disabled={ro} onClick={() => closed && onChange(false)}>Open</button>
      <button className={closed ? 'on' : ''} aria-pressed={closed} disabled={ro} onClick={() => !closed && onChange(true)}>Closed</button>
    </div>
  );
}

function Inspector({ el, ro, scene, onSet, color, onColor, actors, onChange, onRemove, onAddPoint }: {
  el: PlanElement; ro: boolean; scene: DerivedScene; onSet: boolean; color: string; onColor: (hex: string, label: string | null) => void; actors: PlanElement[];
  onChange: (patch: Partial<PlanElement>, label?: string | null) => void; onRemove: () => void; onAddPoint: () => void;
}) {
  const dist = useUnits().distance;
  const p = useProject();
  const shot = el.shotId ? p.shots.find((s) => s.id === el.shotId) : undefined;
  const fov = el.kind === 'camera' ? fovDeg(el.focal ?? 35, sensorOf(el.sensor).w) : 0;
  return (
    <div className="inspector pad">
      <div className="side-head"><b>{kindName(el.kind, onSet)}</b>{!ro && <button className="small danger-text" onClick={onRemove}>Remove</button>}</div>
      <label className="field"><span>Label</span><input disabled={ro} value={el.label} onChange={(e) => onChange({ label: e.target.value })} /></label>
      {el.kind === 'actor' && (
        <label className="field"><span>Character</span>
          <select disabled={ro} value={el.character ?? ''} onChange={(e) => onChange({ character: e.target.value || undefined, label: e.target.value || el.label }, 'Set character')}>
            <option value="">—</option>
            {sceneCast(p, scene).map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      )}
      {el.kind === 'actor' && <>
        <div className="field"><span>Colour</span>
          <ColorMixer value={color} disabled={ro} onPreview={(hex) => onColor(hex, null)} onCommit={(hex, from) => { onColor(from, null); onColor(hex, el.character ? 'Character colour' : 'Actor colour'); }} />
          <small className="muted">{el.character ? `${el.character} is this colour in every shot.` : 'Pick a character above to give them one colour in every shot.'}</small>
        </div>
        <label className="field"><span>Size across</span><NumberInput suffix={dist} className="cell-num small" decimals={2} disabled={ro} value={showDistance(actorSize(el), dist)} onChange={(n) => n && onChange({ w: Math.max(0.5, Math.min(10, storeDistance(n, dist))) }, 'Resize actor')} /></label>
        <p className="muted small">Or drag the small square on the circle. Make it smaller to fit someone on a sofa or in a car seat.</p>
      </>}
      {el.kind === 'camera' && <>
        <label className="field"><span>Lens — {el.focal}mm · {Math.round(fov)}° wide <RefLink page="dof" label="focus & depth" /></span>
          <div className="row">
            <select disabled={ro} value={FOCALS.includes(el.focal ?? 0) ? el.focal : ''} onChange={(e) => e.target.value && onChange({ focal: Number(e.target.value) }, 'Change lens')}>
              <option value="">Other</option>
              {FOCALS.map((f) => <option key={f} value={f}>{f}mm</option>)}
            </select>
            <NumberInput suffix="mm" className="cell-num small" min={4} decimals={1} disabled={ro} value={el.focal ?? 35} aria-label="Focal length" onChange={(n) => onChange({ focal: Math.max(4, n ?? 35) })} />
          </div>
        </label>
        <label className="field"><span>Sensor</span>
          <select disabled={ro} value={el.sensor ?? 's35'} onChange={(e) => onChange({ sensor: e.target.value }, 'Change sensor')}>
            {SENSORS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        {actors.length > 0 && (
          <div className="field"><span>Distance to</span>
            <ul className="plan-list">{actors.map((a) => <li key={a.id}>{a.label || 'Actor'} <span className="muted">{fmtDist(Math.hypot(a.x - el.x, a.y - el.y), dist)}</span></li>)}</ul>
            <small className="muted">From the camera to the middle of each actor, for focus marks.</small>
          </div>
        )}
        <p className="muted small">{shot ? <>Camera for shot <b>{shot.shotNumber}</b>{shot.shotType ? ` · ${shot.shotType}` : ''}. Its lens is the shot's lens in the Shot List.</> : 'Not linked to a shot.'}</p>
      </>}
      {el.kind === 'light' && <>
        <label className="field"><span>Type</span>
          <select disabled={ro} value={el.lightType} onChange={(e) => onChange({ lightType: e.target.value }, 'Light type')}>{LIGHT_TYPES.map((t) => <option key={t}>{t}</option>)}</select>
        </label>
        <label className="field"><span>Colour temperature {(el.kelvin ?? 5600) <= 3400 ? '(tungsten)' : (el.kelvin ?? 5600) >= 5000 ? '(daylight)' : ''}</span>
          <span className="row nowrap"><input type="range" min={2000} max={10000} step={100} disabled={ro} value={el.kelvin ?? 5600} aria-label="Colour temperature" onChange={(e) => onChange({ kelvin: Number(e.target.value) })} /><NumberInput suffix="K" className="cell-num small" min={1000} max={20000} decimals={0} grouping={false} disabled={ro} value={el.kelvin ?? 5600} aria-label="Kelvin" onChange={(n) => n && onChange({ kelvin: n })} /></span>
        </label>
      </>}
      {(el.kind === 'prop' || el.kind === 'wall' || el.kind === 'door' || el.kind === 'window') && (
        <div className="row">
          <label className="field"><span>Length</span><NumberInput suffix={dist} className="cell-num small" decimals={2} disabled={ro} value={showDistance(el.w ?? 3, dist)} onChange={(n) => n && onChange({ w: Math.max(0.25, storeDistance(n, dist)) })} /></label>
          <label className="field"><span>Depth</span><NumberInput suffix={dist} className="cell-num small" decimals={2} disabled={ro} value={showDistance(el.h ?? 0.5, dist)} onChange={(n) => n && onChange({ h: Math.max(0.1, storeDistance(n, dist)) })} /></label>
        </div>
      )}
      {el.kind === 'prop' && (
        <label className="field"><span>Shape</span>
          <select disabled={ro} value={el.shape ?? 'rect'} onChange={(e) => onChange({ shape: e.target.value === 'rect' ? undefined : e.target.value as PlanElement['shape'] }, 'Change shape')}>
            {FURNITURE_SHAPES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </select>
        </label>
      )}
      {el.kind === 'door' && (
        <div className="field"><span>Door</span>
          <div className="row">
            <select disabled={ro} value={el.hinge ?? 'left'} aria-label="Hinge" onChange={(e) => onChange({ hinge: e.target.value === 'left' ? undefined : e.target.value as PlanElement['hinge'] }, 'Change door')}>
              {DOOR_HINGES.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
            {!ro && <button className="small" onClick={() => onChange({ swingFlip: el.swingFlip ? undefined : true }, 'Flip door swing')} title="Open to the other side of the wall">⇅ Flip swing</button>}
          </div>
          <DoorState closed={!!el.closed} ro={ro} onChange={(closed) => onChange({ closed: closed || undefined }, closed ? 'Close door' : 'Open door')} />
          {onSet && <p className="muted small">How the door starts. Any shot can open or close it for itself.</p>}
        </div>
      )}
      {isSized(el) && <p className="muted small">Drag the small squares on the plan to change the length and depth.</p>}
      {onSet && el.kind === 'prop' && <p className="muted small">This is where it starts. Any shot can move it for itself.</p>}
      <label className="field"><span>Facing</span>
        <span className="row nowrap"><input type="range" min={-180} max={180} step={5} disabled={ro} value={((el.rot + 540) % 360) - 180} aria-label="Facing" onChange={(e) => onChange({ rot: Number(e.target.value) })} /><NumberInput suffix="°" className="cell-num small" min={0} max={359} decimals={0} disabled={ro} value={Math.round(((el.rot % 360) + 360) % 360)} aria-label="Facing in degrees" onChange={(n) => n != null && onChange({ rot: n })} /></span>
      </label>
      {(el.kind === 'camera' || el.kind === 'actor') && (
        <div className="field"><span>Movement {el.path?.length ? `· ${el.path.length} point${el.path.length > 1 ? 's' : ''}` : ''}</span>
          <div className="row">
            {!ro && <button className="small" onClick={onAddPoint}>＋ Move point</button>}
            {!ro && !!el.path?.length && <button className="small" onClick={() => onChange({ path: undefined }, 'Clear move')}>Clear</button>}
          </div>
          <p className="muted small">Drag the numbered points on the plan to shape the move.{el.kind === 'camera' && el.path?.length ? ` The storyboard has a panel for the start, each point and the end (${el.path.length + 1}).` : ''}</p>
        </div>
      )}
    </div>
  );
}

function ElementList({ els, onSet, onSelect }: { els: PlanElement[]; onSet: boolean; onSelect: (id: string) => void }) {
  if (!els.length) return <p className="muted small">Nothing placed yet.</p>;
  const walls = els.filter((e) => e.kind === 'wall');
  return (
    <ul className="plan-list">
      {walls.length > 0 && <li><button className="link" onClick={() => onSelect(walls[0].id)}>{walls.length} wall{walls.length > 1 ? 's' : ''}</button></li>}
      {els.filter((e) => e.kind !== 'wall').map((e) => (
        <li key={e.id}><button className="link" onClick={() => onSelect(e.id)}>{e.label || kindName(e.kind, onSet)}</button> <span className="muted small">{e.kind === 'camera' ? `${e.focal}mm` : e.kind === 'light' && e.kelvin ? `${e.kelvin}K` : kindName(e.kind, onSet)}</span></li>
      ))}
    </ul>
  );
}

function ShotPanel({ shot, ro, own, set, moved, onSelect, onEditSet, onPutBack }: { shot: Shot; ro: boolean; own: PlanElement[]; set?: PlanSet; moved?: ShotDiagram['moved']; onSelect: (id: string) => void; onEditSet: () => void; onPutBack: (id: string) => void }) {
  const update = useStore((s) => s.update);
  const setShot = (patch: Partial<Shot>, label: string | null = null) => !ro && update((dr) => { const s = dr.shots.find((x) => x.id === shot.id); if (s) Object.assign(s, patch); }, label);
  const movedItems = set ? set.elements.filter((e) => moved?.[e.id]) : [];
  return (
    <div className="inspector pad op-shot">
      <div className="side-head"><b>Shot {shot.shotNumber}</b></div>
      <p className="muted small">From the Shot List. Changes here change it there: it's the same shot.</p>
      <label className="field"><span>Description</span><input disabled={ro} value={shot.name} placeholder="What happens in this shot" onChange={(e) => setShot({ name: e.target.value })} /></label>
      <div className="row">
        <label className="field"><span>Size</span><input disabled={ro} value={shot.shotType} placeholder="WS, MS, CU…" onChange={(e) => setShot({ shotType: e.target.value })} /></label>
        <label className="field"><span>Lens</span><input disabled={ro} value={shot.lens} placeholder="35mm" onChange={(e) => setShot({ lens: e.target.value })} /></label>
      </div>
      <label className="field"><span>Movement</span><input disabled={ro} value={shot.move} placeholder="Static, pan, dolly…" onChange={(e) => setShot({ move: e.target.value })} /></label>
      <h4>In this shot</h4>
      <ElementList els={own} onSet={false} onSelect={onSelect} />
      {movedItems.length > 0 && <>
        <h4>Furniture moved for this shot</h4>
        <ul className="plan-list">
          {movedItems.map((e) => <li key={e.id}><button className="link" onClick={() => onSelect(e.id)}>{e.label || 'Furniture'}</button>{!ro && <> <button className="small link muted" onClick={() => onPutBack(e.id)}>Put back</button></>}</li>)}
        </ul>
      </>}
      <h4>Set</h4>
      <div className="row op-row"><span>{set?.name ?? 'No set drawn yet'}</span><button className="small link" onClick={onEditSet}>{set ? 'Edit set' : 'Draw the set'}</button></div>
    </div>
  );
}

function SetPanel({ set, scene, usedIn, ro, bg, onSelect, onPick, onChange, onImport, onMeasure, measuring, movingBg, onMoveBg }: {
  set?: PlanSet; scene: DerivedScene; usedIn: number; ro: boolean; bg: { id?: string; width: number; opacity: number };
  onSelect: (id: string) => void; onPick: (id: string | null) => void; onChange: (patch: Partial<PlanSet>, label?: string | null) => void;
  onImport: () => void; onMeasure: () => void; measuring: boolean; movingBg: boolean; onMoveBg: () => void;
}) {
  const p = useProject();
  const dist = useUnits().distance;
  const sets = p.sets ?? [];
  const locName = (id?: string) => { const l = id ? p.locations.find((x) => x.id === id) : undefined; return l ? l.realName || l.setName : ''; };
  const fallbackLoc = sceneLocation(p, scene);
  return (
    <div className="inspector pad op-set">
      <div className="side-head"><b>{set ? `Set: ${set.name}` : 'Set'}</b></div>
      {set && <p className="muted small">{[locName(set.locationId), `used in ${usedIn} scene${usedIn === 1 ? '' : 's'}`].filter(Boolean).join(' › ')}</p>}
      {(sets.length > 0 || set) && !ro && (
        <label className="field"><span>Scene {scene.number} is played in</span>
          <select value={set?.id ?? ''} onChange={(e) => onPick(e.target.value === '__new' ? null : e.target.value)}>
            {!set && <option value="">— not drawn yet —</option>}
            {sets.map((s) => <option key={s.id} value={s.id}>{locName(s.locationId) ? `${locName(s.locationId)} › ${s.name}` : s.name}</option>)}
            <option value="__new">＋ New set…</option>
          </select>
        </label>
      )}
      {set && <>
        <label className="field"><span>Name</span><input disabled={ro} value={set.name} onChange={(e) => onChange({ name: e.target.value }, null)} /></label>
        <label className="field"><span>Part of location</span>
          <select disabled={ro} value={set.locationId ?? ''} onChange={(e) => onChange({ locationId: e.target.value || undefined }, 'Set location')}>
            <option value="">None</option>
            {p.locations.map((l) => <option key={l.id} value={l.id}>{l.realName || l.setName}</option>)}
          </select>
        </label>
      </>}
      {!set && <p className="muted small">Draw the room for {setNameFrom(scene.set) || 'this scene'}{fallbackLoc ? ` (${fallbackLoc.realName || fallbackLoc.setName})` : ''} once here. Every shot is drawn on top of it, and other scenes in the same room can use it too.</p>}

      <h4>Floor plan</h4>
      {bg.id ? <>
        <div className="row op-row">{!ro && <button className="small" onClick={onImport}>Replace…</button>}{!ro && <button className="small danger-text" onClick={() => onChange({ backgroundId: undefined }, 'Remove floor plan')}>Remove</button>}</div>
        {!ro && <button className={`small${measuring ? ' on' : ''}`} onClick={onMeasure} disabled={measuring}>{measuring ? 'Measuring… click two points' : 'Measure to scale…'}</button>}
        <p className="muted small">Click both ends of a wall you know the length of, then type its real length.</p>
        {!ro && <button className={`small${movingBg ? ' on' : ''}`} onClick={onMoveBg}>{movingBg ? 'Done moving' : 'Move floor plan'}</button>}
        <label className="field"><span>Width</span><NumberInput suffix={dist} className="cell-num small" decimals={1} disabled={ro} value={showDistance(bg.width, dist)} onChange={(n) => n && n > 0 && onChange({ bgWidth: storeDistance(n, dist) })} /></label>
        <label className="field"><span>Show underneath — {Math.round(bg.opacity * 100)}%</span><input type="range" min={0.1} max={1} step={0.05} disabled={ro} value={bg.opacity} onChange={(e) => onChange({ bgOpacity: Number(e.target.value) }, null)} /></label>
      </> : (
        <>
          {!ro && <button className="small" onClick={onImport}>Add floor plan…</button>}
          <p className="muted small">A picture or a PDF (its first page). Trace the walls over it, or just use it as a background.</p>
        </>
      )}

      <h4>In the room</h4>
      <ElementList els={set?.elements ?? []} onSet onSelect={onSelect} />
      <p className="muted small"><Hint>{'Walls, doors and windows drawn here are the same in every shot. Furniture here is where it starts; a shot can move it.'}</Hint></p>
    </div>
  );
}

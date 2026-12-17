import type { Id, PlanElement, PlanElementKind, PlanSet, Project, ScenePlan, Shot, ShotDiagram } from '../model/types';
import { newId } from '../model/ids';

// OpenPlot's shape (format 8): a scene is played in a set (a room at a location, drawn once), and
// every shot has its own diagram on top of it. Walls, doors, windows and labels belong to the set and
// are the same in every shot. Furniture starts where the set puts it; any shot can move it for itself.

/** What a set holds. Everything else (actors, cameras, lights) belongs to a shot. */
export const SET_KINDS: ReadonlySet<PlanElementKind> = new Set<PlanElementKind>(['wall', 'door', 'window', 'prop', 'text']);
/** Set things a shot may move for itself. */
export const isFurniture = (e: Pick<PlanElement, 'kind'>) => e.kind === 'prop';

/** A plain copy (works on immer drafts too, unlike structuredClone). */
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

export const planOf = (p: Pick<Project, 'plans'>, sceneId: Id | null | undefined): ScenePlan | undefined =>
  sceneId ? (p.plans ?? []).find((x) => x.sceneId === sceneId) : undefined;

export const setById = (p: Pick<Project, 'sets'>, id: Id | undefined): PlanSet | undefined =>
  id ? (p.sets ?? []).find((s) => s.id === id) : undefined;

/** A shot's diagram, wherever it's kept (normally its scene's plan; a shot moved to another scene keeps it). */
export function diagramOf(p: Pick<Project, 'plans'>, shotId: Id, prefer?: ScenePlan): { plan: ScenePlan; diagram: ShotDiagram } | undefined {
  if (prefer?.shots?.[shotId]) return { plan: prefer, diagram: prefer.shots[shotId] };
  for (const plan of p.plans ?? []) if (plan.shots?.[shotId]) return { plan, diagram: plan.shots[shotId] };
  return undefined;
}

/**
 * The set's elements as they stand in a shot: furniture the shot moved is where the shot put it, and
 * doors the shot opened or shut are as the shot has them.
 */
export function placedSetElements(set: PlanSet | undefined, moved?: ShotDiagram['moved'], doors?: ShotDiagram['doors']): PlanElement[] {
  if (!set) return [];
  return set.elements.map((e) => {
    if (isFurniture(e) && moved?.[e.id]) return { ...e, ...moved[e.id] };
    if (e.kind === 'door' && doors && e.id in doors && !!doors[e.id] !== !!e.closed) {
      const { closed: _c, ...rest } = e; // eslint-disable-line @typescript-eslint/no-unused-vars
      return doors[e.id] ? { ...rest, closed: true } : rest;
    }
    return e;
  });
}

/** A copy of a diagram for another shot: new ids, cameras belong to the new shot, moved furniture kept. */
export function copyDiagram(src: Pick<ShotDiagram, 'elements' | 'moved' | 'doors' | 'ambience'> | undefined, shotId: Id | undefined): ShotDiagram {
  const idMap = new Map<Id, Id>();
  for (const e of src?.elements ?? []) idMap.set(e.id, newId());
  const elements = (src?.elements ?? []).map((e) => {
    const nextId = idMap.get(e.id) ?? newId();
    const mappedSource = e.powerSourceId ? (idMap.get(e.powerSourceId) ?? e.powerSourceId) : undefined;
    return {
      ...clone(e),
      id: nextId,
      ...(e.kind === 'camera' ? { shotId } : {}),
      ...(mappedSource !== undefined ? { powerSourceId: mappedSource } : {}),
    };
  });
  return {
    elements,
    ...(src?.moved && Object.keys(src.moved).length ? { moved: clone(src.moved) } : {}),
    ...(src?.doors && Object.keys(src.doors).length ? { doors: { ...src.doors } } : {}),
    ...(src?.ambience ? { ambience: src.ambience } : {}),
  };
}

/**
 * Everything to draw for one shot (or, with no shot, the scene's own drawing from before format 8),
 * as one plan: the set (with this shot's furniture moves) plus the shot's things, and the floor plan.
 * Used for pictures (storyboard set plans, exports).
 */
export function composedPlan(p: Pick<Project, 'plans' | 'sets'>, plan: ScenePlan, shotId?: Id): ScenePlan {
  const set = setById(p, plan.setId);
  const found = shotId ? diagramOf(p, shotId, plan) : undefined;
  const own = found ? found.diagram.elements : shotId ? [] : plan.elements;
  return {
    id: plan.id,
    sceneId: plan.sceneId,
    elements: [...placedSetElements(set, found?.diagram.moved, found?.diagram.doors), ...own],
    backgroundId: set?.backgroundId ?? plan.backgroundId,
    bgWidth: set?.backgroundId ? set.bgWidth : plan.bgWidth,
    bgOpacity: set?.backgroundId ? set.bgOpacity : plan.bgOpacity,
    ...(set?.backgroundId && (set.bgX || set.bgY) ? { bgX: set.bgX ?? 0, bgY: set.bgY ?? 0 } : {}),
  } as ScenePlan;
}

/** For a storyboard panel: the shot's picture-ready plan and the camera that is this shot, or null. */
export function storyboardPlan(p: Pick<Project, 'plans' | 'sets'>, shot: Pick<Shot, 'id' | 'sceneId'>): { plan: ScenePlan; cameraId?: Id } | null {
  const found = diagramOf(p, shot.id, planOf(p, shot.sceneId));
  if (found) {
    const plan = composedPlan(p, found.plan, shot.id);
    if (!plan.elements.length) return null;
    return { plan, cameraId: found.diagram.elements.find((e) => e.kind === 'camera')?.id };
  }
  // No diagram of its own: the scene's old drawing, if it still has one with this shot's camera or no shots at all.
  const plan = planOf(p, shot.sceneId);
  if (!plan?.elements.length) return null;
  const pic = composedPlan(p, plan);
  return { plan: pic, cameraId: plan.elements.find((e) => e.kind === 'camera' && e.shotId === shot.id)?.id };
}

/** "PROJECTION BOOTH" → "Projection Booth" (set names read like names, not headings). */
export function setNameFrom(heading: string): string {
  const t = heading.trim();
  if (!t) return 'Set';
  if (t !== t.toUpperCase()) return t;
  return t.toLowerCase().replace(/(^|[\s\-/(])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

export function newSet(name: string, locationId?: Id): PlanSet {
  return { id: newId(), name, ...(locationId ? { locationId } : {}), elements: [] };
}

/**
 * Turns a pre-format-8 scene drawing into a set plus one diagram per shot, losing nothing:
 * - walls, doors, windows, props (as furniture) and labels, and the floor plan, go to a new set;
 * - every shot of the scene gets the actors and lights, and its own camera(s);
 * - what no shot can take (cameras of no shot in the scene, or everything when the scene has no
 *   shots) stays in `plan.elements`, shown as the scene's drawing.
 * Deterministic (the set's id comes from the plan's) and safe to repeat: a plan with a set is skipped.
 * Returns the new set, or null when there was nothing to move.
 */
export function splitScenePlan(plan: ScenePlan, shotIds: Id[], name: string, locationId?: Id): PlanSet | null {
  if (plan.setId) return null;
  const els = Array.isArray(plan.elements) ? plan.elements : [];
  if (!els.length && !plan.backgroundId) return null;
  const set: PlanSet = { id: `set-${plan.id}`, name, ...(locationId ? { locationId } : {}), elements: els.filter((e) => SET_KINDS.has(e.kind)) };
  if (plan.backgroundId) { set.backgroundId = plan.backgroundId; set.bgWidth = plan.bgWidth ?? 40; set.bgOpacity = plan.bgOpacity ?? 0.6; }
  delete plan.backgroundId; delete plan.bgWidth; delete plan.bgOpacity;
  plan.setId = set.id;

  const rest = els.filter((e) => !SET_KINDS.has(e.kind));
  const others = rest.filter((e) => e.kind !== 'camera');
  const cams = rest.filter((e) => e.kind === 'camera');
  const inScene = new Set(shotIds);
  const shots: Record<Id, ShotDiagram> = { ...plan.shots };
  for (const id of shotIds) {
    if (shots[id]) continue;
    const own = cams.filter((c) => c.shotId === id);
    if (others.length || own.length) shots[id] = { elements: clone([...others, ...own]) };
  }
  if (Object.keys(shots).length) plan.shots = shots;
  const leftoverCams = cams.filter((c) => !c.shotId || !inScene.has(c.shotId));
  plan.elements = !shotIds.length ? rest : leftoverCams.length ? [...others, ...leftoverCams] : [];
  return set;
}

/** Roughly how big a thing is on the plan, in feet from its centre (for keeping labels clear of it). */
export function footprint(e: PlanElement): number {
  switch (e.kind) {
    case 'actor': return actorSize(e) / 2;
    case 'camera': return 1;
    case 'light': return 0.65;
    case 'power': return 0.7;
    case 'meter': return 0.75;
    case 'grip':
    case 'support': return Math.min(Math.max(e.w ?? 2, e.h ?? 1.5) / 2, 1.8);
    case 'text': return 0;
    default: return Math.max(e.w ?? 3, e.h ?? 0.5) / 2;
  }
}

export interface LabelSpot { x: number; y: number; anchor: 'start' | 'middle' | 'end' }

/** An actor's circle across, in feet (`w`; people are about 1.5 ft across the shoulders). */
export const actorSize = (e: Pick<PlanElement, 'w'>) => e.w ?? 1.5;

/** Colours handed out to characters as they're placed, in order; any colour can be picked instead. */
export const CHARACTER_PALETTE = ['#3b82f6', '#ef4444', '#10b981', '#f59e0b', '#a855f7', '#ec4899', '#14b8a6', '#f97316', '#6366f1', '#84cc16', '#0ea5e9', '#e11d48'];
const DEFAULT_ACTOR = '#3b82f6';
const keyOf = (name: string) => name.trim().toUpperCase();

/** An actor's colour: their character's (the same in every shot), else the one set on it, else blue. */
export function actorColor(p: Pick<Project, 'characterColors'>, e: Pick<PlanElement, 'character' | 'color'>): string {
  const c = e.character ? p.characterColors?.[keyOf(e.character)] : undefined;
  if (c) return c;
  if (e.color) return e.color;
  if (!e.character) return DEFAULT_ACTOR;
  // Not chosen yet: a steady colour from the name, so it's the same everywhere until one is picked.
  let h = 0;
  for (const ch of keyOf(e.character)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CHARACTER_PALETTE[h % CHARACTER_PALETTE.length];
}

/** The first palette colour no character has yet (for a character placed for the first time). */
export function nextCharacterColor(p: Pick<Project, 'characterColors'>): string {
  const used = new Set(Object.values(p.characterColors ?? {}).map((c) => c.toLowerCase()));
  return CHARACTER_PALETTE.find((c) => !used.has(c)) ?? CHARACTER_PALETTE[used.size % CHARACTER_PALETTE.length];
}
export const characterKey = keyOf;

/**
 * Puts each label beside its thing, not on top of other things or other labels: tries below, above,
 * right and left, and takes the first clear spot (or the least crowded one).
 */
export function placeLabels(items: { id: string; x: number; y: number; r: number; text: string }[], LABEL_H = 0.75): Map<string, LabelSpot> {
  // LABEL_H: the label's height in feet (the screen keeps labels one size, so it depends on the zoom).
  const charW = LABEL_H * 0.56;
  type Box = { x0: number; y0: number; x1: number; y1: number };
  const discs = items.map((i) => ({ x: i.x, y: i.y, r: i.r }));
  const placed: Box[] = [];
  const out = new Map<string, LabelSpot>();
  const overlap = (b: Box) => {
    let n = 0;
    for (const o of placed) n += Math.max(0, Math.min(b.x1, o.x1) - Math.max(b.x0, o.x0)) * Math.max(0, Math.min(b.y1, o.y1) - Math.max(b.y0, o.y0));
    for (const d of discs) {
      const cx = Math.max(b.x0, Math.min(d.x, b.x1)), cy = Math.max(b.y0, Math.min(d.y, b.y1));
      if (Math.hypot(cx - d.x, cy - d.y) < d.r) n += 0.5;
    }
    return n;
  };
  for (const it of items) {
    if (!it.text) continue;
    const w = it.text.length * charW;
    const cands: { spot: LabelSpot; box: Box }[] = [];
    // Close in first (below, above, right, left, then the corners), then the same a little further out.
    for (const g of [0.25, 1.1]) {
      const r = it.r + g * LABEL_H / 0.75;
      const at = (cx: number, top: number, anchor: LabelSpot['anchor']) => {
        const x0 = anchor === 'middle' ? cx - w / 2 : anchor === 'start' ? cx : cx - w;
        cands.push({ spot: { x: cx, y: top + LABEL_H * 0.8, anchor }, box: { x0, y0: top, x1: x0 + w, y1: top + LABEL_H } });
      };
      at(it.x, it.y + r, 'middle');
      at(it.x, it.y - r - LABEL_H, 'middle');
      at(it.x + r, it.y - LABEL_H / 2, 'start');
      at(it.x - r, it.y - LABEL_H / 2, 'end');
      const dg = r * 0.75;
      at(it.x + dg, it.y + dg, 'start');
      at(it.x - dg, it.y + dg, 'end');
      at(it.x + dg, it.y - dg - LABEL_H, 'start');
      at(it.x - dg, it.y - dg - LABEL_H, 'end');
    }
    let best = cands[0], bestN = Infinity;
    for (const c of cands) { const n = overlap(c.box); if (n < bestN) { best = c; bestN = n; } if (n === 0) break; }
    placed.push(best.box);
    out.set(it.id, best.spot);
  }
  return out;
}

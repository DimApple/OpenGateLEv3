import type { PlanElement } from '../model/types';

// Outlines for furniture and doors on a plan, shared by the Shot Designer and the storyboard's set-plan
// pictures. Everything is in feet, in the element's own frame (before its rotation), centred on (x, y).

export type FurnitureShape = NonNullable<PlanElement['shape']>;
export const FURNITURE_SHAPES: { id: FurnitureShape; label: string }[] = [
  { id: 'rect', label: 'Rectangle' },
  { id: 'round', label: 'Round' },
  { id: 'l', label: 'L-shaped' },
];

export type DoorHinge = NonNullable<PlanElement['hinge']>;
export const DOOR_HINGES: { id: DoorHinge; label: string }[] = [
  { id: 'left', label: 'Hinge on the left' },
  { id: 'right', label: 'Hinge on the right' },
  { id: 'double', label: 'Double doors' },
];

const f = (n: number) => Math.round(n * 1000) / 1000;

/**
 * SVG path of a furniture outline, `w` long and `h` deep. An L-shape has its legs along the left and
 * bottom edges (turn it to face any way); each leg is a bit under half the smaller side thick.
 */
export function furniturePath(e: Pick<PlanElement, 'x' | 'y' | 'w' | 'h' | 'shape'>): string {
  const w = e.w ?? 3, h = e.h ?? 2, x0 = e.x - w / 2, y0 = e.y - h / 2, x1 = e.x + w / 2, y1 = e.y + h / 2;
  if (e.shape === 'round') {
    const rx = w / 2, ry = h / 2;
    return `M ${f(x0)} ${f(e.y)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(x1)} ${f(e.y)} A ${f(rx)} ${f(ry)} 0 1 0 ${f(x0)} ${f(e.y)} Z`;
  }
  if (e.shape === 'l') {
    const t = Math.min(w, h) * 0.45;
    return `M ${f(x0)} ${f(y0)} L ${f(x0 + t)} ${f(y0)} L ${f(x0 + t)} ${f(y1 - t)} L ${f(x1)} ${f(y1 - t)} L ${f(x1)} ${f(y1)} L ${f(x0)} ${f(y1)} Z`;
  }
  return `M ${f(x0)} ${f(y0)} H ${f(x1)} V ${f(y1)} H ${f(x0)} Z`;
}

/**
 * A door's plan symbol: the open leaf (a line from the hinge) and its swing arc, drawn as an open
 * door at 90°. Hinge left or right, or a pair of doors meeting in the middle; `swingFlip` opens it to
 * the other side of the wall. The opening is `w` wide.
 */
export function doorSwingPath(e: Pick<PlanElement, 'x' | 'y' | 'w' | 'hinge' | 'swingFlip'>): string {
  const w = e.w ?? 3, s = e.swingFlip ? 1 : -1, x0 = e.x - w / 2, x1 = e.x + w / 2, y = e.y;
  // One leaf hinged at hx, `len` long, closing towards direction `dir` (+1 = right).
  const leaf = (hx: number, len: number, dir: 1 | -1) => {
    const tipY = y + s * len, endX = hx + dir * len;
    // The arc turns around the hinge from the leaf's tip back to the closed position (SVG sweep 1 = clockwise on screen).
    const sweep = (dir === 1) === (s === -1) ? 1 : 0;
    return `M ${f(hx)} ${f(y)} L ${f(hx)} ${f(tipY)} A ${f(len)} ${f(len)} 0 0 ${sweep} ${f(endX)} ${f(y)}`;
  };
  if (e.hinge === 'double') return `${leaf(x0, w / 2, 1)} ${leaf(x1, w / 2, -1)}`;
  if (e.hinge === 'right') return leaf(x1, w, -1);
  return leaf(x0, w, 1);
}

/** A shut door: its leaf (or two leaves) lying across the opening, along the door's middle. */
export function doorClosedPath(e: Pick<PlanElement, 'x' | 'y' | 'w' | 'hinge'>): string {
  const w = e.w ?? 3, x0 = e.x - w / 2, x1 = e.x + w / 2, y = e.y;
  const line = `M ${f(x0)} ${f(y)} L ${f(x1)} ${f(y)}`;
  // Double doors meet in the middle: a short mark shows the join.
  return e.hinge === 'double' ? `${line} M ${f(e.x)} ${f(y - 0.2)} L ${f(e.x)} ${f(y + 0.2)}` : line;
}

/**
 * What stops light and the camera's view, from everything on a plan: walls and shut doors stop it;
 * windows and open doors let it through the wall they sit in.
 */
export function lightStops<E extends Pick<PlanElement, 'kind' | 'closed' | 'windowDiff'>>(els: E[]): { walls: E[]; openings: E[] } {
  return {
    walls: els.filter((e) => e.kind === 'wall' || (e.kind === 'door' && e.closed) || (e.kind === 'window' && e.windowDiff === 'Blackout')),
    openings: els.filter((e) => (e.kind === 'window' && e.windowDiff !== 'Blackout') || (e.kind === 'door' && !e.closed)),
  };
}

/** Light blockers including blackout windows, neg fills, flags, and bounce boards, plus diffuse grip frames. */
export function beamStops<E extends Pick<PlanElement, 'kind' | 'closed' | 'windowDiff' | 'gripRole'>>(els: E[]): {
  walls: E[];
  openings: E[];
  diffusers: E[];
} {
  const base = lightStops(els);
  return {
    walls: [...base.walls, ...els.filter((e) => e.kind === 'grip' && (e.gripRole === 'block' || e.gripRole === 'bounce'))],
    openings: base.openings,
    diffusers: els.filter((e) => e.kind === 'grip' && e.gripRole === 'diffuse'),
  };
}

/** Things whose length and depth can be changed by dragging. */
export const isSized = (e: Pick<PlanElement, 'kind'>) =>
  e.kind === 'prop' || e.kind === 'wall' || e.kind === 'door' || e.kind === 'window' || e.kind === 'grip' || e.kind === 'support';

/**
 * New size and centre when a length or depth handle is dragged to `pt` (feet). The opposite edge stays
 * put, as in drawing programs. `orig` is the element when the drag began.
 */
export function resizeTo(orig: Pick<PlanElement, 'x' | 'y' | 'w' | 'h' | 'rot'>, side: 'length' | 'depth', pt: { x: number; y: number }, snap = (n: number) => n): { x: number; y: number; w: number; h: number } {
  const w = orig.w ?? 3, h = orig.h ?? 0.5, a = (orig.rot * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  // The pointer in the element's own frame.
  const dx = pt.x - orig.x, dy = pt.y - orig.y;
  const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
  if (side === 'length') {
    const nw = Math.max(0.25, snap(lx + w / 2));
    const shift = (nw - w) / 2;
    return { x: orig.x + shift * cos, y: orig.y + shift * sin, w: nw, h };
  }
  const nh = Math.max(0.1, snap(ly + h / 2));
  const shift = (nh - h) / 2;
  return { x: orig.x - shift * sin, y: orig.y + shift * cos, w, h: nh };
}

// ---- Walls: drawing rooms, joining corners, doors and windows set into walls ----

type Pt = { x: number; y: number };
type Box = Pick<PlanElement, 'x' | 'y' | 'w' | 'h' | 'rot'>;
const r4 = (n: number) => Math.round(n * 10000) / 10000 || 0;

/**
 * A wall from corner `a` to corner `b` (points on the wall's centre line). It runs half its thickness
 * past each corner, so two walls meeting at a corner close it with no gap.
 */
export function wallBetween(a: Pt, b: Pt, thick = 0.5): { x: number; y: number; w: number; h: number; rot: number } {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: r4((a.x + b.x) / 2), y: r4((a.y + b.y) / 2), w: r4(len + thick), h: thick, rot: r4((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI) };
}

/** The four walls of a rectangular room dragged from corner `a` to corner `b` (empty if it's too small). */
export function roomWalls(a: Pt, b: Pt, thick = 0.5) {
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  if (x1 - x0 < 1 || y1 - y0 < 1) return [];
  const c = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  return c.map((p, i) => wallBetween(p, c[(i + 1) % 4], thick));
}

const dirOf = (e: Box) => { const a = (e.rot * Math.PI) / 180; return { x: Math.cos(a), y: Math.sin(a) }; };

/** A wall's two corner points (where it meets the next wall), on its centre line. */
export function wallEnds(e: Box): [Pt, Pt] {
  const d = dirOf(e), half = Math.max(0, (e.w ?? 3) / 2 - (e.h ?? 0.5) / 2);
  return [{ x: e.x - d.x * half, y: e.y - d.y * half }, { x: e.x + d.x * half, y: e.y + d.y * half }];
}

/** The nearest wall corner within `tol` feet of `p`, if any. */
export function nearestCorner(p: Pt, walls: Box[], tol = 0.75): Pt | null {
  let best: Pt | null = null, bd = tol;
  for (const w of walls) for (const q of wallEnds(w)) { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d <= bd) { bd = d; best = q; } }
  return best;
}

/** A moved wall, nudged so one of its ends meets a nearby wall's corner. */
export function snapWallMove(moved: Box, others: Box[], tol = 0.75): Pt {
  let best: { dx: number; dy: number } | null = null, bd = tol;
  for (const end of wallEnds(moved)) for (const w of others) for (const q of wallEnds(w)) {
    const d = Math.hypot(q.x - end.x, q.y - end.y);
    if (d <= bd) { bd = d; best = { dx: q.x - end.x, dy: q.y - end.y }; }
  }
  return best ? { x: r4(moved.x + best.dx), y: r4(moved.y + best.dy) } : { x: moved.x, y: moved.y };
}

/**
 * A wall whose length is being dragged: if its moving end comes near another wall's corner, the length
 * is set so the two meet. `orig` is the wall when the drag began (its far end stays put).
 */
export function snapWallLength(orig: Box, sized: { x: number; y: number; w: number; h: number }, others: Box[], tol = 0.75) {
  const d = dirOf(orig), h = orig.h ?? 0.5;
  const fixed = wallEnds(orig)[0];
  const moving = wallEnds({ ...orig, ...sized })[1];
  const q = nearestCorner(moving, others, tol);
  if (!q) return sized;
  const along = (q.x - fixed.x) * d.x + (q.y - fixed.y) * d.y;
  if (along <= 0.25) return sized;
  const end = { x: fixed.x + d.x * along, y: fixed.y + d.y * along };
  return { x: r4((fixed.x + end.x) / 2), y: r4((fixed.y + end.y) / 2), w: r4(along + h), h };
}

/**
 * A door or window dragged near a wall sits in it: on the wall's centre line, turned with it, as thick as
 * it, and kept within its length. Keeps which way a door faces (it may run either way along the wall).
 * Returns nothing when no wall is close enough.
 */
export function snapIntoWall(el: Box, p: Pt, walls: Box[], tol = 1.25): { x: number; y: number; rot: number; h: number } | null {
  let best: { x: number; y: number; rot: number; h: number } | null = null, bd = Infinity;
  const ow = el.w ?? 3;
  for (const w of walls) {
    const d = dirOf(w), wl = w.w ?? 3, wh = w.h ?? 0.5;
    const along = (p.x - w.x) * d.x + (p.y - w.y) * d.y, across = -(p.x - w.x) * d.y + (p.y - w.y) * d.x;
    const room = (wl - wh) / 2 - ow / 2; // how far from the wall's middle the opening's middle can go
    if (Math.abs(across) > tol + wh / 2 || room < 0 || Math.abs(along) > room + tol) continue;
    if (Math.abs(across) >= bd) continue;
    bd = Math.abs(across);
    const t = Math.max(-room, Math.min(room, along));
    const diff = ((((el.rot - w.rot) % 360) + 540) % 360) - 180; // -180..180
    best = { x: r4(w.x + d.x * t), y: r4(w.y + d.y * t), rot: Math.abs(diff) > 90 ? r4(w.rot + 180) : w.rot, h: wh };
  }
  return best;
}

/** Is `p` inside the (turned) rectangle `e`, grown by `pad` feet across its depth? */
function inside(e: Box, p: Pt, pad = 0): boolean {
  const d = dirOf(e), dx = p.x - e.x, dy = p.y - e.y;
  return Math.abs(dx * d.x + dy * d.y) <= (e.w ?? 3) / 2 && Math.abs(-dx * d.y + dy * d.x) <= (e.h ?? 0.5) / 2 + pad;
}

/**
 * How far a line of sight from `o` at `deg` reaches before a wall stops it (at most `max` feet). It passes
 * through doors and windows set in a wall, and through a wall the camera itself stands in.
 */
export function sightReach(o: Pt, deg: number, max: number, walls: Box[], openings: Box[] = []): number {
  const a = (deg * Math.PI) / 180, rx = Math.cos(a), ry = Math.sin(a);
  const hits: number[] = [];
  for (const w of walls) {
    const d = dirOf(w), hw = (w.w ?? 3) / 2, hh = (w.h ?? 0.5) / 2;
    // The ray in the wall's own frame, then the slab test.
    const ox = (o.x - w.x) * d.x + (o.y - w.y) * d.y, oy = -(o.x - w.x) * d.y + (o.y - w.y) * d.x;
    const vx = rx * d.x + ry * d.y, vy = -rx * d.y + ry * d.x;
    let t0 = -Infinity, t1 = Infinity;
    for (const [oo, vv, hh2] of [[ox, vx, hw], [oy, vy, hh]] as const) {
      if (Math.abs(vv) < 1e-9) { if (Math.abs(oo) > hh2) { t0 = Infinity; break; } continue; }
      const a1 = (-hh2 - oo) / vv, a2 = (hh2 - oo) / vv;
      t0 = Math.max(t0, Math.min(a1, a2)); t1 = Math.min(t1, Math.max(a1, a2));
    }
    if (t0 > 0 && t0 <= t1 && t0 < max) hits.push(t0);
  }
  hits.sort((x, y) => x - y);
  for (const t of hits) {
    const p = { x: o.x + rx * (t + 0.05), y: o.y + ry * (t + 0.05) };
    if (!openings.some((op) => inside(op, p, 0.6))) return t;
  }
  return max;
}

/**
 * A light's beam as polygon points: a fan of sight lines from `o` across `spread` degrees, each stopped
 * by walls like a camera's frame, so the light falls short where a wall is in the way.
 */
export function beamPoints(o: Pt, deg: number, spread: number, max: number, walls: Box[], openings: Box[] = [], steps = 24): Pt[] {
  if (spread >= 359) {
    const n = Math.max(steps, 32);
    const pts: Pt[] = [];
    for (let i = 0; i < n; i++) {
      const d = (360 * i) / n, a = (d * Math.PI) / 180, r = sightReach(o, d, max, walls, openings);
      pts.push({ x: r4(o.x + Math.cos(a) * r), y: r4(o.y + Math.sin(a) * r) });
    }
    return pts;
  }
  const pts: Pt[] = [{ x: o.x, y: o.y }];
  for (let i = 0; i <= steps; i++) {
    const d = deg - spread / 2 + (spread * i) / steps, a = (d * Math.PI) / 180, r = sightReach(o, d, max, walls, openings);
    pts.push({ x: r4(o.x + Math.cos(a) * r), y: r4(o.y + Math.sin(a) * r) });
  }
  return pts;
}

/** Wall length in feet (always its longer dimension). */
export function wallLengthFt(e: Pick<PlanElement, 'w' | 'h'>): number {
  return r4(Math.max(e.w ?? 0, e.h ?? 0));
}

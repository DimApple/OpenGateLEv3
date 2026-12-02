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

/** Things whose length and depth can be changed by dragging. */
export const isSized = (e: Pick<PlanElement, 'kind'>) => e.kind === 'prop' || e.kind === 'wall' || e.kind === 'door' || e.kind === 'window';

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

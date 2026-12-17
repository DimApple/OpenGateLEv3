import { beamPoints, beamStops, doorClosedPath, doorSwingPath, furniturePath, lightStops, sightReach } from './planShapes';
import { actorColor, actorSize, footprint, placeLabels } from './openplot';
import type { PlanElement, Project, ScenePlan } from '../model/types';
import { getMedia } from '../store/media';
import { effectiveLight } from './fixtures';
import { measureLightAt } from './lightMeter';
import { powerLoadSummary } from './power';
import { fovDeg, sensorOf } from './plan';

// The Shot Designer's top-down plan as a print-friendly picture, for a storyboard panel's set plan
// box: one camera highlighted (at the start, a move point or the end of its move), the others dimmed.

const ACCENT = '#e8730c';
const INK = '#1f2937';
const DIM = '#9ca3af';
/** The set's floor plan drawn underneath: a picture (data URL) placed in feet. */
export interface FloorUnder { href: string; x: number; y: number; w: number; h: number; opacity: number }

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Where an element is at a move position (0 = start, k = k-th move point). */
function at(el: PlanElement, pos: number): { x: number; y: number; rot: number } {
  if (!pos || !el.path?.length) return { x: el.x, y: el.y, rot: el.rot };
  const k = el.path[Math.min(pos, el.path.length) - 1];
  // Facing at a move point: its own rotation, or toward where it came from → where it goes.
  const prev = pos === 1 ? { x: el.x, y: el.y } : el.path[pos - 2];
  const rot = k.rot ?? (Math.hypot(k.x - prev.x, k.y - prev.y) > 0.01 ? el.rot : el.rot);
  return { x: k.x, y: k.y, rot };
}

/** SVG markup of a plan. `cameraId` is highlighted; `pos` is its move position. */
export function planSvg(plan: ScenePlan, cameraId?: string, pos = 0, distance: 'ft' | 'm' = 'ft', colors: Pick<Project, 'characterColors'> = {}, frame: { pad?: number; aspect?: number; floor?: FloorUnder; fitFloor?: boolean } = {}): { svg: string; w: number; h: number } {
  const els = plan.elements;
  const { walls, openings } = lightStops(els);
  const { walls: beamWalls, openings: beamOpenings } = beamStops(els);
  // The floor plan is framed whole only when asked (the set's page) or when nothing is drawn; otherwise the
  // picture stays on what's drawn and the floor plan shows underneath as far as the frame reaches.
  const fl = frame.floor;
  const pts = [...els.flatMap((e) => [{ x: e.x, y: e.y }, ...(e.path ?? [])]), ...(fl && (frame.fitFloor || !els.length) ? [{ x: fl.x, y: fl.y }, { x: fl.x + fl.w, y: fl.y + fl.h }] : [])];
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const pad = frame.pad ?? 5;
  let x0 = (xs.length ? Math.min(...xs) : 0) - pad, x1 = (xs.length ? Math.max(...xs) : 10) + pad, y0 = (ys.length ? Math.min(...ys) : 0) - pad, y1 = (ys.length ? Math.max(...ys) : 10) + pad;
  // At least 16 ft across, so a single actor and camera still read as a room.
  if (x1 - x0 < 16) { const c = (x0 + x1) / 2; x0 = c - 8; x1 = c + 8; }
  y1 += 1.5; // a strip at the bottom for the scale bar
  // A 16:9 frame so it sits well in the panel box.
  const want = frame.aspect ?? 16 / 9;
  if ((x1 - x0) / (y1 - y0) < want) { const w = (y1 - y0) * want; x0 -= (w - (x1 - x0)) / 2; x1 = x0 + w; }
  else { const h = (x1 - x0) / want; y0 -= (h - (y1 - y0)) / 2; y1 = y0 + h; }
  const W = x1 - x0, H = y1 - y0;
  const out: string[] = [];
  out.push(`<rect x="${x0}" y="${y0}" width="${W}" height="${H}" fill="#ffffff"/>`);
  if (fl) out.push(`<image href="${esc(fl.href)}" x="${fl.x}" y="${fl.y}" width="${fl.w}" height="${fl.h}" opacity="${fl.opacity}" preserveAspectRatio="none"/>`);
  // 5 ft grid
  for (let x = Math.ceil(x0 / 5) * 5; x <= x1; x += 5) out.push(`<line x1="${x}" y1="${y0}" x2="${x}" y2="${y1}" stroke="#e5e7eb" stroke-width="0.06"/>`);
  for (let y = Math.ceil(y0 / 5) * 5; y <= y1; y += 5) out.push(`<line x1="${x0}" y1="${y}" x2="${x1}" y2="${y}" stroke="#e5e7eb" stroke-width="0.06"/>`);
  // Where each thing is drawn (actors and the highlighted camera at this move position), and its label beside it, clear of the rest.
  const shown = (e: PlanElement) => (e.kind === 'actor' ? at(e, e.path?.length ? Math.min(pos, e.path.length) : 0) : e.kind === 'camera' && e.id === cameraId ? at(e, pos) : e);
  const pwrSummary = els.some((e) => e.kind === 'power') ? powerLoadSummary(els) : null;
  const meterMap = new Map(
    els
      .filter((e) => e.kind === 'meter')
      .map((e) => [e.id, measureLightAt(e, els, { iso: e.meterIso ?? 800, shutterDenom: e.meterShutter ?? 48, unit: e.meterUnit ?? 'fc' })]),
  );
  const camText = (e: PlanElement) => `${e.label.replace(/^Camera\s+/i, '')} · ${e.focal ?? 35}mm`;
  const textOf = (e: PlanElement) => {
    if (e.hideLabel) return '';
    if (e.kind === 'camera') return camText(e);
    if (e.kind === 'meter') {
      const m = meterMap.get(e.id);
      return m ? `${m.tStopLabel} · ${m.fc} fc` : e.label;
    }
    if (e.kind === 'wall' || e.kind === 'light' || e.kind === 'text') return '';
    return e.label;
  };
  const LS = Math.max(0.5, Math.min(1.2, W / 30)); // label size follows the drawing's size, so a small room isn't all text
  const spots = placeLabels(els.filter((e) => textOf(e)).map((e) => { const q = shown(e); return { id: e.id, x: q.x, y: q.y, r: footprint(e), text: textOf(e) }; }), LS);
  const spotLabel = (e: PlanElement, color = INK, size = LS) => {
    const sp = spots.get(e.id);
    if (sp) out.push(`<text x="${sp.x}" y="${sp.y}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" fill="${color}" text-anchor="${sp.anchor}" paint-order="stroke" stroke="#ffffff" stroke-width="0.2">${esc(textOf(e))}</text>`);
  };
  const label = (x: number, y: number, t: string, color = INK, size = 0.9) => out.push(`<text x="${x}" y="${y}" font-family="Helvetica, Arial, sans-serif" font-size="${size}" fill="${color}" text-anchor="middle">${esc(t)}</text>`);

  if (pwrSummary?.cables.length) {
    for (const c of pwrSummary.cables) {
      const col = c.status === 'overload' ? '#ef4444' : c.status === 'warn' ? '#f59e0b' : '#d97706';
      const mx = (c.from.x + c.to.x) / 2;
      const my = (c.from.y + c.to.y) / 2 + Math.min(1.4, c.lengthFt * 0.14);
      out.push(`<path d="M ${c.from.x} ${c.from.y} Q ${mx} ${my} ${c.to.x} ${c.to.y}" fill="none" stroke="${col}" stroke-width="${c.isFeeder ? 0.12 : 0.08}" stroke-dasharray="${c.isFeeder ? '' : '0.32 0.2'}"/>`);
    }
  }

  for (const e of els) {
    if (e.kind === 'wall' || e.kind === 'door' || e.kind === 'window' || e.kind === 'prop') {
      const w = e.w ?? 3, h = e.h ?? 0.5;
      const fill = e.kind === 'wall' ? INK : e.kind === 'window' ? (e.windowDiff === 'Blackout' ? '#1f2937' : '#93c5fd') : '#d1d5db';
      const outline = e.kind === 'prop' ? `<path d="${furniturePath(e)}" fill="${fill}" stroke="${INK}" stroke-width="0.05"/>` : `<rect x="${e.x - w / 2}" y="${e.y - h / 2}" width="${w}" height="${h}" fill="${fill}" stroke="${INK}" stroke-width="0.05"/>`;
      const swing = e.kind !== 'door' ? ''
        : e.closed ? `<path d="${doorClosedPath(e)}" fill="none" stroke="${INK}" stroke-width="0.14"/>`
        : `<path d="${doorSwingPath(e)}" fill="none" stroke="${INK}" stroke-width="0.05" stroke-dasharray="0.3 0.2"/>`;
      out.push(`<g transform="rotate(${e.rot} ${e.x} ${e.y})">${outline}${swing}</g>`);
      if (e.kind !== 'wall') spotLabel(e, '#4b5563', LS * 0.9);
    } else if (e.kind === 'grip') {
      const w = e.w ?? 4, h = e.h ?? 0.35;
      const fill = e.gripRole === 'diffuse' ? '#e2e8f0' : e.gripRole === 'bounce' ? '#fef08a' : (e.color ?? '#18181b');
      out.push(`<g transform="rotate(${e.rot} ${e.x} ${e.y})"><rect x="${e.x - w / 2}" y="${e.y - h / 2}" width="${w}" height="${h}" fill="${fill}" fill-opacity="${e.gripRole === 'diffuse' ? 0.55 : 0.9}" stroke="${INK}" stroke-width="0.06"/></g>`);
      spotLabel(e, '#4b5563', LS * 0.85);
    } else if (e.kind === 'support') {
      const w = e.w ?? 4.5, h = e.h ?? 2.6;
      out.push(`<g transform="rotate(${e.rot} ${e.x} ${e.y})"><rect x="${e.x - w / 2}" y="${e.y - h / 2}" width="${w}" height="${h}" rx="0.2" fill="#475569" fill-opacity="0.25" stroke="${INK}" stroke-width="0.06" stroke-dasharray="0.25 0.15"/></g>`);
      spotLabel(e, '#4b5563', LS * 0.85);
    } else if (e.kind === 'power') {
      const load = pwrSummary?.bySource.get(e.id);
      const stCol = load?.status === 'overload' ? '#ef4444' : load?.status === 'warn' ? '#f59e0b' : '#10b981';
      out.push(`<rect x="${e.x - 0.55}" y="${e.y - 0.55}" width="1.1" height="1.1" rx="0.16" fill="#1e293b" stroke="${stCol}" stroke-width="0.1"/>`);
      spotLabel(e, stCol === '#ef4444' ? '#dc2626' : '#334155', LS * 0.85);
    } else if (e.kind === 'meter') {
      out.push(`<circle cx="${e.x}" cy="${e.y}" r="0.52" fill="#0ea5e9" fill-opacity="0.25" stroke="#0284c7" stroke-width="0.09"/>`);
      out.push(`<circle cx="${e.x}" cy="${e.y}" r="0.2" fill="#ffffff" stroke="${INK}" stroke-width="0.06"/>`);
      spotLabel(e, '#0369a1', LS * 0.88);
    }
  }
  for (const e of els.filter((x) => x.kind === 'light')) {
    const eff = effectiveLight(e);
    const beam = beamPoints(e, e.rot, eff.spread, eff.range, beamWalls, beamOpenings).map((q) => `${q.x},${q.y}`).join(' ');
    const op = Number((0.12 + 0.22 * (eff.intensity / 100)).toFixed(2));
    out.push(`<polygon points="${beam}" fill="${eff.color}" fill-opacity="${op}"/>`);
    out.push(`<circle cx="${e.x}" cy="${e.y}" r="0.6" fill="${eff.color}" stroke="${INK}" stroke-width="0.08"/>`);
  }
  for (const e of els.filter((x) => x.path?.length)) {
    const mine = e.id === cameraId;
    const ptsAll = [{ x: e.x, y: e.y }, ...e.path!];
    out.push(`<polyline points="${ptsAll.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="${mine ? ACCENT : DIM}" stroke-width="0.12" stroke-dasharray="0.5 0.3"/>`);
  }
  for (const e of els.filter((x) => x.kind === 'actor')) {
    const p = at(e, e.path?.length ? Math.min(pos, e.path.length) : 0);
    const r = actorSize(e) / 2;
    out.push(`<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${actorColor(colors, e)}" stroke="#fff" stroke-width="0.12"/>`);
    out.push(`<line x1="${p.x}" y1="${p.y}" x2="${p.x + Math.cos((p.rot * Math.PI) / 180) * r * 1.45}" y2="${p.y + Math.sin((p.rot * Math.PI) / 180) * r * 1.45}" stroke="#fff" stroke-width="${Math.min(0.2, r * 0.25)}" stroke-linecap="round"/>`);
    spotLabel(e);
  }
  // Cameras last; the highlighted one on top.
  const cams = els.filter((x) => x.kind === 'camera').sort((a, b) => Number(a.id === cameraId) - Number(b.id === cameraId));
  for (const e of cams) {
    const mine = !cameraId || e.id === cameraId;
    const p = e.id === cameraId ? at(e, pos) : { x: e.x, y: e.y, rot: e.rot };
    const fov = fovDeg(e.focal ?? 35, sensorOf(e.sensor).w);
    const col = mine ? ACCENT : DIM;
    // The edges of the frame as dotted lines, stopped by walls (not by doors and windows).
    for (const deg of [p.rot - fov / 2, p.rot + fov / 2]) {
      const r = sightReach(p, deg, Math.max(W, H), walls, openings), a = (deg * Math.PI) / 180;
      out.push(`<line x1="${p.x}" y1="${p.y}" x2="${p.x + Math.cos(a) * r}" y2="${p.y + Math.sin(a) * r}" stroke="${col}" stroke-width="${mine ? 0.14 : 0.07}" stroke-dasharray="0.1 0.3" stroke-linecap="round"/>`);
    }
    out.push(`<g transform="rotate(${p.rot} ${p.x} ${p.y})"><rect x="${p.x - 0.9}" y="${p.y - 0.6}" width="1.3" height="1.2" rx="0.15" fill="${mine ? INK : DIM}"/><polygon points="${p.x + 0.4},${p.y - 0.35} ${p.x + 0.9},${p.y - 0.55} ${p.x + 0.9},${p.y + 0.55} ${p.x + 0.4},${p.y + 0.35}" fill="${col}"/></g>`);
    spotLabel(e, mine ? ACCENT : DIM, mine ? LS * 1.05 : LS * 0.9);
  }
  for (const e of els.filter((x) => x.kind === 'text' && x.label.trim())) {
    out.push(`<text x="${e.x}" y="${e.y}" font-family="Helvetica, Arial, sans-serif" font-size="${LS}" fill="${INK}" text-anchor="middle" paint-order="stroke" stroke="#ffffff" stroke-width="0.2">${esc(e.label)}</text>`);
  }
  // Scale bar
  // Plans are in feet; in metres the bar is 2 m long.
  const bar = scaleBar(distance);
  out.push(`<line x1="${x0 + 1}" y1="${y1 - 0.7}" x2="${x0 + 1 + bar.len}" y2="${y1 - 0.7}" stroke="${INK}" stroke-width="0.1"/>`);
  label(x0 + 1 + bar.len / 2, y1 - 1.3, bar.label, INK, Math.max(0.45, LS * 0.7));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${W} ${H}" width="${Math.round(W * 40)}" height="${Math.round(H * 40)}">${out.join('')}</svg>`;
  return { svg, w: W, h: H };
}

/** The plan as a PNG (white background), ready to store as a panel's set plan image. */
/** The scale bar: 5 ft, or 2 m (plans are drawn in feet). */
export const scaleBar = (distance: 'ft' | 'm') => (distance === 'm' ? { len: 2 * 3.28084, label: '2 m' } : { len: 5, label: '5 ft' });

/** The plan's floor plan (set or scene background) ready to draw underneath, or undefined if it has none or it can't be read. */
export async function floorUnder(plan: ScenePlan): Promise<FloorUnder | undefined> {
  if (!plan.backgroundId) return undefined;
  try {
    const blob = await getMedia(plan.backgroundId);
    if (!blob) return undefined;
    const bmp = await createImageBitmap(blob);
    const href = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
    const pl = plan as ScenePlan & { bgX?: number; bgY?: number };
    const w = plan.bgWidth ?? 40;
    return { href, x: pl.bgX ?? 0, y: pl.bgY ?? 0, w, h: (w * bmp.height) / Math.max(1, bmp.width), opacity: plan.bgOpacity ?? 0.6 };
  } catch { return undefined; }
}

export async function planPng(plan: ScenePlan, cameraId?: string, pos = 0, width = 1600, distance: 'ft' | 'm' = 'ft', colors: Pick<Project, 'characterColors'> = {}, frame: { pad?: number; aspect?: number; fitFloor?: boolean } = {}): Promise<Blob> {
  const floor = await floorUnder(plan);
  const { svg, w, h } = planSvg(plan, cameraId, pos, distance, colors, { ...frame, floor });
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not draw the plan.')); i.src = url; });
    const c = document.createElement('canvas');
    c.width = width; c.height = Math.round((width * h) / w);
    const g = c.getContext('2d')!;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not draw the plan.'))), 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}

import type { Id, PlanElement } from '../model/types';
import { effectiveLight } from './fixtures';
import { beamStops, sightReach } from './planShapes';

export interface MeterSettings {
  iso: number;
  shutterDenom: number;
  unit: 'fc' | 'lux';
}

export const DEFAULT_METER_SETTINGS: MeterSettings = {
  iso: 800,
  shutterDenom: 48,
  unit: 'fc',
};

export interface MeterContribution {
  id: Id;
  label: string;
  fc: number;
  lux: number;
  kelvin: number;
  distFt: number;
  status: 'hit' | 'diffused' | 'blocked' | 'out-of-cone' | 'out-of-range';
}

export interface MeterReading {
  fc: number;
  lux: number;
  tStop: number;
  tStopLabel: string;
  kelvin: number;
  contrastRatio?: string;
  stopsDiff?: number;
  contributions: MeterContribution[];
}

interface Pt { x: number; y: number }

const CINE_STOPS = [1.0, 1.4, 2.0, 2.8, 4.0, 5.6, 8.0, 11.0, 16.0, 22.0, 32.0] as const;

/** Formats a numeric f/T-stop into standard 1/3-stop cine notation (e.g. T2.8, T2.8 +1/3, T4.0 -1/3). */
export function formatTStop(n: number): string {
  if (!Number.isFinite(n) || n < 0.7) return '< T1.0';
  if (n > 36) return '> T32';
  const stopsFromT1 = 2 * Math.log2(n);
  const thirds = Math.round(stopsFromT1 * 3);
  const fullIdx = Math.max(0, Math.min(CINE_STOPS.length - 1, Math.round(thirds / 3)));
  const rem = thirds - fullIdx * 3;
  const base = `T${CINE_STOPS[fullIdx] === 1 || CINE_STOPS[fullIdx] === 2 ? CINE_STOPS[fullIdx].toFixed(1) : CINE_STOPS[fullIdx]}`;
  if (rem === 1) return `${base} +1/3`;
  if (rem === -1) return `${base} -1/3`;
  return base;
}

/** Oriented-bounding-box segment intersection check along segment a->b (t in (0.02, 0.98)). */
export function rayHitsBox(
  a: Pt,
  b: Pt,
  box: Pick<PlanElement, 'x' | 'y' | 'rot' | 'w' | 'h'>,
): boolean {
  const rad = ((box.rot ?? 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hw = (box.w ?? 3) / 2;
  const hh = Math.max(0.2, (box.h ?? 0.5) / 2);

  const ax = (a.x - box.x) * cos + (a.y - box.y) * sin;
  const ay = -(a.x - box.x) * sin + (a.y - box.y) * cos;
  const bx = (b.x - box.x) * cos + (b.y - box.y) * sin;
  const by = -(b.x - box.x) * sin + (b.y - box.y) * cos;
  const vx = bx - ax;
  const vy = by - ay;

  let t0 = 0.02;
  let t1 = 0.98;
  for (const [o, v, half] of [[ax, vx, hw], [ay, vy, hh]] as const) {
    if (Math.abs(v) < 1e-9) {
      if (Math.abs(o) > half) return false;
      continue;
    }
    const p1 = (-half - o) / v;
    const p2 = (half - o) / v;
    t0 = Math.max(t0, Math.min(p1, p2));
    t1 = Math.min(t1, Math.max(p1, p2));
    if (t0 > t1) return false;
  }
  return t0 <= t1;
}

function normalizeDegDiff(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

function windowTransFactor(diff?: string): { mult: number; isDiffused: boolean } {
  switch (diff) {
    case 'Sheer': return { mult: 0.8, isDiffused: true };
    case '1/2 Frost': return { mult: 0.65, isDiffused: true };
    case 'Full Frost': return { mult: 0.5, isDiffused: true };
    default: return { mult: 1, isDiffused: false };
  }
}

/** Measures incident illuminance (fc/lux), cine T-stop, blended Kelvin, and contrast ratio at `pt`. */
export function measureLightAt(
  pt: Pt,
  elements: PlanElement[],
  settings: Partial<MeterSettings> = {},
): MeterReading {
  const iso = settings.iso ?? DEFAULT_METER_SETTINGS.iso;
  const shutterDenom = settings.shutterDenom ?? DEFAULT_METER_SETTINGS.shutterDenom;

  const stops = beamStops(elements);
  const translucentWindows = stops.openings.filter(
    (e) => e.kind === 'window' && e.windowDiff && e.windowDiff !== 'Clear' && e.windowDiff !== 'Blackout',
  );

  const contributions: MeterContribution[] = [];
  let totalFc = 0;
  let kelvinWeighted = 0;

  for (const el of elements) {
    if (el.kind !== 'light') continue;
    const eff = effectiveLight(el);
    const dx = pt.x - el.x;
    const dy = pt.y - el.y;
    const distFt = Math.hypot(dx, dy);
    const angleToPt = (Math.atan2(dy, dx) * 180) / Math.PI;
    const deltaDeg = normalizeDegDiff(angleToPt - el.rot);

    if (!eff.isOmni && Math.abs(deltaDeg) > eff.spread / 2) {
      contributions.push({
        id: el.id,
        label: el.label,
        fc: 0,
        lux: 0,
        kelvin: eff.kelvin,
        distFt: Number(distFt.toFixed(1)),
        status: 'out-of-cone',
      });
      continue;
    }

    if (distFt > eff.range * 1.4) {
      contributions.push({
        id: el.id,
        label: el.label,
        fc: 0,
        lux: 0,
        kelvin: eff.kelvin,
        distFt: Number(distFt.toFixed(1)),
        status: 'out-of-range',
      });
      continue;
    }

    if (distFt > 0.25) {
      const reach = sightReach(el, angleToPt, distFt, stops.walls, stops.openings);
      if (reach < distFt - 0.15) {
        contributions.push({
          id: el.id,
          label: el.label,
          fc: 0,
          lux: 0,
          kelvin: eff.kelvin,
          distFt: Number(distFt.toFixed(1)),
          status: 'blocked',
        });
        continue;
      }
    }

    const lmPerW = eff.symbol === 'fresnel' || eff.symbol === 'practical' ? 26 : eff.symbol === 'hmi' ? 90 : 85;
    const totalLumens =
      (eff.symbol === 'bounce' ? 1200 : Math.max(40, eff.wattage) * lmPerW) *
      (eff.intensity / 100);

    const omega = eff.isOmni
      ? 4 * Math.PI * 0.85
      : 2 * Math.PI * (1 - Math.cos(((Math.min(165, eff.spread) / 2) * Math.PI) / 180));

    const modId = eff.modifier.id;
    const modTrans =
      modId === 'Dome / Softbox' || modId === 'Octabox' || modId === 'Lantern'
        ? 0.65
        : modId === 'Fresnel Lens'
          ? 1.25
          : 0.9;
    const diffId = eff.diffusion.id;
    const diffTrans =
      diffId === 'Heavy' ? 0.45 : diffId === 'Full' ? 0.58 : diffId === '1/2' ? 0.72 : diffId === '1/4' ? 0.85 : 1.0;
    const gridTrans = el.eggcrate ? 0.82 : 1.0;

    let offAxis = 1;
    if (!eff.isOmni) {
      const ratio = Math.min(1, Math.abs(deltaDeg) / Math.max(1, eff.spread / 2));
      offAxis = Math.pow(Math.max(0, Math.cos((ratio * Math.PI) / 2)), eff.softness > 0.4 ? 0.65 : 1.2);
    }

    const rangeFade =
      distFt <= eff.range ? 1 : Math.max(0, 1 - (distFt - eff.range) / Math.max(1, eff.range * 0.4));

    let transFactor = 1;
    let isDiffused = false;
    if (distFt > 0.25) {
      for (const dBox of stops.diffusers) {
        if (rayHitsBox(el, pt, dBox)) {
          transFactor *= 0.5;
          isDiffused = true;
        }
      }
      for (const win of translucentWindows) {
        if (rayHitsBox(el, pt, win)) {
          const wt = windowTransFactor(win.windowDiff);
          transFactor *= wt.mult;
          if (wt.isDiffused) isDiffused = true;
        }
      }
    }

    const candela =
      (totalLumens / Math.max(0.25, omega)) *
      modTrans *
      diffTrans *
      gridTrans *
      offAxis *
      transFactor;

    const fc = Number(((candela / Math.pow(Math.max(1.5, distFt), 2)) * rangeFade).toFixed(1));
    const lux = Math.round(fc * 10.7639);

    totalFc += fc;
    kelvinWeighted += fc * eff.kelvin;

    contributions.push({
      id: el.id,
      label: el.label,
      fc,
      lux,
      kelvin: eff.kelvin,
      distFt: Number(distFt.toFixed(1)),
      status: isDiffused ? 'diffused' : 'hit',
    });
  }

  const fcOut = Number(totalFc.toFixed(1));
  const luxOut = Math.round(fcOut * 10.7639);
  const tStop = Math.sqrt((luxOut * iso * (1 / Math.max(1, shutterDenom))) / 250);
  const tStopLabel = formatTStop(tStop);
  const kelvin = fcOut > 0 ? Math.round(kelvinWeighted / totalFc) : 5600;

  // Order hitting/diffused sources strongest first, followed by inactive sources
  const activeRank = (s: MeterContribution['status']) => (s === 'hit' || s === 'diffused' ? 0 : 1);
  contributions.sort((a, b) => activeRank(a.status) - activeRank(b.status) || b.fc - a.fc);

  const hitting = contributions.filter((c) => c.fc >= 0.1);
  let contrastRatio: string | undefined;
  let stopsDiff: number | undefined;
  if (hitting.length >= 2) {
    const ratio = hitting[0].fc / hitting[1].fc;
    contrastRatio = `${Math.min(99, ratio).toFixed(1)}:1`;
    stopsDiff = Number(Math.log2(ratio).toFixed(1));
  }

  return {
    fc: fcOut,
    lux: luxOut,
    tStop: Number(tStop.toFixed(2)),
    tStopLabel,
    kelvin,
    contrastRatio,
    stopsDiff,
    contributions,
  };
}

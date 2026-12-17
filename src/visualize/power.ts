import type { Id, PlanElement } from '../model/types';
import { effectiveLight } from './fixtures';

export interface PowerPreset {
  id: string;
  name: string;
  shortLabel: string;
  maxAmps: number;
  voltage: number;
  maxWatts: number;
  infrastructure?: boolean;
  canDaisyChain?: boolean;
}

export const POWER_PRESETS: PowerPreset[] = [
  {
    id: 'wall-outlet',
    name: '15A Wall Outlet',
    shortLabel: '15A Outlet',
    maxAmps: 15,
    voltage: 120,
    maxWatts: 1800,
    infrastructure: true,
  },
  {
    id: 'breaker-20a',
    name: '20A House Circuit',
    shortLabel: '20A Circuit',
    maxAmps: 20,
    voltage: 120,
    maxWatts: 2400,
    infrastructure: true,
  },
  {
    id: 'lunchbox',
    name: 'Lunchbox / Quad Box',
    shortLabel: 'Lunchbox',
    maxAmps: 20,
    voltage: 120,
    maxWatts: 2400,
    canDaisyChain: true,
  },
  {
    id: 'distro-60a',
    name: '60A Distro Box',
    shortLabel: '60A Distro',
    maxAmps: 60,
    voltage: 120,
    maxWatts: 7200,
    canDaisyChain: true,
  },
  {
    id: 'battery-station',
    name: 'Battery Station (2.4kW)',
    shortLabel: 'Battery 2.4kW',
    maxAmps: 20,
    voltage: 120,
    maxWatts: 2400,
  },
  {
    id: 'generator-2k',
    name: '2.2kW Inverter Gen',
    shortLabel: '2.2kW Gen',
    maxAmps: 18,
    voltage: 120,
    maxWatts: 2200,
  },
  {
    id: 'generator-7k',
    name: '6.5kW Studio Gen',
    shortLabel: '6.5kW Gen',
    maxAmps: 55,
    voltage: 120,
    maxWatts: 6500,
  },
];

export function findPowerPreset(id?: string): PowerPreset | undefined {
  if (!id) return undefined;
  const q = id.trim().toLowerCase();
  return POWER_PRESETS.find((p) => p.id === q || p.name.toLowerCase() === q);
}

/** Wall outlets & house breakers belong to the building (Set) and are not rented gear items. */
export function isInfrastructurePower(e: Pick<PlanElement, 'kind' | 'powerType' | 'preset'>): boolean {
  if (e.kind !== 'power') return false;
  const preset = findPowerPreset(e.powerType ?? e.preset);
  return !!preset?.infrastructure;
}

export function nearestPowerSource(
  pt: { x: number; y: number },
  elements: PlanElement[],
  excludeId?: string,
): PlanElement | undefined {
  let best: PlanElement | undefined;
  let bestDist = Infinity;
  for (const el of elements) {
    if (el.kind !== 'power' || el.id === excludeId) continue;
    const d = Math.hypot(el.x - pt.x, el.y - pt.y);
    if (d < bestDist) {
      bestDist = d;
      best = el;
    }
  }
  return best;
}

export interface PowerLoadItem {
  id: Id;
  label: string;
  kind: 'light' | 'power';
  watts: number;
  peakWatts: number;
}

export interface PowerLoad {
  id: Id;
  watts: number;
  peakWatts: number;
  amps: number;
  peakAmps: number;
  maxWatts: number;
  maxAmps: number;
  safeWatts: number;
  voltage: number;
  pct: number;
  status: 'ok' | 'warn' | 'overload';
  directCount: number;
  loads: PowerLoadItem[];
}

export interface PowerCable {
  fromId: Id;
  toId: Id;
  from: { x: number; y: number };
  to: { x: number; y: number };
  lengthFt: number;
  watts: number;
  status: 'ok' | 'warn' | 'overload';
  isFeeder: boolean;
}

export interface PowerSummary {
  bySource: Map<Id, PowerLoad>;
  cables: PowerCable[];
  totalWatts: number;
  totalPeakWatts: number;
  totalAmps: number;
  overloadedIds: Id[];
  unpoweredLights: Id[];
  stingers25ft: number;
}

/**
 * Computes electrical load (watts, amps, 80% caution, >100% overload), cycle-safe daisy-chain rollups,
 * cable runs, and estimated 25ft 12/3 stingers across all power sources and lights on the plan.
 */
export function powerLoadSummary(elements: PlanElement[]): PowerSummary {
  const sources = elements.filter((e) => e.kind === 'power');
  const sourceById = new Map<Id, PlanElement>(sources.map((s) => [s.id, s]));

  const wattsAcc = new Map<Id, number>();
  const peakAcc = new Map<Id, number>();
  const directItems = new Map<Id, PowerLoadItem[]>();
  const downstreamWattMap = new Map<Id, { watts: number; peakWatts: number }>();

  for (const s of sources) {
    wattsAcc.set(s.id, 0);
    peakAcc.set(s.id, 0);
    directItems.set(s.id, []);
    downstreamWattMap.set(s.id, { watts: 0, peakWatts: 0 });
  }

  const unpoweredLights: Id[] = [];

  for (const el of elements) {
    if (el.kind !== 'light') continue;
    const eff = effectiveLight(el);
    const peakWatts = Math.max(0, eff.wattage);
    const activeWatts = Math.round(peakWatts * (eff.intensity / 100));

    const targetId = el.powerSourceId && sourceById.has(el.powerSourceId) ? el.powerSourceId : undefined;
    if (!targetId) {
      unpoweredLights.push(el.id);
      continue;
    }

    directItems.get(targetId)!.push({
      id: el.id,
      label: el.label,
      kind: 'light',
      watts: activeWatts,
      peakWatts,
    });

    // Propagate load upstream along daisy-chained power sources (cycle-guarded).
    let curId: Id | undefined = targetId;
    const visited = new Set<Id>();
    while (curId && sourceById.has(curId) && !visited.has(curId)) {
      visited.add(curId);
      wattsAcc.set(curId, (wattsAcc.get(curId) ?? 0) + activeWatts);
      peakAcc.set(curId, (peakAcc.get(curId) ?? 0) + peakWatts);
      const curNode: PlanElement = sourceById.get(curId)!;
      curId = curNode.powerSourceId && sourceById.has(curNode.powerSourceId) ? curNode.powerSourceId : undefined;
    }
  }

  // Record child power feeds into directItems of their parent for clean inspector display.
  for (const s of sources) {
    if (!s.powerSourceId || s.powerSourceId === s.id || !sourceById.has(s.powerSourceId)) continue;
    const childWatts = wattsAcc.get(s.id) ?? 0;
    const childPeak = peakAcc.get(s.id) ?? 0;
    directItems.get(s.powerSourceId)!.push({
      id: s.id,
      label: s.label,
      kind: 'power',
      watts: childWatts,
      peakWatts: childPeak,
    });
  }

  const bySource = new Map<Id, PowerLoad>();
  const overloadedIds: Id[] = [];
  let totalWatts = 0;
  let totalPeakWatts = 0;
  let totalAmps = 0;

  for (const s of sources) {
    const preset = findPowerPreset(s.powerType ?? s.preset);
    const voltage = s.voltage ?? preset?.voltage ?? 120;
    const maxWatts =
      s.maxWatts ??
      (s.maxAmps ? Math.round(s.maxAmps * voltage) : preset?.maxWatts ?? 1800);
    const maxAmps =
      s.maxAmps ??
      (s.maxWatts ? Number((s.maxWatts / Math.max(1, voltage)).toFixed(1)) : preset?.maxAmps ?? 15);
    const safeWatts = Math.round(maxWatts * 0.8);

    const watts = wattsAcc.get(s.id) ?? 0;
    const peakWatts = peakAcc.get(s.id) ?? 0;
    const amps = Number((watts / Math.max(1, voltage)).toFixed(1));
    const peakAmps = Number((peakWatts / Math.max(1, voltage)).toFixed(1));
    const pct = maxWatts > 0 ? Math.round((watts / maxWatts) * 100) : 0;
    const status: PowerLoad['status'] = watts > maxWatts ? 'overload' : watts > safeWatts ? 'warn' : 'ok';

    if (status === 'overload') overloadedIds.push(s.id);

    const loads = directItems.get(s.id) ?? [];
    bySource.set(s.id, {
      id: s.id,
      watts,
      peakWatts,
      amps,
      peakAmps,
      maxWatts,
      maxAmps,
      safeWatts,
      voltage,
      pct,
      status,
      directCount: loads.length,
      loads,
    });

    // Only root sources contribute to overall draw totals so daisy chains are never double-counted.
    const hasValidParent = !!s.powerSourceId && s.powerSourceId !== s.id && sourceById.has(s.powerSourceId);
    if (!hasValidParent) {
      totalWatts += watts;
      totalPeakWatts += peakWatts;
      totalAmps += amps;
    }
  }

  const cables: PowerCable[] = [];
  let stingers25ft = 0;

  for (const el of elements) {
    if (el.kind === 'light' && el.powerSourceId && sourceById.has(el.powerSourceId)) {
      const src = sourceById.get(el.powerSourceId)!;
      const srcLoad = bySource.get(src.id)!;
      const eff = effectiveLight(el);
      const watts = Math.round(Math.max(0, eff.wattage) * (eff.intensity / 100));
      const lengthFt = Number(Math.hypot(el.x - src.x, el.y - src.y).toFixed(1));
      cables.push({
        fromId: src.id,
        toId: el.id,
        from: { x: src.x, y: src.y },
        to: { x: el.x, y: el.y },
        lengthFt,
        watts,
        status: srcLoad.status,
        isFeeder: false,
      });
      if (lengthFt > 0) stingers25ft += Math.max(1, Math.ceil((lengthFt * 1.15) / 25));
    } else if (el.kind === 'power' && el.powerSourceId && el.powerSourceId !== el.id && sourceById.has(el.powerSourceId)) {
      const src = sourceById.get(el.powerSourceId)!;
      const srcLoad = bySource.get(src.id)!;
      const childLoad = bySource.get(el.id)!;
      const lengthFt = Number(Math.hypot(el.x - src.x, el.y - src.y).toFixed(1));
      cables.push({
        fromId: src.id,
        toId: el.id,
        from: { x: src.x, y: src.y },
        to: { x: el.x, y: el.y },
        lengthFt,
        watts: childLoad.watts,
        status: srcLoad.status,
        isFeeder: true,
      });
      if (lengthFt > 0) stingers25ft += Math.max(1, Math.ceil((lengthFt * 1.15) / 25));
    }
  }

  return {
    bySource,
    cables,
    totalWatts,
    totalPeakWatts,
    totalAmps: Number(totalAmps.toFixed(1)),
    overloadedIds,
    unpoweredLights,
    stingers25ft,
  };
}

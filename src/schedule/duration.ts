import type { Draft } from 'immer';
import type { Project } from '../model/types';

/** Parse a whole-hour / whole-minute override; blank, negative and fractional values are invalid. */
export function shootingMinutes(hours: string, minutes: string): number | null {
  if (!/^\d+$/.test(hours) || !/^\d+$/.test(minutes)) return null;
  const h = Number(hours), m = Number(minutes), total = h * 60 + m;
  return Number.isSafeInteger(total) && m < 60 && total > 0 ? total : null;
}

export function setShootingMinutes(p: Draft<Project>, sceneId: string, minutes: number | undefined) {
  if (minutes === undefined) {
    if (p.sceneMeta[sceneId]) delete p.sceneMeta[sceneId].estimatedMinutes;
  } else if (Number.isSafeInteger(minutes) && minutes > 0) {
    (p.sceneMeta[sceneId] ??= {}).estimatedMinutes = minutes;
  }
}

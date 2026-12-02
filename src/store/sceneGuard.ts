import type { Id, Project } from '../model/types';
import { derive } from '../script/derive';
import { describeRefs, sceneRefIndex, sumRefs, totalRefs, type SceneRefCounts } from '../model/sceneRefs';
import { useStore } from './project';

// Scenes live in the screenplay, so deleting a scene heading (or turning it into another kind of line)
// removes the scene. Shots, plans, strips, notes… that pointed at it are kept, never deleted, but they
// no longer belong anywhere. This guard notices the moment it happens and says so, with Undo: undoing
// the edit brings the heading back with the same id, and everything is attached again.

export interface RemovedScenes {
  /** Scene numbers as they were, e.g. ["12", "12A"]. */
  numbers: string[];
  ids: Id[];
  refs: SceneRefCounts;
}

/** Scenes in `prev`'s script that aren't in `next`'s, if anything still points at them; otherwise null. */
export function scenesRemovedWithRefs(prev: Project, next: Project): RemovedScenes | null {
  if (prev.id !== next.id || prev.scriptDoc === next.scriptDoc) return null;
  const before = derive(prev.scriptDoc, prev.sceneNumbersLocked);
  const after = derive(next.scriptDoc, next.sceneNumbersLocked);
  const removed = before.scenes.filter((s) => !after.sceneById.has(s.id));
  if (!removed.length) return null;
  const index = sceneRefIndex(next);
  const hit = removed.filter((s) => totalRefs(index.get(s.id) ?? {}) > 0);
  if (!hit.length) return null;
  return { numbers: hit.map((s) => s.number), ids: hit.map((s) => s.id), refs: sumRefs(hit.map((s) => index.get(s.id)!)) };
}

/** The warning, in plain language. */
export function removedScenesMessage(r: RemovedScenes): string {
  const which = r.numbers.length === 1 ? `Scene ${r.numbers[0]} was` : `Scenes ${r.numbers.join(', ')} were`;
  const them = r.numbers.length === 1 ? 'it' : 'them';
  const one = totalRefs(r.refs) === 1;
  return `${which} removed from the script. ${describeRefs(r.refs, 2)} still ${one ? 'points' : 'point'} to ${them}: kept, but no longer in a scene. Undo brings ${them} back.`;
}

let stop: (() => void) | null = null;

/** Starts watching script edits (once per app); returns the function that stops it. */
export function startSceneGuard(): () => void {
  if (stop) return stop;
  const unsubscribe = useStore.subscribe((s, prevState) => {
    const next = s.project, prev = prevState.project;
    if (!next || !prev || next.scriptDoc === prev.scriptDoc) return;
    const r = scenesRemovedWithRefs(prev, next);
    if (!r) return;
    void Promise.all([import('../components/common'), import('../script/session')]).then(([{ toast }, { session }]) => {
      // In a shared project the edit may be a collaborator's; Undo would undo your own last edit instead.
      toast(removedScenesMessage(r), next.share ? undefined : { label: 'Undo', run: () => { session.undo(); } }, 12000);
    });
  });
  stop = () => { unsubscribe(); stop = null; };
  return stop;
}

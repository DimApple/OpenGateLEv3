import { create } from 'zustand';
import { setMoneyFormat } from '../budget/calc';
import { unitsOf } from '../model/units';
import { enablePatches, produceWithPatches, applyPatches, type Patch, type Draft } from 'immer';
import type { Project } from '../model/types';
import { derive, type Derived } from '../script/derive';
import { loadProject, saveProject } from './db';
import { claimProject, onHandOver, releaseProject, takeOver, useTabLock } from './tabLock';
import { isFromNewerVersion } from './migrate';

enablePatches();

interface HistoryEntry { order: number; scope?: string; label: string; patches: Patch[]; inverse: Patch[] }

interface State {
  project: Project | null;
  past: HistoryEntry[];
  future: HistoryEntry[];
  saveState: 'saved' | 'saving' | 'dirty' | 'failed';
  open: (p: Project) => void;
  close: () => void;
  /** Mutates the project. Undoable unless `label` is null (e.g. script typing, which ProseMirror undoes). */
  update: (recipe: (draft: Draft<Project>) => void, label?: string | null) => void;
  undo: () => void;
  redo: () => void;
}

const MAX_HISTORY = 100;
let historyScope: string | undefined;
let historyOrder = 0;
export function setHistoryScope(tab?: string) { historyScope = tab === 'storyboard' || tab === 'shots' ? 'shot-planning' : tab === 'budget' || tab === 'expenses' ? 'budget-office' : tab; }
// Conservatively avoid undoing edits made in another tool. Shared shot/board data uses one scope.
function matchesHistoryScope(entry: HistoryEntry | undefined) { return !!entry && (!historyScope || entry.scope === historyScope); }
function overlaps(a: HistoryEntry, b: HistoryEntry) {
  const roots = new Set(a.patches.filter(p => p.path[0] !== 'updatedAt').map(p => p.path[0]));
  return b.patches.some(p => p.path[0] !== 'updatedAt' && roots.has(p.path[0]));
}
export function undoIndex(past: HistoryEntry[]) {
  for (let i = past.length - 1; i >= 0; i--) {
    if (!matchesHistoryScope(past[i])) continue;
    return past.slice(i + 1).some(other => overlaps(past[i], other)) ? -1 : i;
  }
  return -1;
}
export function redoIndex(future: HistoryEntry[], past: HistoryEntry[]) {
  const i = future.findIndex(matchesHistoryScope);
  if (i < 0) return -1;
  const entry = future[i];
  if (future.slice(0, i).some(other => overlaps(entry, other)) || past.some(other => other.order > entry.order && overlaps(entry, other))) return -1;
  return i;
}
function applyHistory(project: Project, patches: Patch[]) {
  return { ...applyPatches(project, patches.filter(p => p.path[0] !== 'updatedAt')), updatedAt: new Date().toISOString() };
}


/** Checks which project fields a change touches; returning false drops the change (shared-project permissions). */
type WriteGuard = (fields: string[]) => boolean;
let writeGuard: WriteGuard | null = null;
export function setWriteGuard(g: WriteGuard | null) { writeGuard = g; }

export const useStore = create<State>((set, get) => ({
  project: null,
  past: [],
  future: [],
  saveState: 'saved',
  open: (p) => {
    set({ project: p, past: [], future: [], saveState: 'saved' });
    void claimProject(p.id);
    // A project saved by a newer version: this app keeps what it doesn't understand, but can't show or edit it.
    if (isFromNewerVersion(p)) void import('../components/common').then(({ toast }) => toast('This project was saved by a newer version of OpenGate. Update this app (close all its windows, then reopen) before editing; newer details won’t show here.'));
  },
  close: () => { set({ project: null, past: [], future: [] }); releaseProject(); },
  update: (recipe, label = 'Edit') => {
    const p = get().project;
    if (!p) return;
    const [next, patches, inverse] = produceWithPatches(p, (d) => {
      recipe(d);
      d.updatedAt = new Date().toISOString();
    });
    if (!patches.some((x) => x.path[0] !== 'updatedAt')) return; // nothing but the timestamp changed
    if (writeGuard && !writeGuard([...new Set(patches.map((x) => String(x.path[0])))])) return;
    if (label === null) {
      set({ project: next, saveState: 'dirty' });
      return;
    }
    set((s) => ({
      project: next,
      saveState: 'dirty',
      past: [...s.past.slice(-MAX_HISTORY + 1), { order: ++historyOrder, scope: historyScope, label, patches, inverse }],
      future: [],
    }));
  },
  undo: () => {
    const { past, project } = get();
    const i = undoIndex(past);
    const e = past[i];
    if (!e || !project || useTabLock.getState().readOnly) return;
    if (writeGuard && !writeGuard([...new Set(e.inverse.map((x) => String(x.path[0])))])) return;
    set((s) => ({ project: applyHistory(project, e.inverse), past: s.past.filter((_, index) => index !== i), future: [e, ...s.future], saveState: 'dirty' }));
  },
  redo: () => {
    const { future, past, project } = get();
    const i = redoIndex(future, past);
    const e = future[i];
    if (!e || !project || useTabLock.getState().readOnly) return;
    if (writeGuard && !writeGuard([...new Set(e.patches.map((x) => String(x.path[0])))])) return;
    set((s) => ({ project: applyHistory(project, e.patches), future: s.future.filter((_, index) => index !== i), past: [...s.past, e].sort((a, b) => a.order - b.order), saveState: 'dirty' }));
  },
}));

export function useProject(): Project {
  const p = useStore((s) => s.project);
  if (!p) throw new Error('No project open');
  return p;
}

export function useDerived(): Derived {
  const doc = useStore((s) => s.project?.scriptDoc);
  const locked = useStore((s) => s.project?.sceneNumbersLocked ?? false);
  return derive(doc, locked);
}

export function getDerived(): Derived {
  const p = useStore.getState().project;
  return derive(p?.scriptDoc, p?.sceneNumbersLocked ?? false);
}

// ---- Autosave to IndexedDB (debounced) ----
let timer: ReturnType<typeof setTimeout> | undefined;
let lastSaved: Project | null = null;

let pendingWrite: Promise<void> = Promise.resolve();

// A failed save (storage full, browser hiccup) used to wait for your next edit before trying again.
// Now it retries by itself: 2s, 4s, 8s… up to 30s, until it works or the project changes.
let retryDelay = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleRetry() {
  clearTimeout(retryTimer);
  retryDelay = Math.min(30_000, retryDelay ? retryDelay * 2 : 2_000);
  retryTimer = setTimeout(() => {
    const p = useStore.getState().project;
    if (p && p !== lastSaved && !useTabLock.getState().readOnly) void enqueueSave(p).catch(() => {});
  }, retryDelay);
}

function enqueueSave(project: Project): Promise<void> {
  const write = pendingWrite.catch(() => {}).then(async () => {
    if (project === lastSaved) {
      if (useStore.getState().project === project) useStore.setState({ saveState: 'saved' });
      return;
    }
    if (useStore.getState().project === project) useStore.setState({ saveState: 'saving' });
    try {
      await saveProject(project);
      lastSaved = project;
      retryDelay = 0;
      if (useStore.getState().project === project) useStore.setState({ saveState: 'saved' });
    } catch (error) {
      if (useStore.getState().project === project) useStore.setState({ saveState: 'failed' });
      scheduleRetry();
      throw error;
    }
  });
  pendingWrite = write;
  return write;
}

export function startAutosave(): () => void {
  return useStore.subscribe((state, previous) => {
    if (state.project === previous.project && state.saveState === previous.saveState) return;
    clearTimeout(timer);
    const project = state.project;
    if (!project || project === lastSaved || state.saveState !== 'dirty' || useTabLock.getState().readOnly) return;
    timer = setTimeout(() => {
      if (useStore.getState().project !== project || useTabLock.getState().readOnly) return;
      void enqueueSave(project).catch((error) => console.error('Autosave failed', error));
    }, 700);
  });
}

export async function flushSave(): Promise<void> {
  clearTimeout(timer);
  const project = useStore.getState().project;
  if (project && !useTabLock.getState().readOnly) await enqueueSave(project);
}

// Before handing the project to another tab, flush script typing and save this tab's copy.
onHandOver(async () => {
  const { session } = await import('../script/session');
  session.flush();
  await flushSave();
});

/** "Use it here": take the project over from the other tab and load what it saved. */
export async function editProjectHere(): Promise<void> {
  const id = useStore.getState().project?.id;
  if (!id) return;
  await takeOver(id);
  const p = await loadProject(id);
  if (p) { lastSaved = p; useStore.setState({ project: p, past: [], future: [], saveState: 'saved' }); }
}

/** Money everywhere follows the open project's currency, number format and symbol style (before screens re-render). */
export function startMoneyFormat(): () => void {
  let last: unknown;
  const apply = (p: Project | null) => {
    const key = p ? `${p.units?.currency}|${p.units?.locale}|${p.units?.symbolStyle}|${p.budget.currency}` : null;
    if (key === last) return;
    last = key;
    if (!p) { setMoneyFormat(null); return; }
    const u = unitsOf(p);
    setMoneyFormat({ currency: u.currency, locale: u.locale, display: u.symbolStyle === 'clear' ? 'symbol' : 'narrowSymbol' });
  };
  apply(useStore.getState().project);
  return useStore.subscribe((s) => apply(s.project));
}

import { useEffect, useRef } from 'react';

export type UndoAction = 'undo' | 'redo';
type Handler = { root: () => HTMLElement | null; run: (action: UndoAction) => void; fallback: () => boolean };
const handlers = new Set<Handler>();

export function undoShortcut(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>): UndoAction | undefined {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && !event.shiftKey) return 'redo';
}
export function isTextEntry(el: Element | null): boolean {
  return !!el?.closest('textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=color]):not([type=range]), [contenteditable="true"]');
}
function visible(el: HTMLElement | null): el is HTMLElement {
  return !!el && el.isConnected && !el.closest('[hidden], [aria-hidden="true"]') && el.getClientRects().length > 0;
}
export function registerUndo(handler: Handler) {
  handlers.add(handler);
  return () => { handlers.delete(handler); };
}
/** Full-page editors own undo even when a toolbar button has focus. Embedded editors own it only while focused. */
export function useUndoContext(root: () => HTMLElement | null, run: (action: UndoAction) => void, fallback = true) {
  const latest = useRef({ root, run, fallback });
  latest.current = { root, run, fallback };
  useEffect(() => registerUndo({ root: () => latest.current.root(), run: a => latest.current.run(a), fallback: () => latest.current.fallback }), []);
}
export function dispatchEditorUndo(action: UndoAction, target: Element | null = document.activeElement): boolean {
  const active = [...handlers].reverse().filter(h => visible(h.root()));
  // Never edit a document behind a modal. A storyboard editor is itself a dialog.
  const dialogs = [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].filter(visible);
  const dialog = dialogs[dialogs.length - 1];
  const eligible = dialog ? active.filter(h => dialog.contains(h.root())) : active;
  const focused = eligible.find(h => !!target && h.root()?.contains(target));
  const owner = focused ?? eligible.find(h => h.fallback());
  if (owner) { owner.run(action); return true; }
  return !!dialog; // consume in a dialog even if no undo handler exists
}

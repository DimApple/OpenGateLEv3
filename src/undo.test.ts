import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import { undo, redo } from 'prosemirror-history';
import { buildPlugins, setElementType } from './script/commands';
import { schema } from './script/schema';
import { dispatchEditorUndo, isTextEntry, registerUndo, undoShortcut } from './ui/undo';
import { setHistoryScope, undoIndex, redoIndex } from './store/project';
import type { Patch } from 'immer';

afterEach(() => { setHistoryScope(); document.body.replaceChildren(); });

describe('screenplay page-break history', () => {
  const create = () => EditorState.create({ doc: schema.node('doc', null, [schema.node('action', null, schema.text('Hello'))]), plugins: buildPlugins({ onKey: () => false }) });
  const types = (s: EditorState) => Array.from({ length: s.doc.childCount }, (_, i) => s.doc.child(i).type.name);
  it('undoes an inserted break separately from typing and redoes it', () => {
    let s = create();
    const dispatch = (tr: Parameters<EditorState['apply']>[0]) => { s = s.apply(tr); };
    dispatch(s.tr.insertText('!', 6));
    setElementType('pageBreak')(s, dispatch);
    expect(types(s)).toEqual(['action', 'pageBreak', 'action']);
    expect(undo(s, dispatch)).toBe(true);
    expect(types(s)).toEqual(['action']);
    expect(s.doc.textContent).toBe('Hello!');
    expect(redo(s, dispatch)).toBe(true);
    expect(types(s)).toContain('pageBreak');
  });
  it('preserves a break when undoing typing on the next page', () => {
    let s = create();
    const dispatch = (tr: Parameters<EditorState['apply']>[0]) => { s = s.apply(tr); };
    setElementType('pageBreak')(s, dispatch);
    expect(s.selection).toBeInstanceOf(TextSelection);
    dispatch(s.tr.insertText('Next page'));
    expect(undo(s, dispatch)).toBe(true);
    expect(s.doc.textContent).toBe('Hello');
    expect(types(s)).toContain('pageBreak');
    expect(undo(s, dispatch)).toBe(true);
    expect(types(s)).toEqual(['action']);
  });
  it('restores a deleted break', () => {
    let s = create();
    const dispatch = (tr: Parameters<EditorState['apply']>[0]) => { s = s.apply(tr); };
    setElementType('pageBreak')(s, dispatch);
    const at = s.doc.child(0).nodeSize;
    dispatch(s.tr.setSelection(NodeSelection.create(s.doc, at)));
    dispatch(s.tr.deleteSelection());
    expect(types(s)).not.toContain('pageBreak');
    expect(undo(s, dispatch)).toBe(true);
    expect(types(s)).toContain('pageBreak');
  });
});

describe('context undo routing', () => {
  it('supports Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y', () => {
    const key = (key: string, shiftKey = false) => ({ key, shiftKey, ctrlKey: true, metaKey: false, altKey: false });
    expect(undoShortcut(key('z'))).toBe('undo');
    expect(undoShortcut(key('Z', true))).toBe('redo');
    expect(undoShortcut(key('y'))).toBe('redo');
    expect(undoShortcut({ ...key('z'), altKey: true })).toBeUndefined();
  });
  it('routes to the visible editor, not a hidden persistent editor', () => {
    const a = document.createElement('div'), b = document.createElement('div');
    document.body.append(a,b); a.hidden = true;
    // jsdom does not perform layout; provide the visible rectangle explicitly.
    Object.defineProperty(b, 'getClientRects', { value: () => [{ width: 1, height: 1 }] });
    const first = vi.fn(), second = vi.fn();
    const offA = registerUndo({ root: () => a, run: first, fallback: () => true });
    const offB = registerUndo({ root: () => b, run: second, fallback: () => true });
    try { expect(dispatchEditorUndo('undo', b)).toBe(true); expect(second).toHaveBeenCalledWith('undo'); expect(first).not.toHaveBeenCalled(); }
    finally { offA(); offB(); }
  });
  it('keeps text inputs local but allows discrete controls to use project undo', () => {
    const input = document.createElement('input'), select = document.createElement('select');
    expect(isTextEntry(input)).toBe(true); expect(isTextEntry(select)).toBe(false);
  });
  const entry = (order: number, scope: string, field: string) => ({ order, scope, label: 'Edit', patches: [{ op: 'replace', path: [field], value: 'new' } as Patch], inverse: [{ op: 'replace', path: [field], value: 'old' } as Patch] });
  it('skips unrelated project edits without undoing them', () => {
    const shot = entry(1,'shot-planning','shots'), budget = entry(2,'budget-office','budget');
    setHistoryScope('storyboard');
    expect(undoIndex([shot,budget])).toBe(0);
    expect(redoIndex([shot],[budget])).toBe(0);
  });
  it('blocks crossing a newer edit to the same project field', () => {
    const shot = entry(1,'shot-planning','shots'), later = entry(2,'breakdown','shots');
    setHistoryScope('shots');
    expect(undoIndex([shot,later])).toBe(-1);
    expect(redoIndex([shot],[later])).toBe(-1);
  });
});

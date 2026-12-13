// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { buildPlugins, layoutKey } from './script/commands';
import { schema } from './script/schema';
import { session } from './script/session';
import { ScriptEditor } from './components/ScriptEditor';
import { newProject } from './model/defaults';
import { useStore } from './store/project';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function pressKey(view: EditorView, key: string, opts: KeyboardEventInit = {}) {
  const ev = new KeyboardEvent('keydown', { key, keyCode: key === 'Enter' ? 13 : key === 'Escape' ? 27 : 0, bubbles: true, cancelable: true, ...opts });
  let handled = false;
  view.someProp('handleKeyDown', (f) => {
    if (f(view, ev)) { handled = true; return true; }
    return false;
  });
  return handled;
}

function makeView(blocks: [string, string][], cursorBlock: number, offsetFromStart?: number, selEndOffset?: number) {
  const doc = schema.node('doc', null, blocks.map(([t, x]) => schema.node(t, t === 'sceneHeading' ? { sceneId: 'h' + x.length } : null, x ? schema.text(x) : [])));
  let state = EditorState.create({ doc, plugins: buildPlugins({ onKey: () => false }) });
  let pos = 0;
  for (let i = 0; i < cursorBlock; i++) pos += doc.child(i).nodeSize;
  const start = pos + 1 + (offsetFromStart ?? doc.child(cursorBlock).content.size);
  const end = selEndOffset !== undefined ? pos + 1 + selEndOffset : start;
  state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, start, end)));
  const host = document.createElement('div');
  const view = new EditorView(host, { state });
  return view;
}

const blockSummary = (view: EditorView) =>
  Array.from({ length: view.state.doc.childCount }, (_, i) => [view.state.doc.child(i).type.name, view.state.doc.child(i).textContent]);

let root: Root | undefined;
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  session.reset();
  useStore.setState({ project: null });
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('screenplay Enter element switching', () => {
  it('switches character -> dialogue and dialogue -> character on Enter and Shift-Enter', () => {
    const v1 = makeView([['character', 'ALICE (V.O.)']], 0);
    expect(pressKey(v1, 'Enter', { shiftKey: true })).toBe(true);
    expect(blockSummary(v1)).toEqual([['character', 'ALICE (V.O.)'], ['dialogue', '']]);
    v1.destroy();

    const v2 = makeView([['character', 'ALICE'], ['dialogue', 'Wait!']], 1);
    expect(pressKey(v2, 'Enter', { shiftKey: true })).toBe(true);
    expect(blockSummary(v2)).toEqual([['character', 'ALICE'], ['dialogue', 'Wait!'], ['character', '']]);
    v2.destroy();
  });

  it('switches when cursor is before invisible trailing spaces and strips them from the new block', () => {
    const v1 = makeView([['dialogue', 'Hello.  ']], 0, 6);
    expect(pressKey(v1, 'Enter')).toBe(true);
    expect(blockSummary(v1)).toEqual([['dialogue', 'Hello.'], ['character', '']]);
    v1.destroy();

    const v2 = makeView([['character', 'ALICE ']], 0, 5);
    expect(pressKey(v2, 'Enter')).toBe(true);
    expect(blockSummary(v2)).toEqual([['character', 'ALICE'], ['dialogue', '']]);
    v2.destroy();
  });

  it('turns whitespace-only dialogue or character lines into clean action blocks on Enter', () => {
    const v1 = makeView([['dialogue', '   ']], 0);
    expect(pressKey(v1, 'Enter')).toBe(true);
    expect(blockSummary(v1)).toEqual([['action', '']]);
    v1.destroy();

    const v2 = makeView([['character', ' ']], 0);
    expect(pressKey(v2, 'Enter')).toBe(true);
    expect(blockSummary(v2)).toEqual([['action', '']]);
    v2.destroy();
  });

  it('switches when an intra-block selection extends to the end of dialogue or character', () => {
    const v = makeView([['dialogue', 'Hello world']], 0, 6, 11);
    expect(pressKey(v, 'Enter')).toBe(true);
    expect(blockSummary(v)).toEqual([['dialogue', 'Hello '], ['character', '']]);
    v.destroy();
  });

  it('keeps dialogue type when splitting mid-line before non-whitespace text', () => {
    const v = makeView([['dialogue', 'Hello world']], 0, 6);
    expect(pressKey(v, 'Enter')).toBe(true);
    expect(blockSummary(v)).toEqual([['dialogue', 'Hello '], ['dialogue', 'world']]);
    v.destroy();
  });

  it('does not let stale or layout-resurrected autocomplete block Enter from character to dialogue', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
    vi.spyOn(EditorView.prototype, 'coordsAtPos').mockImplementation((pos) => ({ left: 0, right: 1, top: pos * 2, bottom: pos * 2 + 10 }));
    vi.spyOn(EditorView.prototype, 'hasFocus').mockReturnValue(true);

    const p = newProject('Enter autocomplete');
    p.scriptDoc = schema.node('doc', null, [
      schema.node('sceneHeading', { sceneId: 'sc1', number: null }, [schema.text('INT. ROOM - DAY')]),
      schema.node('character', null, [schema.text('ALICE')]),
      schema.node('dialogue', null, [schema.text('First line.')]),
      schema.node('character', null, [schema.text('AL')]),
    ]).toJSON();
    useStore.setState({ project: p });

    const host = document.body.appendChild(document.createElement('div'));
    await act(async () => {
      root = createRoot(host);
      root.render(<div className="editor-scroll"><ScriptEditor /></div>);
    });

    const view = session.view!;
    const endPos = view.state.doc.content.size - 1;
    // Move cursor to end of "AL" to trigger character autocomplete
    await act(async () => {
      session.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, endPos)));
    });
    expect(host.querySelector('.autocomplete')).not.toBeNull();

    // Press Enter twice synchronously (accept "ALICE", then immediately switch to dialogue)
    await act(async () => {
      pressKey(view, 'Enter');
      pressKey(view, 'Enter');
    });
    expect(blockSummary(view)).toEqual([
      ['sceneHeading', 'INT. ROOM - DAY'],
      ['character', 'ALICE'],
      ['dialogue', 'First line.'],
      ['character', 'ALICE'],
      ['dialogue', ''],
    ]);

    // Now test Escape followed by a metadata-only layout transaction: popup must NOT reopen and hijack Enter
    await act(async () => {
      // Type a new character prefix "AL" on a fresh character block
      const s = view.state;
      const lastPos = s.doc.content.size;
      const tr = s.tr.insert(lastPos, schema.node('character', null, [schema.text('AL')]));
      session.dispatch(tr.setSelection(TextSelection.create(tr.doc, tr.doc.content.size - 1)));
    });
    expect(host.querySelector('.autocomplete')).not.toBeNull();

    await act(async () => {
      pressKey(view, 'Escape');
      // Simulate the 400ms applyLayout metadata-only dispatch
      session.dispatch(view.state.tr.setMeta(layoutKey, { pageStarts: new Map(), numbers: new Map() }).setMeta('addToHistory', false));
    });
    expect(host.querySelector('.autocomplete')).toBeNull();

    await act(async () => {
      pressKey(view, 'Enter');
    });
    const lastTwo = blockSummary(view).slice(-2);
    expect(lastTwo).toEqual([['character', 'AL'], ['dialogue', '']]);
  });
});

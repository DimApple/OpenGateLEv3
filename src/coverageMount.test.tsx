import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EditorView } from 'prosemirror-view';
import { ScriptEditor } from './components/ScriptEditor';
import { newProject } from './model/defaults';
import { schema } from './script/schema';
import { session } from './script/session';
import { useStore } from './store/project';
import { blankShot } from './tabs/ShotsTab';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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

describe('coverage on editor mount', () => {
  it('draws existing lines on initial mount and after remount without a document edit', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    // jsdom does not perform layout; supply deterministic editor coordinates.
    vi.spyOn(EditorView.prototype, 'coordsAtPos').mockImplementation((pos) => ({ left: 0, right: 1, top: pos * 2, bottom: pos * 2 + 10 }));
    const p = newProject('Coverage mount');
    const shot = { ...blankShot('scene', 0, '1A'), id: 'shot-a' };
    p.shots = [shot];
    p.scriptDoc = schema.node('doc', null, [
      schema.node('sceneHeading', { sceneId: 'scene', number: null }, [schema.text('INT. ROOM - DAY')]),
      schema.node('action', null, [schema.text('Existing coverage', [schema.marks.shotRef.create({ shotId: shot.id })])]),
    ]).toJSON();
    useStore.setState({ project: p });
    const host = document.body.appendChild(document.createElement('div'));
    const render = () => <div className="editor-scroll"><ScriptEditor className="lined-script" onClickCoverage={() => {}} /></div>;
    await act(async () => { root = createRoot(host); root.render(render()); });
    await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())); });
    expect(host.querySelector('[aria-label="Coverage for shot 1A"]')).not.toBeNull();
    await act(async () => { root!.render(null); });
    await act(async () => { root!.render(render()); });
    await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())); });
    expect(host.querySelector('[aria-label="Coverage for shot 1A"]')).not.toBeNull();
  });
});

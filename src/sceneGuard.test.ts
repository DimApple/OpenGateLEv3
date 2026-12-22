import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildSampleProduction } from './model/sampleProduction';
import { derive } from './script/derive';
import { removedScenesMessage, scenesRemovedWithRefs, startSceneGuard } from './store/sceneGuard';
import { useStore } from './store/project';
import type { Project } from './model/types';

// Scenes are removed by editing the script. The guard must notice when that leaves shots, plans,
// notes… pointing at nothing, and only then.

type Node = { type: string; attrs?: Record<string, unknown>; content?: unknown[] };
const sample = () => structuredClone(buildSampleProduction()) as Project;
const nodes = (p: Project) => (p.scriptDoc as { content: Node[] }).content;
const idOf = (p: Project, n: string) => derive(p.scriptDoc, p.sceneNumbersLocked).scenes.find((s) => s.number === n)!.id;
const edit = (p: Project, fn: (content: Node[]) => Node[]): Project => {
  const next = structuredClone(p);
  (next.scriptDoc as { content: Node[] }).content = fn(nodes(next));
  return next;
};
const headingOf = (id: string) => (n: Node) => n.type === 'sceneHeading' && n.attrs?.sceneId === id;

describe('noticing scenes removed from the script', () => {
  it('deleting a heading that shots and a plan point at is reported, with what is affected', () => {
    const p = sample();
    const id = idOf(p, '17');
    const r = scenesRemovedWithRefs(p, edit(p, (c) => c.filter((n) => !headingOf(id)(n))));
    expect(r).not.toBeNull();
    expect(r!.numbers).toEqual(['17']);
    expect(r!.refs.plans).toBe(1);
    expect(r!.refs.shots).toBeGreaterThan(0);
    expect(removedScenesMessage(r!)).toMatch(/^Scene 17 was removed from the script\. \d+ shots?, 1 Shot Designer plan and \d+ other items still point to it: kept, but no longer in a scene\. Undo brings it back\.$/);
  });

  it('turning the heading into another kind of line counts as removing the scene', () => {
    const p = sample();
    const id = idOf(p, '17');
    const r = scenesRemovedWithRefs(p, edit(p, (c) => c.map((n) => headingOf(id)(n) ? { ...n, type: 'action', attrs: {} } : n)));
    expect(r?.ids).toEqual([id]);
  });

  it('moving a scene (cut and paste keeps its id) is not reported', () => {
    const p = sample();
    const id = idOf(p, '17');
    const next = edit(p, (c) => { const i = c.findIndex(headingOf(id)); return [c[i], ...c.slice(0, i), ...c.slice(i + 1)]; });
    expect(derive(next.scriptDoc).scenes[0].id).toBe(id);
    expect(scenesRemovedWithRefs(p, next)).toBeNull();
  });

  it('removing a scene nothing points at is not reported', () => {
    const p = sample();
    const id = idOf(p, '17');
    // Detach everything from scene 17 first.
    const bare = structuredClone(p);
    bare.shots = bare.shots.filter((s) => s.sceneId !== id);
    bare.plans = (bare.plans ?? []).filter((x) => x.sceneId !== id);
    bare.elements.forEach((e) => { e.sceneIds = e.sceneIds.filter((x) => x !== id); });
    bare.schedule.days.forEach((d) => { d.items = d.items.filter((i) => i.kind !== 'scene' || i.sceneId !== id); });
    delete bare.sceneMeta[id];
    (bare.gear ?? []).forEach((g) => { g.sceneIds = g.sceneIds.filter((x) => x !== id); });
    for (const l of bare.budget.licenses) l.sceneIds = l.sceneIds.filter((x) => x !== id);
    for (const c of bare.budget.clearances ?? []) c.sceneIds = c.sceneIds.filter((x) => x !== id);
    for (const ch of bare.characters) for (const ph of ch.continuity ?? []) ph.sceneIds = ph.sceneIds.filter((x) => x !== id);
    bare.takes = (bare.takes ?? []).filter((t) => t.sceneId !== id);
    delete bare.sceneContinuity?.[id];
    expect(scenesRemovedWithRefs(bare, edit(bare, (c) => c.filter((n) => !headingOf(id)(n))))).toBeNull();
  });

  it('opening a different project is not a removal', () => {
    const p = sample();
    expect(scenesRemovedWithRefs(p, { ...edit(p, () => []), id: 'other' })).toBeNull();
  });
});

describe('the warning in the app', () => {
  let stop: (() => void) | undefined;
  beforeAll(async () => { await import('./components/common'); await import('./script/session'); }); // load the toast code up front
  afterEach(() => { stop?.(); useStore.setState({ project: null }); document.body.innerHTML = ''; });

  it('shows a message with Undo when a script edit removes such a scene', async () => {
    const p = sample();
    useStore.setState({ project: p });
    stop = startSceneGuard();
    const id = idOf(p, '17');
    useStore.getState().update((d) => { (d.scriptDoc as { content: Node[] }).content = nodes(d as Project).filter((n) => !headingOf(id)(n)); }, null);
    await vi.waitFor(() => expect(document.getElementById('toast')).not.toBeNull(), { timeout: 3000 });
    const t = document.getElementById('toast');
    expect(t?.textContent).toMatch(/^Scene 17 was removed from the script/);
    expect(t?.querySelector('button')?.textContent).toBe('Undo');
  });

  it('stays quiet for ordinary edits', async () => {
    const p = sample();
    useStore.setState({ project: p });
    stop = startSceneGuard();
    useStore.getState().update((d) => { nodes(d as Project).push({ type: 'action', content: [{ type: 'text', text: 'She waits.' }] } as Node); }, null);
    await new Promise((r) => setTimeout(r, 300));
    expect(document.getElementById('toast')).toBeNull();
  });
});

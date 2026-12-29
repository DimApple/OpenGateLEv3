import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SECTIONS } from './App';
import { newProject } from './model/defaults';
import { nextShotNumber, shotTitle, FilmShots } from './tabs/FilmShots';
import { blankShot } from './tabs/ShotsTab';
import { FILM_GROUPS, FilmNav, filmGroups, groupTarget } from './ui/FilmNav';
import { useStore } from './store/project';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ''; });
async function render(node: React.ReactNode) {
  const host = document.body.appendChild(document.createElement('div'));
  await act(async () => { root = createRoot(host); root.render(node); });
  return host;
}

describe('new look navigation', () => {
  it('reaches every screen except Settings, each exactly once', () => {
    const all = SECTIONS.flatMap((s) => s.tabs.map((t) => t.id)).filter((id) => id !== 'setup').sort();
    expect(FILM_GROUPS.flatMap((g) => g.tabs.map((t) => t.id)).sort()).toEqual(all);
  });
  it('hides what a share link hides, and a group with nothing left', () => {
    const groups = filmGroups((t) => ['stripboard', 'callsheets', 'sides', 'scripty', 'budget'].includes(t));
    expect(groups.map((g) => g.label)).toEqual(['Script', 'Shots', 'Office', 'Deliver']);
    expect(groups.find((g) => g.label === 'Office')!.tabs.map((t) => t.id)).not.toContain('budget');
  });
  it('goes back to the screen you last used in a group', async () => {
    expect(groupTarget(FILM_GROUPS[2], ['callsheets', 'sides', 'screenplay'])).toBe('sides');
    const onPick = vi.fn();
    const host = await render(<FilmNav tab="screenplay" hidden={() => false} recent={['designer', 'screenplay']} onPick={onPick} />);
    const btn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Shots')!;
    await act(async () => btn.click());
    expect(onPick).toHaveBeenCalledWith('designer');
  });
});

describe('picture-first shots', () => {
  it('numbers a new shot without repeating one that exists', () => {
    const p = newProject('Film');
    p.shots = ['3A', '3C'].map((n, i) => blankShot('s3', i, n));
    expect(nextShotNumber(p, 's3', '3')).toBe('3B');
    p.shots = Array.from({ length: 26 }, (_, i) => blankShot('s3', i, `3${String.fromCharCode(65 + i)}`));
    expect(nextShotNumber(p, 's3', '3')).toBe('3AA');
  });
  it('titles a shot by what it is of, then its action', () => {
    expect(shotTitle({ ...blankShot(null, 0, '1'), subject: 'The fall', action: 'x' })).toBe('The fall');
    expect(shotTitle(blankShot(null, 0, '1'))).toBe('Untitled shot');
  });
  it('adds a shot with a frame, and undo takes both back', async () => {
    useStore.setState({ project: newProject('Film') });
    const host = await render(<FilmShots />);
    await act(async () => { [...host.querySelectorAll('button')].find((b) => b.textContent === 'Add the first shot')!.click(); });
    let p = useStore.getState().project!;
    expect([p.shots.length, p.storyboard.length]).toEqual([1, 1]);
    expect(host.textContent).toContain('Add a picture');
    await act(async () => { useStore.getState().undo(); });
    p = useStore.getState().project!;
    expect([p.shots.length, p.storyboard.length]).toEqual([0, 0]);
  });
});

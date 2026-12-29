import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SECTIONS } from './App';
import { newProject } from './model/defaults';
import { nextShotNumber, shotTitle, FilmShots } from './tabs/FilmShots';
import { ShotsTab, blankShot } from './tabs/ShotsTab';
import { HomeScreen } from './tabs/HomeScreen';
import { setPrefs, usePrefs } from './prefs';
import { applyTheme, useTheme } from './theme';
import { ProjectMenu } from './components/ProjectMenu';
import { FILM_GROUPS, FilmNav, filmGroups, groupTarget } from './ui/FilmNav';
import { useStore } from './store/project';

vi.mock('./store/db', async (orig) => ({ ...(await orig<object>()), listProjects: async () => [] }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
  setPrefs({ filmLook: false });
  try { localStorage.removeItem('opengate.prefs'); } catch { /* ignore */ }
});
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

describe('shot list table alignment', () => {
  it('shares identical colgroup classes and toggles shots-no-desc based on name/quote', async () => {
    const p = newProject('Film');
    p.shots = [{ ...blankShot(null, 0, '1A'), subject: 'Truck over the rise' }];
    useStore.setState({ project: p });
    const host = await render(<ShotsTab split />);
    const expected = ['c-sel', 'c-num', 'c-desc', 'c-type', 'c-angle', 'c-lens', 'c-move', 'c-subject', 'c-dur', 'c-prio', 'c-act'];
    const head = host.querySelector('table.shots-head')!;
    const body = host.querySelector('.shot-group table.shots')!;
    expect([...head.querySelectorAll('col')].map((c) => c.className)).toEqual(expected);
    expect([...body.querySelectorAll('col')].map((c) => c.className)).toEqual(expected);
    expect(head.classList.contains('shots-no-desc')).toBe(true);
    expect(body.classList.contains('shots-no-desc')).toBe(true);

    const pWithDesc = newProject('Film');
    pWithDesc.shots = [{ ...blankShot(null, 0, '1A'), name: 'Opening shot', subject: 'Truck over the rise' }];
    await act(async () => { useStore.setState({ project: pWithDesc }); });
    expect(host.querySelector('table.shots-head')!.classList.contains('shots-no-desc')).toBe(false);
    expect(host.querySelector('.shot-group table.shots')!.classList.contains('shots-no-desc')).toBe(false);

    const pWithQuote = newProject('Film');
    pWithQuote.shots = [{ ...blankShot(null, 0, '1A'), quote: 'A truck appears', subject: 'Truck over the rise' }];
    await act(async () => { useStore.setState({ project: pWithQuote }); });
    expect(host.querySelector('table.shots-head')!.classList.contains('shots-no-desc')).toBe(false);
    expect(host.querySelector('.shot-group table.shots')!.classList.contains('shots-no-desc')).toBe(false);
  });
});

describe('homepage new look toggle', () => {
  it('starts off and toggles film-look class and root data-film-look attribute', async () => {
    setPrefs({ filmLook: false });
    const host = await render(<HomeScreen />);
    const home = host.querySelector('.ui2-home')!;
    const toggle = host.querySelector<HTMLButtonElement>('.film-look-toggle')!;
    expect(home.classList.contains('film-look')).toBe(false);
    expect(document.documentElement.dataset.filmLook).toBe('false');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');

    await act(async () => { toggle.click(); });
    expect(home.classList.contains('film-look')).toBe(true);
    expect(document.documentElement.dataset.filmLook).toBe('true');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');

    await act(async () => { toggle.click(); });
    expect(home.classList.contains('film-look')).toBe(false);
    expect(document.documentElement.dataset.filmLook).toBe('false');
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
  });
});

describe('both new look switches', () => {
  const click = (b: HTMLButtonElement) => act(async () => { b.click(); });
  const fromHome = async () => click((await render(<HomeScreen />)).querySelector<HTMLButtonElement>('.film-look-toggle')!);
  const fromViewMenu = async () => {
    useStore.setState({ project: newProject('Film') });
    const host = await render(<ProjectMenu />);
    await click([...host.querySelectorAll<HTMLButtonElement>('.menu-btn')].find((b) => b.textContent === 'View')!);
    await click([...host.querySelectorAll<HTMLButtonElement>('[role=menuitemcheckbox]')].find((b) => b.textContent!.startsWith('New look'))!);
  };
  const state = () => {
    applyTheme();
    const { theme, filmLook } = document.documentElement.dataset;
    return { mode: useTheme.getState().mode, on: usePrefs.getState().filmLook, theme, filmLook };
  };
  afterEach(() => { useTheme.setState({ mode: 'dark' }); applyTheme(); });

  const both = [['Home', fromHome], ['View menu', fromViewMenu]] as const;
  it.each(both.flatMap(([name, flip]) => (['light', 'dark'] as const).map((mode) => [name, mode, flip] as const)))('%s: on and off again, %s mode stays as it was', async (_name, mode, flip) => {
    useTheme.setState({ mode });
    await flip();
    expect(state()).toEqual({ mode, on: true, theme: mode, filmLook: 'true' });
    act(() => root?.unmount());
    document.body.innerHTML = '';
    await flip();
    expect(state()).toEqual({ mode, on: false, theme: mode, filmLook: 'false' });
  });
});

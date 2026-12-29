import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SECTIONS } from './App';
import { newProject } from './model/defaults';
import { nextShotNumber, shotTitle, FilmShots } from './tabs/FilmShots';
import { ShotsTab, blankShot } from './tabs/ShotsTab';
import { HomeScreen } from './tabs/HomeScreen';
import { setPrefs } from './prefs';
import { AppearanceSettings } from './components/AppearanceSettings';
import { FILM_GROUPS, FilmNav, filmGroups, groupTarget } from './ui/FilmNav';
import { useStore } from './store/project';

vi.mock('./store/media', async (orig) => ({ ...(await orig<object>()), useMediaUrl: () => null })); // no picture files here
vi.mock('./store/db', async (orig) => ({ ...(await orig<object>()), listProjects: async () => [] }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
  setPrefs({ oldLook: false });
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

describe('deleting a picture', () => {
  it('takes the image, drawing and poses, keeps the shot and its notes, and can be undone', async () => {
    const p = newProject('Film');
    p.shots = [blankShot(null, 0, '1A')];
    const frame = { id: 'f', shotId: p.shots[0].id, order: 0, rev: 0, caption: 'note', imageId: 'i', drawingId: 'd', ghosts: [{ id: 'g', drawingId: 'gd' }], refImageId: 'plan' };
    p.storyboard = [frame];
    useStore.setState({ project: p });
    const host = await render(<FilmShots />);
    const btn = () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Delete picture');
    await act(async () => { btn()!.click(); });
    let now = useStore.getState().project!;
    expect(now.storyboard).toEqual([{ id: 'f', shotId: frame.shotId, order: 0, rev: 1, caption: 'note', refImageId: 'plan' }]);
    expect(now.shots).toHaveLength(1);
    expect(host.textContent).toContain('Add a picture');
    expect(btn()).toBeUndefined();
    await act(async () => { [...document.querySelectorAll<HTMLButtonElement>('#toast button')].find((b) => b.textContent === 'Undo')!.click(); });
    now = useStore.getState().project!;
    expect(now.storyboard).toEqual([frame]);
  });
});

describe('new look by default', () => {
  const page = () => document.documentElement.dataset.filmLook;
  const screen = (width: number, height: number) => vi.stubGlobal('matchMedia', (q: string) => ({
    matches: [...q.matchAll(/\((min|max)-(width|height): (\d+)px\)/g)].every(([, m, side, n]) => { const v = side === 'width' ? width : height; return m === 'min' ? v >= +n : v <= +n; }) && !/pointer|prefers/.test(q),
    addEventListener() {}, removeEventListener() {},
  }));
  afterEach(() => { vi.unstubAllGlobals(); });

  it('is on, and Settings → Appearance goes back to the old look and returns', async () => {
    const host = await render(<><HomeScreen /><AppearanceSettings /></>);
    const home = host.querySelector('.ui2-home')!;
    const pick = (name: string) => act(async () => { [...host.querySelectorAll<HTMLButtonElement>('[aria-label=Look] button')].find((b) => b.textContent === name)!.click(); });
    const now = () => [home.classList.contains('film-look'), page(), host.textContent!.includes('Midnight blue')];
    expect(now()).toEqual([true, 'true', false]);
    await pick('Old look');
    expect(now()).toEqual([false, 'false', true]);
    expect(JSON.parse(localStorage.getItem('opengate.prefs')!).oldLook).toBe(true);
    await pick('New look');
    expect(now()).toEqual([true, 'true', false]);
  });
  it('reaches people whose saved settings say the preview was off, and keeps their other settings', async () => {
    localStorage.setItem('opengate.prefs', JSON.stringify({ clock: '24', filmLook: false }));
    vi.resetModules();
    const fresh = (await import('./prefs')).usePrefs.getState();
    expect(fresh).toMatchObject({ clock: '24', oldLook: false });
    expect(fresh).not.toHaveProperty('filmLook');
    localStorage.setItem('opengate.prefs', JSON.stringify({ oldLook: true }));
    vi.resetModules();
    expect((await import('./prefs')).usePrefs.getState().oldLook).toBe(true);
  });
  it('leaves phones on their own layout, with no choice of look', async () => {
    screen(390, 844);
    const host = await render(<><HomeScreen /><AppearanceSettings /></>);
    expect(host.querySelector('.film-look')).toBeNull();
    expect(page()).toBe('false');
    expect(host.querySelector('[aria-label=Look]')).toBeNull();
  });
});

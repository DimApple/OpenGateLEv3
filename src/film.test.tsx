import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { App, SECTIONS } from './App';
import { newProject } from './model/defaults';
import { nextShotNumber, shotTitle, FilmShots } from './tabs/FilmShots';
import { ShotsTab, blankShot } from './tabs/ShotsTab';
import { HomeScreen } from './tabs/HomeScreen';
import { setPrefs } from './prefs';
import { AppearanceSettings } from './components/AppearanceSettings';
import { FILM_GROUPS, FilmNav, filmGroups, groupTarget } from './ui/FilmNav';
import { useStore } from './store/project';
import { lensText } from './components/NumberInput';
import { LENSES } from './model/defaults';
import { useSplit } from './ui/useSplit';
import { Finder, finderScreens, findScreens } from './ui/Finder';
import { FilmDay, plainDuration, plainSet, plainSetting } from './tabs/FilmDay';
import { buildSampleProduction } from './model/sampleProduction';
import { derive } from './script/derive';
import { cascade, dayNumbers, dayTotals, moveScenes } from './schedule/engine';
import { formatClock12 } from './model/dates';
import { BudgetTab, budgetSummarySentence } from './tabs/budget/BudgetTab';
import { money } from './budget/calc';
import { ProjectMenu } from './components/ProjectMenu';

const mockedProjects = vi.hoisted(() => ({ items: [] as { id: string; title: string; updatedAt: string }[] }));
vi.mock('./store/media', async (orig) => ({ ...(await orig<object>()), useMediaUrl: () => null })); // no picture files here
vi.mock('./store/db', async (orig) => ({ ...(await orig<object>()), listProjects: async () => mockedProjects.items }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
  setPrefs({ oldLook: false });
  mockedProjects.items = [];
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

describe('go to a screen (Ctrl/Cmd+K)', () => {
  const none = () => false;
  const top = (q: string) => findScreens(finderScreens(SECTIONS, none), q)[0]?.id;
  it('lists every screen, and only those a share link allows', () => {
    expect(finderScreens(SECTIONS, none).map((s) => s.id).sort()).toEqual(SECTIONS.flatMap((s) => s.tabs.map((t) => t.id)).sort());
    const ids = finderScreens(SECTIONS, (t) => t === 'budget' || t === 'setup').map((s) => s.id);
    expect(ids).not.toContain('budget');
    expect(ids).not.toContain('setup');
  });
  it('finds screens by new name, old name and what they do', () => {
    expect([top('bud'), top('sched'), top('Stripboard'), top('take logger'), top('cast & crew'), top('receipts'), top('zzz')])
      .toEqual(['budget', 'stripboard', 'stripboard', 'scripty', 'paperwork', 'expenses', undefined]);
  });
  it('opens, moves with the arrows, goes with Enter, and closes with Escape back to where you were', async () => {
    const onPick = vi.fn();
    const host = await render(<><input id="page" /><Finder sections={SECTIONS} tab="screenplay" hidden={none} onPick={onPick} /></>);
    const page = host.querySelector<HTMLInputElement>('#page')!;
    page.focus();
    const press = (key: string, ctrlKey = false) => act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey, bubbles: true, cancelable: true })); });
    const isOpen = () => !!host.querySelector('.finder');
    await press('k', true); expect(isOpen()).toBe(true);
    await press('k', true); expect(isOpen()).toBe(false);
    await press('k', true); await press('Escape');
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(page);
    await press('k', true); await press('ArrowDown'); await press('Enter');
    expect(onPick).toHaveBeenCalledWith('breakdown');
    expect(isOpen()).toBe(false);
    const other = document.body.appendChild(document.createElement('div'));
    other.className = 'modal-backdrop';
    await press('k', true); expect(isOpen()).toBe(false);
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

describe('script beside the shot list', () => {
  it('starts half and half, resizes, stays put, and double-click evens it out', async () => {
    const Panes = () => { const { size, handle } = useSplit('test.split', false, 'Resize'); return <div data-size={size}><div {...handle} /></div>; };
    localStorage.removeItem('test.split');
    let host = await render(<Panes />);
    const size = () => host.querySelector<HTMLElement>('[data-size]')!.dataset.size;
    const bar = () => host.querySelector<HTMLElement>('[role=separator]')!;
    expect(size()).toBe('50');
    bar().parentElement!.getBoundingClientRect = () => ({ left: 0, right: 1000, width: 1000, top: 0, bottom: 500, height: 500 }) as DOMRect;
    const point = (type: string, clientX: number) => act(async () => { bar().dispatchEvent(new MouseEvent(type, { clientX, bubbles: true, cancelable: true })); });
    await point('pointermove', 600); expect(size()).toBe('50');
    await point('pointerdown', 500); await point('pointermove', 600); expect(size()).toBe('40');
    await point('pointermove', 990); expect(size()).toBe('25');
    await point('pointermove', 400); await point('pointerup', 400); expect(size()).toBe('60');
    act(() => root!.unmount());
    host = await render(<Panes />); expect(size()).toBe('60');
    await act(async () => { bar().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); }); expect(size()).toBe('55');
    await act(async () => { bar().dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }); expect(size()).toBe('50');
  });
});

describe('lens box', () => {
  it('tidies what you type', () => {
    expect(['35', '32 MM', '27.5', '24-70', 'zoom', '50mm macro', ' ', '75mm'].map((t) => lensText(t, LENSES)))
      .toEqual(['35mm', '32mm', '27.5mm', '24-70mm', 'Zoom', '50mm macro', '', '75mm']);
  });
  it('takes a typed focal length in Shots > Picture', async () => {
    const p = newProject('Film');
    p.shots = [blankShot(null, 0, '1A')];
    useStore.setState({ project: p });
    const host = await render(<FilmShots />);
    const box = host.querySelector<HTMLInputElement>('.film-facts input[aria-label=Lens]')!;
    await act(async () => { box.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box, '32'); box.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { box.blur(); });
    expect([useStore.getState().project!.shots[0].lens, box.value]).toEqual(['32mm', '32mm']);
  });
  it('takes a typed focal length in the shot list, and still offers the common ones', async () => {
    const p = newProject('Film');
    p.shots = [{ ...blankShot(null, 0, '1'), lens: '50mm' }];
    useStore.setState({ project: p });
    const host = await render(<ShotsTab split />);
    const box = () => host.querySelector<HTMLInputElement>('input[aria-label=Lens]')!;
    const lens = () => useStore.getState().project!.shots[0].lens;
    const type = (v: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(box(), v); box().dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { box().focus(); });
    await type('3'); await type('32');
    expect(box().value).toBe('32'); // not rewritten under your fingers
    expect(lens()).toBe('32mm');
    await act(async () => { box().blur(); });
    expect(box().value).toBe('32mm');
    const list = host.querySelector<HTMLSelectElement>('select[aria-label="Common lenses"]')!;
    await act(async () => { list.value = '85mm'; list.dispatchEvent(new Event('change', { bubbles: true })); });
    expect([lens(), box().value]).toEqual(['85mm', '85mm']);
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

describe('shoot: one day at a time', () => {
  it('formats set names, settings, and durations in plain words', () => {
    expect(plainSet('DRIVE-IN THEATER')).toBe('Drive-in theater');
    expect(plainSet('Projection booth, 1962')).toBe('Projection booth, 1962');
    expect(plainSetting('EXT', 'DUSK')).toBe('Outside, dusk');
    expect(plainSetting('INT', 'NIGHT')).toBe('Inside, night');
    expect(plainSetting('INT/EXT', 'CUSTOM', 'MAGIC HOUR')).toBe('Inside / outside, magic hour');
    expect([plainDuration(0), plainDuration(45), plainDuration(60), plainDuration(105)]).toEqual(['0m', '45m', '1h', '1h 45m']);
  });

  it('matches cascade() start times and dayTotals() wrap times on all four sample days, including past midnight', async () => {
    const p = buildSampleProduction();
    const d = derive(p.scriptDoc, p.sceneNumbersLocked);
    const nums = dayNumbers(p.schedule);
    const shootDays = p.schedule.days.filter((day) => nums.has(day.id));
    expect(shootDays).toHaveLength(4);

    useStore.setState({ project: p });
    const host = await render(<FilmDay />);

    for (let i = 0; i < shootDays.length; i++) {
      const day = shootDays[i];
      const dayBtn = [...host.querySelectorAll<HTMLButtonElement>('.film-day-tabs button')].find((b) => b.textContent === `Day ${nums.get(day.id)}`)!;
      await act(async () => { dayBtn.click(); });
      const timed = cascade(p, d, day);
      const totals = dayTotals(p, d, day);
      const rows = [...host.querySelectorAll('.film-strip-row')];
      expect(rows).toHaveLength(timed.length);
      rows.forEach((row, idx) => {
        expect(row.querySelector('.film-strip-time')!.textContent).toBe(formatClock12(timed[idx].start));
      });
      if (totals.wrap !== null) {
        expect(host.querySelector('.film-day-summary')!.textContent).toContain(`wrap ${formatClock12(totals.wrap)}`);
      }
      if (i === 0) {
        // Day 1 includes banners in the same list.
        expect(host.querySelectorAll('.film-banner-row').length).toBeGreaterThan(0);
      }
      if (i === 1) {
        // Day 2 runs past midnight.
        const times = rows.map((r) => r.querySelector('.film-strip-time')!.textContent);
        expect(times).toContain('12:45 AM');
        expect(times).toContain('1:30 AM');
      }
    }
  });

  it('opens the full stripboard and returns to one day', async () => {
    useStore.setState({ project: buildSampleProduction() });
    const host = await render(<FilmDay />);
    const full = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Full board')!;
    await act(async () => { full.click(); });
    expect(host.querySelector('.schedule-tab')).not.toBeNull();
    expect(host.textContent).toContain('Boneyard');
    const back = [...host.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === '← Back to one day')!;
    await act(async () => { back.click(); });
    expect(host.querySelector('.film-day')).not.toBeNull();
  });

  it('updates rendered order when moving a strip with moveScenes', async () => {
    const p = buildSampleProduction();
    useStore.setState({ project: p });
    const host = await render(<FilmDay />);
    const day1 = p.schedule.days.find((x) => dayNumbers(p.schedule).get(x.id) === 1)!;
    const firstSceneIdx = day1.items.findIndex((it) => it.kind === 'scene');
    const secondSceneIdx = day1.items.findIndex((it, k) => k > firstSceneIdx && it.kind === 'scene');
    const firstId = (day1.items[firstSceneIdx] as { kind: 'scene'; sceneId: string }).sceneId;
    const secondId = (day1.items[secondSceneIdx] as { kind: 'scene'; sceneId: string }).sceneId;
    const d = derive(p.scriptDoc, p.sceneNumbersLocked);
    const firstNum = d.sceneById.get(firstId)!.number;
    const secondNum = d.sceneById.get(secondId)!.number;

    const sceneNums = () => [...host.querySelectorAll('.film-strip-num')].map((el) => el.textContent);
    expect(sceneNums().slice(0, 2)).toEqual([firstNum, secondNum]);

    await act(async () => {
      useStore.getState().update((dr) => { moveScenes(dr.schedule, [secondId], day1.id, firstSceneIdx); }, 'Reorder');
    });
    expect(sceneNums().slice(0, 2)).toEqual([secondNum, firstNum]);
  });
});

describe('budget: plain words', () => {
  it('writes the summary sentence for under, over, exact, and no limit set', () => {
    const fmt = (n: number) => money(n, 'USD');
    expect(budgetSummarySentence(20313, 242, 22000, fmt))
      .toBe('You planned $20,313 and have spent $242. The plan is $1,687 under your $22,000 limit.');
    expect(budgetSummarySentence(23000, 500, 22000, fmt))
      .toBe('You planned $23,000 and have spent $500. The plan is $1,000 over your $22,000 limit.');
    expect(budgetSummarySentence(22000, 500, 22000, fmt))
      .toBe('You planned $22,000 and have spent $500. The plan matches your $22,000 limit.');
    expect(budgetSummarySentence(20313, 242, undefined, fmt))
      .toBe('You planned $20,313 and have spent $242.');
  });

  it('shows the hero number, sentence, Log an expense button, and categories largest first', async () => {
    const p = buildSampleProduction();
    useStore.setState({ project: p });
    const host = await render(<BudgetTab />);
    expect(host.querySelector('.film-budget-label')!.textContent).toBe('Left to spend');
    expect(host.querySelector('.film-budget-hero')!.textContent).toBe('$20,070');
    expect(host.querySelector('.film-budget-sentence')!.textContent)
      .toBe('You planned $20,313 and have spent $242. The plan is $1,687 under your $22,000 limit.');
    expect([...host.querySelectorAll('button')].some((b) => b.textContent === 'Log an expense')).toBe(true);

    const first = host.querySelector('.film-budget-cat')!;
    expect(first.querySelector('.film-budget-cat-name')!.textContent).toBe('Cast');
    expect(first.querySelector('.film-budget-cat-total')!.textContent).toBe('$4,965');

    await act(async () => { (first as HTMLButtonElement).click(); });
    expect(host.querySelector('.bg2-lines')).not.toBeNull();
  });

  it('updates Spent and Left immediately when an expense is logged, and flips to Over budget', async () => {
    const p = buildSampleProduction();
    useStore.setState({ project: p });
    const host = await render(<BudgetTab />);
    const castAcc = p.budget.accounts.find((a) => a.name === 'Cast')!;
    await act(async () => {
      useStore.getState().update((dr) => {
        dr.budget.expenses.push({ id: 'exp-test', date: '2027-01-25', accountId: castAcc.id, vendor: 'Test', description: 'Advance', amount: 1000, paid: true });
      }, 'Add expense');
    });
    expect(host.querySelector('.film-budget-hero')!.textContent).toBe('$19,070');
    expect(host.querySelector('.film-budget-sentence')!.textContent).toContain('spent $1,242');

    await act(async () => {
      useStore.getState().update((dr) => {
        dr.budget.expenses.push({ id: 'exp-over', date: '2027-01-26', accountId: castAcc.id, vendor: 'Test', description: 'Big spend', amount: 25000, paid: true });
      }, 'Add big expense');
    });
    expect(host.querySelector('.film-budget-label')!.textContent).toBe('Over budget');
    expect(host.querySelector('.film-budget-hero')!.classList.contains('over')).toBe(true);
  });

  it('keeps the original layout when oldLook is on', async () => {
    setPrefs({ oldLook: true });
    useStore.setState({ project: buildSampleProduction() });
    const host = await render(<BudgetTab />);
    expect(host.querySelector('.film-budget')).toBeNull();
    expect(host.querySelector('.bg2-summary')).not.toBeNull();
  });
});

describe('home and top bar (new look)', () => {
  it('folds File, Edit, View and Help under the film name, and keeps all four menus in the old look', async () => {
    const p = newProject('The Last Reel');
    useStore.setState({ project: p });
    const host = await render(<ProjectMenu tab="screenplay" view={{ sidePanel: { hidden: false, toggle: vi.fn() } }} />);
    expect(host.querySelector('.menu-row')).toBeNull();
    const titleBtn = host.querySelector<HTMLButtonElement>('.film-title-btn')!;
    expect(titleBtn.textContent).toContain('The Last Reel');
    await act(async () => { titleBtn.click(); });
    const menu = host.querySelector('.film-project-menu')!;
    expect(menu).not.toBeNull();
    const text = menu.textContent ?? '';
    for (const label of ['Save', 'Undo', 'Light', 'Go to…', 'Hide side panel', 'Keyboard shortcuts']) {
      expect(text).toContain(label);
    }

    setPrefs({ oldLook: true });
    await act(async () => { root?.unmount(); });
    const oldHost = await render(<ProjectMenu tab="screenplay" view={{ sidePanel: { hidden: false, toggle: vi.fn() } }} />);
    expect(oldHost.querySelector('.film-title-btn')).toBeNull();
    expect([...oldHost.querySelectorAll('.menu-row .menu-btn')].map((b) => b.textContent)).toEqual(['File', 'Edit', 'View', 'Help']);
  });

  it('shows the last film first with Continue and never hides a missing backup warning', async () => {
    localStorage.removeItem('opengate.lastBackupAt');
    mockedProjects.items = [
      { id: 'old', title: 'Desert Motel', updatedAt: '2026-12-20T12:00:00.000Z' },
      { id: 'new', title: 'The Last Reel', updatedAt: '2026-12-30T18:00:00.000Z' },
    ];
    const host = await render(<HomeScreen />);
    const hero = host.querySelector('.film-home-hero')!;
    expect(hero.querySelector('h1')!.textContent).toBe('The Last Reel');
    expect([...hero.querySelectorAll('button')].some((b) => b.textContent === 'Continue')).toBe(true);
    const others = host.querySelector('.film-home-others')!;
    expect(others.textContent).toContain('Desert Motel');
    expect(others.textContent).not.toContain('The Last Reel');
    // Missing backup stays loudly visible in the safety alert bar.
    expect(host.querySelector('.film-safety-alerts')!.textContent).toContain('Last backup: never');
    expect(host.querySelector('.film-safety-alerts')!.textContent).toContain('Back up all projects');
  });

  it('makes a failed save loud in the top bar and alert banner', async () => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: /min-width/.test(q) && /min-height/.test(q),
      addEventListener() {}, removeEventListener() {},
    }));
    try {
      const p = newProject('The Last Reel');
      useStore.setState({ project: p, saveState: 'failed' });
      const host = await render(<App />);
      await act(async () => { useStore.setState({ saveState: 'failed' }); });
      const retryPill = host.querySelector('.film-save-failed');
      expect(retryPill?.textContent).toContain('Save failed');
      const banner = host.querySelector('.film-save-banner[role=alert]');
      expect(banner?.textContent).toContain('Retry save');
      expect(banner?.textContent).toContain('Download backup');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

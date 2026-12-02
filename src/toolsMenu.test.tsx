import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ToolsMenu, TOOL_GROUPS, FOOTER_TABS, HERO } from './ui/ToolsMenu';
import { SECTIONS } from './App';

// The bottom bar's "More" menu replaced the Tools sidebar, so every tool must stay reachable from it.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | undefined;
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ''; });

const BAR = ['screenplay', 'shots', 'storyboard', 'docs', 'reports']; // reachable from the bottom bar
async function mount(sections = SECTIONS as never, onPick = vi.fn(), tab = 'shots') {
  const host = document.body.appendChild(document.createElement('div'));
  await act(async () => { root = createRoot(host); root.render(<ToolsMenu sections={sections} tab={tab} active={false} onPick={onPick} />); });
  return { host, onPick };
}
const open = async (host: HTMLElement) => act(async () => { host.querySelector<HTMLButtonElement>('.tools-menu-btn')!.click(); });

describe('More menu', () => {
  it('reaches every tool the old sidebar did (menu, OpenSet/OpenPlot or the bar)', () => {
    const inMenu = new Set([...TOOL_GROUPS.flatMap((g) => g.tabs), ...FOOTER_TABS, ...HERO.map((h) => h.tab), ...BAR]);
    const all = SECTIONS.flatMap((s) => s.tabs.map((t) => t.id));
    // Office tabs (contacts…) are reached through the Office workspace; everything else must be listed somewhere.
    const officeTabs = ['docs', 'budget', 'funding', 'expenses', 'contacts', 'licenses'];
    expect(all.filter((id) => !inMenu.has(id) && !officeTabs.includes(id))).toEqual([]);
  });

  it('opens with OpenSet, OpenPlot, the groups and Reference / Settings', async () => {
    const { host } = await mount();
    await open(host);
    const menu = host.querySelector('.tools-menu')!;
    expect([...menu.querySelectorAll('.tools-card b')].map((b) => b.textContent)).toEqual(['OpenSet', 'OpenPlot']);
    expect([...menu.querySelectorAll('.tools-group h5')].map((h) => h.textContent)).toEqual(['Story', 'Prep', 'Shoot', 'Money & release']);
    expect(menu.textContent).toContain('Call Sheets');
    expect(menu.textContent).toContain('Budget');
    expect([...menu.querySelectorAll('.tools-footer button')].map((b) => b.textContent)).toEqual(['Reference', 'Settings']);
  });

  it('picking a tool navigates there and closes the menu', async () => {
    const { host, onPick } = await mount();
    await open(host);
    const btn = [...host.querySelectorAll<HTMLButtonElement>('.tools-group button')].find((b) => b.textContent === 'Call Sheets')!;
    await act(async () => { btn.click(); });
    expect(onPick).toHaveBeenCalledWith('callsheets');
    expect(host.querySelector('.tools-menu')).toBeNull();
    await open(host);
    await act(async () => { host.querySelector<HTMLButtonElement>('.tools-card')!.click(); });
    expect(onPick).toHaveBeenLastCalledWith('stripboard'); // OpenSet, until it is its own workspace
  });

  it('search finds any tool, and Enter opens the first match', async () => {
    const { host, onPick } = await mount();
    await open(host);
    const input = host.querySelector<HTMLInputElement>('.tools-search')!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(input, 'day out'); input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect([...host.querySelectorAll('.tools-results b')].map((b) => b.textContent)).toEqual(['Day Out of Days']);
    await act(async () => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(onPick).toHaveBeenCalledWith('dood');
  });

  it('lists only tools the share link allows', async () => {
    const limited = SECTIONS.map((s) => ({ ...s, tabs: s.tabs.filter((t) => !['budget', 'callsheets', 'designer'].includes(t.id)) })).filter((s) => s.tabs.length);
    const { host } = await mount(limited as never);
    await open(host);
    const text = host.querySelector('.tools-menu')!.textContent!;
    expect(text).not.toContain('Call Sheets');
    expect(text).not.toContain('Budget');
    expect(text).not.toContain('OpenPlot'); // leads to the Shot Designer, which this link can't open
    expect(text).toContain('OpenSet');
  });

  it('Ctrl+K opens and closes it from anywhere; Escape closes it', async () => {
    const { host } = await mount();
    const ctrlK = () => act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })); });
    await ctrlK(); expect(host.querySelector('.tools-menu')).not.toBeNull();
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(host.querySelector('.tools-menu')).toBeNull();
    await ctrlK(); await ctrlK(); expect(host.querySelector('.tools-menu')).toBeNull();
  });
});

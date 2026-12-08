import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { leviShellFor, phoneWorkspaces } from './ui/workspaces';
import { PhoneTopbar } from './ui/PhoneChrome';
import { WebAppStatus } from './components/WebAppStatus';
import { newProject } from './model/defaults';
import { useStore } from './store/project';

// 1.1.0-alpha web client: shell choice, phone workspace shortcuts, access-aware drawer, Home status.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
async function render(node: React.ReactNode) {
  const host = document.body.appendChild(document.createElement('div'));
  await act(async () => { root = createRoot(host); root.render(node); });
  return host;
}
beforeEach(() => { useStore.setState({ project: newProject('Film') }); });
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.innerHTML = ''; });

const tab = (id: string) => ({ id, label: id, hint: '' });
const SECTIONS = [
  { id: 'write', label: 'Write', tabs: [tab('screenplay')] },
  { id: 'plan', label: 'Plan', tabs: [tab('shots'), tab('storyboard')] },
  { id: 'office', label: 'Office', tabs: [tab('budget'), tab('contacts')] },
  { id: 'reports', label: 'Exports', tabs: [tab('reports')] },
  { id: 'reference', label: 'Reference', tabs: [tab('reference')] },
  { id: 'settings', label: 'Settings', tabs: [tab('setup')] },
];
const without = (ids: string[]) => SECTIONS.map((s) => ({ ...s, tabs: s.tabs.filter((t) => !ids.includes(t.id)) })).filter((s) => s.tabs.length);

describe('shell choice', () => {
  it('uses the Levi shell in the desktop app and in wide web windows, the phone layout only when narrow on the web', () => {
    expect(leviShellFor('opengate:', true)).toBe(true);
    expect(leviShellFor('opengate:', false)).toBe(true);
    expect(leviShellFor('https:', false)).toBe(true);
    expect(leviShellFor('https:', true)).toBe(false);
    // An upright iPad is narrow but tablet-sized: it gets the full layout too.
    expect(leviShellFor('https:', true, true)).toBe(true);
  });
});

describe('phone workspace shortcuts', () => {
  it('offers each workspace whose tab is shown; Office opens its first shown tab', () => {
    const all = phoneWorkspaces(new Set(['screenplay', 'shots', 'storyboard', 'docs', 'budget', 'reports']));
    expect(all.map((w) => [w.label, w.target])).toEqual([['Write', 'screenplay'], ['Plan', 'shots'], ['Storyboard', 'storyboard'], ['Office', 'docs'], ['Deliver', 'reports']]);
    const some = phoneWorkspaces(new Set(['screenplay', 'contacts']));
    expect(some.map((w) => [w.label, w.target])).toEqual([['Write', 'screenplay'], ['Office', 'contacts']]);
    expect(phoneWorkspaces(new Set())).toEqual([]);
  });
});

describe('phone drawer follows access rules', () => {
  const open = async (allowed: typeof SECTIONS, shown = allowed) => {
    const host = await render(<PhoneTopbar sections={shown} allSections={allowed} tab="screenplay" setTab={(() => {}) as never} saveState="saved" />);
    await act(async () => { host.querySelector<HTMLButtonElement>('.burger')!.click(); });
    return host.querySelector('.drawer')!;
  };
  it('shows workspace shortcuts, Reference, Exports and Settings when allowed', async () => {
    const d = await open(SECTIONS);
    expect([...d.querySelectorAll('.phone-workspaces button')].map((b) => b.textContent)).toEqual(['Write', 'Plan', 'Storyboard', 'Office', 'Deliver']);
    expect(d.textContent).toContain('Reference');
    expect(d.textContent).toContain('⤓ Exports');
    expect(d.textContent).toContain('⚙ Settings');
    expect(d.textContent).toMatch(/Phone layout…|Customize tabs…/);
  });
  it('hides Settings and the phone-layout link when the link may not open Setup', async () => {
    const d = await open(without(['setup']));
    expect(d.textContent).not.toContain('⚙ Settings');
    expect(d.textContent).not.toMatch(/Phone layout…|Customize tabs…/);
  });
  it('hides Reference, Exports and workspace shortcuts for tabs that are not shown', async () => {
    const d = await open(without(['reference', 'reports', 'storyboard']));
    expect(d.textContent).not.toContain('Guides, gear and learning links');
    expect(d.textContent).not.toContain('⤓ Exports');
    expect([...d.querySelectorAll('.phone-workspaces button')].map((b) => b.textContent)).toEqual(['Write', 'Plan', 'Office']);
  });
});

describe('Home web app status', () => {
  it('reports offline readiness and reminds about backups in the browser', async () => {
    const host = await render(<WebAppStatus />);
    const panel = host.querySelector('[role=region][aria-label="Web app status"]')!;
    expect(panel.textContent).toMatch(/Preparing offline files…|Ready for offline use|Offline installation unavailable/);
    expect(panel.textContent).toContain('Export .opengate backups regularly.');
    expect(panel.querySelector('button')).toBeNull(); // no install prompt offered by the browser
  });
});

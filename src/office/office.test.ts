import { describe, expect, it } from 'vitest';
import { isOfficeTab, officeTabs, availableWorkspacesFor, needsShellBack } from '../ui/workspaces';
import { SECTIONS } from '../App';
describe('Office foundation', () => {
  it('exposes all implemented workspaces without stage filtering', () => {
    expect(availableWorkspacesFor(() => false).map((w) => w.label)).toEqual(['Write', 'Plan', 'Storyboard', 'Office', 'Deliver']);
  });
  it('retains collaboration restrictions, including partially accessible Office', () => {
    expect(availableWorkspacesFor((tab) => tab === 'screenplay' || tab === 'docs').map((w) => w.label)).toEqual(['Plan', 'Storyboard', 'Office', 'Deliver']);
    expect(availableWorkspacesFor((tab) => isOfficeTab(tab)).some((w) => w.label === 'Office')).toBe(false);
    expect(availableWorkspacesFor(() => true)).toEqual([]);
  });
  it('keeps Office membership aligned with the section registry', () => {
    expect(SECTIONS.find((s) => s.id === 'office')?.tabs.map((t) => t.id).sort()).toEqual([...officeTabs].sort());
    expect(isOfficeTab('screenplay')).toBe(false);
  });
  it('keeps Paperwork in Tools → Plan, outside Office, with shell back navigation', () => {
    expect(isOfficeTab('paperwork')).toBe(false);
    expect(needsShellBack('paperwork')).toBe(true);
    expect(SECTIONS.filter(s => s.tabs.some(t => t.id === 'paperwork')).map(s => s.id)).toEqual(['plan']);
    expect(availableWorkspacesFor(tab => tab !== 'paperwork').some(w => w.label === 'Office')).toBe(false);
  });
});

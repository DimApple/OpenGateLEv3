// All implemented workspaces are available regardless of production stage.
export const workspaces = [
  { tab: 'screenplay', label: 'Write' },
  { tab: 'shots', label: 'Plan' },
  { tab: 'storyboard', label: 'Storyboard' },
  { tab: 'docs', label: 'Office' },
  { tab: 'reports', label: 'Deliver' },
] as const;

export const officeTabs = ['docs', 'budget', 'funding', 'expenses', 'contacts', 'licenses'] as const;
export function isOfficeTab(tab: string): boolean { return officeTabs.some((id) => id === tab); }

/** Preserve explicit collaboration access restrictions, not production-stage filters. */
export function availableWorkspacesFor(hidden: (tab: string) => boolean) {
  return workspaces.filter(({ tab }) => tab === 'docs' ? officeTabs.some((id) => !hidden(id)) : !hidden(tab));
}

/** Direct workspace and Office tabs already provide their own navigation. */
export function needsShellBack(tab: string): boolean { return !isOfficeTab(tab) && !workspaces.some(w => w.tab === tab); }

/** Workspace buttons for the phone drawer: each one whose tab is visible, Office opening its first visible tab. */
export function phoneWorkspaces(visible: Set<string>) {
  return workspaces.flatMap((w) => {
    const target = w.tab === 'docs' ? officeTabs.find((id) => visible.has(id)) : w.tab;
    return target && visible.has(target) ? [{ ...w, target }] : [];
  });
}

/** The Levi Edition shell runs in the desktop app and in any wide window; narrow web windows use the phone layout. */
/** The full layout everywhere except phones: the desktop app, wide windows, and tablets (iPad upright is narrow but tablet-sized). */
export function leviShellFor(protocol: string, narrow: boolean, tablet = false): boolean { return protocol === 'opengate:' || !narrow || tablet; }

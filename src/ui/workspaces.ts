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

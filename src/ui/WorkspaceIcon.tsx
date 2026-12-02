import type { workspaces } from './workspaces';

export function WorkspaceIcon({ tab }: { tab: typeof workspaces[number]['tab'] }) {
  return <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
    {tab === 'screenplay' && <><path d="M6 3h8l4 4v14H6zM14 3v5h4"/><path d="M9 12h6M9 16h6"/></>}
    {tab === 'shots' && <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M7 14h3M14 14h3M7 17h3"/></>}
    {tab === 'storyboard' && <><rect x="3" y="4" width="8" height="7" rx="1"/><rect x="13" y="4" width="8" height="7" rx="1"/><rect x="3" y="13" width="8" height="7" rx="1"/><rect x="13" y="13" width="8" height="7" rx="1"/></>}
    {tab === 'docs' && <path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10H3z"/>}
    {tab === 'reports' && <><path d="M4 7l8-4 8 4v10l-8 4-8-4zM4 7l8 4 8-4M12 11v10"/></>}
  </svg>;
}

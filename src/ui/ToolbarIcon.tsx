export type ToolbarIconName = 'back' | 'layout' | 'panel' | 'tools' | 'save' | 'export' | 'settings' | 'undo' | 'redo' | 'share';

export function ToolbarIcon({ name }: { name: ToolbarIconName }) {
  return <svg aria-hidden="true" focusable="false" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    {name === 'back' && <path d="m12 5-7 7 7 7M5 12h14"/>}
    {name === 'layout' && <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/></>}
    {name === 'panel' && <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></>}
    {name === 'tools' && <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>}
    {name === 'save' && <><path d="M4 3h13l4 4v14H3V3zM7 3v6h10V3"/><path d="M7 21v-8h10v8"/></>}
    {name === 'export' && <><path d="M12 15V3m-5 5 5-5 5 5M4 14v7h16v-7"/></>}
    {name === 'settings' && <><path d="M4 6h16M4 12h16M4 18h16"/><path d="M8 3v6M16 9v6M10 15v6"/></>}
    {name === 'undo' && <path d="M9 5 3 11l6 6M3 11h11a6 6 0 0 1 6 6"/>}
    {name === 'redo' && <path d="m15 5 6 6-6 6m6-6H10a6 6 0 0 0-6 6"/>}
    {name === 'share' && <><circle cx="5" cy="12" r="2.5"/><circle cx="19" cy="5" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="m7.3 10.8 9.4-4.6M7.3 13.2l9.4 4.6"/></>}
  </svg>;
}

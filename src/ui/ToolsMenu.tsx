import { useEffect, useMemo, useRef, useState } from 'react';

// "More" on the bottom workspace bar: OpenSet and OpenPlot first, then every other tool grouped by
// stage, with a search box (Ctrl/⌘K opens it from anywhere). Replaces the old Tools sidebar.
// Only tools the share link allows are listed (the caller passes the allowed sections).

interface Tab { id: string; label: string; hint: string }
interface Section { id: string; label: string; tabs: Tab[] }

/** Where OpenSet / OpenPlot lead until they exist as their own workspaces. */
export const HERO = [
  { key: 'openset', label: 'OpenSet', desc: 'Production: schedule, call sheets, crew, locations, gear', tab: 'stripboard' },
  { key: 'openplot', label: 'OpenPlot', desc: 'Lighting, camera and blocking plans for each setup', tab: 'designer' },
] as const;

/** Tool groups shown in the menu (tab ids). Tabs reachable from the bar itself aren't repeated here, but search finds everything. */
export const TOOL_GROUPS: { label: string; tabs: string[] }[] = [
  { label: 'Story', tabs: ['characters', 'bible', 'av', 'boards'] },
  { label: 'Prep', tabs: ['breakdown', 'stripboard', 'dood', 'locations', 'contacts', 'calendar', 'tasks'] },
  { label: 'Shoot', tabs: ['scripty', 'callsheets', 'sides', 'paperwork', 'gear'] },
  { label: 'Money & release', tabs: ['budget', 'funding', 'expenses', 'licenses', 'festivals', 'presskit', 'social', 'distribution'] },
];
export const FOOTER_TABS = ['reference', 'setup'];

/** Tabs that live on the bar itself; when you're elsewhere, "More" shows as active. */
export function inMoreMenu(tab: string, barTabs: string[]) { return !barTabs.includes(tab); }

export function ToolsMenu({ sections, tab, active, onPick }: { sections: Section[]; tab: string; active: boolean; onPick: (tab: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const wrap = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const all = useMemo(() => sections.flatMap((s) => s.tabs.map((t) => ({ ...t, section: s.label }))), [sections]);
  const byId = useMemo(() => new Map(all.map((t) => [t.id, t])), [all]);
  const hero = HERO.filter((h) => byId.has(h.tab));
  const groups = TOOL_GROUPS.map((g) => ({ ...g, tabs: g.tabs.map((id) => byId.get(id)).filter((t): t is NonNullable<typeof t> => !!t) })).filter((g) => g.tabs.length);
  const footer = FOOTER_TABS.map((id) => byId.get(id)).filter((t): t is NonNullable<typeof t> => !!t);
  const needle = q.trim().toLowerCase();
  const results = needle ? all.filter((t) => `${t.label} ${t.hint} ${t.section}`.toLowerCase().includes(needle)) : [];

  const pick = (id: string) => { setOpen(false); setQ(''); onPick(id); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    const away = (e: PointerEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  return (
    <div className="tools-menu-wrap" ref={wrap}>
      <button type="button" className={`tools-menu-btn${open ? ' open' : ''}`} aria-haspopup="dialog" aria-expanded={open}
        aria-current={active && !open ? 'page' : undefined} title="All tools (Ctrl+K)" onClick={() => setOpen(!open)}>
        <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="5" cy="12" r=".6" /><circle cx="12" cy="12" r=".6" /><circle cx="19" cy="12" r=".6" /></svg>
        <span>More</span>
      </button>
      {open && (
        <div className="tools-menu" role="dialog" aria-label="All tools">
          <input ref={search} className="tools-search" type="search" placeholder="Find a tool…" aria-label="Find a tool" value={q}
            onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && results[0]) pick(results[0].id); }} />
          {needle ? (
            <div className="tools-results">
              {results.length ? results.map((t) => (
                <button key={t.id} type="button" className={t.id === tab ? 'current' : ''} onClick={() => pick(t.id)}><b>{t.label}</b><span>{t.section}</span></button>
              )) : <p className="muted small">No tool matches “{q.trim()}”.</p>}
            </div>
          ) : <>
            {hero.length > 0 && <div className="tools-hero">
              {hero.map((h) => (
                <button key={h.key} type="button" className={`tools-card${byId.get(h.tab) && tab === h.tab ? ' current' : ''}`} onClick={() => pick(h.tab)}>
                  <span className="tools-card-icon" aria-hidden="true">{h.key === 'openset'
                    ? <svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2" /><path d="M3 10h18M8 6l2-3M14 6l2-3" /></svg>
                    : <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="2.5" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1" /></svg>}</span>
                  <b>{h.label}</b><small>{h.desc}</small>
                </button>
              ))}
            </div>}
            <div className="tools-label">All tools</div>
            <div className="tools-groups">
              {groups.map((g) => (
                <div key={g.label} className="tools-group">
                  <h5>{g.label}</h5>
                  {g.tabs.map((t) => <button key={t.id} type="button" title={t.hint} className={t.id === tab ? 'current' : ''} onClick={() => pick(t.id)}>{t.label}</button>)}
                </div>
              ))}
            </div>
            {footer.length > 0 && <div className="tools-footer">{footer.map((t) => <button key={t.id} type="button" title={t.hint} className={t.id === tab ? 'current' : ''} onClick={() => pick(t.id)}>{t.label}</button>)}</div>}
          </>}
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import type { TabId } from '../App';
import { filmGroups } from './FilmNav';

// Ctrl/Cmd+K in the new look: a small window over the page to jump to any screen by name.
// It finds the new names and the old ones (Stripboard, Take Logger…). The old look has its own, in ToolsMenu.

interface Screen { id: TabId; label: string; group: string; words: string }
interface Section { tabs: { id: TabId; label: string; hint: string }[] }

export const openFinder = () => window.dispatchEvent(new Event('opengate:finder'));

const plain = (s: string) => s.toLowerCase().replace(/&/g, 'and').replace(/[’']/g, '').trim();

/** Every screen this person may open, in menu order, Settings last. */
export function finderScreens(sections: Section[], hidden: (tab: string) => boolean): Screen[] {
  const old = new Map(sections.flatMap((s) => s.tabs).map((t) => [t.id, t]));
  const words = (id: TabId) => plain(`${old.get(id)?.label ?? ''} ${old.get(id)?.hint ?? ''}`);
  const list = filmGroups(hidden).flatMap((g) => g.tabs.map((t) => ({ id: t.id, label: t.label, group: g.label === t.label ? '' : g.label, words: `${words(t.id)} ${plain(g.label)}` })));
  return hidden('setup') ? list : [...list, { id: 'setup', label: 'Settings', group: '', words: words('setup') }];
}

/** Best match first: the name starts with it, then a word in the name or old name does, then it's anywhere. */
export function findScreens(list: Screen[], query: string): Screen[] {
  const q = plain(query);
  if (!q) return list;
  const rank = (s: Screen) => {
    const name = plain(s.label);
    if (name.startsWith(q)) return 0;
    if (` ${name}`.includes(` ${q}`)) return 1;
    if (s.words.startsWith(q)) return 2;
    if (` ${s.words}`.includes(` ${q}`)) return 3;
    return name.includes(q) || s.words.includes(q) ? 4 : 9;
  };
  return list.map((s) => ({ s, r: rank(s) })).filter((x) => x.r < 9).sort((a, b) => a.r - b.r).map((x) => x.s);
}

export function Finder({ sections, tab, hidden, onPick }: { sections: Section[]; tab: TabId; hidden: (tab: string) => boolean; onPick: (tab: TabId) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const before = useRef<HTMLElement | null>(null);

  const close = () => { setOpen(false); before.current?.focus({ preventScroll: true }); };

  useEffect(() => {
    const show = () => {
      // Not on top of another window, or the full-screen drawing page: jumping away from those could lose work.
      if (document.querySelector('.modal-backdrop, .frame-editor, [aria-modal="true"]')) return;
      before.current = document.activeElement as HTMLElement | null;
      setQ(''); setAt(0); setOpen(true);
    };
    const key = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'k') return;
      e.preventDefault(); // browsers use this for their own search box
      if (open) close(); else show();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('opengate:finder', show);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('opengate:finder', show); };
  }, [open]);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => { list.current?.children[at]?.scrollIntoView?.({ block: 'nearest' }); }, [at, open]);

  if (!open) return null;
  const found = findScreens(finderScreens(sections, hidden), q);
  const pick = (id: TabId) => { if (id === tab) return close(); setOpen(false); onPick(id); };
  const onKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation(); // the page behind has its own keys (undo, delete, arrows)
    if (e.nativeEvent.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); close(); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') e.preventDefault();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (found.length) setAt((at + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length);
    } else if (e.key === 'Enter' && found[at]) { e.preventDefault(); pick(found[at].id); }
  };
  return (
    <div className="finder-back" onPointerDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); close(); } }}>
      <div className="finder" role="dialog" aria-modal="true" aria-label="Go to a screen" onKeyDown={onKeyDown}>
        <input ref={input} type="text" value={q} placeholder="Go to…" aria-label="Go to a screen" role="combobox" aria-expanded="true" aria-controls="finder-list"
          aria-activedescendant={found[at] ? `finder-${found[at].id}` : undefined} autoComplete="off" autoCorrect="off" spellCheck={false}
          onChange={(e) => { setQ(e.target.value); setAt(0); }} />
        {found.length > 0 ? (
          <ul ref={list} id="finder-list" role="listbox" aria-label="Screens">
            {found.map((s, i) => (
              <li key={s.id} id={`finder-${s.id}`} role="option" aria-selected={i === at} onPointerMove={() => { if (i !== at) setAt(i); }}
                onPointerDown={(e) => e.preventDefault()} onClick={() => pick(s.id)}>
                <span>{s.label}</span><small>{s.id === tab ? 'You’re here' : s.group}</small>
              </li>
            ))}
          </ul>
        ) : <p>No screen matches “{q.trim()}”.</p>}
      </div>
    </div>
  );
}

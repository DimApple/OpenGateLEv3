import { registerUndo } from '../ui/undo';
import { uiZoom, usePrefs, setPrefs } from '../prefs';
import { useEffect, useRef, useState } from 'react';
import { EditorView } from 'prosemirror-view';
import type { EditorState } from 'prosemirror-state';
import { session } from '../script/session';
import { pasteProps } from '../script/paste';
import { canWrite } from '../sync/state';
import { useStore } from '../store/project';
import { useTabLock } from '../store/tabLock';
import { normalizeCharacter } from '../script/derive';
import { parseHeading } from '../script/heading';
import { coverageLanes, coverageRanges, type Coverage } from '../script/coverage';
import type { ElementType } from '../model/types';

interface Props {
  className?: string;
  onState?: (s: EditorState) => void;
  onClickElement?: (elementId: string) => void;
  onClickShot?: (shotId: string) => void;
  readOnly?: boolean;
  onClickCoverage?: (range: Coverage | null) => void;
  activeCoverage?: Coverage | null;
}

interface Suggest { items: string[]; index: number; from: number; to: number; top: number; left: number }

const HEADING_PREFIXES = ['INT. ', 'EXT. ', 'INT./EXT. ', 'EXT./INT. ', 'I/E. '];
const TIMES = ['DAY', 'NIGHT', 'CONTINUOUS', 'LATER', 'MORNING', 'AFTERNOON', 'EVENING', 'DAWN', 'DUSK', 'MOMENTS LATER'];
const TRANSITIONS = ['CUT TO:', 'FADE OUT.', 'FADE TO BLACK.', 'DISSOLVE TO:', 'SMASH CUT TO:', 'MATCH CUT TO:', 'JUMP CUT TO:', 'FADE IN:'];

/** Names that start with what was typed. If what was typed is already a full name (LEWIS, with
 *  LEWIS'S VOICE also in the script), it comes first, so Enter keeps it instead of picking the longer one. */
export function completions(list: readonly string[], typed: string): string[] {
  const longer = [...new Set(list.filter((n) => n.startsWith(typed) && n !== typed))];
  if (!longer.length) return [];
  return list.includes(typed) ? [typed, ...longer] : longer;
}

/** Character names from every block except the one being typed, so mid-word flushes never turn a prefix into an "exact" match. */
function otherCharacters(state: EditorState, skipPos: number): string[] {
  const out = new Set<string>();
  state.doc.forEach((node, off) => {
    if (off === skipPos || node.type.name !== 'character') return;
    const n = normalizeCharacter(node.textContent);
    if (n) out.add(n);
  });
  return [...out];
}

function otherSets(state: EditorState, skipPos: number): string[] {
  const out = new Set<string>();
  state.doc.forEach((node, off) => {
    if (off === skipPos || node.type.name !== 'sceneHeading') return;
    const set = parseHeading(node.textContent).set.trim();
    if (set) out.add(set);
  });
  return [...out];
}

function computeSuggest(state: EditorState, view: EditorView): Suggest | null {
  const sel = state.selection;
  if (!sel.empty) return null;
  const $from = sel.$from;
  const node = $from.parent;
  const type = node.type.name as ElementType;
  if ($from.parentOffset !== node.content.size) return null;
  const text = node.textContent;
  const start = $from.start();
  const blockPos = $from.depth ? $from.before(1) : -1;
  let items: string[] = [];
  let from = start;
  const up = text.toUpperCase();

  if (type === 'character') {
    if (!text.trim()) return null;
    items = completions(otherCharacters(state, blockPos), up.trim());
  } else if (type === 'transition') {
    items = completions(TRANSITIONS, up);
  } else if (type === 'sceneHeading') {
    const pre = up.match(/^(INT\.?\/EXT\.?|EXT\.?\/INT\.?|I\/E\.?|INT\.?|EXT\.?|EST\.?)\s+/);
    if (!pre) {
      items = completions(HEADING_PREFIXES, up);
    } else {
      const rest = up.slice(pre[0].length);
      const dash = rest.match(/^(.*?)\s+[-–—]\s*(.*)$/);
      if (dash) {
        from = start + pre[0].length + rest.length - dash[2].length;
        items = completions(TIMES, dash[2]);
      } else {
        from = start + pre[0].length;
        items = completions(otherSets(state, blockPos), rest);
        if (!rest) items = items.slice(0, 8);
      }
    }
  }
  if (!items.length) return null;
  const coords = view.coordsAtPos($from.pos);
  const host = (view.dom.closest('.script-editor') as HTMLElement) ?? view.dom;
  const box = host.getBoundingClientRect();
  // .autocomplete is a sibling of .script-page inside .script-editor, so only .app's uiZoom applies here.
  const zoom = uiZoom();
  return { items: items.slice(0, 8), index: 0, from, to: $from.pos, top: (coords.bottom - box.top) / zoom + 4, left: (coords.left - box.left) / zoom };
}

const ZOOM_STEPS = [0.5, 0.65, 0.75, 0.85, 1, 1.15, 1.3, 1.5, 1.75, 2];

/** Page size control under the screenplay page: smaller / bigger, and Fit (follow the window).
 *  Remembered on this device; the same size is used wherever the script page appears. */
function PageZoom({ shown }: { shown: number }) {
  const chosen = usePrefs((s) => s.scriptZoom);
  const step = (dir: -1 | 1) => {
    const cur = chosen || shown;
    const next = dir > 0 ? ZOOM_STEPS.find((z) => z > cur + 0.01) : [...ZOOM_STEPS].reverse().find((z) => z < cur - 0.01);
    if (next) setPrefs({ scriptZoom: next });
  };
  return (
    <div className="page-zoom" role="group" aria-label="Page size">
      <button type="button" onClick={() => step(-1)} disabled={(chosen || shown) <= ZOOM_STEPS[0] + 0.001} aria-label="Smaller page" title="Smaller page">−</button>
      <span className="page-zoom-pct" aria-live="polite">{Math.round(shown * 100)}%</span>
      <button type="button" onClick={() => step(1)} disabled={(chosen || shown) >= ZOOM_STEPS[ZOOM_STEPS.length - 1] - 0.001} aria-label="Bigger page" title="Bigger page">+</button>
      <button type="button" className={`page-zoom-fit${chosen ? '' : ' on'}`} aria-pressed={!chosen} onClick={() => setPrefs({ scriptZoom: 0 })} title="Fit the page to the window">Fit</button>
    </div>
  );
}

export function ScriptEditor({ className, onState, onClickElement, onClickShot, readOnly, onClickCoverage, activeCoverage }: Props) {
  const tabReadOnly = useTabLock((s) => s.readOnly);
  const locked = !!readOnly || tabReadOnly;
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [suggest, setSuggest] = useState<Suggest | null>(null);
  const [shownZoom, setShownZoom] = useState(1);
  const suggestRef = useRef<Suggest | null>(null);
  suggestRef.current = suggest;
  const shots = useStore((s) => onClickCoverage ? s.project?.shots : undefined);
  const [lines, setLines] = useState<(Coverage & { start: number; end: number; lane: number })[]>([]);
  const scriptDoc = useStore((s) => s.project?.scriptDoc);
  const cbs = useRef({ onState, onClickElement, onClickShot });
  cbs.current = { onState, onClickElement, onClickShot };

  useEffect(() => {
    const setSuggestSync = (next: Suggest | null) => {
      suggestRef.current = next;
      setSuggest(next);
    };
    const state = session.ensure();
    session.beforeMount();
    const view = new EditorView(host.current!, {
      state,
      // View-only links and inactive browser tabs can read and select the script but not type in it.
      editable: () => !locked && canWrite('script'),
      dispatchTransaction: (tr) => session.dispatch(tr),
      handleDOMEvents: {
        blur: () => { setSuggestSync(null); return false; },
      },
      // Pasting keeps the line type you're on (see script/paste.ts).
      ...pasteProps,
      handleClickOn: (_v, _pos, _node, _np, event) => {
        const t = event.target as HTMLElement;
        const tag = t.closest('[data-element-id]') as HTMLElement | null;
        if (tag && cbs.current.onClickElement) { cbs.current.onClickElement(tag.dataset.elementId!); return false; }
        const shot = t.closest('[data-shot-id]') as HTMLElement | null;
        if (shot && cbs.current.onClickShot) { cbs.current.onClickShot(shot.dataset.shotId!); return false; }
        return false;
      },
    });
    viewRef.current = view;
    const unregisterUndo = registerUndo({ root: () => view.dom, fallback: () => !!view.dom.closest('[data-undo-scope="screenplay"]'), run: action => { if (!locked && view.editable) { session[action](); view.focus(); } } });
    session.attach(view);
    const accept = (s: Suggest, value: string) => {
      session.run((st) => {
        let v = value;
        if (st.doc.resolve(s.to).parent.type.name === 'sceneHeading' && !HEADING_PREFIXES.includes(v) && !TIMES.includes(v)) v = v + ' - ';
        return st.tr.insertText(v, s.from, s.to);
      });
      setSuggestSync(null);
    };
    session.setAutocomplete(view, {
      onKey: (key) => {
        const s = suggestRef.current;
        if (!s) return false;
        const sel = view.state.selection;
        if (!sel.empty || sel.from !== s.to || s.from < 0 || s.to > view.state.doc.content.size) {
          setSuggestSync(null);
          return false;
        }
        if (key === 'Escape') { setSuggestSync(null); return true; }
        if (key === 'ArrowDown') { setSuggestSync({ ...s, index: (s.index + 1) % s.items.length }); return true; }
        if (key === 'ArrowUp') { setSuggestSync({ ...s, index: (s.index - 1 + s.items.length) % s.items.length }); return true; }
        if (key === 'Enter' || key === 'Tab') {
          // Picking exactly what's already typed: close the list and let Enter/Tab do their usual job.
          if (s.items[s.index] === view.state.doc.textBetween(s.from, s.to).toUpperCase().trim()) { setSuggestSync(null); return false; }
          accept(s, s.items[s.index]); return true;
        }
        return false;
      },
    });
    (view as unknown as { _accept: typeof accept })._accept = accept;
    let lastDoc = state.doc;
    let lastSel = state.selection;
    const unsub = session.subscribe((s) => {
      cbs.current.onState?.(s);
      if (s.doc === lastDoc && s.selection.eq(lastSel)) return;
      lastDoc = s.doc;
      lastSel = s.selection;
      if (view.hasFocus()) {
        const next = computeSuggest(s, view);
        const prev = suggestRef.current;
        if (next && prev && prev.from === next.from && prev.to === next.to && prev.items.length === next.items.length && prev.items.every((it, idx) => it === next.items[idx])) {
          setSuggestSync({ ...next, index: prev.index });
        } else {
          setSuggestSync(next);
        }
      } else if (suggestRef.current) {
        setSuggestSync(null);
      }
    });
    cbs.current.onState?.(state);
    return () => {
      unsub();
      unregisterUndo();
      session.flush();
      view.destroy();
      session.detach(view);
      viewRef.current = null;
    };
  }, [locked]);

  // Scale the 8.5" page down to fit narrow windows.
  useEffect(() => {
    const page = host.current!;
    const scroller = page.closest('.editor-scroll') as HTMLElement | null;
    if (!scroller) return;
    const fit = () => {
      const chosen = usePrefs.getState().scriptZoom;
      if (chosen > 0) { page.style.zoom = chosen === 1 ? '' : String(chosen); setShownZoom(chosen); return; }
      const avail = page.parentElement!.classList.contains('lined-script')
        ? page.parentElement!.clientWidth - 78
        : scroller.clientWidth - 24;
      if (avail <= 0 || !page.offsetWidth) return;
      const z = Math.min(1, avail / page.offsetWidth);
      page.style.zoom = z < 0.98 ? String(Math.max(0.45, z)) : '';
      setShownZoom(z < 0.98 ? Math.max(0.45, z) : 1);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(scroller);
    fit();
    const unsub = usePrefs.subscribe((s, prev) => { if (s.scriptZoom !== prev.scriptZoom) fit(); });
    return () => { ro.disconnect(); unsub(); };
  }, []);

  // The EditorView is created in the earlier passive effect. Measure only after
  // it has mounted, including when returning to Shot List from another workspace.
  useEffect(() => {
    const page = host.current;
    const editor = viewRef.current;
    const container = page?.parentElement;
    if (!page || !editor || !container || !shots?.length) {
      setLines([]);
      return;
    }
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = container.getBoundingClientRect();
        const zoom = uiZoom();
        const ids = new Set(shots.map((shot) => shot.id));
        const ranges = coverageRanges(editor.state.doc).filter((range) => ids.has(range.shotId)).map((range) => ({
          ...range,
          start: (editor.coordsAtPos(range.from, 1).top - box.top) / zoom,
          end: (editor.coordsAtPos(range.to, -1).bottom - box.top) / zoom,
        }));
        setLines(coverageLanes(ranges));
      });
    };
    const resize = new ResizeObserver(schedule);
    resize.observe(page);
    resize.observe(container);
    let doc = editor.state.doc;
    const unsubscribe = session.subscribe((state) => {
      if (doc === state.doc) return;
      doc = state.doc;
      schedule();
    });
    schedule();
    return () => { cancelAnimationFrame(frame); resize.disconnect(); unsubscribe(); };
  }, [shots, readOnly, scriptDoc]);

  // External doc changes (import, rename) rebuild the session state.
  useEffect(() => {
    session.ensure();
  }, [scriptDoc]);

  return (
    <div className={`script-editor ${className ?? ''}`}>
      <div className="script-page" ref={host} />
      <PageZoom shown={shownZoom} />
      {onClickCoverage && !!lines.length && <div className="coverage-lines">
        {lines.map((line) => {
          const shot = shots?.find((entry) => entry.id === line.shotId);
          const selected = line.shotId === activeCoverage?.shotId && line.from === activeCoverage.from && line.to === activeCoverage.to;
          const label = shot?.shotNumber || shot?.name || 'Shot';
          return <button type="button" key={`${line.shotId}-${line.from}`} className="coverage-line"
            aria-label={`Coverage for shot ${label}`} aria-pressed={selected}
            style={{ top: line.start, height: Math.max(13, line.end - line.start), left: 4 + line.lane * 22, color: shot?.color }}
            onClick={() => onClickCoverage(selected ? null : line)}>{label}</button>;
        })}
      </div>}
      {suggest && (
        <ul className="autocomplete" style={{ top: suggest.top, left: suggest.left }}>
          {suggest.items.map((it, i) => (
            <li
              key={it}
              className={i === suggest.index ? 'active' : ''}
              onMouseDown={(e) => {
                e.preventDefault();
                const v = viewRef.current as unknown as { _accept: (s: Suggest, v: string) => void };
                v._accept(suggest, it);
              }}
            >
              {it}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

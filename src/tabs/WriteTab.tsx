import { useEffect, useRef, useState } from 'react';
import type { EditorState } from 'prosemirror-state';
import { TextSelection } from 'prosemirror-state';
import { ScriptEditor } from '../components/ScriptEditor';
import { session } from '../script/session';
import { setElementType, ELEMENT_SHORTCUTS } from '../script/commands';
import { ELEMENT_LABELS } from '../script/schema';
import { useDerived, useProject, useStore } from '../store/project';
import type { ElementType } from '../model/types';
import { formatEighths } from '../model/dates';
import { TitlePageEditor, TitleLogoControls } from '../components/TitlePageEditor';
import { More } from '../components/More';
import { FindReplace } from '../components/FindReplace';
import { DraftsPanel, saveDraft } from '../components/DraftsPanel';
import { dailyDraftDue, colorInfo } from '../script/drafts';
import { saveVariant, switchVariant } from '../script/variants';
import { openActions } from '../components/ActionSheet';
import { askText, askConfirm } from '../components/dialogs';
import { canEdit } from '../sync/state';
import { useLongPress } from '../ui/responsive';
import type { DerivedScene } from '../model/types';
import { FRAMEWORKS, placeBeats } from '../reference/story';
import { RefLink } from './ReferenceTab';
import { LimitsPanel } from '../components/LimitsPanel';
import { StartFromBudget } from '../components/StartFromBudget';
import { stripColor } from '../schedule/engine';

const BAR: ElementType[] = ['sceneHeading', 'action', 'character', 'parenthetical', 'dialogue', 'transition', 'shot', 'centered', 'pageBreak'];

export function WriteTab({ onOpenPlan, navigatorWidth, onResizeNavigator }: { onOpenPlan?: (sceneId?: string) => void; navigatorWidth?: number; onResizeNavigator?: (width: number) => void } = {}) {
  const drag = useRef<{ x: number; width: number } | null>(null);
  const d = useDerived();
  const p = useProject();
  const update = useStore((s) => s.update);
  const [current, setCurrent] = useState<{ type: ElementType; sceneId?: string }>({ type: 'action' });
  const limitsOn = !!p.writingPlan?.on;
  const [side, setSide] = useState<'title' | 'scenes' | 'characters' | 'drafts' | 'notes' | 'limits'>(() => (limitsOn ? 'limits' : 'scenes'));
  const [budgetPlan, setBudgetPlan] = useState(false);
  const [sceneQuery,setSceneQuery]=useState('');
  useEffect(() => { if (!limitsOn && side === 'limits') setSide('scenes'); }, [limitsOn, side]);

  // A draft a day while writing (when the script changed since the last one).
  useEffect(() => {
    const check = async () => {
      session.flush();
      const cur = useStore.getState().project;
      if (cur && canEdit('drafts') && await dailyDraftDue(cur)) await saveDraft(`Daily — ${new Date().toLocaleDateString()}`, { auto: 'daily' });
    };
    const t = setTimeout(() => void check(), 5000);
    const iv = setInterval(() => void check(), 30 * 60_000);
    return () => { clearTimeout(t); clearInterval(iv); };
  }, [p.id]);

  const sceneMenu = (s: DerivedScene, at?: { x: number; y: number }) => {
    const variants = (p.sceneVariants ?? []).filter((v) => v.sceneId === s.id);
    const ro = !canEdit('sceneVariants');
    openActions(`${s.number}. ${s.heading}`, [
      { label: 'Go to scene', run: () => jumpTo(s.id) },
      ...(onOpenPlan ? [{ label: 'Open in Plan', run: () => onOpenPlan(s.id) }] : []),
      ...(ro ? [] : [{ label: 'Save as a variant…', run: async () => {
        const name = await askText('Save this version of the scene', { initial: `Version ${variants.length + 2}`, confirmLabel: 'Save variant', message: 'Keeps the scene exactly as it is now under this name. Rewrite freely; switch back any time.' });
        if (name?.trim()) { if (!p.sceneVariantActive?.[s.id] && !variants.length) update((d) => { (d.sceneVariantActive ??= {})[s.id] = 'Original'; }, null); saveVariant(s.id, name.trim()); }
      } }]),
      ...(variants.length && !ro ? [{ label: `Switch version (now: ${p.sceneVariantActive?.[s.id] ?? 'Original'})`, items: variants.map((v) => ({ label: v.name, run: () => switchVariant(v.id) })) }] : []),
      ...(variants.length && !ro ? [{ label: 'Delete a variant…', items: variants.map((v) => ({ label: v.name, danger: true, run: async () => { if (await askConfirm(`Delete variant “${v.name}”?`)) update((d) => { d.sceneVariants = (d.sceneVariants ?? []).filter((x) => x.id !== v.id); }, 'Delete variant'); } })) }] : []),
    ], at);
  };
  const [findOpen, setFindOpen] = useState(false);
  // Story structure beats, placed before the scene each one lands in.
  const fw = FRAMEWORKS.find((f) => f.id === p.structure?.frameworkId);
  const beatsAt = new Map<string, ReturnType<typeof placeBeats>>();
  if (fw) for (const pb of placeBeats(fw, d)) if (pb.sceneId) beatsAt.set(pb.sceneId, [...(beatsAt.get(pb.sceneId) ?? []), pb]);

  const onState = (s: EditorState) => {
    const $f = s.selection.$from;
    const type = ($f.depth ? $f.node(1).type.name : 'action') as ElementType;
    // Find the heading above the cursor for the scene highlight.
    let sceneId: string | undefined;
    const idx = $f.index(0);
    for (let i = Math.min(idx, s.doc.childCount - 1); i >= 0; i--) {
      const n = s.doc.child(i);
      if (n.type.name === 'sceneHeading') { sceneId = n.attrs.sceneId; break; }
    }
    setCurrent((c) => (c.type === type && c.sceneId === sceneId ? c : { type, sceneId }));
  };

  const jumpTo = (sceneId: string) => {
    session.run((s) => {
      let pos = -1;
      s.doc.forEach((n, off) => { if (pos < 0 && n.attrs.sceneId === sceneId) pos = off + 1; });
      if (pos < 0) return null;
      return s.tr.setSelection(TextSelection.create(s.doc, pos)).scrollIntoView();
    });
    session.focus();
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-scene-id="${sceneId}"]`);
      el?.scrollIntoView({ block: 'center' });
    });
  };

  const shortcut = (t: ElementType) => ELEMENT_SHORTCUTS.find(([, x]) => x === t)?.[0].replace('Mod', navigator.platform.includes('Mac') ? '⌘' : 'Ctrl');

  return (
    <div className="write-tab with-side" style={navigatorWidth ? { '--workspace-panel-width': `${Math.max(180, Math.min(420, navigatorWidth))}px` } as React.CSSProperties : undefined}>
      {budgetPlan && <StartFromBudget onClose={() => { setBudgetPlan(false); setSide('limits'); }} />}
      <aside className="side" data-panel="Scenes & characters" data-panel-pick>
        <div className="side-tabs keep-open">
          {(['title', 'scenes', 'characters', 'drafts', 'notes', ...(limitsOn ? ['limits'] as const : [])] as const).map((s) => (
            <button key={s} className={`side-tab-${s}${side === s ? ' active' : ''}`} onClick={() => setSide(s)}>{s[0].toUpperCase() + s.slice(1)}</button>
          ))}
        </div>
        {side === 'title' && <TitleLogoControls />}
        {side === 'scenes' && (
          <><div className="ui2-scene-search"><input type="search" placeholder="Find a scene…" aria-label="Search screenplay scenes" value={sceneQuery} onChange={e=>setSceneQuery(e.target.value)}/></div><ol className="scene-nav">
            {d.scenes.filter(s=>`${s.number} ${s.heading}`.toLowerCase().includes(sceneQuery.trim().toLowerCase())).map((s) => [
              ...(beatsAt.get(s.id) ?? []).map((pb) => <li key={`b${s.id}${pb.beat.name}`} className="beat-marker" title={pb.beat.what}><span>◆ {pb.beat.name}</span><span className="muted small">{pb.label}</span></li>),
              <SceneItem key={s.id} s={s} strip={stripColor(p, s)} active={current.sceneId === s.id} variants={(p.sceneVariants ?? []).filter((v) => v.sceneId === s.id).length}
                onGo={() => jumpTo(s.id)} onMenu={(at) => sceneMenu(s, at)} />,
            ])}
          </ol></>
        )}
        {side === 'characters' && (
          <ul className="char-list">
            {d.characters.map((c) => (
              <li key={c.name}><b>{c.name}</b><span className="muted small">{c.lines} lines · {c.sceneIds.length} scenes</span></li>
            ))}
            {!d.characters.length && <li className="muted">Characters appear as you write character cues.</li>}
          </ul>
        )}
        {side === 'drafts' && <DraftsPanel />}
        {side === 'limits' && <LimitsPanel onGo={jumpTo} />}
        {side === 'notes' && (
          <textarea className="notes" value={p.notes} placeholder="Project notes…" onChange={(e) => update((dr) => { dr.notes = e.target.value; }, null)} />
        )}
      </aside>
        {onResizeNavigator && <div className="navigator-resizer" role="separator" aria-label="Resize scene navigator" aria-orientation="vertical" aria-valuemin={180} aria-valuemax={420} aria-valuenow={navigatorWidth ?? 240} tabIndex={0}
          onPointerDown={e => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, width: e.currentTarget.parentElement!.querySelector('aside.side')!.getBoundingClientRect().width }; }}
          onPointerMove={e => { if (drag.current) onResizeNavigator(Math.round(Math.max(180, Math.min(420, drag.current.width + e.clientX - drag.current.x)))); }}
          onPointerUp={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
          onKeyDown={e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); onResizeNavigator(Math.max(180, Math.min(420, (navigatorWidth ?? 240) + (e.key === 'ArrowLeft' ? -10 : 10)))); } }} />}
      {side === 'title' ? (
        <section className="main"><div className="toolbar"><button className="workspace-back" onClick={() => setSide('scenes')}>← Back to screenplay</button></div><TitlePageEditor /></section>
      ) : (
      <section className="main">
        <div className="toolbar element-bar screenplay-tools">
          {BAR.map((t) => (
            <button key={t} className={current.type === t ? 'active script-element' : 'script-element'} aria-pressed={current.type === t} title={shortcut(t) ? `${ELEMENT_LABELS[t]} (${shortcut(t)})` : ELEMENT_LABELS[t]}
              onMouseDown={(e) => e.preventDefault()} onClick={() => { session.run((s) => { let tr = null; setElementType(t)(s, (x) => { tr = x; }); return tr; }); session.focus(); }}>
              {ELEMENT_LABELS[t]}
            </button>
          ))}
          <span className="spacer" />
          {onOpenPlan && <button onClick={() => onOpenPlan(current.sceneId)}>Open in Plan</button>}
          <button onClick={() => setFindOpen(true)} title="Find & replace (Ctrl+F)" aria-label="Find and replace">Find</button>
          <More always label="Script tools">
          <RefLink page="format" />
          <button onClick={() => setSide('title')}>Title page</button>
          {canEdit('writingPlan') && (p.writingPlan && !limitsOn
            ? <button onClick={() => { update((dr) => { dr.writingPlan!.on = true; }, 'Show writing limits'); setSide('limits'); }} title="Show the Limits tab again">Writing to a budget</button>
            : !p.writingPlan && <button onClick={() => setBudgetPlan(true)} title="Turn an amount of money into limits to write within: shoot days, locations, speaking roles, pages">Writing to a budget…</button>)}
          <label className="check" title="Lock scene numbers so new scenes get A/B numbers">
            <input type="checkbox" checked={p.sceneNumbersLocked} onChange={(e) => {
              const lock = e.target.checked;
              session.flush();
              if (lock) {
                // Write the current auto numbers into the headings.
                session.run((s) => {
                  const tr = s.tr;
                  let i = 0;
                  s.doc.forEach((n, off) => {
                    if (n.type.name === 'sceneHeading') {
                      const num = d.scenes[i++]?.number;
                      tr.setNodeMarkup(off, undefined, { ...n.attrs, number: num ?? null });
                    }
                  });
                  return tr;
                });
              } else {
                session.run((s) => {
                  const tr = s.tr;
                  s.doc.forEach((n, off) => { if (n.type.name === 'sceneHeading') tr.setNodeMarkup(off, undefined, { ...n.attrs, number: null }); });
                  return tr;
                });
              }
              session.flush();
              update((dr) => { dr.sceneNumbersLocked = lock; }, lock ? 'Lock scene numbers' : 'Unlock scene numbers');
            }} /> Lock numbers
          </label>
          </More>
        </div>
        <div className="editor-scroll" onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === 'f') { e.preventDefault(); setFindOpen(true); } }}>
          <ScriptEditor onState={onState} />
        </div>
        <footer className="statusbar">
          <span>{ELEMENT_LABELS[current.type]}</span>
          <span>{d.pageCount} pages</span>
          <span>{d.scenes.length} scenes</span>
          <span>{d.characters.length} characters</span>
          <span>{d.wordCount.toLocaleString()} words</span>
          {p.revision && <span className="rev-status" title="Production revisions: changes are marked * in the margin"><i className="rev-swatch" style={{ background: colorInfo(p.revision.color).hex }} />{colorInfo(p.revision.color).label} revision</span>}
          <span className="muted">Tab: change element · Enter: next element · {navigator.platform.includes('Mac') ? '⌘' : 'Ctrl+'}1–8: element types</span>
        </footer>
      </section>
      )}
      {findOpen && <FindReplace onClose={() => setFindOpen(false)} />}
    </div>
  );
}

function SceneItem({ s, strip, active, variants, onGo, onMenu }: { s: DerivedScene; strip: string; active: boolean; variants: number; onGo: () => void; onMenu: (at?: { x: number; y: number }) => void }) {
  const lp = useLongPress((pos) => onMenu(pos));
  return (
    <li {...lp} className={active ? 'active' : ''} style={{ '--strip': strip } as React.CSSProperties} title={s.heading || undefined} onClick={onGo} onContextMenu={(e) => { e.preventDefault(); onMenu({ x: e.clientX, y: e.clientY }); }}>
      <span className="num">{s.number}</span>
      <span className="h">{s.heading || '(untitled scene)'}</span>
      {variants > 0 && <span className="variant-badge" title={`${variants} other version${variants > 1 ? 's' : ''} — right-click or long-press to switch`}>⑂{variants}</span>}
      <span className="muted small">{formatEighths(s.eighths)}</span>
    </li>
  );
}


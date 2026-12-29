import { useEffect, useMemo, useRef, useState } from 'react';
import { DurationInput, LensInput } from '../components/NumberInput';
import type { EditorState } from 'prosemirror-state';
import { ScriptEditor } from '../components/ScriptEditor';
import { session } from '../script/session';
import { useDerived, useProject, useStore, getDerived } from '../store/project';
import { sceneAt, selectedText, addShotMark, removeShotMarks } from '../script/tagging';
import { ShotImportDialog, type ImportedShot } from './ShotImportDialog';
import { canWrite } from '../sync/state';
import { coverageRanges, type Coverage } from '../script/coverage';
import { linedScriptVisible } from '../ui/linedScriptVisibility';
import { useNarrow, useTouch } from '../ui/responsive';
import { useSplit } from '../ui/useSplit';
import { schema } from '../script/schema';
import { derive } from '../script/derive';
import { newId } from '../model/ids';
import type { DerivedScene, Shot } from '../model/types';
import { askText } from '../components/dialogs';
import { deletedToast } from '../components/deleted';
import { addSceneToScript } from '../script/scenes';
import { SHOT_TYPES, ANGLES, LENSES, MOVES, EQUIPMENT, FOCUS, LIGHTING, SOUND, PRIORITIES, SHOT_COLORS } from '../model/defaults';
import { Select, Modal, Field, toast } from '../components/common';
import { download, safeName } from '../io/files';
import { MoreMenu } from '../components/More';
import { LongPress } from '../components/ActionSheet';
import { shotListCsv, shotListXlsx } from '../io/reports';
import { stripColor } from '../schedule/engine';
import { syncPlanGear } from '../budget/gear';
import { ShotPdfDialog } from './ShotPdfDialog';

export function blankShot(sceneId: string | null, order: number, shotNumber: string): Shot {
  return {
    id: newId(), sceneId, order, shotNumber, setup: '', name: '', subject: '', shotType: '', angle: '', lens: '', move: '',
    equipment: '', focus: '', lighting: '', sound: '', vfx: '', action: '', duration: '', priority: '', notes: '', quote: '',
    color: SHOT_COLORS[order % SHOT_COLORS.length],
  };
}

export function ShotsTab({ scene, onSceneChange, selectedShotId, onSelectShot, onAddPanel, split, jump }: { jump?: { sceneId: string }; scene?: string; onSceneChange?: (id: string) => void; selectedShotId?: string; onSelectShot?: (id: string) => void; onAddPanel?: (shotId: string) => void; split?: boolean } = {}) {
  const p = useProject();
  const d = useDerived();
  const update = useStore((s) => s.update);
  const [importing, setImporting] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [lining, setLining] = useState(false);
  const [coverageShot, setCoverageShot] = useState('');
  const [activeCoverage, setActiveCoverage] = useState<Coverage | null>(null);
  const showScript = linedScriptVisible(split);
  const narrow = useNarrow();
  const touch = useTouch();
  const divider = useSplit('opengate.shotListSize', narrow, 'Resize the shot list');
  const [sel, setSel] = useState<{ from: number; to: number; text: string; sceneId?: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState({ scene: '', type: '', priority: '', q: '' });
  const sceneFilter = scene ?? filter.scene;
  const listRef = useRef<HTMLDivElement>(null);
  const [listWidth, setListWidth] = useState(Infinity);
  useEffect(() => {
    if (!listRef.current || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setListWidth(e.contentRect.width));
    ro.observe(listRef.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!jump || sceneFilter) return;
    const target = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-shot-scene]') ?? [])].find(el => el.dataset.shotScene === jump.sceneId);
    target?.scrollIntoView?.({ block: 'start', inline: 'nearest' });
  }, [jump, sceneFilter]);
  function chooseScene(id: string) {
    if (onSceneChange) onSceneChange(id);
    else setFilter((current) => ({ ...current, scene: id }));
  }
  const [dragId, setDragId] = useState<string | null>(null);

  // A shot belongs to the scene its script anchor is in; otherwise to the scene it was created for.
  const sceneOf = useMemo(() => {
    const m = new Map<string, string>();
    d.scenes.forEach((s) => s.shotIds.forEach((id) => m.set(id, s.id)));
    return (sh: Shot) => m.get(sh.id) ?? sh.sceneId;
  }, [d]);

  const onState = (s: EditorState) => {
    if (s.selection.empty) { setSel(null); return; }
    const text = selectedText(s);
    setSel({ from: s.selection.from, to: s.selection.to, text, sceneId: sceneAt(s, s.selection.from) });
  };

  const coverageChoices = p.shots.filter((shot) => sceneOf(shot) === (sel?.sceneId ?? null));
  function changeCoverage(range: Coverage, replacement?: { from: number; to: number }) {
    const state = session.state;
    if (!state || !canWrite('script')) return;
    const live = coverageRanges(state.doc).find((line) => line.shotId === range.shotId && line.from === range.from && line.to === range.to);
    if (!live) { setActiveCoverage(null); return; }
    session.run((s) => {
      const mark = schema.marks.shotRef.create({ shotId: range.shotId });
      const tr = s.tr.removeMark(range.from, range.to, mark);
      return replacement ? tr.addMark(replacement.from, replacement.to, mark) : tr;
    });
    setActiveCoverage(null);
  }

  function importShots(rows: ImportedShot[]) {
    update((draft) => {
      const groups = new Map<string | null, { order: number; numbers: Set<string> }>();
      const group = (id: string | null) => {
        let entry = groups.get(id);
        if (!entry) {
          entry = { order: 0, numbers: new Set() };
          groups.set(id, entry);
        }
        return entry;
      };
      for (const shot of draft.shots) {
        const id = sceneOf(shot);
        const entry = group(id && d.sceneById.has(id) ? id : null);
        entry.order = Math.max(entry.order, shot.order + 1);
        entry.numbers.add(shot.shotNumber.trim().toLowerCase());
      }
      for (const { sceneId, fields } of rows) {
        if (fields.shotNumber) group(sceneId).numbers.add(fields.shotNumber.toLowerCase());
      }
      for (const { sceneId, fields } of rows) {
        const entry = group(sceneId);
        const prefix = sceneId ? d.sceneById.get(sceneId)?.number : undefined;
        let index = entry.order + 1;
        let generated = `${prefix ? prefix + '-' : ''}${index}`;
        while (entry.numbers.has(generated.toLowerCase())) generated = `${prefix ? prefix + '-' : ''}${++index}`;
        const shotNumber = fields.shotNumber || generated;
        entry.numbers.add(shotNumber.toLowerCase());
        draft.shots.push({ ...blankShot(sceneId, entry.order++, shotNumber), ...fields, shotNumber });
      }
    }, 'Import shot list');
    setFilter({ scene: '', type: '', priority: '', q: '' });
    setImporting(false);
  }

  const nextNumber = (sceneId: string | null) => {
    const sc = sceneId ? d.sceneById.get(sceneId) : undefined;
    const n = p.shots.filter((x) => sceneOf(x) === sceneId).length;
    return `${sc?.number ?? ''}${String.fromCharCode(65 + (n % 26))}`;
  };

  const addShot = (forScene: string | null, fromSel = false) => {
    let sceneId = forScene;
    let range: { from: number; to: number; text: string } | null = null;
    if (fromSel) {
      session.syncSelection();
      const st = session.state;
      if (!st || st.selection.empty) return;
      range = { from: st.selection.from, to: st.selection.to, text: selectedText(st) };
      sceneId = sceneAt(st, st.selection.from) ?? null;
    }
    const order = p.shots.filter((x) => sceneOf(x) === sceneId).length;
    const shot = blankShot(sceneId, order, nextNumber(sceneId));
    if (range) {
      shot.quote = range.text.slice(0, 300);
      shot.name = range.text.split(/\s+/).slice(0, 8).join(' ');
      addShotMark(shot.id, range.from, range.to);
    }
    update((dr) => { dr.shots.push(shot); }, 'Add shot');
    setEditing(shot.id);
  };

  const setField = (id: string, k: keyof Shot, v: string, label: string | null = null) => update((dr) => { const shot = dr.shots.find((s) => s.id === id); if (shot) (shot as unknown as Record<string, string>)[k] = v; }, label);

  const remove = (id: string) => {
    removeShotMarks(id);
    // Its storyboard frames and OpenPlot shot diagram go too (and Gear Manifest updates).
    update((dr) => {
      dr.shots = dr.shots.filter((s) => s.id !== id);
      dr.storyboard = dr.storyboard.filter((f) => f.shotId !== id);
      for (const pl of dr.plans ?? []) if (pl.shots) delete pl.shots[id];
      syncPlanGear(dr);
    }, 'Delete shot');
    deletedToast('shot');
  };

  const reorder = (dragged: string, target: string) => {
    if (dragged === target) return;
    update((dr) => {
      const t = dr.shots.find((s) => s.id === target)!;
      const sid = sceneOf(t as Shot);
      const list = dr.shots.filter((s) => sceneOf(s as Shot) === sid).sort((a, b) => a.order - b.order);
      const from = list.findIndex((s) => s.id === dragged);
      const to = list.findIndex((s) => s.id === target);
      if (from < 0 || to < 0) return;
      const [m] = list.splice(from, 1);
      list.splice(to, 0, m);
      list.forEach((s, i) => { s.order = i; });
    }, 'Reorder shots');
  };

  const matches = (sh: Shot) => (!filter.type || sh.shotType.split('/').includes(filter.type)) && (!filter.priority || sh.priority === filter.priority)
    && (!filter.q || JSON.stringify(sh).toLowerCase().includes(filter.q.toLowerCase()));
  const unassigned = p.shots.filter((sh) => { const s = sceneOf(sh); return !s || !d.sceneById.has(s); });
  // Shots can exist before there's a script: they sit in "No scene" until you give them one.
  const groups: { scene: DerivedScene | null; shots: Shot[] }[] = [
    ...d.scenes.filter((s) => !sceneFilter || s.id === sceneFilter).map((s) => ({
      scene: s as DerivedScene | null,
      shots: p.shots.filter((sh) => sceneOf(sh) === s.id).filter(matches).sort((a, b) => a.order - b.order),
    })),
    ...(!sceneFilter || sceneFilter === 'none' ? [{ scene: null, shots: unassigned.filter(matches).sort((a, b) => a.order - b.order) }] : []),
  ].filter((g) => g.scene || g.shots.length || !d.scenes.length);
  const hasDescriptions = groups.some((g) => g.shots.some((sh) => sh.name.trim() !== '' || sh.quote.trim() !== ''));
  // The table needs about 680px, or more with descriptions or finger-sized controls. With less, or on an upright
  // iPad, each shot becomes a card (levi.css): one line of details, then two, then a tall one.
  const cards = narrow || (showScript && listWidth < (hasDescriptions || touch ? 820 : 680));
  const cardClass = !cards ? '' : listWidth < 400 ? ' shot-cards shot-cards-slim' : listWidth < 640 ? ' shot-cards shot-cards-mid' : ' shot-cards';
  const shotColGroup = (
    <colgroup>
      <col className="c-sel" /><col className="c-num" /><col className="c-desc" />
      <col className="c-type" /><col className="c-angle" /><col className="c-lens" />
      <col className="c-move" /><col className="c-subject" /><col className="c-dur" />
      <col className="c-prio" /><col className="c-act" />
    </colgroup>
  );
  const editShot = p.shots.find((s) => s.id === editing);

  return (
    <div className={`shots-tab ${showScript ? 'split' : ''}`} style={showScript ? { '--list-size': `${divider.size}%` } as React.CSSProperties : undefined}>
      {importing && <ShotImportDialog scenes={d.scenes} existing={p.shots} sceneOf={sceneOf} onClose={() => setImporting(false)} onImport={importShots} />}
      {lining && <Modal title="Line existing shot" onClose={() => setLining(false)} footer={
        <button className="primary" disabled={!sel || !coverageChoices.some((shot) => shot.id === coverageShot)} onClick={() => {
          if (!sel || !canWrite('script')) return;
          if (activeCoverage?.shotId === coverageShot) changeCoverage(activeCoverage, sel);
          else addShotMark(coverageShot, sel.from, sel.to);
          setLining(false);
        }}>{activeCoverage?.shotId === coverageShot ? 'Replace coverage line' : 'Add coverage line'}</button>
      }>
        <p>{sel?.text}</p>
        <Field label="Shot">
          <select value={coverageShot} onChange={(event) => setCoverageShot(event.target.value)}>
            <option value="">Choose a shot</option>
            {coverageChoices.map((shot) => <option key={shot.id} value={shot.id}>{shot.shotNumber} {shot.name || shot.action}</option>)}
          </select>
        </Field>
        {!coverageChoices.length && <p>Add a shot to this scene first.</p>}
      </Modal>}
      {showScript && (
        <section className="script-pane">
          <div className="toolbar">
            <span className="muted small">{sel ? `“${sel.text.slice(0, 40)}${sel.text.length > 40 ? '…' : ''}”` : 'Select screenplay text to line a shot'}</span>
            <span className="spacer" />
            {activeCoverage && <button disabled={!canWrite('script')} onClick={() => changeCoverage(activeCoverage)}>Remove selected line</button>}
            <button disabled={!sel || !canWrite('script')} onMouseDown={(event) => event.preventDefault()} onClick={() => {
              setCoverageShot(activeCoverage?.shotId ?? '');
              setLining(true);
            }}>Line existing shot…</button>
            <button className="primary" disabled={!sel || !canWrite('script')} onMouseDown={(e) => { e.preventDefault(); addShot(null, true); }}>✦ Mark as Shot</button>
          </div>
          <div className="editor-scroll compact">
            <ScriptEditor className="show-shots lined-script" onState={onState} onClickShot={(id) => setEditing(id)}
              onClickCoverage={(line) => setActiveCoverage(line)} activeCoverage={activeCoverage} />
          </div>
        </section>
      )}
      {showScript && <div {...divider.handle} />}
      <section className="list-pane">
        <div className="toolbar shot-list-toolbar">
          {!onSelectShot && <select aria-label="Scene" value={sceneFilter} onChange={(e) => chooseScene(e.target.value)}>
            <option value="">All scenes</option>
            {d.scenes.map((s) => <option key={s.id} value={s.id}>{s.number}. {s.heading}</option>)}
            <option value="none">No scene</option>
          </select>}
          <input className="shot-search" aria-label="Search shots" placeholder="Search shots…" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} />
          <MoreMenu label="Shot filters" icon="Filters ▾" buttonClassName="shot-menu-trigger">
          <Select value={filter.type} options={SHOT_TYPES} placeholder="Any type" onChange={(v) => setFilter({ ...filter, type: v })} />
          <Select value={filter.priority} options={PRIORITIES} placeholder="Any priority" onChange={(v) => setFilter({ ...filter, priority: v })} />
          <button onClick={() => setFilter((f) => ({ ...f, type: '', priority: '', q: '' }))}>Clear shot filters</button>
          </MoreMenu>
          <span className="muted small shot-count">{groups.reduce((sum, g) => sum + g.shots.length, 0)} / {p.shots.length} shots</span>
          <MoreMenu label="Shot list actions" icon="Actions ▾" buttonClassName="shot-menu-trigger">
          <button disabled={!canWrite('shots')} onClick={() => setImporting(true)}>Import shots…</button>
          <button onClick={async () => {
            const h = await askText('New scene', { placeholder: 'INT. LOCATION - DAY', confirmLabel: 'Add scene', message: 'Adds a scene heading to the end of the screenplay, so it shows up everywhere.' });
            if (h?.trim()) addSceneToScript(h);
          }}>+ Scene</button>
          <button disabled={!p.scriptDoc || !p.shots.length} onClick={async () => {
            try {
              session.flush();
              const project = useStore.getState().project;
              if (!project) return;
              const { screenplayPdfAsync } = await import('../pdf/screenplayPdf');
              (await screenplayPdfAsync(project, derive(project.scriptDoc, project.sceneNumbersLocked), { lined: true })).save(`${safeName(project.title)} - lined script.pdf`);
            } catch (err) { toast((err as Error).message); }
          }}>Export lined script PDF</button>
          <button onClick={() => download(`${safeName(p.title)} - shot list.csv`, shotListCsv(p, getDerived()), 'text/csv')}>CSV</button>
          <button onClick={async () => download(`${safeName(p.title)} - shot list.xlsx`, await shotListXlsx(p, getDerived()))}>Excel</button>
          <button disabled={!p.shots.length} onClick={() => setPdfOpen(true)}>PDF…</button>
          </MoreMenu>
        </div>
        <div className={`shot-groups${cardClass}`} ref={listRef}>
          {!d.scenes.length && <p className="muted small">No script yet — add shots below, or add scenes with “+ Scene”. They'll line up with the script when you write or import it.</p>}
          {groups.some((g) => g.shots.length > 0) && (
            // One header row for the whole list (desktop/tablet). Per-scene header rows below remain for the phone card layout.
            <table className={`table shots shots-head${hasDescriptions ? '' : ' shots-no-desc'}`} aria-hidden="true">{shotColGroup}<thead><tr><th /><th>#</th><th>Description</th><th>Type</th><th>Angle</th><th>Lens</th><th>Move</th><th>Subject</th><th>Dur.</th><th>Priority</th><th /></tr></thead></table>
          )}
          {groups.map(({ scene, shots }) => (
            <div key={scene?.id ?? 'none'} className={`shot-group${shots.length ? '' : ' is-empty'}`} style={scene ? ({ '--strip': stripColor(p, scene) } as React.CSSProperties) : undefined} data-shot-scene={scene?.id ?? 'none'} onDoubleClick={(e) => { const t = e.target as HTMLElement; if (!t.closest('tr, button, input, select')) addShot(scene?.id ?? null); }} title="Double-click to add a shot">
              <div className="shot-group-head">
                {scene ? <><b>{scene.number}</b> <span>{scene.heading}</span></> : <><b>No scene</b> <span className="muted">Shots not tied to a scene yet — pick one under ⋯</span></>}
                <span className="muted small shot-count-n">{shots.length === 0 ? 'No shots' : shots.length === 1 ? '1 shot' : `${shots.length} shots`}</span>
                <button className="small" onClick={() => addShot(scene?.id ?? null)}>+ Shot</button>
              </div>
              {shots.length > 0 && (
                <table className={`table shots cards-on-phone${hasDescriptions ? '' : ' shots-no-desc'}`}>
                  {shotColGroup}
                  <thead><tr><th /><th>#</th><th>Description</th><th>Type</th><th>Angle</th><th>Lens</th><th>Move</th><th>Subject</th><th>Dur.</th><th>Priority</th><th /></tr></thead>
                  <tbody>
                    {shots.map((sh, i) => (
                      <LongPress as="tr" key={sh.id} className={selectedShotId === sh.id ? 'plan-linked' : undefined} data-plan-shot={onSelectShot ? sh.id : undefined} title={`Shot ${sh.shotNumber || ''} ${sh.name || ''}`.trim()} actions={() => [
                        { label: 'Move up', disabled: i === 0, run: () => reorder(sh.id, shots[i - 1].id) },
                        { label: 'Move down', disabled: i === shots.length - 1, run: () => reorder(sh.id, shots[i + 1].id) },
                        ...(onAddPanel ? [{ label: 'Add storyboard panel', run: () => onAddPanel(sh.id) }] : []),
                        { label: 'Delete shot', danger: true, run: () => remove(sh.id) },
                      ]} draggable onDragStart={() => setDragId(sh.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (dragId) reorder(dragId, sh.id); setDragId(null); }}>
                        <td>{onSelectShot ? <button type="button" className="icon-btn plan-select-shot" aria-label={`Select shot ${sh.shotNumber || sh.name}`} aria-pressed={selectedShotId === sh.id} onClick={() => onSelectShot(sh.id)}>◉</button> : <span className="grip" style={{ background: sh.color }} title="Drag to reorder" />}</td>
                        <td><input className="w-sm" value={sh.shotNumber} onChange={(e) => setField(sh.id, 'shotNumber', e.target.value)} /></td>
                        <td><input value={sh.name} placeholder={sh.quote.slice(0, 40)} onChange={(e) => setField(sh.id, 'name', e.target.value)} /></td>
                        <td><Select value={sh.shotType} options={SHOT_TYPES.map((t) => t.code)} onChange={(v) => setField(sh.id, 'shotType', v, 'Edit shot')} /></td>
                        <td><Select value={sh.angle} options={ANGLES} onChange={(v) => setField(sh.id, 'angle', v, 'Edit shot')} /></td>
                        <td><LensInput value={sh.lens} options={LENSES} onChange={(v) => setField(sh.id, 'lens', v)} /></td>
                        <td><Select value={sh.move} options={MOVES} onChange={(v) => setField(sh.id, 'move', v, 'Edit shot')} /></td>
                        <td><input value={sh.subject} onChange={(e) => setField(sh.id, 'subject', e.target.value)} /></td>
                        <td><DurationInput compact className="w-sm" value={sh.duration} onChange={(v) => setField(sh.id, 'duration', v)} /></td>
                        <td><Select value={sh.priority} options={PRIORITIES} onChange={(v) => setField(sh.id, 'priority', v, 'Edit shot')} /></td>
                        <td className="actions">
                          {onAddPanel && <button className="icon-btn" title="Add storyboard panel to this shot" aria-label={`Add storyboard panel to shot ${sh.shotNumber || sh.name}`} onClick={() => onAddPanel(sh.id)}>⊞</button>}
                          <button className="icon-btn" title="All fields" onClick={() => setEditing(sh.id)}>⋯</button>
                          <button className="icon-btn" title="Delete" onClick={() => remove(sh.id)}>×</button>
                        </td>
                      </LongPress>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}
        </div>
      </section>
      {pdfOpen && <ShotPdfDialog onClose={() => setPdfOpen(false)} />}
      {editShot && (
        <Modal title={`Shot ${editShot.shotNumber}`} onClose={() => setEditing(null)} wide footer={
          <><button onClick={() => { remove(editShot.id); setEditing(null); }}>Delete shot</button><button className="primary" onClick={() => setEditing(null)}>Done</button></>
        }>
          <div className="form-grid">
            <Field label="Scene">
              <select value={sceneOf(editShot) ?? ''} onChange={(e) => update((dr) => { const s = dr.shots.find((x) => x.id === editShot.id)!; s.sceneId = e.target.value || null; }, 'Move shot')}>
                <option value="">—</option>
                {d.scenes.map((s) => <option key={s.id} value={s.id}>{s.number}. {s.heading}</option>)}
              </select>
            </Field>
            <Field label="Shot #"><input value={editShot.shotNumber} onChange={(e) => setField(editShot.id, 'shotNumber', e.target.value)} /></Field>
            <Field label="Setup"><input value={editShot.setup} onChange={(e) => setField(editShot.id, 'setup', e.target.value)} /></Field>
            <Field label="Description" wide><input value={editShot.name} onChange={(e) => setField(editShot.id, 'name', e.target.value)} /></Field>
            <Field label="Subject / character"><input value={editShot.subject} onChange={(e) => setField(editShot.id, 'subject', e.target.value)} /></Field>
            <Field label="Shot type"><Select value={editShot.shotType} options={SHOT_TYPES} onChange={(v) => setField(editShot.id, 'shotType', v, 'Edit shot')} /></Field>
            <Field label="Angle"><Select value={editShot.angle} options={ANGLES} onChange={(v) => setField(editShot.id, 'angle', v, 'Edit shot')} /></Field>
            <Field label="Lens"><LensInput value={editShot.lens} options={LENSES} onChange={(v) => setField(editShot.id, 'lens', v)} /></Field>
            <Field label="Camera move"><Select value={editShot.move} options={MOVES} onChange={(v) => setField(editShot.id, 'move', v, 'Edit shot')} /></Field>
            <Field label="Equipment"><Select value={editShot.equipment} options={EQUIPMENT} onChange={(v) => setField(editShot.id, 'equipment', v, 'Edit shot')} /></Field>
            <Field label="Focus"><Select value={editShot.focus} options={FOCUS} onChange={(v) => setField(editShot.id, 'focus', v, 'Edit shot')} /></Field>
            <Field label="Lighting"><Select value={editShot.lighting} options={LIGHTING} onChange={(v) => setField(editShot.id, 'lighting', v, 'Edit shot')} /></Field>
            <Field label="Sound"><Select value={editShot.sound} options={SOUND} onChange={(v) => setField(editShot.id, 'sound', v, 'Edit shot')} /></Field>
            <Field label="VFX / SFX"><input value={editShot.vfx} onChange={(e) => setField(editShot.id, 'vfx', e.target.value)} /></Field>
            <Field label="Est. duration"><DurationInput value={editShot.duration} onChange={(v) => setField(editShot.id, 'duration', v)} /></Field>
            <Field label="Priority"><Select value={editShot.priority} options={PRIORITIES} onChange={(v) => setField(editShot.id, 'priority', v, 'Edit shot')} /></Field>
            <Field label="Action" wide><textarea rows={2} value={editShot.action} onChange={(e) => setField(editShot.id, 'action', e.target.value)} /></Field>
            <Field label="Director notes" wide><textarea rows={2} value={editShot.notes} onChange={(e) => setField(editShot.id, 'notes', e.target.value)} /></Field>
            {editShot.quote && <Field label="Script text" wide><blockquote className="quote">{editShot.quote}</blockquote></Field>}
          </div>
        </Modal>
      )}
    </div>
  );
}



import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from '../components/common';
import { LensInput } from '../components/NumberInput';
import { deletedToast } from '../components/deleted';
import { LENSES, MOVES, SHOT_TYPES } from '../model/defaults';
import { newId } from '../model/ids';
import type { DerivedScene, Project, Shot, StoryboardFrame } from '../model/types';
import { stripColor } from '../schedule/engine';
import { storyboardPanels, type Panel } from '../script/storyboard';
import { putMedia, useMediaUrl } from '../store/media';
import { useDerived, useProject, useStore } from '../store/project';
import { canWrite, useSync } from '../sync/state';
import { FrameEditor } from './storyboard/FrameEditor';
import { prepareImage } from './storyboard/images';
import { formatOf, ghostAlpha } from './storyboard/formats';
import { blankShot } from './ShotsTab';
import { canDropImage, droppedImages, StoryboardTab } from './StoryboardTab';

// Shots, picture first (new look): one frame fills the screen, the rest of the scene sits underneath.
// It reads and writes the same shots and storyboard frames as the Shot List and the Storyboard page.
// No picture yet? The frame becomes a card in the scene's stripboard colour.

const NO_SCENE = 'none';
const panelKey = (x: Panel) => x.frame?.id ?? `shot:${x.shot.id}`;
const hasPicture = (f?: StoryboardFrame) => !!(f?.imageId || f?.drawingId || f?.ghosts?.length);
export const shotTitle = (s: Shot) => s.subject.trim() || s.name.trim() || s.action.trim() || 'Untitled shot';

/** The next free shot letter in a scene: 3A, 3B … 3Z, 3AA. Skips numbers already used. */
export function nextShotNumber(p: Project, sceneId: string | null, sceneNumber = ''): string {
  const used = new Set(p.shots.filter((s) => (s.sceneId ?? null) === sceneId).map((s) => s.shotNumber.toUpperCase()));
  for (let i = 0; ; i++) {
    const letters = (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
    if (!used.has(`${sceneNumber}${letters}`.toUpperCase())) return `${sceneNumber}${letters}`;
  }
}

export function FilmShots({ jump }: { jump?: { sceneId: string } }) {
  const p = useProject();
  const d = useDerived();
  const update = useStore((s) => s.update);
  useSync((s) => s.write);
  const canBoard = canWrite('storyboard');
  const canShots = canWrite('shots');

  const all = storyboardPanels(p, d);
  const loose = all.some((x) => !x.scene);
  const sceneIds = [...d.scenes.map((s) => s.id), ...(loose || !d.scenes.length ? [NO_SCENE] : [])];
  const firstWithShots = d.scenes.find((s) => all.some((x) => x.scene?.id === s.id))?.id;
  const [wanted, setWanted] = useState<string | undefined>(jump?.sceneId ?? firstWithShots);
  const sceneId = wanted && sceneIds.includes(wanted) ? wanted : sceneIds[0];
  const scene = d.sceneById.get(sceneId);
  const panels = all.filter((x) => (x.scene?.id ?? NO_SCENE) === sceneId);
  const [picked, setPicked] = useState<string>();
  const panel = panels.find((x) => panelKey(x) === picked || `shot:${x.shot.id}` === picked) ?? panels[0];
  const [editing, setEditing] = useState<string | null>(null);
  const [board, setBoard] = useState(false);
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => { if (jump) setWanted(jump.sceneId); }, [jump]);

  const at = sceneIds.indexOf(sceneId);
  const goScene = (step: number) => { const id = sceneIds[at + step]; if (id) { setWanted(id); setPicked(undefined); } };
  const index = panel ? panels.indexOf(panel) : -1;
  const goShot = useCallback((step: number) => { const x = panels[index + step]; if (x) setPicked(panelKey(x)); }, [panels, index]);

  // ← and → step through the scene's shots, unless you're typing or drawing.
  useEffect(() => {
    if (editing || board) return;
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      if (e.target instanceof Element && e.target.closest('input, select, textarea, [contenteditable=true], [role=dialog], [role=menu]')) return;
      goShot(e.key === 'ArrowLeft' ? -1 : 1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [editing, board, goShot]);

  const setShot = (patch: Partial<Shot>, label: string | null) => {
    if (!panel) return;
    update((dr) => { const s = dr.shots.find((x) => x.id === panel.shot.id); if (s) Object.assign(s, patch); }, label);
  };

  /** A new shot in this scene, with an empty frame ready for a picture. */
  const addShot = () => {
    const sid = scene?.id ?? null;
    const shot = blankShot(sid, p.shots.filter((s) => (s.sceneId ?? null) === sid).length, nextShotNumber(p, sid, scene?.number));
    const frameId = newId();
    update((dr) => { dr.shots.push(shot); dr.storyboard.push({ id: frameId, shotId: shot.id, order: 0, rev: 0, caption: '' }); }, 'Add shot');
    setPicked(frameId);
  };

  /** The panel's frame. Shots made in the Shot List get one the first time they need it. */
  const ensureFrame = (x: Panel): string => {
    if (x.frame) return x.frame.id;
    const id = newId();
    update((dr) => { dr.storyboard.push({ id, shotId: x.shot.id, order: 0, rev: 0, caption: '' }); }, null);
    return id;
  };

  const setPicture = async (blob: Blob | undefined) => {
    if (!blob || !panel || !canBoard) return;
    try {
      const imageId = await putMedia(p.id, await prepareImage(blob));
      const now = useStore.getState().project;
      if (now?.id !== p.id || !now.shots.some((s) => s.id === panel.shot.id)) return; // closed or deleted meanwhile
      const frameId = ensureFrame(panel);
      update((dr) => { const f = dr.storyboard.find((x) => x.id === frameId); if (f) { f.imageId = imageId; f.rev++; } }, 'Frame image');
      setPicked(frameId);
    } catch (e) { toast((e as Error).message); }
  };

  /** Takes away the image, the drawing and its ghost poses. The shot, its frame, notes and set plan stay. */
  const deletePicture = () => {
    const id = panel?.frame?.id;
    if (!id || !canBoard) return;
    update((dr) => {
      const f = dr.storyboard.find((x) => x.id === id);
      if (f) { delete f.imageId; delete f.drawingId; delete f.ghosts; f.rev++; }
    }, 'Delete picture');
    deletedToast('picture');
  };

  const draw = () => { if (panel && canBoard) { const id = ensureFrame(panel); setPicked(id); setEditing(id); } };

  if (board) return (
    <div className="film-board">
      <button type="button" className="film-text-btn" onClick={() => setBoard(false)}>← Back to the picture</button>
      <StoryboardTab jump={scene ? { sceneId: scene.id } : undefined} />
    </div>
  );

  const color = scene ? stripColor(p, scene) : '#d1d5db';
  const ratio = formatOf(p.storyboardSettings).ratio;

  return (
    <div className="film-shots" style={{ '--scene': color, '--ratio': ratio } as React.CSSProperties}>
      <div className="film-scenebar">
        <span className="film-scene-dot" aria-hidden="true" />
        <select className="film-scene-pick" aria-label="Scene" value={sceneId} onChange={(e) => { setWanted(e.target.value); setPicked(undefined); }}>
          {d.scenes.map((s) => <option key={s.id} value={s.id}>{s.number}. {s.heading}</option>)}
          {sceneIds.includes(NO_SCENE) && <option value={NO_SCENE}>Shots without a scene</option>}
        </select>
        <span className="spacer" />
        <button type="button" className="film-text-btn" onClick={() => setBoard(true)} title="Every panel on a page: notes, set plans, reorder, delete and PDF">Storyboard page</button>
        <button type="button" className="film-round" aria-label="Previous scene" disabled={at <= 0} onClick={() => goScene(-1)}><Chevron dir="left" /></button>
        <button type="button" className="film-round" aria-label="Next scene" disabled={at >= sceneIds.length - 1} onClick={() => goScene(1)}><Chevron dir="right" /></button>
      </div>

      <div className={`film-stage ${over ? 'over' : ''}`}
        onDragOver={(e) => { if (panel && canBoard && canDropImage(e.dataTransfer)) { e.preventDefault(); setOver(true); } }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void droppedImages(e.dataTransfer).then(([x]) => setPicture(x)).catch((err: Error) => toast(err.message)); }}>
        {!panel ? (
          <div className="film-card film-card-scene">
            <h1>{scene?.set || 'No scene yet'}</h1>
            <div className="film-card-foot">
              <p>{scene?.firstAction || 'This scene has no shots yet.'}</p>
              {canShots && canBoard && <button type="button" className="film-primary-dark" onClick={addShot}>Add the first shot</button>}
            </div>
          </div>
        ) : hasPicture(panel.frame) ? (
          <button type="button" className="film-picture" onClick={draw} disabled={!canBoard} title="Draw on this frame"><Picture frame={panel.frame!} alt={shotTitle(panel.shot)} /></button>
        ) : (
          <div className="film-card">
            <h1>{shotTitle(panel.shot)}</h1>
            <div className="film-card-foot">
              <p>{panel.shot.action}</p>
              {canBoard && <span className="film-card-actions">
                <button type="button" className="film-primary-dark" onClick={() => file.current?.click()}>Add a picture</button>
                <button type="button" className="film-text-dark" onClick={draw}>Draw it</button>
              </span>}
            </div>
          </div>
        )}
        <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void setPicture(e.target.files?.[0]); e.target.value = ''; }} />
      </div>

      {panel && <div className="film-foot">
        <div className="film-info">
          <div className="film-title">
            <input className="film-num" aria-label="Shot number" value={panel.shot.shotNumber} readOnly={!canShots} onChange={(e) => setShot({ shotNumber: e.target.value }, null)} />
            <input className="film-name" aria-label="What the shot is of" placeholder="What is it a shot of?" value={panel.shot.subject} readOnly={!canShots} onChange={(e) => setShot({ subject: e.target.value }, null)} />
          </div>
          <div className="film-facts">
            <Pick label="Shot size" empty="Size" value={panel.shot.shotType} options={SHOT_TYPES.map((t) => [t.code, t.label])} disabled={!canShots} onPick={(v) => setShot({ shotType: v }, 'Shot size')} />
            <LensInput className="film-lens" placeholder="Lens" value={panel.shot.lens} options={LENSES} disabled={!canShots} onChange={(v, picked) => setShot({ lens: v }, picked ? 'Lens' : null)} />
            <Pick label="Camera move" empty="Move" value={panel.shot.move} options={MOVES.map((v) => [v, v])} disabled={!canShots} onPick={(v) => setShot({ move: v }, 'Camera move')} />
            {canBoard && hasPicture(panel.frame) && <>
              <button type="button" className="film-text-btn" onClick={() => file.current?.click()}>Replace picture</button>
              <button type="button" className="film-text-btn" onClick={deletePicture}>Delete picture</button>
            </>}
          </div>
        </div>
        <div className="film-strip" role="group" aria-label="Shots in this scene">
          {panels.map((x) => <Thumb key={panelKey(x)} panel={x} on={x === panel} onPick={() => setPicked(panelKey(x))} />)}
          {canShots && canBoard && <button type="button" className="film-add" aria-label="Add a shot" title="Add a shot" onClick={addShot}>+</button>}
        </div>
      </div>}

      {editing && p.storyboard.some((f) => f.id === editing) && <FrameEditor frameId={editing} onClose={() => setEditing(null)} onSelect={(id) => {
        setEditing(id); setPicked(id);
        const next = all.find((x) => x.frame?.id === id); if (next) setWanted(next.scene?.id ?? NO_SCENE);
      }} />}
    </div>
  );
}

function Chevron({ dir }: { dir: 'left' | 'right' }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 26 26" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d={dir === 'left' ? 'M16 5l-8 8 8 8' : 'M10 5l8 8-8 8'} /></svg>;
}

/** A value that reads as text until you open it. Keeps any custom value typed elsewhere (e.g. "MS / CU"). */
function Pick({ label, empty, value, options, disabled, onPick }: { label: string; empty: string; value: string; options: [string, string][]; disabled: boolean; onPick: (v: string) => void }) {
  return (
    <select className="film-pick" aria-label={label} value={value} disabled={disabled} onChange={(e) => onPick(e.target.value)}>
      <option value="">{empty}</option>
      {value && !options.some(([v]) => v === value) && <option value={value}>{value}</option>}
      {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  );
}

function Layer({ id, alpha = 1 }: { id: string; alpha?: number }) {
  const url = useMediaUrl(id);
  return url ? <img src={url} alt="" className="film-layer" style={{ opacity: alpha }} /> : null;
}

/** The frame as it prints: white paper, picture, faded earlier poses, then the drawing. */
function Picture({ frame, alt }: { frame: StoryboardFrame; alt: string }) {
  const img = useMediaUrl(frame.imageId);
  const ghosts = frame.ghosts ?? [];
  return (
    <span className="film-paper" role="img" aria-label={alt}>
      {img && <img src={img} alt="" />}
      {ghosts.map((g, i) => <Layer key={g.id} id={g.drawingId} alpha={ghostAlpha(i, ghosts.length, frame.ghostFade)} />)}
      {frame.drawingId && <Layer id={frame.drawingId} />}
    </span>
  );
}

function Thumb({ panel, on, onPick }: { panel: Panel & { scene?: DerivedScene }; on: boolean; onPick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (on) ref.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }, [on]);
  const n = panel.shot.shotNumber + (panel.frameCount > 1 ? `.${panel.frameNo}` : '');
  return (
    <button ref={ref} type="button" className="film-thumb" aria-pressed={on} aria-label={`Shot ${n}: ${shotTitle(panel.shot)}`} onClick={onPick}>
      {hasPicture(panel.frame) ? <Picture frame={panel.frame!} alt="" /> : <span className="film-thumb-card">{n}</span>}
    </button>
  );
}

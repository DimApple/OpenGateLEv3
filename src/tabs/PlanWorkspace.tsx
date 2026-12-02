import { lazy, Suspense, useRef, useState } from 'react';
import { boardShots, insertFrame } from '../script/storyboard';
import { useDerived, useProject, useStore } from '../store/project';
import { canWrite, tabHidden } from '../sync/state';
import { ShotsTab } from './ShotsTab';
const StoryboardTab = lazy(() => import('./StoryboardTab').then(({ StoryboardTab }) => ({ default: StoryboardTab })));

export type PlanLayout = 'shots' | 'storyboard' | 'split';

interface Props {
  layout: PlanLayout;
  focus?: boolean;
  onLayout: (layout: PlanLayout) => void;
  scene: string;
  jump?: { sceneId: string };
  onSceneChange: (scene: string) => void;
}

const views: { id: PlanLayout; label: string }[] = [
  { id: 'shots', label: 'Shot List' },
  { id: 'split', label: 'Split' },
];

export function PlanWorkspace({ layout, onLayout, scene, jump, onSceneChange }: Props) {
  const project = useProject();
  const derived = useDerived();
  const update = useStore((state) => state.update);
  const [selection, setSelection] = useState<{ shotId: string; frameId?: string }>();
  const root = useRef<HTMLDivElement>(null);
  const shotsAllowed = !tabHidden('shots');
  const boardAllowed = !tabHidden('storyboard');
  const active = shotsAllowed && boardAllowed ? (layout === 'split' ? 'split' : 'shots') : shotsAllowed ? 'shots' : 'storyboard';
  const sceneFilter = scene === 'none' || derived.sceneById.has(scene) ? scene : '';
  const shots = boardShots(project, derived);
  const frame = project.storyboard.find((entry) => entry.id === selection?.frameId);
  const shotId = frame?.shotId ?? selection?.shotId;
  const selected = shots.find((entry) => entry.shot.id === shotId);
  const visibleSelection = selected && (!sceneFilter || (selected.scene?.id ?? 'none') === sceneFilter) ? selected : undefined;
  const selectedShotId = visibleSelection?.shot.id;
  const panelIndex = visibleSelection?.frames.findIndex((entry) => entry.id === frame?.id) ?? -1;
  const canEditPanels = boardAllowed && canWrite('storyboard');

  function select(shotId: string, frameId?: string, scrollTo?: 'shot' | 'panel') {
    setSelection({ shotId, frameId });
    if (active !== 'split' || !scrollTo) return;
    root.current?.querySelector(`[data-plan-${scrollTo}="${CSS.escape(shotId)}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  // One-click "add a storyboard panel to this shot" (the shot's right-click / long-press menu).
  function addPanel(id: string) {
    if (!canEditPanels) return;
    let frameId: string | undefined;
    update((draft) => { frameId = insertFrame(draft, id); }, 'Add storyboard panel');
    if (frameId) setSelection({ shotId: id, frameId });
  }

  return (
    <div ref={root} className="plan-workspace">
      <div className="levi-plan-tabs">
        <nav aria-label="Plan views">
          {views.filter(({ id }) => id === 'split' ? shotsAllowed && boardAllowed : id === 'shots' ? shotsAllowed : boardAllowed)
            .map(({ id, label }) => <button key={id} type="button" aria-current={active === id ? 'page' : undefined} onClick={() => onLayout(id)}>{label}</button>)}
        </nav>
        <label className="plan-scene-filter"><span>Filter scene</span><select aria-label="Plan scene" value={sceneFilter} onChange={(event) => { setSelection(undefined); onSceneChange(event.target.value); }}>
          <option value="">All scenes</option>
          {derived.scenes.map((entry) => <option key={entry.id} value={entry.id}>{entry.number}. {entry.heading}</option>)}
          <option value="none">No scene</option>
        </select></label>
        {sceneFilter && <button type="button" onClick={() => { setSelection(undefined); onSceneChange(''); }}>All scenes</button>}
      </div>
      <div className="plan-body">
        <div className={`plan-panes ${active === 'split' ? 'plan-panes-split' : ''}`}>
          {active !== 'storyboard' && <section className="plan-pane" aria-label="Shot list">
            <ShotsTab jump={jump} scene={sceneFilter} split={active === 'split'} selectedShotId={selectedShotId} onSelectShot={(id) => select(id, undefined, 'panel')} onAddPanel={canEditPanels ? addPanel : undefined} />
          </section>}
          {active !== 'shots' && <section className="plan-pane" aria-label="Storyboard">
            <Suspense fallback={<p className="pad muted" role="status">Loading storyboard…</p>}>
              <StoryboardTab jump={jump} scene={sceneFilter} selectedShotId={selectedShotId} selectedFrameId={panelIndex >= 0 ? frame?.id : undefined} onSelectPanel={(id, panelId) => select(id, panelId, 'shot')} />
            </Suspense>
          </section>}
        </div>
      </div>
    </div>
  );
}

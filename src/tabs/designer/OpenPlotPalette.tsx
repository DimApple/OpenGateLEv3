import { useMemo, useState } from 'react';
import type { PlanElement, PlanElementKind } from '../../model/types';
import { KIND_LABEL } from '../../visualize/plan';
import {
  FURNITURE_GROUPS,
  FURNITURE_PRESETS,
  GRIP_PRESETS,
  LIGHT_FIXTURES,
  LIGHT_GROUPS,
  SUPPORT_PRESETS,
  effectiveLight,
} from '../../visualize/fixtures';
import { POWER_PRESETS, type PowerLoad } from '../../visualize/power';
import { PresetIconSvg } from '../../visualize/planSymbols';
import { actorColor, isFurniture } from '../../visualize/openplot';

export type PaletteTab = 'add' | 'layers';
export type CanvasMode = 'select' | 'wall' | 'measure' | 'cable' | 'meter';
export type LayerKey = 'cameras' | 'lights' | 'gripSupport' | 'power' | 'meter' | 'actors' | 'set' | 'labels';

export const LAYER_DEF: { id: LayerKey; label: string }[] = [
  { id: 'cameras', label: 'Cameras' },
  { id: 'lights', label: 'Lights & Beams' },
  { id: 'gripSupport', label: 'Grip & Support' },
  { id: 'power', label: 'Power & Cables' },
  { id: 'meter', label: 'Light Meter' },
  { id: 'actors', label: 'Actors' },
  { id: 'set', label: 'Set & Furniture' },
  { id: 'labels', label: 'Labels' },
];

export function layerOf(kind: PlanElementKind): LayerKey {
  switch (kind) {
    case 'camera': return 'cameras';
    case 'light': return 'lights';
    case 'grip':
    case 'support': return 'gripSupport';
    case 'power': return 'power';
    case 'meter': return 'meter';
    case 'actor': return 'actors';
    case 'text': return 'labels';
    default: return 'set';
  }
}

function EyeIcon({ hidden }: { hidden: boolean }) {
  if (hidden) {
    return (
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M3 3l18 18" />
        <path d="M10.58 10.58a2 2 0 0 0 2.83 2.83" />
        <path d="M9.88 4.24A10.94 10.94 0 0 1 12 4c5.05 0 9.27 3.11 10 8a10.45 10.45 0 0 1-2.17 4.02" />
        <path d="M6.61 6.61A10.42 10.42 0 0 0 2 12c.73 4.89 4.95 8 10 8a10.9 10.9 0 0 0 5.39-1.39" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export interface OpenPlotPaletteProps {
  open: boolean;
  onToggleOpen: () => void;
  tab: PaletteTab;
  onTab: (t: PaletteTab) => void;
  mode: CanvasMode;
  onMode: (m: CanvasMode) => void;
  onSet: boolean;
  ro: boolean;
  onAddElement: (kind: PlanElementKind) => void;
  onAddPreset: (kind: 'light' | 'grip' | 'support' | 'power' | 'prop', presetId: string) => void;
  onOpenRoomModal: () => void;
  onDragPresetStart: (e: React.DragEvent, payload: { kind: PlanElementKind; presetId?: string }) => void;
  hiddenLayers: Set<LayerKey>;
  onToggleLayer: (k: LayerKey) => void;
  setElements: PlanElement[];
  shotElements: PlanElement[];
  movedIds?: Record<string, unknown>;
  powerLoadBySource?: Map<string, PowerLoad>;
  selectedId: string | null;
  onSelect: (id: string, target: 'set' | 'shot') => void;
  onDelete: (id: string, target: 'set' | 'shot') => void;
  colors: Record<string, string>;
}

export function OpenPlotPalette(props: OpenPlotPaletteProps) {
  const {
    open,
    onToggleOpen,
    tab,
    onTab,
    mode,
    onMode,
    onSet,
    ro,
    onAddElement,
    onAddPreset,
    onOpenRoomModal,
    onDragPresetStart,
    hiddenLayers,
    onToggleLayer,
    setElements,
    shotElements,
    movedIds,
    powerLoadBySource,
    selectedId,
    onSelect,
    onDelete,
    colors,
  } = props;

  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const toggleGroup = (key: string) => setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));

  const q = query.trim().toLowerCase();

  const layerItems = useMemo(() => {
    const map: Record<LayerKey, { el: PlanElement; source: 'set' | 'shot' }[]> = {
      cameras: [],
      lights: [],
      gripSupport: [],
      power: [],
      meter: [],
      actors: [],
      set: [],
      labels: [],
    };
    if (!onSet) {
      for (const el of shotElements) map[layerOf(el.kind)].push({ el, source: 'shot' });
    }
    for (const el of setElements) map[layerOf(el.kind)].push({ el, source: 'set' });
    return map;
  }, [onSet, setElements, shotElements]);

  if (!open) {
    return (
      <aside className="op-rail op-rail-collapsed" aria-label="Plot tools">
        <button
          type="button"
          className="op-rail-expand"
          onClick={onToggleOpen}
          title="Open Add & Layers panel"
          aria-label="Open Add and Layers panel"
        >
          <span>»</span>
          <small>Tools</small>
        </button>
      </aside>
    );
  }

  const infraPower = POWER_PRESETS.filter((x) => x.infrastructure);
  const portablePower = POWER_PRESETS.filter((x) => !x.infrastructure);
  const visiblePower = [
    ...infraPower,
    ...(onSet ? [] : portablePower),
  ].filter((pw) => !q || pw.name.toLowerCase().includes(q) || pw.shortLabel.toLowerCase().includes(q) || 'power'.includes(q));

  return (
    <aside className="op-rail" aria-label="Add and Layers panel">
      <div className="op-rail-head">
        <div className="seg" role="tablist" aria-label="Palette view">
          <button type="button" role="tab" aria-selected={tab === 'add'} className={tab === 'add' ? 'on' : ''} onClick={() => onTab('add')}>
            Add
          </button>
          <button type="button" role="tab" aria-selected={tab === 'layers'} className={tab === 'layers' ? 'on' : ''} onClick={() => onTab('layers')}>
            Layers
          </button>
        </div>
        <button
          type="button"
          className="small ghost op-rail-collapse"
          onClick={onToggleOpen}
          title="Collapse panel"
          aria-label="Collapse Add and Layers panel"
        >
          «
        </button>
      </div>

      {tab === 'add' ? (
        <div className="op-rail-body">
          {/* Primary drawing/interaction modes (3x2 grid) */}
          <div className="op-mode-row" role="toolbar" aria-label="Canvas modes">
            <button
              type="button"
              className={`op-mode-btn${mode === 'select' ? ' on' : ''}`}
              onClick={() => onMode('select')}
              title="Move & Select (V)"
            >
              <span>Select</span>
              <kbd>V</kbd>
            </button>
            <button
              type="button"
              disabled={ro}
              className={`op-mode-btn${mode === 'wall' ? ' on' : ''}`}
              onClick={() => onMode(mode === 'wall' ? 'select' : 'wall')}
              title="Draw Wall (W)"
            >
              <span>Wall</span>
              <kbd>W</kbd>
            </button>
            <button
              type="button"
              className={`op-mode-btn${mode === 'measure' ? ' on' : ''}`}
              onClick={() => onMode(mode === 'measure' ? 'select' : 'measure')}
              title="Measure Distance (M)"
            >
              <span>Measure</span>
              <kbd>M</kbd>
            </button>
            <button
              type="button"
              disabled={ro || onSet}
              className={`op-mode-btn${mode === 'cable' ? ' on' : ''}`}
              onClick={() => onMode(mode === 'cable' ? 'select' : 'cable')}
              title="Connect Power Cable (C)"
            >
              <span>Cable</span>
              <kbd>C</kbd>
            </button>
            <button
              type="button"
              disabled={onSet}
              className={`op-mode-btn${mode === 'meter' ? ' on' : ''}`}
              onClick={() => onMode(mode === 'meter' ? 'select' : 'meter')}
              title="Interactive Light Meter (L)"
            >
              <span>Meter</span>
              <kbd>L</kbd>
            </button>
            <button
              type="button"
              disabled={ro}
              className="op-mode-btn"
              onClick={onOpenRoomModal}
              title="Quick Room Builder (R)"
            >
              <span>Room</span>
              <kbd>R</kbd>
            </button>
          </div>

          <div className="op-search-wrap">
            <input
              type="search"
              className="op-search"
              placeholder="Filter lights, grip, power, room…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Filter items to add"
            />
          </div>

          {/* Core staging */}
          {!onSet && (
            <div className="op-cat">
              <button type="button" className="op-cat-head" onClick={() => toggleGroup('staging')}>
                <span>Staging</span>
                <span>{collapsed.staging ? '+' : '−'}</span>
              </button>
              {!collapsed.staging && (
                <div className="op-tile-grid">
                  {(['camera', 'actor', 'meter', 'text'] as PlanElementKind[])
                    .filter((k) => !q || KIND_LABEL[k].toLowerCase().includes(q) || (k === 'meter' && 'light meter'.includes(q)))
                    .map((k) => (
                      <button
                        key={k}
                        type="button"
                        disabled={ro}
                        className="op-tile"
                        draggable={!ro}
                        onDragStart={(e) => onDragPresetStart(e, { kind: k })}
                        onClick={() => onAddElement(k)}
                      >
                        <PresetIconSvg kind={k} />
                        <span>{k === 'meter' ? 'Light Meter' : KIND_LABEL[k]}</span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          )}

          {/* Lighting fixtures */}
          {!onSet && (
            <div className="op-cat">
              <button type="button" className="op-cat-head" onClick={() => toggleGroup('lights')}>
                <span>Lighting</span>
                <span>{collapsed.lights ? '+' : '−'}</span>
              </button>
              {!collapsed.lights && (
                <div className="op-cat-groups">
                  {LIGHT_GROUPS.map((grp) => {
                    const items = LIGHT_FIXTURES.filter((f) => f.group === grp && (!q || f.name.toLowerCase().includes(q) || grp.toLowerCase().includes(q)));
                    if (!items.length) return null;
                    return (
                      <div key={grp} className="op-subcat">
                        <div className="op-subcat-label">{grp}</div>
                        <div className="op-tile-grid">
                          {items.map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              disabled={ro}
                              className="op-tile op-tile-light"
                              draggable={!ro}
                              onDragStart={(e) => onDragPresetStart(e, { kind: 'light', presetId: f.id })}
                              onClick={() => onAddPreset('light', f.id)}
                              title={`${f.name} · ${f.defaultKelvin}K${f.wattage ? ` · ${f.wattage}W` : ''}`}
                            >
                              <PresetIconSvg kind="light" id={f.id} />
                              <span>{f.name}</span>
                              <small className="op-tile-meta">
                                {f.wattage ? `${f.wattage}W` : `${f.defaultKelvin}K`}
                              </small>
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Power & Distro */}
          {visiblePower.length > 0 && (
            <div className="op-cat">
              <button type="button" className="op-cat-head" onClick={() => toggleGroup('power')}>
                <span>Power & Distro</span>
                <span>{collapsed.power ? '+' : '−'}</span>
              </button>
              {!collapsed.power && (
                <div className="op-tile-grid">
                  {visiblePower.map((pw) => (
                    <button
                      key={pw.id}
                      type="button"
                      disabled={ro}
                      className="op-tile"
                      draggable={!ro}
                      onDragStart={(e) => onDragPresetStart(e, { kind: 'power', presetId: pw.id })}
                      onClick={() => onAddPreset('power', pw.id)}
                      title={`${pw.name} · ${pw.maxWatts}W (${pw.maxAmps}A)`}
                    >
                      <PresetIconSvg kind="power" id={pw.id} />
                      <span>{pw.shortLabel}</span>
                      <small className="op-tile-meta">{pw.maxAmps}A</small>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Grip & Ragging */}
          {!onSet && (
            <div className="op-cat">
              <button type="button" className="op-cat-head" onClick={() => toggleGroup('grip')}>
                <span>Grip & Ragging</span>
                <span>{collapsed.grip ? '+' : '−'}</span>
              </button>
              {!collapsed.grip && (
                <div className="op-tile-grid">
                  {GRIP_PRESETS.filter((g) => !q || g.name.toLowerCase().includes(q) || g.shortLabel.toLowerCase().includes(q)).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      disabled={ro}
                      className="op-tile"
                      draggable={!ro}
                      onDragStart={(e) => onDragPresetStart(e, { kind: 'grip', presetId: g.id })}
                      onClick={() => onAddPreset('grip', g.id)}
                      title={g.name}
                    >
                      <PresetIconSvg kind="grip" id={g.id} />
                      <span>{g.shortLabel}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Camera Support */}
          {!onSet && (
            <div className="op-cat">
              <button type="button" className="op-cat-head" onClick={() => toggleGroup('support')}>
                <span>Camera Support</span>
                <span>{collapsed.support ? '+' : '−'}</span>
              </button>
              {!collapsed.support && (
                <div className="op-tile-grid">
                  {SUPPORT_PRESETS.filter((s) => !q || s.name.toLowerCase().includes(q) || s.shortLabel.toLowerCase().includes(q)).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      disabled={ro}
                      className="op-tile"
                      draggable={!ro}
                      onDragStart={(e) => onDragPresetStart(e, { kind: 'support', presetId: s.id })}
                      onClick={() => onAddPreset('support', s.id)}
                      title={s.name}
                    >
                      <PresetIconSvg kind="support" id={s.id} />
                      <span>{s.shortLabel}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Architecture & Set */}
          <div className="op-cat">
            <button type="button" className="op-cat-head" onClick={() => toggleGroup('arch')}>
              <span>Set & Architecture</span>
              <span>{collapsed.arch ? '+' : '−'}</span>
            </button>
            {!collapsed.arch && (
              <div className="op-tile-grid">
                {(['wall', 'door', 'window', 'text'] as PlanElementKind[])
                  .filter((k) => !q || KIND_LABEL[k].toLowerCase().includes(q))
                  .map((k) => (
                    <button
                      key={k}
                      type="button"
                      disabled={ro}
                      className="op-tile"
                      draggable={!ro}
                      onDragStart={(e) => onDragPresetStart(e, { kind: k })}
                      onClick={() => onAddElement(k)}
                      title={onSet ? `Add ${KIND_LABEL[k]} to set` : `Add ${KIND_LABEL[k]} to the scene set`}
                    >
                      <PresetIconSvg kind={k} />
                      <span>{KIND_LABEL[k]}</span>
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Room Furniture */}
          <div className="op-cat">
            <button type="button" className="op-cat-head" onClick={() => toggleGroup('furniture')}>
              <span>Room & Props</span>
              <span>{collapsed.furniture ? '+' : '−'}</span>
            </button>
            {!collapsed.furniture && (
              <div className="op-cat-groups">
                {FURNITURE_GROUPS.map((grp) => {
                  const items = FURNITURE_PRESETS.filter((p) => p.group === grp && (!q || p.name.toLowerCase().includes(q) || grp.toLowerCase().includes(q)));
                  if (!items.length) return null;
                  return (
                    <div key={grp} className="op-subcat">
                      <div className="op-subcat-label">{grp}</div>
                      <div className="op-tile-grid">
                        {items.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            disabled={ro}
                            className="op-tile"
                            draggable={!ro}
                            onDragStart={(e) => onDragPresetStart(e, { kind: 'prop', presetId: p.id })}
                            onClick={() => onAddPreset('prop', p.id)}
                          >
                            <PresetIconSvg kind="prop" id={p.id} />
                            <span>{p.name}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="op-rail-body op-layers-body">
          {LAYER_DEF.map((layer) => {
            const list = layerItems[layer.id];
            const hidden = hiddenLayers.has(layer.id);
            return (
              <div key={layer.id} className={`op-layer-group${hidden ? ' is-hidden' : ''}`}>
                <div className="op-layer-head">
                  <button
                    type="button"
                    className={`op-layer-eye${hidden ? ' off' : ''}`}
                    onClick={() => onToggleLayer(layer.id)}
                    title={hidden ? `Show ${layer.label}` : `Hide ${layer.label}`}
                    aria-label={hidden ? `Show ${layer.label}` : `Hide ${layer.label}`}
                  >
                    <EyeIcon hidden={hidden} />
                  </button>
                  <span className="op-layer-name">{layer.label}</span>
                  <span className="op-layer-count">{list.length}</span>
                </div>
                {list.length > 0 && !hidden && (
                  <ul className="op-layer-list">
                    {list.map(({ el, source }) => {
                      const isSel = el.id === selectedId;
                      const pLoad = el.kind === 'power' ? powerLoadBySource?.get(el.id) : undefined;
                      const dotColor =
                        el.kind === 'light'
                          ? effectiveLight(el).color
                          : el.kind === 'actor'
                            ? actorColor({ characterColors: colors }, el)
                            : el.kind === 'camera'
                              ? 'var(--accent)'
                              : el.kind === 'power'
                                ? (pLoad?.status === 'overload' ? '#ef4444' : pLoad?.status === 'warn' ? '#f59e0b' : '#10b981')
                                : el.kind === 'meter'
                                  ? '#0ea5e9'
                                  : undefined;
                      const meta =
                        el.kind === 'camera'
                          ? `${el.focal ?? 35}mm`
                          : el.kind === 'light'
                            ? `${effectiveLight(el).intensity}%`
                            : el.kind === 'power' && pLoad
                              ? (pLoad.status === 'overload' ? 'OVER' : `${pLoad.watts}W`)
                              : source === 'set' && !onSet
                                ? isFurniture(el) && movedIds?.[el.id]
                                  ? 'moved'
                                  : 'set'
                                : '';
                      return (
                        <li key={el.id} className={`op-layer-row${isSel ? ' sel' : ''}`}>
                          <button type="button" className="op-layer-item" onClick={() => onSelect(el.id, source)}>
                            <span className="op-layer-dot" style={dotColor ? { background: dotColor } : undefined} />
                            <span className="op-layer-label">{el.label || KIND_LABEL[el.kind]}</span>
                            {meta && (
                              <small className={`op-layer-meta${pLoad?.status === 'overload' ? ' overload' : ''}`}>
                                {meta}
                              </small>
                            )}
                          </button>
                          {!ro && (source === 'shot' || onSet) && (
                            <button
                              type="button"
                              className="op-layer-del"
                              onClick={() => onDelete(el.id, source)}
                              title="Remove element"
                              aria-label={`Remove ${el.label || KIND_LABEL[el.kind]}`}
                            >
                              ×
                            </button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}

import type { DerivedScene, PlanElement, PlanSet, Shot } from '../../model/types';
import { showDistance, storeDistance } from '../../model/units';
import { useProject } from '../../store/project';
import { sceneLocation } from '../../schedule/callsheet';
import { FOCALS, KIND_LABEL, LIGHT_TYPES, SENSORS, fovDeg, kelvinColor, sensorOf, shotTypeFor } from '../../visualize/plan';
import {
  DIFFUSION_LEVELS,
  FURNITURE_PRESETS,
  GRIP_PRESETS,
  LIGHT_FIXTURES,
  LIGHT_GROUPS,
  LIGHT_MODIFIERS,
  STAND_TYPES,
  SUPPORT_PRESETS,
  WINDOW_DIFFUSIONS,
  effectiveLight,
} from '../../visualize/fixtures';
import { DOOR_HINGES, isSized } from '../../visualize/planShapes';
import { actorColor, isFurniture, setNameFrom } from '../../visualize/openplot';
import { NumberInput, useUnits } from '../../components/NumberInput';
import { ColorMixer } from '../../components/ColorMixer';
import { Hint } from '../../components/Hint';
import { RefLink } from '../ReferenceTab';

export interface InspectorProps {
  e: PlanElement;
  fromSet: boolean;
  onSet: boolean;
  ro: boolean;
  shots: Shot[];
  characters: string[];
  moved?: boolean;
  doorClosed?: boolean;
  onToggleDoor?: () => void;
  onResetMove?: () => void;
  onEditSet: () => void;
  onChange: (p: Partial<PlanElement>, label?: string | null) => void;
  onColor: (ch: string, hex: string, label?: string | null) => void;
  onMovePoint: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onSelectNone: () => void;
}

export function OpenPlotInspector(props: InspectorProps) {
  const {
    e,
    fromSet,
    onSet,
    ro,
    shots,
    characters,
    moved,
    doorClosed,
    onToggleDoor,
    onResetMove,
    onEditSet,
    onChange,
    onColor,
    onMovePoint,
    onDelete,
    onDuplicate,
    onSelectNone,
  } = props;
  const proj = useProject();
  const dist = useUnits().distance;

  const isWallOrWin = (e.kind === 'wall' || e.kind === 'window') && fromSet && !onSet;
  const isMovableSetProp = fromSet && !onSet && isFurniture(e);
  const lock = ro || isWallOrWin;

  const eff = e.kind === 'light' ? effectiveLight(e) : null;
  const fov = e.kind === 'camera' ? fovDeg(e.focal ?? 35, sensorOf(e.sensor).w) : 0;

  return (
    <div className="inspector pad op-insp">
      <div className="side-head">
        <div className="op-insp-title">
          <b>{KIND_LABEL[e.kind]}</b>
          {fromSet && !onSet && <span className="pill small">On set</span>}
        </div>
        <div className="row op-insp-actions">
          {!lock && (
            <button type="button" className="small ghost" onClick={() => onChange({ rot: ((e.rot ?? 0) + 45) % 360 }, 'Rotate')} title="Rotate +45°">
              ↻45°
            </button>
          )}
          {!lock && (
            <button type="button" className="small ghost" onClick={onDuplicate} title="Duplicate (Ctrl+D)">
              Dup
            </button>
          )}
          <button type="button" className="small ghost" onClick={onSelectNone} title="Back to list">
            ×
          </button>
        </div>
      </div>

      {isWallOrWin && (
        <div className="op-set-banner">
          <span className="muted small">Part of the scene set layout.</span>
          <button type="button" className="small link" onClick={onEditSet}>
            Edit on set →
          </button>
        </div>
      )}

      {/* Element Name / Label */}
      {e.kind !== 'wall' && (
        <label className="field">
          <span>{e.kind === 'text' ? 'Note text' : 'Label'}</span>
          <input
            disabled={lock}
            value={e.label}
            onChange={(ev) => onChange({ label: ev.target.value }, null)}
          />
        </label>
      )}

      {/* Camera Inspector */}
      {e.kind === 'camera' && (
        <>
          <div className="op-row-2">
            <label className="field">
              <span>Lens</span>
              <select
                disabled={lock}
                value={FOCALS.includes(e.focal ?? 35) ? String(e.focal ?? 35) : 'custom'}
                onChange={(ev) => {
                  const v = Number(ev.target.value);
                  if (Number.isFinite(v)) onChange({ focal: v }, 'Camera lens');
                }}
              >
                {FOCALS.map((f) => (
                  <option key={f} value={f}>{f} mm</option>
                ))}
                {!FOCALS.includes(e.focal ?? 35) && <option value="custom">{e.focal} mm</option>}
              </select>
            </label>
            <label className="field">
              <span>Sensor</span>
              <select
                disabled={lock}
                value={e.sensor ?? 's35'}
                onChange={(ev) => onChange({ sensor: ev.target.value }, 'Camera sensor')}
              >
                {SENSORS.map((s) => (
                  <option key={s.id} value={s.id}>{s.label}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="muted small">
            {fov.toFixed(0)}° horizontal view (~{shotTypeFor(e.focal ?? 35)}) · <RefLink page="dof" label="focus & depth" />
          </p>
          {shots.length > 0 && (
            <label className="field">
              <span>Linked Shot</span>
              <select
                disabled={lock}
                value={e.shotId ?? ''}
                onChange={(ev) => onChange({ shotId: ev.target.value || undefined }, 'Link shot')}
              >
                <option value="">Current shot</option>
                {shots.map((s) => (
                  <option key={s.id} value={s.id}>
                    Shot {s.shotNumber}{s.subject ? ` — ${s.subject}` : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}

      {/* Light Inspector */}
      {e.kind === 'light' && eff && (
        <>
          <label className="field">
            <span>Fixture</span>
            <select
              disabled={lock}
              value={e.fixtureId ?? (LIGHT_FIXTURES.some((f) => f.name === e.lightType) ? LIGHT_FIXTURES.find((f) => f.name === e.lightType)!.id : `legacy:${e.lightType ?? 'LED panel'}`)}
              onChange={(ev) => {
                const v = ev.target.value;
                if (v.startsWith('legacy:')) {
                  onChange({ fixtureId: undefined, lightType: v.slice(7), beamSpread: undefined, beamRange: undefined }, 'Light fixture');
                  return;
                }
                const f = LIGHT_FIXTURES.find((x) => x.id === v);
                if (!f) return;
                onChange({
                  fixtureId: f.id,
                  lightType: f.name,
                  label: e.label === 'Light' || LIGHT_FIXTURES.some((x) => x.name === e.label) ? f.name : e.label,
                  kelvin: f.defaultKelvin,
                  wattage: f.wattage,
                  stand: f.defaultStand,
                  modifier: f.defaultModifier,
                  beamSpread: undefined,
                  beamRange: undefined,
                }, 'Light fixture');
              }}
            >
              {LIGHT_GROUPS.map((grp) => (
                <optgroup key={grp} label={grp}>
                  {LIGHT_FIXTURES.filter((f) => f.group === grp).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}{f.wattage ? ` (${f.wattage}W)` : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
              {!e.fixtureId && (
                <optgroup label="Classic Types">
                  {LIGHT_TYPES.map((lt) => (
                    <option key={lt} value={`legacy:${lt}`}>{lt}</option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>

          <div className="op-row-2">
            <label className="field">
              <span>Modifier</span>
              <select
                disabled={lock}
                value={e.modifier ?? 'None'}
                onChange={(ev) => onChange({ modifier: ev.target.value, beamSpread: undefined, beamRange: undefined }, 'Light modifier')}
              >
                {LIGHT_MODIFIERS.map((m) => (
                  <option key={m.id} value={m.id}>{m.label}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Mount / Stand</span>
              <select
                disabled={lock}
                value={e.stand ?? eff.stand}
                onChange={(ev) => onChange({ stand: ev.target.value }, 'Light stand')}
              >
                {STAND_TYPES.map((st) => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="field">
            <span>Diffusion</span>
            <div className="op-pill-row">
              {DIFFUSION_LEVELS.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  disabled={lock}
                  className={`small op-pill${(e.diffusion ?? 'None') === d.id ? ' on' : ''}`}
                  onClick={() => onChange({ diffusion: d.id, beamSpread: undefined, beamRange: undefined }, 'Diffusion')}
                >
                  {d.id}
                </button>
              ))}
            </div>
          </div>

          <div className="row op-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <label className="check op-check">
              <input
                type="checkbox"
                disabled={lock}
                checked={!!e.eggcrate}
                onChange={(ev) => onChange({ eggcrate: ev.target.checked, beamSpread: undefined }, 'Eggcrate grid')}
              />
              <span>Eggcrate / Grid</span>
            </label>
            <span className="muted small">
              {eff.spread}° · {showDistance(eff.range, dist)} {dist}
            </span>
          </div>

          <label className="field">
            <span>Intensity — {Math.round(eff.intensity)}%</span>
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              disabled={lock}
              value={eff.intensity}
              onChange={(ev) => onChange({ intensity: Number(ev.target.value) }, null)}
            />
          </label>

          <div className="field">
            <span>Color Temp — {eff.kelvin}K</span>
            <input
              type="range"
              min={2700}
              max={6500}
              step={100}
              disabled={lock}
              value={eff.kelvin}
              onChange={(ev) => onChange({ kelvin: Number(ev.target.value), color: undefined }, null)}
            />
            <div className="op-pill-row op-kelvin-row">
              {[2700, 3200, 4500, 5600, 6500].map((k) => (
                <button
                  key={k}
                  type="button"
                  disabled={lock}
                  className={`small op-pill${!e.color && eff.kelvin === k ? ' on' : ''}`}
                  onClick={() => onChange({ kelvin: k, color: undefined }, 'Kelvin')}
                  style={{ borderBottom: `2px solid ${kelvinColor(k)}` }}
                >
                  {k / 1000}K
                </button>
              ))}
              <label className="op-gel-pick" title="Custom RGB / Gel tint">
                <input
                  type="color"
                  disabled={lock}
                  value={eff.color}
                  onChange={(ev) => onChange({ color: ev.target.value }, null)}
                  aria-label="Custom light gel color"
                />
              </label>
            </div>
          </div>

          <div className="op-row-2">
            <label className="field">
              <span>Beam Spread {e.beamSpread ? '' : '(auto)'}</span>
              <NumberInput
                suffix="°"
                className="cell-num small"
                min={10}
                max={360}
                decimals={0}
                grouping={false}
                disabled={lock}
                value={e.beamSpread ?? eff.spread}
                onChange={(n) => onChange({ beamSpread: n })}
              />
            </label>
            <label className="field">
              <span>Throw {e.beamRange ? '' : '(auto)'}</span>
              <NumberInput
                suffix={dist}
                className="cell-num small"
                min={2}
                max={60}
                decimals={1}
                grouping={false}
                disabled={lock}
                value={showDistance(e.beamRange ?? eff.range, dist)}
                onChange={(n) => onChange({ beamRange: n != null ? storeDistance(n, dist) : undefined })}
              />
            </label>
          </div>
          {(e.beamSpread !== undefined || e.beamRange !== undefined) && !lock && (
            <button
              type="button"
              className="small link"
              onClick={() => onChange({ beamSpread: undefined, beamRange: undefined }, 'Reset beam optics')}
            >
              Reset optics to {eff.modifier.id} auto
            </button>
          )}
        </>
      )}

      {/* Grip & Ragging Inspector */}
      {e.kind === 'grip' && (
        <>
          <label className="field">
            <span>Grip Item</span>
            <select
              disabled={lock}
              value={e.gripType ?? e.preset ?? 'neg-fill'}
              onChange={(ev) => {
                const g = GRIP_PRESETS.find((x) => x.id === ev.target.value);
                if (!g) return;
                onChange({
                  gripType: g.id,
                  preset: g.id,
                  gripRole: g.gripRole,
                  w: g.w,
                  h: g.h,
                  color: g.color,
                  label: g.shortLabel,
                }, 'Grip preset');
              }}
            >
              {GRIP_PRESETS.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Beam Effect</span>
            <select
              disabled={lock}
              value={e.gripRole ?? 'block'}
              onChange={(ev) => onChange({ gripRole: ev.target.value as PlanElement['gripRole'] }, 'Grip beam role')}
            >
              <option value="block">Block light (Neg fill / Flag)</option>
              <option value="diffuse">Diffuse light (Silk / Net)</option>
              <option value="bounce">Bounce / Reflect</option>
              <option value="none">Stand / Prop only</option>
            </select>
          </label>
        </>
      )}

      {/* Camera Support Inspector */}
      {e.kind === 'support' && (
        <label className="field">
          <span>Support Rig</span>
          <select
            disabled={lock}
            value={e.supportType ?? e.preset ?? 'dolly'}
            onChange={(ev) => {
              const s = SUPPORT_PRESETS.find((x) => x.id === ev.target.value);
              if (!s) return;
              onChange({
                supportType: s.id,
                preset: s.id,
                w: s.w,
                h: s.h,
                color: s.color,
                label: s.shortLabel,
              }, 'Support rig');
            }}
          >
            {SUPPORT_PRESETS.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
      )}

      {/* Actor Inspector */}
      {e.kind === 'actor' && (
        <>
          <label className="field">
            <span>Character</span>
            <select
              disabled={lock}
              value={e.character ?? ''}
              onChange={(ev) => {
                const c = ev.target.value;
                onChange({ character: c || undefined, label: c || 'Actor' }, 'Character');
              }}
            >
              <option value="">Unassigned</option>
              {characters.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </label>
          <div className="field">
            <span>Color</span>
            <ColorMixer
              value={actorColor(proj, e)}
              disabled={lock}
              onPreview={(hex) => onColor(e.character || e.label || 'Actor', hex, null)}
              onCommit={(hex) => onColor(e.character || e.label || 'Actor', hex, 'Actor color')}
            />
          </div>
        </>
      )}

      {/* Window Inspector */}
      {e.kind === 'window' && (
        <label className="field">
          <span>Window Glazing</span>
          <select
            disabled={lock}
            value={e.windowDiff ?? 'Clear'}
            onChange={(ev) => onChange({ windowDiff: ev.target.value }, 'Window diffusion')}
          >
            {WINDOW_DIFFUSIONS.map((d) => (
              <option key={d} value={d}>{d === 'Blackout' ? 'Blackout (blocks light)' : d}</option>
            ))}
          </select>
        </label>
      )}

      {/* Door Inspector */}
      {e.kind === 'door' && (
        <>
          <div className="op-row-2">
            <label className="field">
              <span>Hinge</span>
              <select
                disabled={lock || (!onSet && fromSet)}
                value={e.hinge ?? 'left'}
                onChange={(ev) => onChange({ hinge: ev.target.value as PlanElement['hinge'] }, 'Door hinge')}
              >
                {DOOR_HINGES.map((h) => (
                  <option key={h.id} value={h.id}>{h.label}</option>
                ))}
              </select>
            </label>
            <div className="field">
              <span>Swing</span>
              <button
                type="button"
                disabled={lock || (!onSet && fromSet)}
                className="small"
                onClick={() => onChange({ swingFlip: !e.swingFlip }, 'Flip door')}
              >
                Flip side
              </button>
            </div>
          </div>
          {onToggleDoor && (
            <div className="field">
              <span>{onSet ? 'Default state' : 'State in this shot'}</span>
              <button type="button" disabled={ro} className={`small${doorClosed ? ' on' : ''}`} onClick={onToggleDoor}>
                {doorClosed ? 'Shut (blocks view & light)' : 'Open (lets view & light through)'}
              </button>
            </div>
          )}
        </>
      )}

      {/* Prop / Furniture Inspector */}
      {e.kind === 'prop' && (
        <>
          <div className="op-row-2">
            <label className="field">
              <span>Preset</span>
              <select
                disabled={lock}
                value={e.preset ?? ''}
                onChange={(ev) => {
                  const p = FURNITURE_PRESETS.find((x) => x.id === ev.target.value);
                  if (!p) { onChange({ preset: undefined }, 'Custom prop'); return; }
                  onChange({ preset: p.id, label: p.name, w: p.w, h: p.h, shape: p.shape }, 'Furniture preset');
                }}
              >
                <option value="">Custom prop</option>
                {FURNITURE_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Outline</span>
              <select
                disabled={lock}
                value={e.shape ?? 'rect'}
                onChange={(ev) => onChange({ shape: ev.target.value as PlanElement['shape'], preset: undefined }, 'Shape')}
              >
                <option value="rect">Rectangle</option>
                <option value="round">Round / Oval</option>
                <option value="l">L-Shape</option>
              </select>
            </label>
          </div>
          {isMovableSetProp && moved && onResetMove && !ro && (
            <button type="button" className="small link" onClick={onResetMove}>
              Reset to set position
            </button>
          )}
        </>
      )}

      {/* Dimensions for sized elements */}
      {isSized(e) && (
        <div className="op-row-2">
          <label className="field">
            <span>{e.kind === 'wall' ? 'Length' : 'Width'}</span>
            <NumberInput
              suffix={dist}
              className="cell-num small"
              min={0.2}
              max={200}
              decimals={2}
              grouping={false}
              disabled={lock || (isMovableSetProp && !onSet)}
              value={showDistance(e.w ?? 3, dist)}
              onChange={(n) => n && n > 0 && onChange({ w: storeDistance(n, dist) }, null)}
            />
          </label>
          <label className="field">
            <span>{e.kind === 'wall' ? 'Thickness' : 'Depth'}</span>
            <NumberInput
              suffix={dist}
              className="cell-num small"
              min={0.2}
              max={100}
              decimals={2}
              grouping={false}
              disabled={lock || (isMovableSetProp && !onSet)}
              value={showDistance(e.h ?? 0.5, dist)}
              onChange={(n) => n && n > 0 && onChange({ h: storeDistance(n, dist) }, null)}
            />
          </label>
        </div>
      )}

      {/* Motion path controls for Cameras and Actors */}
      {(e.kind === 'camera' || e.kind === 'actor') && (
        <div className="field">
          <span>Blocking Move Path</span>
          <div className="row op-row">
            <button type="button" disabled={lock} className="small" onClick={onMovePoint}>
              + Move point
            </button>
            {(e.path?.length ?? 0) > 0 && !lock && (
              <button type="button" className="small danger-text" onClick={() => onChange({ path: undefined }, 'Clear path')}>
                Clear ({e.path!.length})
              </button>
            )}
          </div>
          {(e.path?.length ?? 0) > 0 && (
            <ul className="op-path-list">
              {e.path!.map((k, idx) => (
                <li key={idx} className="row" style={{ justifyContent: 'space-between', fontSize: 12 }}>
                  <span className="muted">
                    Step {idx + 1}: {showDistance(k.x, dist).toFixed(1)}, {showDistance(k.y, dist).toFixed(1)} {dist}
                  </span>
                  {!lock && (
                    <button
                      type="button"
                      className="small ghost"
                      onClick={() => {
                        const next = e.path!.filter((_, i) => i !== idx);
                        onChange({ path: next.length ? next : undefined }, 'Remove move point');
                      }}
                    >
                      ×
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Position & Rotation */}
      <div className="op-row-3">
        <label className="field">
          <span>X</span>
          <NumberInput
            suffix={dist}
            className="cell-num small"
            decimals={1}
            grouping={false}
            disabled={lock}
            value={showDistance(e.x, dist)}
            onChange={(n) => n !== undefined && onChange({ x: storeDistance(n, dist) }, null)}
          />
        </label>
        <label className="field">
          <span>Y</span>
          <NumberInput
            suffix={dist}
            className="cell-num small"
            decimals={1}
            grouping={false}
            disabled={lock}
            value={showDistance(e.y, dist)}
            onChange={(n) => n !== undefined && onChange({ y: storeDistance(n, dist) }, null)}
          />
        </label>
        <label className="field">
          <span>Angle</span>
          <NumberInput
            suffix="°"
            className="cell-num small"
            decimals={0}
            grouping={false}
            disabled={lock}
            value={Math.round(e.rot)}
            onChange={(n) => n !== undefined && onChange({ rot: n }, null)}
          />
        </label>
      </div>

      {e.kind !== 'wall' && e.kind !== 'text' && (
        <label className="check op-check">
          <input
            type="checkbox"
            disabled={lock}
            checked={!!e.hideLabel}
            onChange={(ev) => onChange({ hideLabel: ev.target.checked || undefined }, 'Label visibility')}
          />
          <span>Hide canvas label</span>
        </label>
      )}

      {!lock && !(fromSet && !onSet) && (
        <div className="op-insp-footer">
          <button type="button" className="small danger-text" onClick={onDelete}>
            Delete {KIND_LABEL[e.kind]}
          </button>
        </div>
      )}
    </div>
  );
}

export function ElementList({ els, onSet, moved, onSelect }: {
  els: PlanElement[];
  onSet?: boolean;
  moved?: Record<string, unknown>;
  onSelect: (id: string) => void;
}) {
  const dist = useUnits().distance;
  if (!els.length) return <p className="muted small">Nothing here yet.</p>;
  return (
    <ul className="op-elist">
      {els.map((e) => (
        <li key={e.id}>
          <button type="button" onClick={() => onSelect(e.id)}>
            <b>{e.label || KIND_LABEL[e.kind]}</b>
            <span className="muted">
              {e.kind === 'camera'
                ? `${e.focal ?? 35}mm`
                : e.kind === 'light'
                  ? `${effectiveLight(e).intensity}% · ${effectiveLight(e).kelvin}K`
                  : e.kind === 'wall'
                    ? `${showDistance(e.w ?? 0, dist).toFixed(1)} ${dist}`
                    : onSet
                      ? KIND_LABEL[e.kind]
                      : moved?.[e.id]
                        ? 'moved'
                        : KIND_LABEL[e.kind]}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ShotPanel({ shot, els, set, ro, shots, onEditSet, onSelectShot, onNewShot, onSelect, pos, onPos }: {
  shot: Shot;
  els: PlanElement[];
  set?: PlanSet;
  ro: boolean;
  shots: Shot[];
  onEditSet: () => void;
  onSelectShot: (id: string) => void;
  onNewShot: () => void;
  onSelect: (id: string) => void;
  pos: number;
  onPos: (p: number) => void;
}) {
  const maxPos = els.reduce((m, e) => Math.max(m, e.path?.length ?? 0), 0);
  return (
    <div className="inspector pad">
      <div className="side-head">
        <b>Shot {shot.shotNumber}</b>
        {!ro && <button type="button" className="small link" onClick={onNewShot}>＋ Shot</button>}
      </div>
      {shots.length > 1 && (
        <label className="field">
          <span>Active shot</span>
          <select value={shot.id} onChange={(e) => onSelectShot(e.target.value)}>
            {shots.map((s) => (
              <option key={s.id} value={s.id}>
                Shot {s.shotNumber}{s.subject ? ` — ${s.subject}` : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {shot.subject && <p className="muted small">{shot.subject}</p>}

      {maxPos > 0 && (
        <div className="field">
          <span>Move preview</span>
          <div className="op-pill-row">
            {Array.from({ length: maxPos + 1 }, (_, i) => (
              <button
                key={i}
                type="button"
                className={`small op-pill${pos === i ? ' on' : ''}`}
                onClick={() => onPos(i)}
              >
                {i === 0 ? 'Start' : i === maxPos ? 'End' : `Pt ${i}`}
              </button>
            ))}
          </div>
        </div>
      )}

      <h4>In this shot ({els.length})</h4>
      <ElementList els={els} onSelect={onSelect} />

      <h4>Set</h4>
      <div className="row op-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <span>{set?.name ?? 'No set drawn yet'}</span>
        <button type="button" className="small link" onClick={onEditSet}>
          {set ? 'Edit set' : 'Draw the set'}
        </button>
      </div>
    </div>
  );
}

export function SetPanel({ set, scene, usedIn, ro, bg, onPick, onChange, onImport, onMeasure, measuring, movingBg, onMoveBg, onSelect }: {
  set?: PlanSet;
  scene: DerivedScene;
  usedIn: number;
  ro: boolean;
  bg: { id?: string; width: number; opacity: number };
  onSelect: (id: string) => void;
  onPick: (id: string | null) => void;
  onChange: (patch: Partial<PlanSet>, label?: string | null) => void;
  onImport: () => void;
  onMeasure: () => void;
  measuring: boolean;
  movingBg: boolean;
  onMoveBg: () => void;
}) {
  const p = useProject();
  const dist = useUnits().distance;
  const sets = p.sets ?? [];
  const locName = (id?: string) => {
    const l = id ? p.locations.find((x) => x.id === id) : undefined;
    return l ? l.realName || l.setName : '';
  };
  const fallbackLoc = sceneLocation(p, scene);
  return (
    <div className="inspector pad op-set">
      <div className="side-head"><b>{set ? `Set: ${set.name}` : 'Set'}</b></div>
      {set && (
        <p className="muted small">
          {[locName(set.locationId), `used in ${usedIn} scene${usedIn === 1 ? '' : 's'}`].filter(Boolean).join(' › ')}
        </p>
      )}
      {(sets.length > 0 || set) && !ro && (
        <label className="field">
          <span>Scene {scene.number} is played in</span>
          <select value={set?.id ?? ''} onChange={(e) => onPick(e.target.value === '__new' ? null : e.target.value)}>
            {!set && <option value="">— not drawn yet —</option>}
            {sets.map((s) => (
              <option key={s.id} value={s.id}>
                {locName(s.locationId) ? `${locName(s.locationId)} › ${s.name}` : s.name}
              </option>
            ))}
            <option value="__new">＋ New set…</option>
          </select>
        </label>
      )}
      {set && (
        <>
          <label className="field">
            <span>Name</span>
            <input disabled={ro} value={set.name} onChange={(e) => onChange({ name: e.target.value }, null)} />
          </label>
          <label className="field">
            <span>Part of location</span>
            <select
              disabled={ro}
              value={set.locationId ?? ''}
              onChange={(e) => onChange({ locationId: e.target.value || undefined }, 'Set location')}
            >
              <option value="">None</option>
              {p.locations.map((l) => (
                <option key={l.id} value={l.id}>{l.realName || l.setName}</option>
              ))}
            </select>
          </label>
        </>
      )}
      {!set && (
        <p className="muted small">
          Draw the room for {setNameFrom(scene.set) || 'this scene'}{fallbackLoc ? ` (${fallbackLoc.realName || fallbackLoc.setName})` : ''} once here. Every shot is drawn on top of it.
        </p>
      )}

      <h4>Floor plan</h4>
      {bg.id ? (
        <>
          <div className="row op-row">
            {!ro && <button type="button" className="small" onClick={onImport}>Replace…</button>}
            {!ro && <button type="button" className="small danger-text" onClick={() => onChange({ backgroundId: undefined }, 'Remove floor plan')}>Remove</button>}
          </div>
          {!ro && (
            <button type="button" className={`small${measuring ? ' on' : ''}`} onClick={onMeasure} disabled={measuring}>
              {measuring ? 'Measuring… click two points' : 'Measure to scale…'}
            </button>
          )}
          <p className="muted small">Click both ends of a wall you know the length of, then type its real length.</p>
          {!ro && (
            <button type="button" className={`small${movingBg ? ' on' : ''}`} onClick={onMoveBg}>
              {movingBg ? 'Done moving' : 'Move floor plan'}
            </button>
          )}
          <label className="field">
            <span>Width</span>
            <NumberInput
              suffix={dist}
              className="cell-num small"
              decimals={1}
              disabled={ro}
              value={showDistance(bg.width, dist)}
              onChange={(n) => n && n > 0 && onChange({ bgWidth: storeDistance(n, dist) })}
            />
          </label>
          <label className="field">
            <span>Show underneath — {Math.round(bg.opacity * 100)}%</span>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              disabled={ro}
              value={bg.opacity}
              onChange={(e) => onChange({ bgOpacity: Number(e.target.value) }, null)}
            />
          </label>
        </>
      ) : (
        <>
          {!ro && <button type="button" className="small" onClick={onImport}>Add floor plan…</button>}
          <p className="muted small">A picture or a PDF (first page). Trace the walls over it, or use it as a background.</p>
        </>
      )}

      <h4>In the room</h4>
      <ElementList els={set?.elements ?? []} onSet onSelect={onSelect} />
      <p className="muted small"><Hint>{'Walls, doors and windows drawn here are the same in every shot. Furniture here is where it starts; a shot can move it.'}</Hint></p>
    </div>
  );
}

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
import { POWER_PRESETS, nearestPowerSource, type PowerSummary } from '../../visualize/power';
import { DEFAULT_METER_SETTINGS, measureLightAt } from '../../visualize/lightMeter';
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
  allElements: PlanElement[];
  setIds: Set<string>;
  powerSummary: PowerSummary;
  moved?: boolean;
  doorClosed?: boolean;
  onToggleDoor?: () => void;
  onResetMove?: () => void;
  onEditSet: () => void;
  onChange: (p: Partial<PlanElement>, label?: string | null) => void;
  onUpdateOther: (id: string, source: 'set' | 'shot', patch: Partial<PlanElement>, label?: string | null) => void;
  onSelectElement: (id: string, source: 'set' | 'shot') => void;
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
    allElements,
    setIds,
    powerSummary,
    moved,
    doorClosed,
    onToggleDoor,
    onResetMove,
    onEditSet,
    onChange,
    onUpdateOther,
    onSelectElement,
    onColor,
    onMovePoint,
    onDelete,
    onDuplicate,
    onSelectNone,
  } = props;
  const proj = useProject();
  const dist = useUnits().distance;

  const isLockedSetEl = fromSet && !onSet && !isFurniture(e) && e.kind !== 'door';
  const isMovableSetProp = fromSet && !onSet && isFurniture(e);
  const lock = ro || isLockedSetEl;
  const metaLock = lock || isMovableSetProp;

  const eff = e.kind === 'light' ? effectiveLight(e) : null;
  const fov = e.kind === 'camera' ? fovDeg(e.focal ?? 35, sensorOf(e.sensor).w) : 0;

  const powerSources = allElements.filter((x) => x.kind === 'power');
  const myPowerLoad = e.kind === 'power' ? powerSummary.bySource.get(e.id) : undefined;
  const connectedSourceLoad = e.powerSourceId ? powerSummary.bySource.get(e.powerSourceId) : undefined;

  // Detect descendants of a power source so we never allow cyclic upstream selection
  const powerDescendants = new Set<string>();
  if (e.kind === 'power') {
    powerDescendants.add(e.id);
    let added = true;
    while (added) {
      added = false;
      for (const ps of powerSources) {
        if (ps.powerSourceId && powerDescendants.has(ps.powerSourceId) && !powerDescendants.has(ps.id)) {
          powerDescendants.add(ps.id);
          added = true;
        }
      }
    }
  }

  const meterReading =
    e.kind === 'meter'
      ? measureLightAt(e, allElements, {
          iso: e.meterIso ?? DEFAULT_METER_SETTINGS.iso,
          shutterDenom: e.meterShutter ?? DEFAULT_METER_SETTINGS.shutterDenom,
          unit: e.meterUnit ?? DEFAULT_METER_SETTINGS.unit,
        })
      : null;

  return (
    <div className="inspector pad op-insp">
      <div className="side-head">
        <div className="op-insp-title">
          <b>{KIND_LABEL[e.kind]}</b>
          {fromSet && !onSet && <span className="pill small">On set</span>}
        </div>
        <div className="row op-insp-actions">
          {!lock && e.kind !== 'meter' && (
            <button type="button" className="small ghost" onClick={() => onChange({ rot: ((e.rot ?? 0) + 45) % 360 }, 'Rotate')} title="Rotate +45°">
              ↻45°
            </button>
          )}
          {!metaLock && (
            <button type="button" className="small ghost" onClick={onDuplicate} title="Duplicate (Ctrl+D)">
              Dup
            </button>
          )}
          <button type="button" className="small ghost" onClick={onSelectNone} title="Back to list">
            ×
          </button>
        </div>
      </div>

      {isLockedSetEl && (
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
            disabled={metaLock}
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

          {/* Power Connection & Draw */}
          <div className="op-pwr-box">
            <div className="op-row-2">
              <label className="field">
                <span>Watts</span>
                <NumberInput
                  suffix="W"
                  className="cell-num small"
                  min={0}
                  max={20000}
                  decimals={0}
                  grouping={false}
                  disabled={lock}
                  value={eff.wattage}
                  onChange={(n) => onChange({ wattage: n ?? 0 })}
                />
              </label>
              <label className="field">
                <span>Active Draw</span>
                <div className="op-static-val">
                  {Math.round(eff.wattage * (eff.intensity / 100))} W
                </div>
              </label>
            </div>
            <label className="field">
              <span>Power Source</span>
              <div className="row" style={{ gap: 4 }}>
                <select
                  disabled={lock}
                  value={e.powerSourceId && powerSources.some((ps) => ps.id === e.powerSourceId) ? e.powerSourceId : ''}
                  onChange={(ev) => onChange({ powerSourceId: ev.target.value || undefined }, 'Power connection')}
                  style={{ flex: 1, minWidth: 0 }}
                >
                  <option value="">Unplugged</option>
                  {powerSources.map((ps) => {
                    const pl = powerSummary.bySource.get(ps.id);
                    const tag = pl ? ` (${pl.watts}/${pl.maxWatts}W${pl.status === 'overload' ? ' OVER' : ''})` : '';
                    return (
                      <option key={ps.id} value={ps.id}>
                        {ps.label}{tag}
                      </option>
                    );
                  })}
                </select>
                {!lock && powerSources.length > 0 && (
                  <button
                    type="button"
                    className="small"
                    title="Plug into nearest power source"
                    onClick={() => {
                      const near = nearestPowerSource(e, allElements);
                      if (near) onChange({ powerSourceId: near.id }, 'Plug nearest power');
                    }}
                  >
                    Nearest
                  </button>
                )}
              </div>
            </label>
            {connectedSourceLoad?.status === 'overload' && (
              <div className="op-alert overload">
                Circuit overloaded ({connectedSourceLoad.watts}/{connectedSourceLoad.maxWatts}W)
              </div>
            )}
            {connectedSourceLoad?.status === 'warn' && (
              <div className="op-alert warn">
                Above 80% continuous load ({connectedSourceLoad.pct}%)
              </div>
            )}
          </div>
        </>
      )}

      {/* Power Distribution Source Inspector */}
      {e.kind === 'power' && myPowerLoad && (
        <>
          <label className="field">
            <span>Power Preset</span>
            <select
              disabled={lock}
              value={e.powerType ?? e.preset ?? 'wall-outlet'}
              onChange={(ev) => {
                const pw = POWER_PRESETS.find((x) => x.id === ev.target.value);
                if (!pw) return;
                onChange({
                  powerType: pw.id,
                  preset: pw.id,
                  maxAmps: pw.maxAmps,
                  voltage: pw.voltage,
                  maxWatts: pw.maxWatts,
                  label: POWER_PRESETS.some((x) => x.shortLabel === e.label) ? pw.shortLabel : e.label,
                }, 'Power source');
              }}
            >
              {POWER_PRESETS.map((pw) => (
                <option key={pw.id} value={pw.id}>
                  {pw.name} ({pw.maxAmps}A · {pw.maxWatts}W)
                </option>
              ))}
            </select>
          </label>

          {/* Load Bar */}
          <div className="op-load-panel">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <b>{myPowerLoad.watts} / {myPowerLoad.maxWatts} W</b>
              <span className={`op-load-badge ${myPowerLoad.status}`}>
                {myPowerLoad.status === 'overload'
                  ? `OVERLOAD ${myPowerLoad.pct}%`
                  : myPowerLoad.status === 'warn'
                    ? `CAUTION ${myPowerLoad.pct}%`
                    : `OK ${myPowerLoad.pct}%`}
              </span>
            </div>
            <div className="op-load-bar" role="progressbar" aria-valuenow={myPowerLoad.pct} aria-valuemin={0} aria-valuemax={100}>
              <div
                className={`op-load-fill ${myPowerLoad.status}`}
                style={{ width: `${Math.min(100, myPowerLoad.pct)}%` }}
              />
            </div>
            <div className="row muted small" style={{ justifyContent: 'space-between' }}>
              <span>{myPowerLoad.amps} / {myPowerLoad.maxAmps} A ({myPowerLoad.voltage}V)</span>
              <span>Peak: {myPowerLoad.peakWatts}W</span>
            </div>
          </div>

          <div className="op-row-2">
            <label className="field">
              <span>Circuit / Panel</span>
              <input
                disabled={lock}
                placeholder="e.g. Circuit A"
                value={e.circuit ?? ''}
                onChange={(ev) => onChange({ circuit: ev.target.value || undefined }, null)}
              />
            </label>
            <div className="field">
              <span>Voltage</span>
              <div className="op-pill-row">
                {[120, 230].map((v) => (
                  <button
                    key={v}
                    type="button"
                    disabled={lock}
                    className={`small op-pill${myPowerLoad.voltage === v ? ' on' : ''}`}
                    onClick={() => onChange({
                      voltage: v,
                      maxWatts: Math.round(myPowerLoad.maxAmps * v),
                    }, 'Voltage')}
                  >
                    {v}V
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="op-row-2">
            <label className="field">
              <span>Max Amps</span>
              <NumberInput
                suffix="A"
                className="cell-num small"
                min={1}
                max={400}
                decimals={1}
                grouping={false}
                disabled={lock}
                value={myPowerLoad.maxAmps}
                onChange={(n) => n && n > 0 && onChange({ maxAmps: n, maxWatts: Math.round(n * myPowerLoad.voltage) })}
              />
            </label>
            <label className="field">
              <span>Max Watts</span>
              <NumberInput
                suffix="W"
                className="cell-num small"
                min={100}
                max={100000}
                decimals={0}
                grouping={false}
                disabled={lock}
                value={myPowerLoad.maxWatts}
                onChange={(n) => n && n > 0 && onChange({ maxWatts: n, maxAmps: Number((n / myPowerLoad.voltage).toFixed(1)) })}
              />
            </label>
          </div>

          {(!fromSet || onSet) && (
            <label className="field">
              <span>Fed By Upstream Source</span>
              <select
                disabled={lock}
                value={e.powerSourceId ?? ''}
                onChange={(ev) => onChange({ powerSourceId: ev.target.value || undefined }, 'Daisy-chain power')}
              >
                <option value="">Independent source</option>
                {powerSources
                  .filter((ps) => !powerDescendants.has(ps.id))
                  .map((ps) => (
                    <option key={ps.id} value={ps.id}>{ps.label}</option>
                  ))}
              </select>
            </label>
          )}

          <div className="field">
            <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Connected Loads ({myPowerLoad.loads.length})</span>
              {!lock && !onSet && (
                <button
                  type="button"
                  className="small link"
                  onClick={() => {
                    const unplugged = allElements
                      .filter((x) => x.kind === 'light' && !x.powerSourceId)
                      .sort((a, b) => Math.hypot(a.x - e.x, a.y - e.y) - Math.hypot(b.x - e.x, b.y - e.y));
                    if (unplugged[0]) {
                      onUpdateOther(unplugged[0].id, setIds.has(unplugged[0].id) ? 'set' : 'shot', { powerSourceId: e.id }, 'Plug nearest light');
                    }
                  }}
                >
                  + Plug nearest light
                </button>
              )}
            </div>
            {myPowerLoad.loads.length > 0 ? (
              <ul className="op-elist">
                {myPowerLoad.loads.map((item) => (
                  <li key={item.id} className="row" style={{ gap: 4, alignItems: 'center' }}>
                    <button
                      type="button"
                      onClick={() => onSelectElement(item.id, setIds.has(item.id) ? 'set' : 'shot')}
                      style={{ flex: 1 }}
                    >
                      <b>{item.label}</b>
                      <span className="muted">{item.watts}W</span>
                    </button>
                    {!lock && (
                      <button
                        type="button"
                        className="small ghost"
                        title="Unplug"
                        aria-label={`Unplug ${item.label}`}
                        onClick={() => onUpdateOther(item.id, setIds.has(item.id) ? 'set' : 'shot', { powerSourceId: undefined }, 'Unplug')}
                      >
                        ×
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted small">Nothing plugged in. Use Cable (C) or select a light to connect.</p>
            )}
          </div>
        </>
      )}

      {/* Light Meter Inspector */}
      {e.kind === 'meter' && meterReading && (
        <>
          <div className="op-meter-card">
            <div className="op-meter-main">
              <strong className="op-meter-stop">{meterReading.tStopLabel}</strong>
              <span className="op-meter-fc">
                {(e.meterUnit ?? 'fc') === 'lux' ? `${meterReading.lux} lux` : `${meterReading.fc} fc`}
              </span>
            </div>
            <div className="row muted small" style={{ justifyContent: 'space-between' }}>
              <span>{meterReading.kelvin}K blended</span>
              <span>
                {meterReading.contrastRatio ? `Ratio ${meterReading.contrastRatio} (${meterReading.stopsDiff} stops)` : 'Single / Ambient'}
              </span>
            </div>
          </div>

          <div className="op-row-3">
            <label className="field">
              <span>ISO</span>
              <select
                disabled={lock}
                value={e.meterIso ?? 800}
                onChange={(ev) => onChange({ meterIso: Number(ev.target.value) }, 'Meter ISO')}
              >
                {[100, 200, 400, 800, 1600, 3200, 6400].map((v) => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Shutter</span>
              <select
                disabled={lock}
                value={e.meterShutter ?? 48}
                onChange={(ev) => onChange({ meterShutter: Number(ev.target.value) }, 'Meter shutter')}
              >
                {[48, 50, 60, 100, 120, 250].map((v) => (
                  <option key={v} value={v}>1/{v}s</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Unit</span>
              <select
                disabled={lock}
                value={e.meterUnit ?? 'fc'}
                onChange={(ev) => onChange({ meterUnit: ev.target.value as 'fc' | 'lux' }, 'Meter unit')}
              >
                <option value="fc">fc</option>
                <option value="lux">lux</option>
              </select>
            </label>
          </div>

          <div className="field">
            <span>Per-Light Breakdown</span>
            {meterReading.contributions.length > 0 ? (
              <div className="op-meter-table">
                {meterReading.contributions.map((c) => (
                  <div key={c.id} className="op-meter-row">
                    <span className="op-meter-name" title={c.label}>{c.label}</span>
                    <span className="muted small">{c.distFt} ft</span>
                    <span className="op-meter-val">
                      {(e.meterUnit ?? 'fc') === 'lux' ? `${c.lux} lx` : `${c.fc} fc`}
                    </span>
                    <span className={`op-meter-badge ${c.status}`}>{c.status}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted small">Place lights in this shot to measure incident illumination.</p>
            )}
          </div>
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
                disabled={metaLock}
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
                disabled={metaLock}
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
              disabled={metaLock}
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
              disabled={metaLock}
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
            disabled={metaLock}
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

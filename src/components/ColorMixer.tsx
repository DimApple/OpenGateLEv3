import { useEffect, useRef, useState } from 'react';
import { CHARACTER_PALETTE } from '../visualize/openplot';

// A colour picker: ready-made swatches, the system colour picker, a hex code and red/green/blue
// sliders. `onPreview` runs while dragging (not undoable); `onCommit` once a choice is made, with the
// colour it started from so the caller can make a single undo step.

const HEX = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i;
const norm = (h: string) => { const m = h.trim().match(HEX); if (!m) return null; const x = m[1].length === 3 ? m[1].split('').map((c) => c + c).join('') : m[1]; return `#${x.toLowerCase()}`; };
const toRgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (rgb: number[]) => `#${rgb.map((n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')}`;

export function ColorMixer({ value, onPreview, onCommit, disabled, swatches = CHARACTER_PALETTE }: {
  value: string; onPreview: (hex: string) => void; onCommit: (hex: string, from: string) => void; disabled?: boolean; swatches?: string[];
}) {
  const current = norm(value) ?? '#3b82f6';
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(current);
  const start = useRef<string | null>(null);
  useEffect(() => setText(current), [current]);
  const rgb = toRgb(current);
  const preview = (hex: string) => { if (start.current == null) start.current = current; onPreview(hex); };
  const commit = (hex?: string) => {
    const from = start.current ?? current;
    start.current = null;
    const to = hex ?? current;
    if (to !== from) onCommit(to, from);
  };
  return (
    <div className="color-mixer">
      <div className="cm-row">
        <button type="button" className="cm-current" style={{ background: current }} disabled={disabled} aria-expanded={open} onClick={() => setOpen((o) => !o)} title="Mix a colour" aria-label={`Colour ${current}, click to mix`} />
        {swatches.map((c) => (
          <button key={c} type="button" className={`cm-swatch${c === current ? ' on' : ''}`} style={{ background: c }} disabled={disabled} aria-label={`Colour ${c}`} onClick={() => { start.current = null; if (c !== current) onCommit(c, current); }} />
        ))}
      </div>
      {open && !disabled && (
        <div className="cm-panel">
          <div className="cm-row">
            <input type="color" value={current} aria-label="Pick a colour" onChange={(e) => preview(e.target.value)} onBlur={() => commit()} />
            <label className="cm-hex">Hex
              <input value={text} spellCheck={false} maxLength={7} aria-label="Hex colour"
                onChange={(e) => { setText(e.target.value); const h = norm(e.target.value); if (h) preview(h); }}
                onBlur={() => { setText(current); commit(); }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
            </label>
          </div>
          {(['Red', 'Green', 'Blue'] as const).map((name, i) => (
            <label key={name} className="cm-channel">
              <span>{name[0]}</span>
              <input type="range" min={0} max={255} value={rgb[i]} aria-label={name}
                style={{ ['--from' as string]: toHex(rgb.map((v, j) => (j === i ? 0 : v))), ['--to' as string]: toHex(rgb.map((v, j) => (j === i ? 255 : v))) }}
                onChange={(e) => preview(toHex(rgb.map((v, j) => (j === i ? Number(e.target.value) : v))))}
                onPointerUp={() => commit()} onKeyUp={() => commit()} onBlur={() => commit()} />
              <input type="number" min={0} max={255} value={rgb[i]} aria-label={`${name} 0 to 255`} className="cm-num"
                onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n)) preview(toHex(rgb.map((v, j) => (j === i ? n : v)))); }}
                onBlur={() => commit()} />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

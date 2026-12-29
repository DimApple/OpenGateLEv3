import { useRef, useState } from 'react';

const MIN = 25, MAX = 75, EVEN = 50;
const clamp = (n: number) => Math.round(Math.max(MIN, Math.min(MAX, n)) * 10) / 10;
function read(key: string): number {
  try { const n = parseFloat(localStorage.getItem(key) ?? ''); return n >= MIN && n <= MAX ? n : EVEN; } catch { return EVEN; }
}
function store(key: string, n: number) {
  try { localStorage.setItem(key, String(n)); } catch { /* private window: lasts until the page closes */ }
}

/** Two panes with a line between them to drag. `size` is the second pane's share in percent, remembered on
 *  this device. Half and half until someone drags; double-click goes back to that. `rows`: one above the other. */
export function useSplit(key: string, rows: boolean, label: string) {
  const [size, setSize] = useState(() => read(key));
  const now = useRef(size);
  const dragging = useRef(false);
  const move = (n: number) => { now.current = clamp(n); setSize(now.current); };
  const set = (n: number) => { move(n); store(key, now.current); };
  const stop = () => { if (dragging.current) { dragging.current = false; store(key, now.current); } };
  const [less, more] = rows ? ['ArrowDown', 'ArrowUp'] : ['ArrowRight', 'ArrowLeft'];
  const handle = {
    className: 'split-handle', role: 'separator', tabIndex: 0, 'aria-label': label, title: 'Drag to resize. Double-click for half and half.',
    'aria-orientation': rows ? 'horizontal' as const : 'vertical' as const, 'aria-valuemin': MIN, 'aria-valuemax': MAX, 'aria-valuenow': Math.round(size),
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture?.(e.pointerId); dragging.current = true; },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!dragging.current) return;
      const box = e.currentTarget.parentElement!.getBoundingClientRect();
      move(rows ? (box.bottom - e.clientY) / box.height * 100 : (box.right - e.clientX) / box.width * 100);
    },
    onPointerUp: stop, onPointerCancel: stop, onLostPointerCapture: stop,
    onDoubleClick: () => set(EVEN),
    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === less || e.key === more) { e.preventDefault(); set(now.current + (e.key === more ? 5 : -5)); } },
  };
  return { size, handle };
}

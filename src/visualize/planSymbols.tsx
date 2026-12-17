import type { PlanElement } from '../model/types';
import { effectiveLight } from './fixtures';
import { furniturePath } from './planShapes';

/** Architectural top-down light fixture graphic, centered at (0, 0) facing +x (0 deg). */
export function LightSymbolGraphic({ e, ink = 'currentColor' }: { e: PlanElement; ink?: string }) {
  const eff = effectiveLight(e);
  const c = eff.color;
  const mod = e.modifier ?? 'None';
  const hasDoors = mod === 'Barndoors';
  const hasDome = mod === 'Dome / Softbox' || mod === 'Octabox' || mod === 'Strip Bank' || mod === 'Parabolic';
  const hasLantern = mod === 'Lantern';
  const hasSnoot = mod === 'Snoot';
  const hasFresnel = mod === 'Fresnel Lens';

  return (
    <g className="op-sym-light">
      {/* Modifier hood / mount geometry extending toward +x */}
      {hasDome && (
        <path
          d={
            mod === 'Octabox'
              ? 'M 0.25 -0.65 L 0.85 -0.95 L 1.05 -0.35 L 1.05 0.35 L 0.85 0.95 L 0.25 0.65 Z'
              : mod === 'Strip Bank'
                ? 'M 0.25 -0.35 L 0.95 -1.15 L 0.95 1.15 L 0.25 0.35 Z'
                : 'M 0.25 -0.45 Q 1.05 -0.95 1.05 0 Q 1.05 0.95 0.25 0.45 Z'
          }
          fill={c}
          fillOpacity={0.22}
          stroke={ink}
          strokeWidth={0.07}
        />
      )}
      {hasLantern && (
        <circle cx={0} cy={0} r={0.92} fill={c} fillOpacity={0.22} stroke={ink} strokeWidth={0.06} strokeDasharray="0.18 0.12" />
      )}
      {hasDoors && (
        <g stroke={ink} strokeWidth={0.09} strokeLinecap="round">
          <line x1={0.45} y1={-0.38} x2={0.88} y2={-0.78} />
          <line x1={0.45} y1={0.38} x2={0.88} y2={0.78} />
        </g>
      )}
      {hasSnoot && (
        <polygon points="0.35,-0.34 1.05,-0.16 1.05,0.16 0.35,0.34" fill="#18181b" stroke={ink} strokeWidth={0.06} />
      )}
      {hasFresnel && (
        <g>
          <rect x={0.42} y={-0.38} width={0.22} height={0.76} rx={0.05} fill="#334155" stroke={ink} strokeWidth={0.06} />
        </g>
      )}

      {/* Fixture body by symbol type */}
      {eff.symbol === 'tube' ? (
        <g>
          <rect x={-0.22} y={-1.05} width={0.44} height={2.1} rx={0.18} fill={c} stroke={ink} strokeWidth={0.08} />
          <line x1={0.12} y1={-0.9} x2={0.12} y2={0.9} stroke="#ffffff" strokeOpacity={0.75} strokeWidth={0.08} strokeLinecap="round" />
        </g>
      ) : eff.symbol === 'panel' || eff.symbol === 'mat' ? (
        <g>
          <rect x={-0.28} y={-0.9} width={0.56} height={1.8} rx={0.1} fill={c} stroke={ink} strokeWidth={0.08} />
          <line x1={0.14} y1={-0.7} x2={0.14} y2={0.7} stroke="#ffffff" strokeOpacity={0.7} strokeWidth={0.07} />
        </g>
      ) : eff.symbol === 'fresnel' || eff.symbol === 'hmi' ? (
        <g>
          <rect x={-0.58} y={-0.44} width={1.04} height={0.88} rx={0.16} fill={c} stroke={ink} strokeWidth={0.08} />
          <line x1={-0.34} y1={-0.42} x2={-0.34} y2={0.42} stroke={ink} strokeOpacity={0.45} strokeWidth={0.06} />
          <line x1={-0.14} y1={-0.42} x2={-0.14} y2={0.42} stroke={ink} strokeOpacity={0.45} strokeWidth={0.06} />
          <circle cx={0.46} cy={0} r={0.28} fill="#fef3c7" stroke={ink} strokeWidth={0.06} />
        </g>
      ) : eff.symbol === 'practical' ? (
        <g>
          <circle cx={0} cy={0} r={0.52} fill={c} stroke={ink} strokeWidth={0.08} />
          <circle cx={0} cy={0} r={0.24} fill="#ffffff" fillOpacity={0.75} />
        </g>
      ) : eff.symbol === 'bounce' ? (
        <g>
          <path d="M -0.25 -0.85 Q 0.25 0 -0.25 0.85" fill="none" stroke={c} strokeWidth={0.22} strokeLinecap="round" />
          <path d="M -0.25 -0.85 Q 0.25 0 -0.25 0.85" fill="none" stroke={ink} strokeWidth={0.06} strokeLinecap="round" />
        </g>
      ) : (
        /* COB / Monolight */
        <g>
          <rect x={-0.55} y={-0.42} width={0.98} height={0.84} rx={0.2} fill={c} stroke={ink} strokeWidth={0.08} />
          <line x1={-0.25} y1={-0.4} x2={-0.25} y2={0.4} stroke={ink} strokeOpacity={0.45} strokeWidth={0.06} />
          <circle cx={0.42} cy={0} r={0.26} fill="#ffffff" fillOpacity={0.85} stroke={ink} strokeWidth={0.06} />
        </g>
      )}

      {/* Eggcrate grid lines across modifier mouth */}
      {e.eggcrate && (
        <g stroke={ink} strokeWidth={0.05} strokeOpacity={0.75}>
          <line x1={0.72} y1={-0.62} x2={0.72} y2={0.62} />
          <line x1={0.55} y1={-0.42} x2={0.9} y2={-0.42} />
          <line x1={0.55} y1={0} x2={0.9} y2={0} />
          <line x1={0.55} y1={0.42} x2={0.9} y2={0.42} />
        </g>
      )}

      {/* Stand footprint tick */}
      {e.stand === 'Boom Arm' && (
        <line x1={-0.55} y1={0} x2={-1.15} y2={0} stroke={ink} strokeWidth={0.08} strokeDasharray="0.16 0.1" />
      )}
    </g>
  );
}

/** Architectural top-down grip & ragging symbol, centered at (0, 0). */
export function GripSymbolGraphic({ e, ink = 'currentColor' }: { e: PlanElement; ink?: string }) {
  const w = e.w ?? 4;
  const h = e.h ?? 0.35;
  const id = e.gripType ?? e.preset ?? 'neg-fill';

  if (id === 'c-stand') {
    const r = Math.min(w, h) * 0.45;
    return (
      <g>
        {[0, 120, 240].map((deg) => {
          const rad = (deg * Math.PI) / 180;
          return <line key={deg} x1={0} y1={0} x2={Math.cos(rad) * r} y2={Math.sin(rad) * r} stroke={ink} strokeWidth={0.1} strokeLinecap="round" />;
        })}
        <circle cx={0} cy={0} r={0.22} fill={e.color ?? '#94a3b8'} stroke={ink} strokeWidth={0.07} />
      </g>
    );
  }
  if (id === 'apple-box') {
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.08} fill={e.color ?? '#b45309'} fillOpacity={0.85} stroke={ink} strokeWidth={0.07} />
        <rect x={-w * 0.16} y={-h * 0.16} width={w * 0.32} height={h * 0.32} rx={0.06} fill="#1f2937" fillOpacity={0.75} />
      </g>
    );
  }
  if (id === 'sandbag') {
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w * 0.42} height={h} rx={0.18} fill={e.color ?? '#78350f'} stroke={ink} strokeWidth={0.06} />
        <rect x={w * 0.08} y={-h / 2} width={w * 0.42} height={h} rx={0.18} fill={e.color ?? '#78350f'} stroke={ink} strokeWidth={0.06} />
        <line x1={-w * 0.08} y1={0} x2={w * 0.08} y2={0} stroke={ink} strokeWidth={0.12} />
      </g>
    );
  }
  if (id === 'hazer') {
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w * 0.72} height={h} rx={0.14} fill="#334155" stroke={ink} strokeWidth={0.07} />
        <path d={`M ${w * 0.28} ${-h * 0.28} Q ${w * 0.6} 0 ${w * 0.28} ${h * 0.28}`} fill="none" stroke="#67e8f9" strokeWidth={0.09} />
        <path d={`M ${w * 0.45} ${-h * 0.42} Q ${w * 0.85} 0 ${w * 0.45} ${h * 0.42}`} fill="none" stroke="#67e8f9" strokeOpacity={0.6} strokeWidth={0.07} strokeDasharray="0.14 0.12" />
      </g>
    );
  }

  const isDiff = e.gripRole === 'diffuse';
  const isBounce = e.gripRole === 'bounce';
  return (
    <g>
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={0.06}
        fill={isDiff ? '#e2e8f0' : isBounce ? '#fef08a' : e.color ?? '#18181b'}
        fillOpacity={isDiff ? 0.52 : 0.92}
        stroke={ink}
        strokeWidth={0.07}
        strokeDasharray={id === 'net-single' ? '0.2 0.14' : undefined}
      />
      {/* End knuckles / ears */}
      <circle cx={-w / 2} cy={0} r={Math.max(0.11, h * 0.35)} fill={ink} />
      <circle cx={w / 2} cy={0} r={Math.max(0.11, h * 0.35)} fill={ink} />
      {isBounce && (
        <line x1={-w * 0.38} y1={-h * 0.65} x2={w * 0.38} y2={-h * 0.65} stroke="#facc15" strokeWidth={0.08} />
      )}
    </g>
  );
}

/** Architectural top-down camera support graphic, centered at (0, 0). */
export function SupportSymbolGraphic({ e, ink = 'currentColor' }: { e: PlanElement; ink?: string }) {
  const w = e.w ?? 4;
  const h = e.h ?? 2.4;
  const id = e.supportType ?? e.preset ?? 'dolly';

  if (id === 'tripod' || id === 'steadicam' || id === 'easyrig') {
    const r = Math.min(w, h) * 0.46;
    return (
      <g>
        {[0, 120, 240].map((deg) => {
          const rad = (deg * Math.PI) / 180;
          return <line key={deg} x1={0} y1={0} x2={Math.cos(rad) * r} y2={Math.sin(rad) * r} stroke={ink} strokeWidth={0.09} strokeLinecap="round" />;
        })}
        <circle cx={0} cy={0} r={id === 'steadicam' ? 0.5 : 0.32} fill="none" stroke={ink} strokeWidth={0.08} strokeDasharray={id === 'easyrig' ? '0.18 0.12' : undefined} />
      </g>
    );
  }
  if (id === 'dolly-track') {
    const railY = h * 0.34;
    const ties: number[] = [];
    for (let x = -w / 2 + 0.6; x <= w / 2 - 0.5; x += 1.5) ties.push(x);
    return (
      <g>
        {ties.map((tx) => (
          <line key={tx} x1={tx} y1={-railY - 0.14} x2={tx} y2={railY + 0.14} stroke={ink} strokeOpacity={0.5} strokeWidth={0.06} />
        ))}
        <line x1={-w / 2} y1={-railY} x2={w / 2} y2={-railY} stroke={ink} strokeWidth={0.11} />
        <line x1={-w / 2} y1={railY} x2={w / 2} y2={railY} stroke={ink} strokeWidth={0.11} />
        <rect x={-1.6} y={-railY * 0.85} width={3.2} height={railY * 1.7} rx={0.2} fill="#475569" fillOpacity={0.45} stroke={ink} strokeWidth={0.08} />
      </g>
    );
  }
  if (id === 'slider') {
    return (
      <g>
        <rect x={-w / 2} y={-h * 0.28} width={w} height={h * 0.56} rx={0.12} fill="#64748b" fillOpacity={0.35} stroke={ink} strokeWidth={0.07} />
        <line x1={-w / 2 + 0.2} y1={0} x2={w / 2 - 0.2} y2={0} stroke={ink} strokeWidth={0.06} />
        <rect x={-0.55} y={-h * 0.45} width={1.1} height={h * 0.9} rx={0.1} fill="#94a3b8" fillOpacity={0.65} stroke={ink} strokeWidth={0.07} />
      </g>
    );
  }
  if (id === 'jib') {
    return (
      <g>
        <line x1={-w * 0.45} y1={0} x2={w * 0.48} y2={0} stroke={ink} strokeWidth={0.16} strokeLinecap="round" />
        <rect x={-w * 0.48} y={-0.55} width={0.85} height={1.1} rx={0.12} fill="#334155" stroke={ink} strokeWidth={0.07} />
        <circle cx={-w * 0.12} cy={0} r={0.55} fill="#64748b" fillOpacity={0.38} stroke={ink} strokeWidth={0.08} />
        <circle cx={w * 0.45} cy={0} r={0.32} fill="none" stroke={ink} strokeWidth={0.08} />
      </g>
    );
  }

  /* Doorway dolly / Car mount platform */
  const wheelW = 0.65;
  const wheelH = 0.24;
  return (
    <g>
      {[
        [-w * 0.34, -h / 2 - 0.08],
        [w * 0.34 - wheelW, -h / 2 - 0.08],
        [-w * 0.34, h / 2 - 0.16],
        [w * 0.34 - wheelW, h / 2 - 0.16],
      ].map(([wx, wy], i) => (
        <rect key={i} x={wx} y={wy} width={wheelW} height={wheelH} rx={0.06} fill={ink} fillOpacity={0.75} />
      ))}
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.22} fill="#475569" fillOpacity={0.3} stroke={ink} strokeWidth={0.08} />
      <circle cx={0} cy={0} r={0.38} fill="none" stroke={ink} strokeWidth={0.07} />
    </g>
  );
}

/** Architectural top-down furniture & room prop graphic, centered at (0, 0). */
export function PropSymbolGraphic({ e, fill, ink = 'currentColor' }: { e: PlanElement; fill: string; ink?: string }) {
  const w = e.w ?? 3;
  const h = e.h ?? 2;
  const p = e.preset;

  if (p === 'sofa') {
    const seats = w >= 6 ? 3 : 2;
    const arm = Math.min(0.65, w * 0.12);
    const back = Math.min(0.75, h * 0.26);
    const cw = (w - arm * 2) / seats;
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.18} fill={fill} stroke={ink} strokeWidth={0.06} />
        <rect x={-w / 2} y={-h / 2} width={w} height={back} rx={0.12} fill={fill} stroke={ink} strokeWidth={0.05} />
        <rect x={-w / 2} y={-h / 2} width={arm} height={h} rx={0.12} fill={fill} stroke={ink} strokeWidth={0.05} />
        <rect x={w / 2 - arm} y={-h / 2} width={arm} height={h} rx={0.12} fill={fill} stroke={ink} strokeWidth={0.05} />
        {Array.from({ length: seats - 1 }, (_, i) => {
          const sx = -w / 2 + arm + cw * (i + 1);
          return <line key={i} x1={sx} y1={-h / 2 + back} x2={sx} y2={h / 2} stroke={ink} strokeOpacity={0.45} strokeWidth={0.05} />;
        })}
      </g>
    );
  }
  if (p === 'l-sofa') {
    return (
      <g>
        <path d={furniturePath({ ...e, x: 0, y: 0 })} fill={fill} stroke={ink} strokeWidth={0.06} />
        <line x1={-w / 2} y1={-h / 2 + 0.65} x2={w / 2} y2={-h / 2 + 0.65} stroke={ink} strokeOpacity={0.45} strokeWidth={0.05} />
        <line x1={w / 2 - 0.65} y1={-h / 2} x2={w / 2 - 0.65} y2={h / 2} stroke={ink} strokeOpacity={0.45} strokeWidth={0.05} />
      </g>
    );
  }
  if (p === 'armchair' || p === 'chair') {
    const back = h * 0.25;
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.2} fill={fill} stroke={ink} strokeWidth={0.06} />
        <rect x={-w / 2} y={-h / 2} width={w} height={back} rx={0.14} fill={fill} stroke={ink} strokeWidth={0.05} />
        {p === 'armchair' && (
          <>
            <rect x={-w / 2} y={-h / 2} width={w * 0.18} height={h} rx={0.1} fill={fill} stroke={ink} strokeWidth={0.05} />
            <rect x={w / 2 - w * 0.18} y={-h / 2} width={w * 0.18} height={h} rx={0.1} fill={fill} stroke={ink} strokeWidth={0.05} />
          </>
        )}
      </g>
    );
  }
  if (p === 'bed-queen' || p === 'bed-twin') {
    const pillows = p === 'bed-queen' ? 2 : 1;
    const pw = (w - 0.8) / pillows - (pillows > 1 ? 0.25 : 0);
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.18} fill={fill} stroke={ink} strokeWidth={0.06} />
        <rect x={-w / 2} y={-h / 2} width={w} height={0.35} rx={0.08} fill={ink} fillOpacity={0.25} stroke={ink} strokeWidth={0.05} />
        {Array.from({ length: pillows }, (_, i) => (
          <rect
            key={i}
            x={-w / 2 + 0.4 + i * (pw + 0.35)}
            y={-h / 2 + 0.55}
            width={pw}
            height={1.1}
            rx={0.2}
            fill="#ffffff"
            fillOpacity={0.55}
            stroke={ink}
            strokeWidth={0.05}
          />
        ))}
        <line x1={-w / 2} y1={-h * 0.05} x2={w / 2} y2={-h * 0.05} stroke={ink} strokeOpacity={0.45} strokeWidth={0.06} />
      </g>
    );
  }
  if (p === 'bathtub') {
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.2} fill={fill} stroke={ink} strokeWidth={0.06} />
        <rect x={-w / 2 + 0.28} y={-h / 2 + 0.28} width={w - 0.56} height={h - 0.56} rx={Math.min(w, h) * 0.34} fill="#ffffff" fillOpacity={0.35} stroke={ink} strokeWidth={0.05} />
        <circle cx={-w / 2 + 0.75} cy={0} r={0.14} fill={ink} fillOpacity={0.6} />
      </g>
    );
  }
  if (p === 'plant') {
    const r = Math.min(w, h) / 2;
    return (
      <g>
        <circle cx={0} cy={0} r={r} fill="#15803d" fillOpacity={0.32} stroke={ink} strokeWidth={0.06} />
        {[0, 45, 90, 135].map((deg) => {
          const rad = (deg * Math.PI) / 180;
          return <line key={deg} x1={-Math.cos(rad) * r * 0.8} y1={-Math.sin(rad) * r * 0.8} x2={Math.cos(rad) * r * 0.8} y2={Math.sin(rad) * r * 0.8} stroke="#22c55e" strokeWidth={0.09} strokeLinecap="round" />;
        })}
        <circle cx={0} cy={0} r={r * 0.35} fill="#9a3412" fillOpacity={0.65} stroke={ink} strokeWidth={0.05} />
      </g>
    );
  }
  if (p === 'stairs') {
    const count = Math.max(4, Math.round(h / 0.9));
    const step = h / count;
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} fill={fill} stroke={ink} strokeWidth={0.06} />
        {Array.from({ length: count - 1 }, (_, i) => (
          <line key={i} x1={-w / 2} y1={-h / 2 + step * (i + 1)} x2={w / 2} y2={-h / 2 + step * (i + 1)} stroke={ink} strokeOpacity={0.55} strokeWidth={0.05} />
        ))}
        <line x1={0} y1={h * 0.35} x2={0} y2={-h * 0.35} stroke={ink} strokeWidth={0.07} />
        <polyline points={`${-0.35},${-h * 0.22} 0,${-h * 0.38} ${0.35},${-h * 0.22}`} fill="none" stroke={ink} strokeWidth={0.07} />
      </g>
    );
  }
  if (p === 'car') {
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.9} fill={fill} stroke={ink} strokeWidth={0.07} />
        <rect x={-w * 0.18} y={-h * 0.36} width={w * 0.44} height={h * 0.72} rx={0.35} fill="#93c5fd" fillOpacity={0.42} stroke={ink} strokeWidth={0.05} />
        <line x1={w * 0.1} y1={-h * 0.36} x2={w * 0.1} y2={h * 0.36} stroke={ink} strokeWidth={0.05} />
        {[
          [-w * 0.3, -h / 2 - 0.06],
          [w * 0.24, -h / 2 - 0.06],
          [-w * 0.3, h / 2 - 0.16],
          [w * 0.24, h / 2 - 0.16],
        ].map(([wx, wy], i) => (
          <rect key={i} x={wx} y={wy} width={1.8} height={0.22} rx={0.08} fill={ink} fillOpacity={0.75} />
        ))}
      </g>
    );
  }
  if (p === 'rug') {
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.12} fill={fill} fillOpacity={0.35} stroke={ink} strokeWidth={0.06} strokeDasharray="0.3 0.18" />
        <rect x={-w / 2 + 0.4} y={-h / 2 + 0.4} width={w - 0.8} height={h - 0.8} fill="none" stroke={ink} strokeOpacity={0.35} strokeWidth={0.04} />
      </g>
    );
  }

  return <path d={furniturePath({ ...e, x: 0, y: 0 })} fill={fill} stroke={ink} strokeWidth={0.06} />;
}

/** Small 20x20 preview icon for studio Add palette tiles. */
export function PresetIconSvg({ kind, id }: { kind: string; id?: string }) {
  if (kind === 'light') {
    if (id?.includes('tube')) {
      return (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="9" y="3" width="6" height="18" rx="3" />
          <line x1="12" y1="6" x2="12" y2="18" />
        </svg>
      );
    }
    if (id?.includes('panel') || id?.includes('mat')) {
      return (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="4" y="5" width="16" height="12" rx="2" />
          <circle cx="9" cy="11" r="1" fill="currentColor" />
          <circle cx="15" cy="11" r="1" fill="currentColor" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </svg>
      );
    }
    if (id?.includes('practical') || id?.includes('china')) {
      return (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="12" cy="10" r="5" />
          <path d="M9.5 14.5h5v2.5a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1z" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="4" y="7" width="11" height="10" rx="2" />
        <polygon points="15,9 20,6 20,18 15,15" />
      </svg>
    );
  }
  if (kind === 'grip') {
    if (id === 'c-stand') {
      return (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="12" cy="10" r="2.2" />
          <line x1="12" y1="10" x2="12" y2="3" />
          <line x1="12" y1="10" x2="5" y2="18" />
          <line x1="12" y1="10" x2="19" y2="18" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="4" y="8" width="16" height="8" rx="1.5" fill={id === 'neg-fill' || id === 'flag' ? 'currentColor' : 'none'} fillOpacity="0.25" />
        <circle cx="4" cy="12" r="1.5" fill="currentColor" />
        <circle cx="20" cy="12" r="1.5" fill="currentColor" />
      </svg>
    );
  }
  if (kind === 'support') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="6" y="7" width="12" height="10" rx="2" />
        <line x1="3" y1="9" x2="21" y2="9" />
        <line x1="3" y1="15" x2="21" y2="15" />
      </svg>
    );
  }
  if (kind === 'power') {
    if (id === 'wall-outlet' || id === 'breaker-20a') {
      return (
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="5" y="4" width="14" height="16" rx="2" />
          <circle cx="12" cy="9.5" r="2.2" />
          <circle cx="12" cy="15.5" r="1.4" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
        <rect x="4" y="6" width="16" height="12" rx="2" />
        <path d="M13 8.5L9.5 13h3l-1 3.5L15 12h-3z" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (kind === 'meter') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
        <circle cx="12" cy="12" r="7" />
        <circle cx="12" cy="12" r="2.5" fill="currentColor" fillOpacity="0.3" />
        <line x1="12" y1="2" x2="12" y2="5" />
        <line x1="12" y1="19" x2="12" y2="22" />
        <line x1="2" y1="12" x2="5" y2="12" />
        <line x1="19" y1="12" x2="22" y2="12" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7">
      <rect x="4" y="6" width="16" height="12" rx="2" />
    </svg>
  );
}

/** Architectural top-down power source / distro symbol, centered at (0, 0). */
export function PowerSymbolGraphic({
  e,
  status = 'ok',
  ink = 'currentColor',
}: {
  e: PlanElement;
  status?: 'ok' | 'warn' | 'overload';
  ink?: string;
}) {
  const id = e.powerType ?? e.preset ?? 'wall-outlet';
  const statusCol = status === 'overload' ? '#ef4444' : status === 'warn' ? '#f59e0b' : '#10b981';

  if (id === 'wall-outlet' || id === 'breaker-20a') {
    return (
      <g>
        <rect x={-0.42} y={-0.42} width={0.84} height={0.84} rx={0.14} fill="#1e293b" stroke={statusCol} strokeWidth={0.1} />
        <circle cx={-0.14} cy={-0.06} r={0.07} fill="#f8fafc" />
        <circle cx={0.14} cy={-0.06} r={0.07} fill="#f8fafc" />
        <circle cx={0} cy={0.18} r={0.06} fill={statusCol} />
      </g>
    );
  }

  if (id === 'generator-7k' || id === 'generator-2k' || id === 'battery-station') {
    const big = id === 'generator-7k';
    const w = big ? 2.2 : 1.5;
    const h = big ? 1.4 : 1.1;
    return (
      <g>
        <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={0.18} fill="#1e293b" stroke={statusCol} strokeWidth={0.1} />
        <path
          d="M 0.14 -0.35 L -0.22 0.05 L 0.06 0.05 L -0.14 0.38 L 0.24 -0.02 L -0.04 -0.02 Z"
          fill={statusCol}
        />
        <rect x={-w / 2 - 0.08} y={-h * 0.25} width={0.14} height={h * 0.5} rx={0.04} fill={ink} />
      </g>
    );
  }

  /* Lunchbox / 60A Distro Box */
  const isDistro = id === 'distro-60a';
  const s = isDistro ? 1.15 : 0.9;
  return (
    <g>
      <rect x={-s / 2} y={-s / 2} width={s} height={s} rx={0.14} fill="#334155" stroke={statusCol} strokeWidth={0.1} />
      <circle cx={-s * 0.22} cy={-s * 0.22} r={0.09} fill="#f8fafc" />
      <circle cx={s * 0.22} cy={-s * 0.22} r={0.09} fill="#f8fafc" />
      <circle cx={-s * 0.22} cy={s * 0.22} r={0.09} fill="#f8fafc" />
      <circle cx={s * 0.22} cy={s * 0.22} r={0.09} fill={statusCol} />
    </g>
  );
}

/** Architectural top-down Light Meter probe symbol, centered at (0, 0). */
export function MeterSymbolGraphic({ ink = 'currentColor' }: { ink?: string }) {
  return (
    <g className="op-sym-meter">
      <circle cx={0} cy={0} r={0.56} fill="#0ea5e9" fillOpacity={0.22} stroke="#0ea5e9" strokeWidth={0.09} />
      <circle cx={0} cy={0} r={0.24} fill="#ffffff" stroke={ink} strokeWidth={0.06} />
      <line x1={-0.72} y1={0} x2={-0.38} y2={0} stroke="#0ea5e9" strokeWidth={0.07} />
      <line x1={0.38} y1={0} x2={0.72} y2={0} stroke="#0ea5e9" strokeWidth={0.07} />
      <line x1={0} y1={-0.72} x2={0} y2={-0.38} stroke="#0ea5e9" strokeWidth={0.07} />
      <line x1={0} y1={0.38} x2={0} y2={0.72} stroke="#0ea5e9" strokeWidth={0.07} />
    </g>
  );
}

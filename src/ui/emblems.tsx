import type { FlagSpec, LogoSpec } from '../../shared/types';

function Emblem({ kind, color, cx, cy, r }: { kind: FlagSpec['emblem']; color: string; cx: number; cy: number; r: number }) {
  switch (kind) {
    case 'star':
      return <polygon points={starPoints(cx, cy, r, r * 0.42, 5)} fill={color} />;
    case 'disc':
      return <circle cx={cx} cy={cy} r={r} fill={color} />;
    case 'ring':
      return <circle cx={cx} cy={cy} r={r * 0.85} fill="none" stroke={color} strokeWidth={r * 0.3} />;
    case 'bar':
      return <rect x={cx - r * 1.4} y={cy - r * 0.3} width={r * 2.8} height={r * 0.6} fill={color} />;
    case 'sun':
      return (
        <g>
          <polygon points={starPoints(cx, cy, r, r * 0.6, 16)} fill={color} />
          <circle cx={cx} cy={cy} r={r * 0.5} fill={color} />
        </g>
      );
    default:
      return null;
  }
}

export function starPoints(cx: number, cy: number, outer: number, inner: number, n: number): string {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (Math.PI * i) / n - Math.PI / 2;
    pts.push(`${(cx + r * Math.cos(a)).toFixed(2)},${(cy + r * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

/** Simplified flat flags. Real flags are approximated from a handful of layouts. */
export function Flag({ spec, width = 30, className }: { spec: FlagSpec; width?: number; className?: string }) {
  const W = 60;
  const H = 40;
  const c = spec.colors.length ? spec.colors : ['#888'];
  const at = (i: number) => c[i % c.length];
  let body: React.ReactNode;
  switch (spec.layout) {
    case 'v3':
      body = [0, 1, 2].map((i) => <rect key={i} x={(W / 3) * i} y={0} width={W / 3 + 0.5} height={H} fill={at(i)} />);
      break;
    case 'h3':
      body = [0, 1, 2].map((i) => <rect key={i} x={0} y={(H / 3) * i} width={W} height={H / 3 + 0.5} fill={at(i)} />);
      break;
    case 'h2':
      body = [0, 1].map((i) => <rect key={i} x={0} y={(H / 2) * i} width={W} height={H / 2 + 0.5} fill={at(i)} />);
      break;
    case 'nordic':
      body = (
        <>
          <rect width={W} height={H} fill={at(0)} />
          <rect x={18} y={0} width={c.length > 2 ? 10 : 8} height={H} fill={at(1)} />
          <rect x={0} y={c.length > 2 ? 15 : 16} width={W} height={c.length > 2 ? 10 : 8} fill={at(1)} />
          {c.length > 2 && (
            <>
              <rect x={20.5} y={0} width={5} height={H} fill={at(2)} />
              <rect x={0} y={17.5} width={W} height={5} fill={at(2)} />
            </>
          )}
        </>
      );
      break;
    case 'cross':
      body = (
        <>
          <rect width={W} height={H} fill={at(0)} />
          <rect x={W / 2 - 4} y={0} width={8} height={H} fill={at(1)} />
          <rect x={0} y={H / 2 - 4} width={W} height={8} fill={at(1)} />
        </>
      );
      break;
    case 'disc':
      body = (
        <>
          <rect width={W} height={H} fill={at(0)} />
          <circle cx={W / 2} cy={H / 2} r={11} fill={at(1)} />
        </>
      );
      break;
    case 'canton':
      body = (
        <>
          <rect width={W} height={H} fill={at(0)} />
          {c.length > 2 && [1, 3, 5, 7].map((k) => <rect key={k} x={0} y={(H / 9) * k} width={W} height={H / 9} fill={at(2)} />)}
          <rect x={0} y={0} width={W * 0.42} height={H * 0.55} fill={at(1)} />
        </>
      );
      break;
    case 'diagonal':
      body = (
        <>
          <rect width={W} height={H} fill={at(0)} />
          <polygon points={`0,${H} ${W},0 ${W},${H}`} fill={at(1)} />
          {c.length > 2 && <polygon points={`0,${H} 0,${H - 7} ${W - 10},0 ${W},0`} fill={at(2)} />}
        </>
      );
      break;
    case 'chevron':
      body = (
        <>
          {[0, 1].map((i) => <rect key={i} x={0} y={(H / 2) * i} width={W} height={H / 2 + 0.5} fill={at(i + 1)} />)}
          <polygon points={`0,0 ${W * 0.4},${H / 2} 0,${H}`} fill={at(0)} />
        </>
      );
      break;
    case 'union':
      body = (
        <>
          <rect width={W} height={H} fill={at(0)} />
          <path d={`M0,0L${W},${H}M${W},0L0,${H}`} stroke={at(1)} strokeWidth={8} />
          <path d={`M0,0L${W},${H}M${W},0L0,${H}`} stroke={at(2)} strokeWidth={2.6} />
          <rect x={W / 2 - 6} y={0} width={12} height={H} fill={at(1)} />
          <rect x={0} y={H / 2 - 6} width={W} height={12} fill={at(1)} />
          <rect x={W / 2 - 3.5} y={0} width={7} height={H} fill={at(2)} />
          <rect x={0} y={H / 2 - 3.5} width={W} height={7} fill={at(2)} />
        </>
      );
      break;
    case 'stars':
      body = (
        <>
          {Array.from({ length: 13 }, (_, k) => <rect key={k} x={0} y={(H / 13) * k} width={W} height={H / 13 + 0.3} fill={k % 2 ? at(1) : at(0)} />)}
          <rect x={0} y={0} width={W * 0.42} height={(H / 13) * 7} fill={at(2)} />
          {Array.from({ length: 12 }, (_, k) => <circle key={k} cx={3 + (k % 4) * 6.5} cy={3.5 + Math.floor(k / 4) * 6.5} r={1.1} fill={at(1)} />)}
        </>
      );
      break;
    default:
      body = <rect width={W} height={H} fill={at(0)} />;
  }
  const emblemColor = spec.emblemColor ?? '#ffffff';
  const ex = spec.layout === 'canton' ? W * 0.21 : spec.layout === 'chevron' ? W * 0.14 : W / 2;
  const ey = spec.layout === 'canton' ? H * 0.27 : H / 2;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width={width} height={(width * H) / W} className={`flag ${className ?? ''}`} aria-hidden>
      {body}
      {spec.emblem && spec.emblem !== 'none' && <Emblem kind={spec.emblem} color={emblemColor} cx={ex} cy={ey} r={spec.layout === 'canton' ? 5 : 7} />}
    </svg>
  );
}

/** Party logo builder output: a flat mark on a ground, optional initials. */
export function PartyLogo({ spec, size = 40, className }: { spec: LogoSpec; size?: number; className?: string }) {
  const { fg, bg } = spec;
  let mark: React.ReactNode;
  switch (spec.shape) {
    case 'circle':
      mark = <circle cx={20} cy={20} r={9} fill={fg} />;
      break;
    case 'square':
      mark = <rect x={11} y={11} width={18} height={18} fill={fg} transform="rotate(45 20 20)" />;
      break;
    case 'rose':
      mark = (
        <g fill={fg}>
          {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx={20} cy={13.5} rx={4.2} ry={6.5} transform={`rotate(${a} 20 20)`} />)}
          <circle cx={20} cy={20} r={3.2} fill={bg} />
        </g>
      );
      break;
    case 'tree':
      mark = (
        <g fill={fg}>
          <polygon points="20,8 30,24 10,24" />
          <rect x={18.5} y={24} width={3} height={7} />
        </g>
      );
      break;
    case 'star':
      mark = <polygon points={starPoints(20, 20.5, 11, 4.6, 5)} fill={fg} />;
      break;
    case 'bars':
      mark = (
        <g fill={fg}>
          <rect x={11} y={22} width={4.5} height={8} />
          <rect x={17.75} y={16} width={4.5} height={14} />
          <rect x={24.5} y={10} width={4.5} height={20} />
        </g>
      );
      break;
    case 'wave':
      mark = <path d="M8 23c4-6 8-6 12 0s8 6 12 0M8 16c4-6 8-6 12 0s8 6 12 0" stroke={fg} strokeWidth={3} fill="none" strokeLinecap="round" />;
      break;
    case 'arrow':
      mark = <path d="M10 28L28 10M15 10h13v13" stroke={fg} strokeWidth={3.5} fill="none" strokeLinecap="square" />;
      break;
    case 'leaf':
      mark = (
        <g>
          <path d="M10 30C10 16 18 9 31 9c0 13-7 21-21 21z" fill={fg} />
          <path d="M11 29L24 16" stroke={bg} strokeWidth={1.6} />
        </g>
      );
      break;
    case 'torch':
      mark = (
        <g fill={fg}>
          <path d="M20 7c4 4 5 7 3 10h-6c-2-3-1-6 3-10z" />
          <polygon points="15,18 25,18 22,32 18,32" />
        </g>
      );
      break;
  }
  return (
    <svg viewBox="0 0 40 40" width={size} height={size} className={className} aria-hidden>
      <rect width={40} height={40} rx={4} fill={bg} />
      {spec.initials ? (
        <>
          <g transform="translate(0 -5) scale(1)">{mark}</g>
          <text x={20} y={36} textAnchor="middle" fontFamily="var(--font-ui)" fontWeight={700} fontSize={7.5} fill={fg} letterSpacing={0.6}>
            {spec.initials.slice(0, 4).toUpperCase()}
          </text>
        </>
      ) : (
        mark
      )}
    </svg>
  );
}

/** Small swatch-style badge for parties without a custom logo. */
export function PartyChip({ color, short, size = 'md' }: { color: string; short: string; size?: 'sm' | 'md' }) {
  return (
    <span className={`party-chip party-chip-${size}`} style={{ ['--pc' as string]: color }}>
      <span className="party-chip-bar" />
      {short}
    </span>
  );
}

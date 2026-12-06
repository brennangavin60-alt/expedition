import { useId, useMemo, useState } from 'react';

export function Sparkline({ data, width = 96, height = 28, color = 'var(--text-2)', projection }: { data: number[]; width?: number; height?: number; color?: string; projection?: { lo: number; hi: number; mid: number }[] }) {
  const all = [...data, ...(projection?.flatMap((p) => [p.lo, p.hi]) ?? [])];
  if (data.length < 2 && !projection?.length) {
    return <svg width={width} height={height} aria-hidden><line x1={0} x2={width} y1={height / 2} y2={height / 2} stroke="var(--line-2)" strokeDasharray="2 3" /></svg>;
  }
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = max - min || 1;
  const n = data.length + (projection?.length ?? 0);
  const x = (i: number) => (i / Math.max(1, n - 1)) * (width - 4) + 2;
  const y = (v: number) => height - 3 - ((v - min) / span) * (height - 6);
  const d = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const last = data.length - 1;
  let band = '';
  let mid = '';
  if (projection?.length) {
    const pts = projection.map((p, i) => ({ x: x(last + 1 + i), ...p }));
    band = `M${x(last)},${y(data[last])}` + pts.map((p) => `L${p.x},${y(p.hi)}`).join('') + pts.reverse().map((p) => `L${p.x},${y(p.lo)}`).join('') + 'Z';
    mid = `M${x(last)},${y(data[last])}` + projection.map((p, i) => `L${x(last + 1 + i)},${y(p.mid)}`).join('');
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden style={{ overflow: 'visible', minWidth: 0, flexShrink: 1 }}>
      {band && <path d={band} fill="var(--band)" />}
      {mid && <path d={mid} stroke={color} strokeWidth={1.25} strokeDasharray="2 2" fill="none" opacity={0.7} />}
      <path d={d} stroke={color} strokeWidth={1.5} fill="none" strokeLinejoin="round" />
      <circle cx={x(last)} cy={y(data[last])} r={2.2} fill={color} />
    </svg>
  );
}

export interface Series {
  id: string;
  label: string;
  color: string;
  points: { x: number; y: number }[];
  dashed?: boolean;
  width?: number;
}

export interface Band {
  color?: string;
  points: { x: number; lo: number; mid: number; hi: number }[];
}

/** Line chart with history, optional projection band and a hover readout. */
export function LineChart({
  series,
  bands = [],
  height = 220,
  yFormat = (v: number) => v.toFixed(1),
  xFormat = (v: number) => String(v),
  yDomain,
  markers = [],
  refLine,
}: {
  series: Series[];
  bands?: Band[];
  height?: number;
  yFormat?: (v: number) => string;
  xFormat?: (v: number) => string;
  yDomain?: [number, number];
  markers?: { x: number; label: string }[];
  refLine?: { y: number; label: string };
}) {
  const [hover, setHover] = useState<number | null>(null);
  const clip = useId();
  const W = 720;
  const H = height;
  const pad = { l: 44, r: 16, t: 12, b: 26 };
  const xs = [...series.flatMap((s) => s.points.map((p) => p.x)), ...bands.flatMap((b) => b.points.map((p) => p.x))];
  const ys = [...series.flatMap((s) => s.points.map((p) => p.y)), ...bands.flatMap((b) => b.points.flatMap((p) => [p.lo, p.hi])), ...(refLine ? [refLine.y] : [])];
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  let [y0, y1] = yDomain ?? [Math.min(...ys), Math.max(...ys)];
  if (!yDomain) {
    const padY = (y1 - y0) * 0.12 || 1;
    y0 -= padY;
    y1 += padY;
  }
  const sx = (v: number) => pad.l + ((v - x0) / (x1 - x0 || 1)) * (W - pad.l - pad.r);
  const sy = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0 || 1)) * (H - pad.t - pad.b);
  const ticks = useMemo(() => niceTicks(y0, y1, 4), [y0, y1]);
  const xTicks = useMemo(() => {
    const out: number[] = [];
    const step = Math.max(1, Math.ceil((x1 - x0) / 8));
    for (let v = Math.ceil(x0); v <= x1; v += step) out.push(v);
    return out;
  }, [x0, x1]);

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const v = x0 + ((px - pad.l) / (W - pad.l - pad.r)) * (x1 - x0);
    setHover(Math.round(Math.min(x1, Math.max(x0, v))));
  };

  return (
    <div className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" onMouseMove={onMove} onMouseLeave={() => setHover(null)} style={{ display: 'block' }}>
        <defs>
          <clipPath id={clip}>
            <rect x={pad.l} y={0} width={W - pad.l - pad.r} height={H} />
          </clipPath>
        </defs>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} stroke="var(--line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            <text x={pad.l - 8} y={sy(t) + 4} textAnchor="end" className="chart-label">
              {yFormat(t)}
            </text>
          </g>
        ))}
        {xTicks.map((t) => (
          <text key={t} x={sx(t)} y={H - 6} textAnchor="middle" className="chart-label">
            {xFormat(t)}
          </text>
        ))}
        {refLine && (
          <g>
            <line x1={pad.l} x2={W - pad.r} y1={sy(refLine.y)} y2={sy(refLine.y)} stroke="var(--text-3)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
            <text x={W - pad.r} y={sy(refLine.y) - 5} textAnchor="end" className="chart-label">
              {refLine.label}
            </text>
          </g>
        )}
        {markers.map((m) => (
          <g key={m.label + m.x}>
            <line x1={sx(m.x)} x2={sx(m.x)} y1={pad.t} y2={H - pad.b} stroke="var(--line-2)" strokeDasharray="2 3" vectorEffect="non-scaling-stroke" />
            <text x={sx(m.x) + 4} y={pad.t + 10} className="chart-label">
              {m.label}
            </text>
          </g>
        ))}
        <g clipPath={`url(#${clip})`}>
          {bands.map((b, i) => {
            if (!b.points.length) return null;
            const top = b.points.map((p, j) => `${j ? 'L' : 'M'}${sx(p.x)},${sy(p.hi)}`).join('');
            const bottom = [...b.points].reverse().map((p) => `L${sx(p.x)},${sy(p.lo)}`).join('');
            const mid = b.points.map((p, j) => `${j ? 'L' : 'M'}${sx(p.x)},${sy(p.mid)}`).join('');
            return (
              <g key={i}>
                <path d={top + bottom + 'Z'} fill={b.color ?? 'var(--band)'} opacity={b.color ? 0.16 : 1} />
                <path d={mid} stroke={b.color ?? 'var(--text-2)'} strokeDasharray="4 4" strokeWidth={1.5} fill="none" vectorEffect="non-scaling-stroke" />
              </g>
            );
          })}
          {series.map((s) => (
            <path
              key={s.id}
              d={s.points.map((p, j) => `${j ? 'L' : 'M'}${sx(p.x)},${sy(p.y)}`).join('')}
              stroke={s.color}
              strokeWidth={s.width ?? 2}
              strokeDasharray={s.dashed ? '4 4' : undefined}
              fill="none"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </g>
        {hover !== null && (
          <g>
            <line x1={sx(hover)} x2={sx(hover)} y1={pad.t} y2={H - pad.b} stroke="var(--text-3)" vectorEffect="non-scaling-stroke" />
            {series.map((s) => {
              const p = s.points.find((q) => q.x === hover);
              return p ? <circle key={s.id} cx={sx(p.x)} cy={sy(p.y)} r={3.5} fill={s.color} /> : null;
            })}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="chart-tip" style={{ left: `${(sx(hover) / W) * 100}%` }}>
          <div className="eyebrow">{xFormat(hover)}</div>
          {series.map((s) => {
            const p = s.points.find((q) => q.x === hover);
            return p ? (
              <div key={s.id} className="row" style={{ gap: 6 }}>
                <span className="swatch" style={{ background: s.color }} />
                <span className="grow">{s.label}</span>
                <span className="num">{yFormat(p.y)}</span>
              </div>
            ) : null;
          })}
          {bands.map((b, i) => {
            const p = b.points.find((q) => q.x === hover);
            return p ? (
              <div key={i} className="faint num" style={{ fontSize: 11 }}>
                projected {yFormat(p.lo)} to {yFormat(p.hi)}
              </div>
            ) : null;
          })}
        </div>
      )}
    </div>
  );
}

function niceTicks(min: number, max: number, n: number): number[] {
  const span = max - min || 1;
  const step0 = span / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= step0) ?? step0;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

/** Horizontal stacked seat bar with a majority marker. */
export function SeatBar({ parts, total, majority, height = 14, showLabels = true }: { parts: { id: string; label: string; color: string; seats: number }[]; total: number; majority: number; height?: number; showLabels?: boolean }) {
  const sorted = [...parts].filter((p) => p.seats > 0);
  return (
    <div className="seatbar">
      <div className="seatbar-track" style={{ height }}>
        {sorted.map((p) => (
          <div key={p.id} className="seatbar-seg" style={{ width: `${(p.seats / total) * 100}%`, background: p.color }} title={`${p.label}: ${p.seats}`} />
        ))}
        <div className="seatbar-majority" style={{ left: `${(majority / total) * 100}%` }} />
      </div>
      {showLabels && (
        <div className="seatbar-legend">
          {sorted.map((p) => (
            <span key={p.id} className="row" style={{ gap: 6 }}>
              <span className="swatch" style={{ background: p.color }} />
              <span>{p.label}</span>
              <span className="num faint">{p.seats}</span>
            </span>
          ))}
          <span className="faint" style={{ marginLeft: 'auto' }}>
            Majority <span className="num">{majority}</span>
          </span>
        </div>
      )}
    </div>
  );
}

/** Dot hemicycle. Seats are laid out in concentric rows and filled left to right in party order. */
export function Hemicycle({ parts, total, size = 360, filled }: { parts: { id: string; color: string; seats: number }[]; total: number; size?: number; filled?: number }) {
  const dots = useMemo(() => hemicycleLayout(total), [total]);
  const colors: string[] = [];
  for (const p of parts) for (let i = 0; i < p.seats; i++) colors.push(p.color);
  const r = dots.r;
  const shown = filled ?? colors.length;
  return (
    <svg viewBox="-1 -1.02 2 1.08" width="100%" style={{ maxWidth: size, display: 'block', margin: '0 auto' }} aria-hidden>
      {dots.points.map((d, i) => (
        <circle key={i} cx={d.x} cy={-d.y} r={r} fill={i < shown && colors[i] ? colors[i] : 'var(--bg-4)'} style={{ transition: 'fill 240ms var(--ease)' }} />
      ))}
    </svg>
  );
}

function hemicycleLayout(total: number) {
  const rows = Math.max(3, Math.min(14, Math.round(Math.sqrt(total / 2.2))));
  const r0 = 0.32;
  const r1 = 0.98;
  const radii = Array.from({ length: rows }, (_, i) => r0 + ((r1 - r0) * i) / Math.max(1, rows - 1));
  const sum = radii.reduce((a, b) => a + b, 0);
  const counts = radii.map((rad) => Math.floor((total * rad) / sum));
  let left = total - counts.reduce((a, b) => a + b, 0);
  for (let i = rows - 1; left > 0; i = (i - 1 + rows) % rows, left--) counts[i]++;
  const pts: { x: number; y: number; a: number }[] = [];
  radii.forEach((rad, i) => {
    const n = counts[i];
    for (let k = 0; k < n; k++) {
      const a = Math.PI - (n === 1 ? Math.PI / 2 : (k / (n - 1)) * Math.PI);
      pts.push({ x: rad * Math.cos(a), y: rad * Math.sin(a), a });
    }
  });
  // order by angle so parties form wedges from left to right
  pts.sort((p, q) => q.a - p.a);
  const spacing = (r1 - r0) / Math.max(1, rows - 1);
  return { points: pts, r: Math.min(spacing * 0.42, 0.045) };
}

export function Bar({ value, max = 100, color = 'var(--text-2)', height = 6, marker }: { value: number; max?: number; color?: string; height?: number; marker?: number }) {
  return (
    <div className="bar" style={{ height }}>
      <div className="bar-fill" style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%`, background: color }} />
      {marker !== undefined && <div className="bar-marker" style={{ left: `${(marker / max) * 100}%` }} />}
    </div>
  );
}

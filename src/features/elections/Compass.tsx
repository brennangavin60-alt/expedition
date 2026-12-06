import { useMemo } from 'react';
import type { GameState } from '../../game/state';
import { positionOf, recordVsRhetoric } from './compass-model';

const SIZE = 280;
const PAD = 22;
const toX = (econ: number) => PAD + ((econ + 100) / 200) * (SIZE - 2 * PAD);
const toY = (social: number) => PAD + ((100 - social) / 200) * (SIZE - 2 * PAD);

/** Economic (left state-led, right free market) by social (top traditional, bottom progressive): stated beliefs against what the player did. */
export function Compass({ g }: { g: GameState }) {
  const rec = useMemo(() => recordVsRhetoric(g), [g.decisions, g.player.beliefs, g.year]);
  const dots = useMemo(() => g.decisions.map((d) => positionOf(d)).filter((p): p is NonNullable<ReturnType<typeof positionOf>> => !!p), [g.decisions]);
  const label = rec.actual
    ? `Political compass. You say economic ${rec.stated.econ}, social ${rec.stated.social}. Your decisions average economic ${rec.actual.econ}, social ${rec.actual.social}. Gap ${rec.gap} points.`
    : `Political compass. You say economic ${rec.stated.econ}, social ${rec.stated.social}. No decisions yet.`;
  return (
    <figure className="el-compass">
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={label} className="el-compass-svg">
        <rect x={PAD} y={PAD} width={SIZE - 2 * PAD} height={SIZE - 2 * PAD} fill="var(--bg)" stroke="var(--line-2)" />
        <line x1={SIZE / 2} y1={PAD} x2={SIZE / 2} y2={SIZE - PAD} stroke="var(--line-2)" />
        <line x1={PAD} y1={SIZE / 2} x2={SIZE - PAD} y2={SIZE / 2} stroke="var(--line-2)" />
        <text x={PAD} y={SIZE / 2 - 5} className="el-ax">State-led</text>
        <text x={SIZE - PAD} y={SIZE / 2 - 5} textAnchor="end" className="el-ax">Free market</text>
        <text x={SIZE / 2 + 5} y={PAD + 11} className="el-ax">Traditional</text>
        <text x={SIZE / 2 + 5} y={SIZE - PAD - 5} className="el-ax">Progressive</text>
        {g.parties.map((p) => (
          <g key={p.id}>
            <rect x={toX(p.econ) - 4} y={toY(p.social) - 4} width={8} height={8} fill={p.color} opacity={0.85} />
            <text x={toX(p.econ) + 7} y={toY(p.social) + 3} className="el-pt">{p.short}</text>
          </g>
        ))}
        {dots.map((d, i) => (
          <circle key={i} cx={toX(d.econ * 1.6 > 100 ? 100 : d.econ * 1.6 < -100 ? -100 : d.econ * 1.6)} cy={toY(d.social * 1.6 > 100 ? 100 : d.social * 1.6 < -100 ? -100 : d.social * 1.6)} r={2.5} fill="var(--text-3)" opacity={0.7} />
        ))}
        {rec.actual && <line x1={toX(rec.stated.econ)} y1={toY(rec.stated.social)} x2={toX(rec.actual.econ)} y2={toY(rec.actual.social)} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="4 3" />}
        <circle cx={toX(rec.stated.econ)} cy={toY(rec.stated.social)} r={7} fill="var(--bg)" stroke="var(--text)" strokeWidth={2} />
        {rec.actual && <circle cx={toX(rec.actual.econ)} cy={toY(rec.actual.social)} r={7} fill="var(--accent)" stroke="var(--accent-ink)" strokeWidth={1} />}
      </svg>
      <figcaption className="el-compass-cap">
        <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
          <span className="row" style={{ gap: 6 }}>
            <i className="el-key is-said" /> What you said
          </span>
          <span className="row" style={{ gap: 6 }}>
            <i className="el-key is-did" /> What you did
          </span>
          <span className="row" style={{ gap: 6 }}>
            <i className="el-key is-dec" /> Single decisions
          </span>
        </div>
        <p className="muted">{rec.text}</p>
        {rec.gap >= 55 && rec.n >= 5 ? <p className="neg">The gap is big enough for opponents to call it flip-flopping, and it costs trust each year it stays this wide.</p> : rec.actual ? <p className="faint">Within the range voters forgive.</p> : null}
        {rec.contradictions.length > 0 && (
          <ul className="el-contra">
            {rec.contradictions.map((c) => (
              <li key={c.axis}>
                {c.year}: {c.summary} <span className="faint">({c.side})</span>
              </li>
            ))}
          </ul>
        )}
      </figcaption>
    </figure>
  );
}

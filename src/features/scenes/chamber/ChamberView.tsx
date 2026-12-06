// Draws a chamber: tiers or benches, the chair, every member in their seat, vote lights, and the division lobbies.
// Shared by the national chamber and the local council chamber.
import { memo, useMemo, useState, type ReactNode } from 'react';
import { Figure, SceneDefs, memberProps } from '../kit';
import { jitter } from '../roster';
import { useSceneUi, type CardAction, type Member } from '../store';
import { VIEW, lobbySpot, type ChamberSpec, type Placed } from './layouts';
import type { Stance } from './division';

export const STANCE_COLOR: Record<Stance, string> = { yes: '#5cd6a0', no: '#ff6a50', abstain: '#8f9bb3' };
const RING: Record<string, { c: string; dash?: boolean }> = {
  wavering: { c: '#f5b700', dash: true },
  against: { c: '#ff6a50' },
  won: { c: '#5cd6a0' },
  removed: { c: '#9aa3b5', dash: true },
};

export interface Bubble {
  id: string;
  text: string;
  tone?: 'pos' | 'neg' | 'neutral';
}

export interface ChamberViewProps {
  spec: ChamberSpec;
  placed: Placed;
  members: Member[];
  partyName: (id: string) => string;
  /** projected stances, drawn as faint lights */
  projected?: Record<string, Stance>;
  /** counted stances, drawn lit; members not in here have not voted yet */
  counted?: Record<string, Stance>;
  /** members currently walking to a lobby: id to lobby slot */
  inLobby?: Record<string, { stance: Stance; n: number }>;
  showLobbies?: boolean;
  /** standing members (speaking, rising to vote, reacting) */
  risen?: Set<string>;
  focus?: { x: number; y: number; k: number } | null;
  speakingId?: string | null;
  bubbles?: Bubble[];
  tense?: boolean;
  /** per-member card actions, e.g. persuading a rebel */
  actionsFor?: (m: Member) => CardAction[] | undefined;
  chairLabel?: string;
  children?: ReactNode;
  idPrefix?: string;
}

export function ChamberView(p: ChamberViewProps) {
  const { spec, placed, members } = p;
  const id = p.idPrefix ?? 'ch';
  const [hoverParty, setHoverParty] = useState<string | null>(null);
  // frame the room tightly so it fills the scene whatever its shape
  const vb = useMemo(() => {
    let x0 = placed.chair.x - 80;
    let x1 = placed.chair.x + 80;
    let y0 = placed.chair.y - 60;
    let y1 = placed.chair.y + 70;
    const take = (x: number, y: number, r: number) => {
      x0 = Math.min(x0, x - r);
      x1 = Math.max(x1, x + r);
      y0 = Math.min(y0, y - r * 2.2);
      y1 = Math.max(y1, y + r);
    };
    for (const s of placed.seats.values()) take(s.x, s.y, s.size);
    for (const b of placed.benches) take(b.x, b.y, b.size);
    if (placed.lobby) {
      take(placed.lobby.no.x, placed.lobby.no.y - 24, 4);
      take(placed.lobby.yes.x + placed.lobby.yes.w, placed.lobby.yes.y + 24, 4);
    }
    const pad = 24;
    return { x: Math.max(0, x0 - pad), y: Math.max(0, y0 - pad - 30), w: Math.min(VIEW.w, x1 + pad) - Math.max(0, x0 - pad), h: Math.min(VIEW.h + 40, y1 + pad) - Math.max(0, y0 - pad - 30) };
  }, [placed]);
  const f = p.focus;
  const cam = f ? `translate(${vb.x + vb.w / 2 - f.x * f.k}px, ${vb.y + vb.h * 0.55 - f.y * f.k}px) scale(${f.k})` : 'translate(0px, 0px) scale(1)';
  const legend = useMemo(() => {
    const out: { id: string; color: string; n: number }[] = [];
    for (const m of members) {
      const last = out.find((x) => x.id === m.partyId);
      if (last) last.n++;
      else out.push({ id: m.partyId, color: m.color, n: 1 });
    }
    return out;
  }, [members]);

  return (
    <div className={`ch-wrap ${p.tense ? 'is-tense' : ''}`}>
      <svg className="ch-svg" viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`} preserveAspectRatio="xMidYMid meet" role="group" aria-label="Seats in the chamber">
        <SceneDefs id={id} />
        <defs>
          <radialGradient id={`${id}-pool`} cx="50%" cy="53%" r="24%">
            <stop offset="0%" stopColor={p.tense ? '#3a1d22' : '#22355e'} stopOpacity="0.9" />
            <stop offset="100%" stopColor="#050912" stopOpacity="0" />
          </radialGradient>
          <linearGradient id={`${id}-beam`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffe6a8" stopOpacity="0" />
            <stop offset="34%" stopColor="#ffe6a8" stopOpacity={p.tense ? 0.05 : 0.13} />
            <stop offset="100%" stopColor="#ffe6a8" stopOpacity="0" />
          </linearGradient>
        </defs>
        <g className="ch-cam" style={{ transform: cam }}>
          <rect x={vb.x - vb.w} y={vb.y - vb.h} width={vb.w * 3} height={vb.h * 3} fill={`url(#${id}-pool)`} />
          {spec.kind === 'westminster' ? <WestminsterRoom spec={spec} placed={placed} id={id} showLobbies={p.showLobbies} /> : <HemicycleRoom spec={spec} placed={placed} id={id} members={members.length} />}
          {placed.benches.map((b, i) => (
            <rect key={i} x={b.x - b.size * 0.42} y={b.y - b.size * 0.25} width={b.size * 0.84} height={b.size * 0.5} rx={b.size * 0.12} fill={spec.bench} opacity={0.5} />
          ))}
          {members.map((m) => {
            const s = placed.seats.get(m.id);
            if (!s) return null;
            const lob = p.inLobby?.[m.id];
            let x = s.x;
            let y = s.y;
            let size = s.size;
            if (lob && placed.lobby) {
              const spot = lobbySpot(lob.stance === 'yes' ? placed.lobby.yes : placed.lobby.no, lob.n, lob.stance === 'no');
              x = spot.x;
              y = spot.y;
              size = Math.min(size, 7);
            }
            const st = p.counted?.[m.id];
            const proj = p.projected?.[m.id];
            const ring = m.isPlayer ? { c: '#f5b700' } : m.rebel ? RING[m.rebel] : undefined;
            return (
              <SeatFigure
                key={m.id}
                m={m}
                x={x}
                y={y}
                size={size}
                bench={spec.bench}
                seated={!lob}
                light={st ? STANCE_COLOR[st] : proj ? STANCE_COLOR[proj] : undefined}
                lit={!!st}
                faint={!st && !!proj}
                dim={(!!hoverParty && hoverParty !== m.partyId) || (!!p.speakingId && p.speakingId !== m.id && !p.risen?.has(m.id)) || (st === 'abstain' && !lob)}
                rise={!!p.risen?.has(m.id) || p.speakingId === m.id}
                ring={ring?.c}
                ringDash={ring?.dash}
                party={p.partyName(m.partyId)}
                glowId={id}
                actions={p.actionsFor}
              />
            );
          })}
          <Chair spec={spec} placed={placed} label={p.chairLabel ?? spec.chair} />
          {p.bubbles?.map((b) => {
            const s = placed.seats.get(b.id);
            if (!s) return null;
            return <SpeechBubble key={b.id + b.text} x={s.x} y={s.y - s.size * 1.6} text={b.text} tone={b.tone} />;
          })}
          <rect x={vb.x - vb.w} y={vb.y - vb.h} width={vb.w * 3} height={vb.h * 3} fill={`url(#${id}-beam)`} pointerEvents="none" />
        </g>
      </svg>
      <div className="ch-legend" onPointerLeave={() => setHoverParty(null)}>
        {legend.map((l) => (
          <button key={l.id} type="button" className="ch-leg" onPointerEnter={() => setHoverParty(l.id)} onFocus={() => setHoverParty(l.id)} onBlur={() => setHoverParty(null)} style={{ ['--pc' as string]: l.color }}>
            <i />
            <span>{p.partyName(l.id)}</span>
            <b className="num">{l.n}</b>
          </button>
        ))}
      </div>
      {p.children}
    </div>
  );
}

const SeatFigure = memo(function SeatFigure({
  m,
  x,
  y,
  size,
  bench,
  seated,
  light,
  lit,
  faint,
  dim,
  rise,
  ring,
  ringDash,
  party,
  glowId,
  actions,
}: {
  m: Member;
  x: number;
  y: number;
  size: number;
  bench: string;
  seated: boolean;
  light?: string;
  lit: boolean;
  faint: boolean;
  dim: boolean;
  rise: boolean;
  ring?: string;
  ringDash?: boolean;
  party: string;
  glowId: string;
  actions?: (m: Member) => CardAction[] | undefined;
}) {
  const extra = m.isPlayer ? ['This is you'] : [];
  const props = memberProps(m, { party, actions: actions?.(m), extra });
  return (
    <Figure x={x} y={y} size={size} color={m.color} lit={lit} dim={dim} rise={rise} ring={ring} ringDash={ringDash} glowId={glowId} {...props} style={{ ...props.style, ['--delay' as string]: `${Math.round(jitter(m.id, 'walk') * 500)}ms` }}>
      {seated && <rect x={-size * 0.5} y={size * 0.12} width={size} height={size * 0.34} rx={size * 0.1} fill={bench} className="ch-seatback" />}
      {light && <circle cy={size * 0.62} r={Math.max(1.6, size * 0.16)} fill={light} opacity={faint ? 0.45 : 1} filter={lit ? `url(#${glowId}-glow)` : undefined} />}
      {m.isPlayer && (
        <text y={-size * 1.35} textAnchor="middle" className="ch-you num" fontSize={Math.max(8, size * 0.62)}>
          YOU
        </text>
      )}
    </Figure>
  );
});

// ------------------------------------------------------------------ rooms

function HemicycleRoom({ spec, placed, id, members }: { spec: ChamberSpec; placed: Placed; id: string; members: number }) {
  // tiers: one band per row of seats, back rows higher and darker
  const rows = new Map<number, { minA: number; r: number }>();
  const cx = 500;
  const cy = 548;
  for (const s of placed.seats.values()) {
    const r = Math.hypot((s.x - cx) / 450, (cy - s.y) / (450 * spec.squash));
    const cur = rows.get(s.row);
    if (!cur || r > cur.r) rows.set(s.row, { minA: 0, r });
  }
  const span = (spec.span * Math.PI) / 180;
  const arc = (r: number, w: number) => {
    const a0 = Math.PI / 2 + span / 2 + 0.03;
    const a1 = Math.PI / 2 - span / 2 - 0.03;
    const pt = (a: number, rr: number) => `${cx + Math.cos(a) * rr * 450} ${cy - Math.sin(a) * rr * 450 * spec.squash}`;
    const ro = r + w;
    const ri = r - w;
    return `M ${pt(a0, ro)} A ${ro * 450} ${ro * 450 * spec.squash} 0 0 1 ${pt(a1, ro)} L ${pt(a1, ri)} A ${ri * 450} ${ri * 450 * spec.squash} 0 0 0 ${pt(a0, ri)} Z`;
  };
  const sorted = [...rows.entries()].sort((a, b) => b[0] - a[0]);
  const w = sorted.length > 1 ? Math.abs(sorted[0][1].r - sorted[1][1].r) / 2 : 0.08;
  return (
    <g aria-hidden>
      {/* back wall and gallery */}
      <path d={`M 40 ${cy - 450 * spec.squash - 40} Q 500 ${cy - 450 * spec.squash - 110} 960 ${cy - 450 * spec.squash - 40}`} stroke="rgba(245,183,0,0.18)" strokeWidth={1.2} fill="none" />
      {Array.from({ length: 9 }, (_, i) => (
        <rect key={i} x={120 + i * 92} y={cy - 450 * spec.squash - 92 + Math.abs(i - 4) * 8} width={4} height={28} fill="rgba(255,226,160,0.12)" />
      ))}
      {sorted.map(([row, r]) => (
        <path key={row} d={arc(r.r, w * 0.95)} fill={`url(#${id}-floor)`} stroke={spec.bench} strokeOpacity={0.35} strokeWidth={0.8} opacity={0.95 - row * 0.02} />
      ))}
      {/* the well */}
      <ellipse cx={cx} cy={cy} rx={120} ry={120 * spec.squash * 0.7} fill={spec.bench} opacity={0.22} />
      <text x={cx} y={cy - 456 * spec.squash - 52} textAnchor="middle" className="ch-room num">
        {members} SEATS
      </text>
    </g>
  );
}

function WestminsterRoom({ spec, placed, id, showLobbies }: { spec: ChamberSpec; placed: Placed; id: string; showLobbies?: boolean }) {
  const benchRow = (y: number, k: number) => (
    <g key={`${y}-${k}`}>
      <rect x={200} y={y - 8} width={385} height={16} rx={3} fill={spec.bench} opacity={0.75} />
      <rect x={605} y={y - 8} width={252} height={16} rx={3} fill={spec.bench} opacity={0.75} />
    </g>
  );
  return (
    <g aria-hidden>
      <rect x={60} y={20} width={880} height={560} rx={18} fill={`url(#${id}-floor)`} stroke="rgba(245,183,0,0.12)" />
      {/* carpet between the benches, and the red lines members may not cross */}
      <rect x={190} y={252} width={680} height={98} fill="#173826" opacity={0.75} />
      <line x1={200} x2={860} y1={260} y2={260} stroke="#b13a3a" strokeWidth={1.4} opacity={0.7} />
      <line x1={200} x2={860} y1={342} y2={342} stroke="#b13a3a" strokeWidth={1.4} opacity={0.7} />
      {[0, 1, 2, 3, 4].map((r) => benchRow(368 + r * 34 + 4, r))}
      {[0, 1, 2, 3, 4].map((r) => benchRow(236 - r * 34 + 4, r + 10))}
      {/* the table, the mace and the despatch boxes */}
      <rect x={232} y={282} width={250} height={38} rx={4} fill={`url(#${id}-wood)`} stroke="rgba(255,220,160,0.25)" />
      <rect x={300} y={298} width={110} height={5} rx={2} fill="#d9b24a" filter={`url(#${id}-glow)`} opacity={0.85} />
      <rect x={268} y={270} width={26} height={12} rx={2} fill="#4a3424" stroke="#d9b24a" strokeOpacity={0.5} />
      <rect x={268} y={320} width={26} height={12} rx={2} fill="#4a3424" stroke="#d9b24a" strokeOpacity={0.5} />
      <text x={281} y={266} textAnchor="middle" className="ch-room num">
        DESPATCH BOX
      </text>
      {/* the bar of the house */}
      <line x1={872} x2={872} y1={240} y2={364} stroke="rgba(255,255,255,0.25)" strokeDasharray="3 4" />
      <text x={880} y={378} className="ch-room num">
        BAR
      </text>
      <text x={210} y={70 - 20} className="ch-room num">
        OPPOSITION
      </text>
      <text x={210} y={566 + 14} className="ch-room num">
        GOVERNMENT
      </text>
      {showLobbies && placed.lobby && (
        <g className="ch-lobbies">
          <rect x={placed.lobby.no.x - 10} y={placed.lobby.no.y - 22} width={placed.lobby.no.w + 20} height={34} rx={6} fill="rgba(255,106,80,0.08)" stroke="rgba(255,106,80,0.45)" />
          <text x={placed.lobby.no.x + placed.lobby.no.w + 16} y={placed.lobby.no.y - 4} className="ch-lobby-l num" fill="#ff8a70">
            NO LOBBY
          </text>
          <rect x={placed.lobby.yes.x - 10} y={placed.lobby.yes.y - 12} width={placed.lobby.yes.w + 20} height={34} rx={6} fill="rgba(92,214,160,0.08)" stroke="rgba(92,214,160,0.45)" />
          <text x={placed.lobby.yes.x + placed.lobby.yes.w + 16} y={placed.lobby.yes.y + 8} className="ch-lobby-l num" fill="#7ef0bd">
            AYE LOBBY
          </text>
        </g>
      )}
    </g>
  );
}

function Chair({ spec, placed, label }: { spec: ChamberSpec; placed: Placed; label: string }) {
  const { x, y } = placed.chair;
  const setTip = useSceneUi((s) => s.setTip);
  const tip = (e: { clientX: number; clientY: number }) => setTip({ x: e.clientX, y: e.clientY, title: label, lines: ['Presiding officer. Keeps order and calls each vote.'], color: '#f5b700' });
  const west = spec.kind === 'westminster';
  return (
    <g className="ch-chair" onPointerEnter={tip} onPointerMove={tip} onPointerLeave={() => setTip(null)} aria-label={label} role="img">
      {west ? (
        <>
          <path d={`M ${x - 34} ${y - 40} L ${x - 10} ${y - 52} L ${x - 10} ${y + 52} L ${x - 34} ${y + 40} Z`} fill="#3a2a1a" stroke="#d9b24a" strokeOpacity={0.5} />
          <rect x={x - 12} y={y - 18} width={30} height={36} rx={4} fill="#4a3424" stroke="#d9b24a" strokeOpacity={0.6} />
        </>
      ) : (
        <>
          <rect x={x - 70} y={y - 10} width={140} height={34} rx={5} fill="#2a1f16" stroke="#d9b24a" strokeOpacity={0.5} />
          <rect x={x - 46} y={y - 22} width={92} height={14} rx={3} fill="#3a2a1a" />
        </>
      )}
      <Figure x={west ? x + 4 : x} y={west ? y + 4 : y - 12} size={18} color="#d9b24a" lit />
      <text x={west ? x - 6 : x} y={west ? y + 72 : y + 44} textAnchor="middle" className="ch-chair-l num">
        {label.toUpperCase()}
      </text>
    </g>
  );
}

function SpeechBubble({ x, y, text, tone = 'neutral' }: { x: number; y: number; text: string; tone?: 'pos' | 'neg' | 'neutral' }) {
  const t = text.length > 64 ? `${text.slice(0, 62)}…` : text;
  const w = Math.min(380, 16 + t.length * 5.6);
  const bx = Math.max(10, Math.min(VIEW.w - w - 10, x - w / 2));
  const by = Math.max(8, y - 30);
  return (
    <g className={`ch-bubble tone-${tone}`} pointerEvents="none">
      <rect x={bx} y={by} width={w} height={22} rx={6} />
      <path d={`M ${Math.min(Math.max(x, bx + 10), bx + w - 10) - 5} ${by + 22} l 5 7 l 5 -7 Z`} />
      <text x={bx + 8} y={by + 15}>
        {t}
      </text>
    </g>
  );
}

// Shared pieces for every scene, so they read as one set: night lighting, party-coloured figures, the same
// hover tip, character card, vote tally and result moment.
import { useEffect, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { startMeeting } from '../../game/conv';
import { useSettings } from '../../game/settings';
import { useGame } from '../../game/store';
import { Button, Modal, Ticker } from '../../ui/kit';
import { Portrait } from '../art/Portrait';
import { useSceneUi, type CardAction, type Member } from './store';

const reducedQuery = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** True when scenes should cut rather than animate: reduced motion or the Fast setting. */
export function useCalm(): boolean {
  const fast = useSettings((s) => s.fast);
  return fast || reducedQuery();
}
export const isCalm = () => useSettings.getState().fast || reducedQuery();

/** Milliseconds scaled for Fast mode (a quarter) and reduced motion (none). */
export function useTiming() {
  const fast = useSettings((s) => s.fast);
  const reduced = reducedQuery();
  return (ms: number) => (reduced ? 0 : fast ? Math.round(ms / 4) : ms);
}

// ------------------------------------------------------------------ hover + click

export function memberLines(m: Member): string[] {
  const lines: string[] = [];
  if (m.role) lines.push(m.role);
  if (m.constituency) lines.push(m.constituency);
  if (m.factionName) lines.push(`Faction: ${m.factionName}`);
  if (!m.isPlayer) lines.push(`Loyalty ${m.loyalty}/100`);
  if (m.rebel === 'wavering') lines.push('Wavering on this vote. Click to persuade.');
  if (m.rebel === 'against') lines.push('Set to vote against. Click to persuade.');
  if (m.rebel === 'won') lines.push('Won over for this vote');
  return lines;
}

/**
 * Props for any SVG or HTML element that stands for a member: hover shows the tip, click or Enter opens the card.
 * `onPick` replaces the default card when a scene wants its own action (for example persuading a rebel).
 */
export function memberProps(m: Member, opts: { party?: string; actions?: CardAction[]; onPick?: () => void; extra?: string[] } = {}) {
  const { setTip, openCard } = useSceneUi.getState();
  const show = (e: PointerEvent<Element>) =>
    setTip({ x: e.clientX, y: e.clientY, title: m.name, lines: [opts.party ?? '', ...memberLines(m), ...(opts.extra ?? [])].filter(Boolean), color: m.color });
  const pick = () => (opts.onPick ? opts.onPick() : openCard(m, opts.actions));
  return {
    role: 'button',
    tabIndex: 0,
    'aria-label': `${m.name}${opts.party ? `, ${opts.party}` : ''}`,
    onPointerEnter: show,
    onPointerMove: show,
    onPointerLeave: () => setTip(null),
    onClick: pick,
    onKeyDown: (e: KeyboardEvent<Element>) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick();
      }
    },
    style: { cursor: 'pointer' },
  } as const;
}

export function SceneTip() {
  const tip = useSceneUi((s) => s.tip);
  if (!tip) return null;
  const left = Math.min(tip.x + 16, window.innerWidth - 260);
  const top = Math.max(8, Math.min(tip.y + 14, window.innerHeight - 140));
  return createPortal(
    <div className="sc-tip" style={{ left, top, ['--tc' as string]: tip.color ?? 'var(--accent)' }} role="status">
      <strong>{tip.title}</strong>
      {tip.lines.map((l, i) => (
        <span key={i}>{l}</span>
      ))}
    </div>,
    document.body,
  );
}

// ------------------------------------------------------------------ character card

export function CharacterCard({ returnTo }: { returnTo: string }) {
  const card = useSceneUi((s) => s.card);
  const close = useSceneUi((s) => s.closeCard);
  const g = useGame();
  if (!card || !g) return null;
  const m = card.member;
  const c = m.charId ? g.characters.find((x) => x.id === m.charId) : undefined;
  const party = g.parties.find((p) => p.id === m.partyId);
  const minister = c ? g.cabinet.find((x) => x.characterId === c.id) : undefined;
  const canMeet = !!c && !m.isPlayer && !g.activeConv && g.phase !== 'ended';
  return (
    <Modal
      open
      onClose={close}
      title={m.name}
      width={560}
      footer={
        <div className="row wrap" style={{ gap: 8 }}>
          {card.actions?.map((a) => (
            <Button
              key={a.label}
              variant={a.primary ? 'primary' : 'secondary'}
              disabled={a.disabled}
              title={a.note}
              onClick={() => {
                close();
                a.run();
              }}
            >
              {a.label}
            </Button>
          ))}
          {canMeet && (
            <Button
              onClick={() => {
                close();
                startMeeting({ returnTo, characterId: c!.id, purpose: `A private word with ${c!.name}` });
              }}
            >
              Meet privately
            </Button>
          )}
        </div>
      }
    >
      <div className="sc-card">
        <Portrait id={m.charId ?? m.id} name={m.name} kind={minister ? 'minister' : 'politician'} color={m.color} size={112} role={m.role} seed={`${g.seed}:${m.id}`} />
        <div className="sc-card-body">
          <div className="sc-card-party" style={{ color: m.color }}>
            {party?.name ?? (m.partyId === 'independents' ? 'Independent' : 'Other')}
            {m.gov ? ' · in government' : ''}
          </div>
          {m.role && <div className="muted">{m.role}</div>}
          {m.constituency && <div className="faint">{m.constituency}</div>}
          <dl className="sc-card-stats num">
            {m.factionName && (
              <>
                <dt>Faction</dt>
                <dd>{m.factionName}</dd>
              </>
            )}
            {!m.isPlayer && (
              <>
                <dt>{m.partyId === g.playerPartyId ? 'Loyalty to you' : 'Party discipline'}</dt>
                <dd>
                  <Meterlet v={m.loyalty} />
                </dd>
              </>
            )}
            {c && (
              <>
                <dt>Ambition</dt>
                <dd>
                  <Meterlet v={c.ambition} />
                </dd>
              </>
            )}
            {minister && (
              <>
                <dt>Competence</dt>
                <dd>
                  <Meterlet v={minister.competence} />
                </dd>
              </>
            )}
          </dl>
          {c ? (
            <>
              <p className="sc-card-p">{c.personality}</p>
              {c.memory.length > 0 && (
                <div className="sc-card-mem">
                  <span className="eyebrow">Remembers</span>
                  {c.memory.slice(-3).map((x, i) => (
                    <span key={i}>{x}</span>
                  ))}
                </div>
              )}
            </>
          ) : (
            !m.isPlayer && <p className="sc-card-p faint">A {m.gov ? 'government' : 'opposition'} {g.country.titles.member} who mostly votes with the party. Not someone you have dealt with yet.</p>
          )}
        </div>
      </div>
    </Modal>
  );
}

function Meterlet({ v }: { v: number }) {
  return (
    <span className="sc-meter">
      <i style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
      <b>{Math.round(v)}</b>
    </span>
  );
}

// ------------------------------------------------------------------ SVG pieces

/** Gradients and filters every scene's SVG uses. Put once inside each scene's <svg>. */
export function SceneDefs({ id = 'sc' }: { id?: string }) {
  return (
    <defs>
      <radialGradient id={`${id}-spot`} cx="50%" cy="40%" r="65%">
        <stop offset="0%" stopColor="#2a3f6e" stopOpacity="0.55" />
        <stop offset="55%" stopColor="#0d1830" stopOpacity="0.35" />
        <stop offset="100%" stopColor="#040810" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${id}-floor`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#0c1528" />
        <stop offset="100%" stopColor="#060b16" />
      </linearGradient>
      <linearGradient id={`${id}-wood`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#3b2a1c" />
        <stop offset="100%" stopColor="#1e140c" />
      </linearGradient>
      <filter id={`${id}-glow`} x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="3" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <filter id={`${id}-soft`} x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="8" />
      </filter>
    </defs>
  );
}

/**
 * A small front-on person: shoulders and a head, in party colour. `lit` glows (voted, speaking), `dim` fades
 * (absent, abstained), `rise` lifts them out of their seat, `ring` draws a marker round them (player, rebel).
 */
export function Figure({
  x,
  y,
  size = 10,
  color,
  lit,
  dim,
  rise,
  ring,
  ringDash,
  glowId = 'sc',
  children,
  style,
  ...rest
}: {
  x: number;
  y: number;
  size?: number;
  color: string;
  lit?: boolean;
  dim?: boolean;
  rise?: boolean;
  ring?: string;
  ringDash?: boolean;
  glowId?: string;
  children?: ReactNode;
  style?: CSSProperties;
} & Record<string, unknown>) {
  const s = size;
  // a CSS transform rather than the SVG attribute, so a figure that changes seat walks there
  return (
    <g className={`sc-fig ${lit ? 'is-lit' : ''} ${dim ? 'is-dim' : ''} ${rise ? 'is-rise' : ''}`} style={{ ...style, transform: `translate(${x}px, ${y}px)` }} {...rest}>
      <g className="sc-fig-body">
        {ring && <circle r={s * 1.05} cy={-s * 0.45} fill="none" stroke={ring} strokeWidth={Math.max(1, s * 0.16)} strokeDasharray={ringDash ? `${s * 0.35} ${s * 0.25}` : undefined} className="sc-ring" />}
        <path d={`M ${-s * 0.62} ${s * 0.18} Q ${-s * 0.6} ${-s * 0.42} 0 ${-s * 0.42} Q ${s * 0.6} ${-s * 0.42} ${s * 0.62} ${s * 0.18} Z`} fill={color} filter={lit ? `url(#${glowId}-glow)` : undefined} />
        <circle cy={-s * 0.72} r={s * 0.27} fill={lit ? '#fff4d6' : '#d9c7b0'} opacity={dim ? 0.5 : 0.92} />
      </g>
      {children}
    </g>
  );
}

// ------------------------------------------------------------------ tally and the big moment

export function VoteTally({ yes, no, abstain = 0, total, need, labels = ['Yes', 'No', 'Abstain'], tense }: { yes: number; no: number; abstain?: number; total: number; need: number; labels?: [string, string, string?]; tense?: boolean }) {
  const pct = (n: number) => `${(n / Math.max(1, total)) * 100}%`;
  return (
    <div className={`sc-tally ${tense ? 'is-tense' : ''}`}>
      <div className="sc-tally-n num">
        <span className="pos">
          {labels[0]} <Ticker value={yes} decimals={0} duration={250} />
        </span>
        {labels[2] && abstain > 0 && (
          <span className="faint">
            {labels[2]} <Ticker value={abstain} decimals={0} duration={250} />
          </span>
        )}
        <span className="neg">
          {labels[1]} <Ticker value={no} decimals={0} duration={250} />
        </span>
      </div>
      <div className="sc-tally-bar">
        <i className="y" style={{ width: pct(yes) }} />
        <i className="a" style={{ width: pct(abstain) }} />
        <i className="n" style={{ width: pct(no), marginLeft: 'auto' }} />
        <b style={{ left: pct(need) }} title={`${need} needed`} />
      </div>
    </div>
  );
}

/** The result landing: big display type over the scene, gone after a few seconds or on click. */
export function Verdict({ kicker, big, sub, tone, onDone, ms = 3800 }: { kicker: string; big: string; sub?: string; tone: 'pos' | 'neg' | 'neutral'; onDone?: () => void; ms?: number }) {
  const [on, setOn] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => {
      setOn(false);
      onDone?.();
    }, ms);
    return () => clearTimeout(t);
  }, []);
  if (!on) return null;
  return (
    <button
      type="button"
      className={`sc-verdict tone-${tone}`}
      onClick={() => {
        setOn(false);
        onDone?.();
      }}
    >
      <span className="sc-verdict-k num">{kicker}</span>
      <span className="sc-verdict-big">{big}</span>
      {sub && <span className="sc-verdict-sub">{sub}</span>}
    </button>
  );
}

/** Title block in the scene's top-left corner. */
export function SceneTitle({ kicker, title, sub, children }: { kicker: string; title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="sc-title">
      <span className="sc-kicker num">{kicker}</span>
      <h2 className="sc-h">{title}</h2>
      {sub && <div className="sc-sub">{sub}</div>}
      {children}
    </div>
  );
}

/**
 * Steps a counter from 0 to n over `ms`, for votes landing one by one. Returns n at once when calm.
 * Restarts whenever `key` changes.
 */
export function useReveal(n: number, ms: number, key: unknown): number {
  const timing = useTiming();
  const dur = timing(ms);
  const [k, setK] = useState(dur ? 0 : n);
  useEffect(() => {
    if (!dur || n <= 0) {
      setK(n);
      return;
    }
    setK(0);
    const t0 = performance.now();
    let raf = 0;
    const tick = () => {
      const f = Math.min(1, (performance.now() - t0) / dur);
      setK(Math.round(n * f));
      if (f < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [key, n, dur]);
  return k;
}

// The cabinet table, seen from above at night: the player at the head, a minister at each department's seat with
// their competence, loyalty and any warning. Reshuffle by dragging between the seats and the backbench tray (or by
// picking someone and then a seat). Before a signing the cabinet meets and each minister says their piece.
import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { Character, Minister } from '../../../../shared/types';
import { api, withFallback } from '../../../game/api';
import { playerParty } from '../../../game/selectors';
import type { GameState } from '../../../game/state';
import { getGame } from '../../../game/store';
import { Portrait } from '../../art/Portrait';
import { reshuffleTo } from '../../parliament/actions';
import { COST, PORTFOLIOS, factionName, isMinister, loyaltyOf, packageDirection, partyMembers, portfolioTitle, profile, type PortfolioKey } from '../../parliament/engine';
import { showReview } from '../chamber/division';
import { SceneTitle, useCalm } from '../kit';
import type { SceneProps } from '../registry';
import { jitter } from '../roster';
import { useSceneUi, type CardAction, type Member } from '../store';
import './cabinet.css';

type Stance = 'support' | 'caution' | 'oppose';
interface Advice {
  stance: Stance;
  line: string;
}
interface Reaction {
  key: PortfolioKey;
  charId: string;
  name: string;
  kind: 'appointed' | 'sacked';
  line: string;
  at: number;
}

// seat centres in the 1000 x 560 room; the head of the table is on the left
const SEATS: Record<PortfolioKey, { x: number; y: number; side: 'top' | 'bottom' | 'foot' }> = {
  finance: { x: 330, y: 92, side: 'top' },
  health: { x: 500, y: 92, side: 'top' },
  housing: { x: 670, y: 92, side: 'top' },
  education: { x: 330, y: 430, side: 'bottom' },
  justice: { x: 500, y: 430, side: 'bottom' },
  foreign: { x: 670, y: 430, side: 'bottom' },
};
const HEAD = { x: 132, y: 262 };
const pct = (x: number, y: number) => ({ left: `${x / 10}%`, top: `${(y / 560) * 100}%` });

export const inCabinetReview = (g: GameState) => g.phase === 'government' && g.gov.step === 'review' && !!g.gov.preflight && g.cabinet.length > 0;

/** Plotting: ambitious and cool towards you, or nursing a grievance. Under pressure: their department is failing. */
export function warningsOf(g: GameState, m: Minister, c?: Character): string[] {
  const out: string[] = [];
  const loyal = c ? loyaltyOf(c) : m.loyalty;
  const grievance = c ? ((g.sys.parliament as { grievance?: Record<string, number> } | undefined)?.grievance?.[c.id] ?? 0) : m.grievance ?? 0;
  if ((c && c.ambition >= 68 && loyal < 50) || loyal < 30 || grievance >= 20) out.push(grievance >= 20 ? 'Plotting: still sore after a past slight' : 'Plotting: ambitious and cool towards you');
  if (m.performance <= -20) out.push('Under pressure: the department is failing');
  return out;
}

const memberOf = (g: GameState, c: Character, role?: string): Member => ({
  id: c.id,
  name: c.name,
  partyId: c.partyId ?? g.playerPartyId,
  color: g.parties.find((p) => p.id === c.partyId)?.color ?? playerParty(g).color,
  charId: c.id,
  factionId: c.factionId,
  factionName: factionName(g, c.factionId),
  loyalty: loyaltyOf(c),
  gov: true,
  role: role ?? c.title,
});

// ------------------------------------------------------------------ the scene

export function CabinetTable({ g, narrow }: SceneProps) {
  const meeting = inCabinetReview(g) && g.gov.step === 'review';
  const calm = useCalm();
  const [picked, setPicked] = useState<string | null>(null);
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [react, setReact] = useState<Reaction | null>(null);
  const advice = useAdvice(g, meeting);
  const pp = playerParty(g);
  const t = g.country.titles;

  const bench = useMemo(
    () =>
      partyMembers(g)
        .filter((c) => !isMinister(g, c.id))
        .sort((a, b) => profile(g, b).competence - profile(g, a).competence),
    [g],
  );

  useEffect(() => {
    if (!react) return;
    const id = setTimeout(() => setReact((r) => (r?.at === react.at ? null : r)), 7000);
    return () => clearTimeout(id);
  }, [react?.at]);

  const doMove = (key: PortfolioKey, charId: string | null) => {
    const before = g.cabinet.find((m) => m.key === key);
    const outgoing = before && g.characters.find((c) => c.id === before.characterId);
    if (!reshuffleTo(key, charId)) return;
    setPicked(null);
    const who = charId ? g.characters.find((c) => c.id === charId) : outgoing;
    if (!who) return;
    const kind = charId ? 'appointed' : 'sacked';
    const r: Reaction = { key, charId: who.id, name: who.name, kind, line: fallbackLine(who, kind), at: Date.now() };
    setReact(r);
    void fetchLine(key, who.id, kind).then((line) => line && setReact((cur) => (cur?.at === r.at ? { ...cur, line } : cur)));
  };

  const onDropSeat = (key: PortfolioKey) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const data = e.dataTransfer.getData('text/plain');
    if (data.startsWith('bb:')) doMove(key, data.slice(3));
    setDrag(null);
  };
  const onDropTray = (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const data = e.dataTransfer.getData('text/plain');
    if (data.startsWith('min:')) doMove(data.slice(4) as PortfolioKey, null);
    setDrag(null);
  };

  const seatActions = (key: PortfolioKey, m: Minister): CardAction[] => [
    { label: `Sack · ${COST.sack} capital`, run: () => doMove(key, null), disabled: g.capital < COST.sack },
    ...(picked ? [{ label: `Replace with ${g.characters.find((c) => c.id === picked)?.name ?? 'your pick'} · ${COST.reshuffle}`, run: () => doMove(key, picked), primary: true, disabled: g.capital < COST.reshuffle }] : []),
  ];
  const clickSeat = (key: PortfolioKey, m?: Minister, c?: Character) => {
    if (picked && !m) return doMove(key, picked);
    if (m && c) useSceneUi.getState().openCard(memberOf(g, c, m.portfolio), seatActions(key, m));
  };

  const counts = { support: 0, caution: 0, oppose: 0 };
  for (const a of Object.values(advice)) counts[a.stance]++;

  if (narrow) return <CabinetList g={g} meeting={meeting} advice={advice} onSack={(k) => doMove(k, null)} />;

  return (
    <div className={`cb-wrap ${meeting ? 'is-meeting' : ''} ${calm ? '' : 'is-live'}`}>
      <SceneTitle
        kicker={meeting ? `${t.headOfGov}’s office · before signing` : `${t.cabinet} · ${g.year}`}
        title={meeting ? 'Cabinet meeting' : t.cabinet}
        sub={
          meeting
            ? `Each minister gives their view on the package: ${counts.support} for, ${counts.caution} with doubts, ${counts.oppose} against.`
            : picked
              ? `Now click a seat to appoint ${g.characters.find((c) => c.id === picked)?.name}.`
              : `Drag someone from the backbenches onto a seat to reshuffle (${COST.reshuffle} capital, free for an empty seat). Drag a minister to the tray to sack them (${COST.sack}).`
        }
      />
      <div className="ch-tools cb-tools">
        <span className="cb-cap num" title="Political capital">
          Capital <b>{Math.round(g.capital)}</b>
        </span>
        {meeting && (
          <button type="button" className="sc-btn is-on" onClick={() => showReview(g, 'chamber')}>
            Count the votes in the chamber
          </button>
        )}
      </div>
      <div className="cb-stage">
        <div className="cb-room">
          <TableArt color={pp.color} meeting={meeting} />
          <div className="cb-head" style={pct(HEAD.x, HEAD.y)}>
            <Portrait id="player" name={g.player.name} kind="politician" color={pp.color} size={58} seed={`${g.seed}:player`} role={t.headOfGov} />
            <span className="cb-name">{g.player.name}</span>
            <span className="cb-dept num">{t.headOfGov} · you</span>
          </div>
          {PORTFOLIOS.map((p) => {
            const m = g.cabinet.find((x) => x.key === p.key);
            const c = m ? g.characters.find((x) => x.id === m.characterId) : undefined;
            const pos = SEATS[p.key];
            const warn = m ? warningsOf(g, m, c) : [];
            const adv = advice[p.key];
            const r = react?.key === p.key ? react : null;
            return (
              <div
                key={p.key}
                className={`cb-seat side-${pos.side} ${m ? '' : 'is-empty'} ${over === p.key ? 'is-over' : ''} ${r ? `is-react react-${r.kind}` : ''} ${picked && !m ? 'is-target' : ''}`}
                style={{ ...pct(pos.x, pos.y), ['--d' as string]: `${Math.round(jitter(p.key) * 400)}ms` }}
                onDragOver={(e) => {
                  if (drag?.startsWith('bb:')) {
                    e.preventDefault();
                    setOver(p.key);
                  }
                }}
                onDragLeave={() => setOver((o) => (o === p.key ? null : o))}
                onDrop={onDropSeat(p.key)}
              >
                {m && c ? (
                  <button
                    type="button"
                    className="cb-card"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/plain', `min:${p.key}`);
                      e.dataTransfer.effectAllowed = 'move';
                      setDrag(`min:${p.key}`);
                    }}
                    onDragEnd={() => setDrag(null)}
                    onClick={() => clickSeat(p.key, m, c)}
                    onPointerEnter={(e) =>
                      useSceneUi.getState().setTip({
                        x: e.clientX,
                        y: e.clientY,
                        title: c.name,
                        color: pp.color,
                        lines: [m.portfolio, `Competence ${m.competence} · Loyalty ${loyaltyOf(c)} · Ambition ${c.ambition}`, factionName(g, c.factionId) ? `Faction: ${factionName(g, c.factionId)}` : '', `${m.strength ?? ''}${m.weakness ? `. ${m.weakness}` : ''}`, ...warn].filter(Boolean),
                      })
                    }
                    onPointerLeave={() => useSceneUi.getState().setTip(null)}
                    aria-label={`${c.name}, ${m.portfolio}. Competence ${m.competence}, loyalty ${loyaltyOf(c)}.${warn.length ? ` ${warn.join('. ')}.` : ''} Drag to the tray to sack.`}
                  >
                    <span className="cb-portrait">
                      <Portrait id={c.id} name={c.name} kind="minister" color={pp.color} size={46} role={m.portfolio} seed={`${g.seed}:${c.id}`} />
                      {warn.length > 0 && <i className="cb-warn" aria-hidden>!</i>}
                    </span>
                    <span className="cb-name">{c.name}</span>
                    <span className="cb-dept num">{p.short}</span>
                    <span className="cb-bars">
                      <Mini label="C" v={m.competence} />
                      <Mini label="L" v={loyaltyOf(c)} />
                    </span>
                  </button>
                ) : (
                  <button type="button" className="cb-card cb-vacant" onClick={() => clickSeat(p.key)} aria-label={`${p.short}: empty seat. ${picked ? 'Click to appoint your pick.' : 'Drag someone here.'}`}>
                    <span className="cb-chair" aria-hidden />
                    <span className="cb-dept num">{p.short}</span>
                    <span className="cb-name faint">Empty seat</span>
                  </button>
                )}
                {r && (
                  <div className={`cb-say tone-${r.kind === 'appointed' ? 'pos' : 'neg'}`} role="status">
                    <b>{r.kind === 'appointed' ? r.name : `${r.name}, leaving`}</b>
                    {r.line}
                  </div>
                )}
                {!r && meeting && adv && (
                  <div className={`cb-say stance-${adv.stance}`}>
                    <b>{adv.stance === 'support' ? 'For' : adv.stance === 'oppose' ? 'Against' : 'Doubts'}</b>
                    {adv.line}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <div
        className={`cb-tray ${drag?.startsWith('min:') ? 'is-armed' : ''} ${over === 'tray' ? 'is-over' : ''}`}
        onDragOver={(e) => {
          if (drag?.startsWith('min:')) {
            e.preventDefault();
            setOver('tray');
          }
        }}
        onDragLeave={() => setOver((o) => (o === 'tray' ? null : o))}
        onDrop={onDropTray}
        aria-label="Backbenches"
      >
        <span className="cb-tray-l num">{drag?.startsWith('min:') ? `Drop to sack · ${COST.sack} capital` : `Backbenches · ${bench.length}`}</span>
        <div className="cb-tray-row">
          {bench.map((c) => {
            const pr = profile(g, c);
            const isOut = react?.kind === 'sacked' && react.charId === c.id;
            return (
              <button
                key={c.id}
                type="button"
                draggable
                className={`cb-chip ${picked === c.id ? 'is-picked' : ''} ${isOut ? 'is-out' : ''}`}
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', `bb:${c.id}`);
                  e.dataTransfer.effectAllowed = 'move';
                  setDrag(`bb:${c.id}`);
                }}
                onDragEnd={() => setDrag(null)}
                onClick={() => setPicked((p) => (p === c.id ? null : c.id))}
                onDoubleClick={() => useSceneUi.getState().openCard(memberOf(g, c))}
                onPointerEnter={(e) => useSceneUi.getState().setTip({ x: e.clientX, y: e.clientY, title: c.name, color: pp.color, lines: [factionName(g, c.factionId) ?? 'No faction', `Competence ${pr.competence} · Loyalty ${loyaltyOf(c)} · Ambition ${c.ambition}`, `${pr.strength}. ${pr.weakness}.`, 'Drag onto a seat, or click then click a seat'] })}
                onPointerLeave={() => useSceneUi.getState().setTip(null)}
                aria-pressed={picked === c.id}
                aria-label={`${c.name}, competence ${pr.competence}, loyalty ${loyaltyOf(c)}. Select, then choose a seat.`}
              >
                <Portrait id={c.id} name={c.name} kind="politician" color={pp.color} size={30} seed={`${g.seed}:${c.id}`} />
                <span className="cb-chip-t">
                  <span>{c.name}</span>
                  <span className="num faint">
                    C {pr.competence} · L {loyaltyOf(c)}
                  </span>
                </span>
              </button>
            );
          })}
          {!bench.length && <span className="faint cb-empty">Nobody is left on the backbenches.</span>}
        </div>
      </div>
    </div>
  );
}

function Mini({ label, v }: { label: string; v: number }) {
  const c = v >= 60 ? '#5cd6a0' : v < 35 ? '#ff6a50' : '#f5b700';
  return (
    <span className="cb-mini">
      <span>{label}</span>
      <i>
        <i style={{ width: `${Math.max(4, Math.min(100, v))}%`, background: c }} />
      </i>
    </span>
  );
}

/** The table itself: lamp pool, polished wood, blotters and papers at each seat, the party colour in the runner. */
function TableArt({ color, meeting }: { color: string; meeting: boolean }) {
  return (
    <svg className="cb-art" viewBox="0 0 1000 560" aria-hidden preserveAspectRatio="none">
      <defs>
        <radialGradient id="cb-pool" cx="50%" cy="48%" r="58%">
          <stop offset="0%" stopColor="#ffe2a0" stopOpacity={meeting ? 0.26 : 0.18} />
          <stop offset="60%" stopColor="#2a3f6e" stopOpacity="0.18" />
          <stop offset="100%" stopColor="#040810" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cb-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#5a3b22" />
          <stop offset="55%" stopColor="#3b2414" />
          <stop offset="100%" stopColor="#24160c" />
        </linearGradient>
        <filter id="cb-blur">
          <feGaussianBlur stdDeviation="14" />
        </filter>
      </defs>
      <rect width="1000" height="560" fill="url(#cb-pool)" />
      <ellipse cx="505" cy="290" rx="420" ry="150" fill="#000" opacity="0.55" filter="url(#cb-blur)" />
      <ellipse cx="500" cy="262" rx="400" ry="132" fill="url(#cb-wood)" stroke="#7a5532" strokeWidth="2" />
      <ellipse cx="500" cy="256" rx="372" ry="112" fill="none" stroke="#e8c48a" strokeOpacity="0.14" strokeWidth="1.5" />
      <rect x="230" y="248" width="540" height="18" rx="9" fill={color} opacity="0.55" />
      <ellipse cx="420" cy="215" rx="180" ry="26" fill="#fff4d6" opacity="0.06" />
      {Object.values(SEATS).map((s, i) => {
        const y = s.side === 'top' ? 168 : 334;
        return (
          <g key={i}>
            <rect x={s.x - 34} y={y} width="68" height="44" rx="3" fill="#0d1526" opacity="0.7" />
            <rect x={s.x - 22} y={y + 8} width="34" height="26" rx="1" fill="#e9e2d0" opacity="0.8" transform={`rotate(${(i % 2 ? 1 : -1) * 6} ${s.x} ${y + 20})`} />
            <circle cx={s.x + 22} cy={y + 30} r="6" fill="#c8d4e8" opacity="0.5" />
          </g>
        );
      })}
      <rect x="176" y="236" width="56" height="52" rx="3" fill="#0d1526" opacity="0.8" />
      <circle cx="840" cy="262" r="16" fill="#e8c48a" opacity="0.18" />
      <circle className="cb-lamp" cx="840" cy="262" r="5" fill="#ffe6a8" />
    </svg>
  );
}

// ------------------------------------------------------------------ phones

function CabinetList({ g, meeting, advice, onSack }: { g: GameState; meeting: boolean; advice: Record<string, Advice>; onSack: (k: PortfolioKey) => void }) {
  return (
    <div className="ch-narrow cb-narrow">
      <SceneTitle kicker={g.country.titles.cabinet} title={meeting ? 'Cabinet meeting' : g.country.titles.cabinet} />
      {meeting && (
        <div className="cb-narrow-tools">
          <button type="button" className="sc-btn is-on" onClick={() => showReview(g, 'chamber')}>
            Count the votes in the chamber
          </button>
        </div>
      )}
      <ul className="sc-list cb-list">
        {PORTFOLIOS.map((p) => {
          const m = g.cabinet.find((x) => x.key === p.key);
          const c = m ? g.characters.find((x) => x.id === m.characterId) : undefined;
          const warn = m ? warningsOf(g, m, c) : [];
          const a = advice[p.key];
          return (
            <li key={p.key}>
              <i style={{ background: warn.length ? '#ff6a50' : m ? playerParty(g).color : '#555' }} />
              {m && c ? (
                <button type="button" className="ch-li-btn" onClick={() => useSceneUi.getState().openCard(memberOf(g, c, m.portfolio), [{ label: `Sack · ${COST.sack} capital`, run: () => onSack(p.key), disabled: g.capital < COST.sack }])}>
                  {c.name}
                </button>
              ) : (
                <span className="grow faint">Empty</span>
              )}
              <span className="faint">{p.short}</span>
              {m && c && <span className="num">C{m.competence} L{loyaltyOf(c)}</span>}
              {meeting && a && <span className={`cb-li-say stance-${a.stance}`}>{a.line}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------ what they say

function fallbackLine(c: Character, kind: 'appointed' | 'sacked'): string {
  const loyal = loyaltyOf(c);
  const pick = (a: string[]) => a[Math.floor(jitter(c.id, kind) * a.length)];
  if (kind === 'appointed')
    return loyal >= 55
      ? pick(['Thank you. I will not waste it.', 'I know what this is worth. You will see results.', 'Good. I have a list ready.'])
      : pick(['I will take it. We should talk about how much room I get.', 'Fine. I hope you will let me do the job.', 'Long overdue, but thank you.']);
  return loyal >= 55 ? pick(['I understand. I hope you know what you are doing.', 'I served you well. Remember that.']) : pick(['You will regret this.', 'I will be on the backbenches. Watching.', 'Plenty of people will want to hear my side of it.']);
}

async function fetchLine(key: PortfolioKey, charId: string, kind: 'appointed' | 'sacked'): Promise<string | null> {
  const g = getGame();
  const c = g.characters.find((x) => x.id === charId);
  if (!c) return null;
  const { data, offline } = await withFallback(
    () =>
      api<{ line: string }>('/ext/parliament/cabinet-line', {
        context: { country: g.country.name, titles: g.country.titles, party: playerParty(g).name, year: g.year, approval: Math.round(g.approval) },
        minister: { name: c.name, faction: factionName(g, c.factionId), personality: c.personality, voice: c.voice, loyalty: loyaltyOf(c), ambition: c.ambition },
        department: portfolioTitle(g, key),
        kind,
      }),
    () => ({ line: '' }),
  );
  return offline ? null : data.line?.trim() || null;
}

const adviceCache = new Map<string, Record<string, Advice>>();

/** Each minister's view of the package: worked out from their politics at once, then voiced by the AI if it is up. */
function useAdvice(g: GameState, on: boolean): Record<string, Advice> {
  const key = on ? `${g.id}:${g.year}:${g.gov.preflight?.decisions.map((d) => d.summary).join('|')}:${g.cabinet.map((m) => m.characterId).join(',')}` : '';
  const local = useMemo(() => (on ? fallbackAdvice(g) : {}), [key]);
  const [ai, setAi] = useState<Record<string, Advice> | null>(() => adviceCache.get(key) ?? null);
  const asked = useRef('');
  useEffect(() => {
    if (!on || asked.current === key) return;
    asked.current = key;
    const hit = adviceCache.get(key);
    if (hit) return setAi(hit);
    setAi(null);
    void (async () => {
      const pf = g.gov.preflight!;
      const pkg = packageDirection(g);
      const { data, offline } = await withFallback(
        () =>
          api<{ advice: { key: string; stance: Stance; line: string }[] }>('/ext/parliament/cabinet-advice', {
            context: { country: g.country.name, titles: g.country.titles, party: playerParty(g).name, year: g.year, approval: Math.round(g.approval), currency: g.country.currency },
            package: pf.decisions.slice(0, 8).map((d) => ({ summary: d.summary, cost_bn: d.cost_bn })),
            direction: pkg.label,
            ministers: g.cabinet.map((m) => {
              const c = g.characters.find((x) => x.id === m.characterId);
              return { key: m.key, department: m.portfolio, name: c?.name, faction: factionName(g, c?.factionId), personality: c?.personality, loyalty: c ? loyaltyOf(c) : m.loyalty, lean: local[m.key ?? '']?.stance ?? 'caution' };
            }),
          }),
        () => ({ advice: [] }),
      );
      if (offline || !data.advice.length) return;
      const out: Record<string, Advice> = {};
      for (const a of data.advice) if (a.line?.trim() && g.cabinet.some((m) => m.key === a.key)) out[a.key] = { stance: a.stance, line: a.line.trim() };
      adviceCache.set(key, out);
      if (asked.current === key) setAi(out);
    })();
  }, [key]);
  return { ...local, ...(ai ?? {}) };
}

function fallbackAdvice(g: GameState): Record<string, Advice> {
  const pf = g.gov.preflight;
  if (!pf) return {};
  const pp = playerParty(g);
  const pkg = packageDirection(g);
  const cost = pf.decisions.reduce((a, d) => a + (d.cost_bn || 0), 0);
  const money = `${g.country.currency}${Math.abs(cost).toFixed(1)}bn`;
  const out: Record<string, Advice> = {};
  for (const m of g.cabinet) {
    const c = g.characters.find((x) => x.id === m.characterId);
    if (!c || !m.key) continue;
    // how far the package pulls away from where this minister stands
    const clash = Math.max(0, -Math.sign(pkg.econ) * (c.econ - pp.econ)) * Math.abs(pkg.econ) / 100 + Math.max(0, -Math.sign(pkg.social) * (c.social - pp.social)) * Math.abs(pkg.social) / 160;
    const loyal = loyaltyOf(c);
    const stance: Stance = clash > 9 && loyal < 60 ? 'oppose' : clash > 4 || loyal < 40 || (m.key === 'finance' && cost > 1) ? 'caution' : 'support';
    const lines: Record<string, Record<Stance, string>> = {
      finance: {
        support: cost > 0 ? `It adds ${money} a year. I can defend that if growth holds.` : `It pays its way. The markets will not trouble us over this.`,
        caution: cost > 0 ? `${money} a year more, and nothing to pay for it. I want that on the record.` : `The sums work, but only on our own forecasts.`,
        oppose: `I cannot stand up and defend these numbers. Not as they are.`,
      },
      health: { support: 'Nothing here hurts the wards. I can live with it.', caution: 'Waiting lists are the first thing people will check. Watch them.', oppose: 'My department pays for this one way or another. I will not sell it.' },
      housing: { support: 'This helps renters more than it costs us. Good.', caution: 'Prices move slowly. Do not promise quick results on housing.', oppose: 'This does nothing for people who cannot get a home. They will notice.' },
      education: { support: 'Schools come out of this fine. You have my support.', caution: 'Skills funding is thin already. Do not take more from it.', oppose: 'This is the wrong direction for the country, and my department knows it.' },
      justice: { support: 'Clean enough. Nothing in here that comes back to bite us.', caution: 'Some of this will look bad if it is described badly. Be careful.', oppose: 'This will not survive the first hard question. I would not sign it.' },
      foreign: { support: 'Our partners will not object. Go ahead.', caution: 'Our partners will ask questions. Make sure we have answers.', oppose: 'This damages us abroad, and I will be the one cleaning up.' },
    };
    out[m.key] = { stance, line: lines[m.key]?.[stance] ?? '' };
  }
  return out;
}

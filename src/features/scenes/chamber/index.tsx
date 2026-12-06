// The national chamber: sitting, the whips' count before a vote, the division itself, Leaders' Questions or PMQs,
// a motion of no confidence, and the house reshuffling after an election.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ConversationLine } from '../../../../shared/types';
import { core } from '../../../game/coreState';
import { governingSeats, majorityNeeded, playerParty } from '../../../game/selectors';
import type { GameState } from '../../../game/state';
import { capitalCost, DEAL_TEXT, oddsOf, rebelRoster } from '../../parliament/engine';
import { persuadeRebel } from '../../parliament/actions';
import { currentRound, type DealKind } from '../../parliament/state';
import { SceneTitle, VoteTally, Verdict, useReveal, useTiming } from '../kit';
import { registerScene, type SceneProps } from '../registry';
import { chamberMembers, jitter, partyBlocks, playerSeated } from '../roster';
import { useSceneUi, type CardAction, type Member } from '../store';
import { ChamberView, STANCE_COLOR, type Bubble } from './ChamberView';
import { billDivision, confidenceDivision, countOrder, packageStances, reviewViewOf, showReview, useDivision, type Division, type Stance } from './division';
import { chamberSpec, place, type ChamberSpec, type Placed } from './layouts';
import './chamber.css';

export { billDivision, useDivision, useHoldConfidence } from './division';

const questionsConv = (g: GameState) => (g.activeConv && g.activeConv.mode === 'questions' && !g.activeConv.done ? g.activeConv : null);
const inReview = (g: GameState) => g.phase === 'government' && g.gov.step === 'review' && !!g.gov.preflight;

registerScene({
  id: 'chamber',
  label: (g) => g.country.titles.legislature,
  priority: 2,
  match: (g, s) => {
    const div = useDivision.getState().div;
    if (div && div.kind !== 'council') return true;
    if (core(g).confidence && !useDivision.getState().played[`conf:${g.id}:${g.t}`]) return true;
    if (s === 'parliament' || s === 'opposition') return true;
    if (s === 'conversation' && !!questionsConv(g)) return true;
    if (s === 'briefing' && g.gov.confidenceDue) return true;
    if (s === 'decisions' && inReview(g)) return reviewViewOf(g) === 'chamber';
    return false;
  },
  component: NationalChamber,
});

export function partyNamer(g: GameState) {
  const blocks = partyBlocks(g);
  return (id: string) => blocks.find((b) => b.id === id)?.name ?? g.parties.find((p) => p.id === id)?.name ?? 'Independent';
}

function NationalChamber({ g, narrow, screenId }: SceneProps) {
  const spec = useMemo(() => chamberSpec(g.country), [g.country]);
  const div = useDivision((s) => s.div);
  const begin = useDivision((s) => s.begin);
  const played = useDivision((s) => s.played);

  // a confidence result that has not been shown yet plays out first
  useEffect(() => {
    if (core(g).confidence && !div && !played[`conf:${g.id}:${g.t}`]) {
      const d = confidenceDivision(g);
      if (d) begin(d);
    }
  }, [!!core(g).confidence, div?.key]);

  if (div && div.kind !== 'council') return <DivisionMode g={g} spec={spec} div={div} narrow={narrow} />;
  const conv = questionsConv(g);
  if (conv && screenId === 'conversation') return <QuestionsMode g={g} spec={spec} narrow={narrow} />;
  if (inReview(g) && screenId === 'decisions') return <ReviewMode g={g} spec={spec} narrow={narrow} />;
  return <SittingMode g={g} spec={spec} narrow={narrow} />;
}

function usePlaced(g: GameState, spec: ChamberSpec, members: Member[]): Placed {
  return useMemo(() => place(spec, members, g.country, g.country.seats), [spec, members, g.country]);
}

function Header({ g, title, sub, kicker }: { g: GameState; title: string; sub?: string; kicker?: string }) {
  return <SceneTitle kicker={kicker ?? `${g.country.titles.legislature} · ${g.year}`} title={title} sub={sub} />;
}

// ------------------------------------------------------------------ sitting, and the reshuffle after an election

const SEEN = 'mandate:chamber-seen';

function lastGeneralId(g: GameState) {
  return [...g.elections].reverse().find((e) => e.kind === 'general')?.id ?? 'none';
}

/** The seats this house had when the player last looked, if an election has changed them since. */
function useReshuffle(g: GameState): { old: Record<string, number> | null; settle: () => void } {
  const eid = lastGeneralId(g);
  const [old] = useState<Record<string, number> | null>(() => {
    try {
      const all = JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Record<string, { e: string; seats: Record<string, number> }>;
      const prev = all[g.id];
      return prev && prev.e !== eid && JSON.stringify(prev.seats) !== JSON.stringify(g.gov.seats) ? prev.seats : null;
    } catch {
      return null;
    }
  });
  const settle = useCallback(() => {
    try {
      const all = JSON.parse(localStorage.getItem(SEEN) ?? '{}');
      all[g.id] = { e: eid, seats: g.gov.seats };
      localStorage.setItem(SEEN, JSON.stringify(all));
    } catch {
      /* storage full or blocked */
    }
  }, [g.id, eid, g.gov.seats]);
  useEffect(() => {
    if (!old) settle();
  }, [eid]);
  return { old, settle };
}

function SittingMode({ g, spec, narrow }: { g: GameState; spec: ChamberSpec; narrow: boolean }) {
  const timing = useTiming();
  const { old, settle } = useReshuffle(g);
  const [phase, setPhase] = useState<'old' | 'moving' | 'new'>(old ? 'old' : 'new');
  const now = chamberMembers(g);
  const before = useMemo(() => (old ? chamberMembers({ ...g, gov: { ...g.gov, seats: old } }) : now), [old]);
  useEffect(() => {
    if (!old) return;
    const a = setTimeout(() => setPhase('moving'), timing(900) || 1);
    const b = setTimeout(() => {
      setPhase('new');
      settle();
    }, timing(4200) || 2);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, []);
  const members = phase === 'old' ? before : now;
  const placed = usePlaced(g, spec, members);
  const gov = governingSeats(g);
  const maj = majorityNeeded(g);
  const t = g.country.titles;
  const names = partyNamer(g);
  const confidence = g.gov.confidenceDue && g.phase === 'government';

  const changes = useMemo(() => {
    if (!old) return [];
    const ids = new Set([...Object.keys(old), ...Object.keys(g.gov.seats)]);
    return [...ids]
      .map((id) => ({ id, d: (g.gov.seats[id] ?? 0) - (old[id] ?? 0), n: g.gov.seats[id] ?? 0 }))
      .filter((x) => x.d !== 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 6);
  }, [old]);

  if (narrow) return <ChamberList g={g} members={now} title={t.legislature} />;
  const sub = confidence
    ? `A motion of no confidence is down for today. The government needs more votes for it than against. You hold ${gov} with your partners.`
    : `${g.country.seats} seats, ${maj} for a majority. ${g.gov.headName} leads a government of ${gov}.${!playerSeated(g) ? ` You are not yet a ${t.member}.` : ''}`;
  return (
    <ChamberView spec={spec} placed={placed} members={members} partyName={names} tense={confidence}>
      <Header g={g} title={confidence ? 'No confidence' : t.legislature} sub={sub} />
      {old && phase !== 'new' && (
        <div className="ch-banner" role="status">
          <span className="num">The new house</span>
          <div className="ch-changes">
            {changes.map((c) => (
              <span key={c.id} className="num">
                {names(c.id)} <b className={c.d > 0 ? 'pos' : 'neg'}>{c.d > 0 ? `+${c.d}` : c.d}</b>
              </span>
            ))}
          </div>
        </div>
      )}
      <div className="ch-board">
        <VoteTally yes={gov} no={g.country.seats - gov} total={g.country.seats} need={maj} labels={['Government', 'Others']} tense={confidence} />
        <span className="ch-note">{spec.voteNote}</span>
      </div>
    </ChamberView>
  );
}

// ------------------------------------------------------------------ before the vote: the whips' count

function ReviewMode({ g, spec, narrow }: { g: GameState; spec: ChamberSpec; narrow: boolean }) {
  const base = chamberMembers(g);
  const { stances, rebels } = useMemo(() => packageStances(g, base), [g, base]);
  const members = useMemo(() => base.map((m) => (m.charId && rebels.has(m.charId) && rebels.get(m.charId) !== 'loyal' ? { ...m, rebel: rebels.get(m.charId) } : m)), [base, rebels]);
  const placed = usePlaced(g, spec, members);
  const v = g.gov.preflight!.vote;
  const bubble = useLatestReaction(g);
  const actionsFor = useCallback((m: Member) => (m.rebel && m.rebel !== 'won' && m.rebel !== 'removed' ? persuadeActions(g, m) : undefined), [g]);
  const waver = members.filter((m) => m.rebel === 'wavering' || m.rebel === 'against').length;
  if (narrow) return <ChamberList g={g} members={members} title="Before the vote" stances={stances} actionsFor={actionsFor} />;
  return (
    <ChamberView spec={spec} placed={placed} members={members} partyName={partyNamer(g)} projected={stances} actionsFor={actionsFor} bubbles={bubble ? [bubble] : []}>
      <Header
        g={g}
        kicker="The whips' count"
        title="Before the vote"
        sub={waver ? `${waver} of your own are ringed: amber wavering, red against. Click one to persuade them. Lights show how every seat is expected to vote.` : 'Nobody on your side is wavering. Lights show how every seat is expected to vote.'}
      />
      <div className="ch-tools">
        {g.cabinet.length > 0 && (
          <button type="button" className="sc-btn" onClick={() => showReview(g, 'cabinet')}>
            Back to the cabinet
          </button>
        )}
      </div>
      <div className="ch-board">
        <VoteTally yes={v.yes} no={v.no} abstain={v.abstain} total={g.country.seats} need={majorityNeeded(g)} />
        <span className="ch-note">Projected. {v.yes > v.no ? `Passes by ${v.yes - v.no}.` : v.yes === v.no ? 'Tied, which fails.' : `Falls by ${v.no - v.yes}.`} Sign the package to put it to the house.</span>
      </div>
    </ChamberView>
  );
}

function persuadeActions(g: GameState, m: Member): CardAction[] {
  const r = rebelRoster(g).find((x) => x.char.id === m.charId);
  if (!r) return [];
  const tried = (a: string) => r.handled.some((h) => h.action === a);
  const pct = (p: number) => `${Math.round(p * 100)}%`;
  const deals: CardAction[] = (Object.keys(DEAL_TEXT) as DealKind[]).map((k) => ({
    label: `Offer: ${DEAL_TEXT[k].toLowerCase()} · ${pct(oddsOf(g, r, 'deal'))}`,
    run: () => persuadeRebel(r.char.id, 'deal', k),
    disabled: tried('deal'),
    primary: k === 'say',
  }));
  const cost = capitalCost(r);
  return [
    ...deals,
    { label: 'Concede', run: () => persuadeRebel(r.char.id, 'concession'), disabled: tried('concession'), note: 'Soften the package. Costs approval with a group this year.' },
    { label: `Spend capital · ${cost}`, run: () => persuadeRebel(r.char.id, 'capital'), disabled: tried('capital') || g.capital < cost },
    { label: `Threaten the whip · ${pct(oddsOf(g, r, 'whip'))}`, run: () => persuadeRebel(r.char.id, 'whip'), disabled: tried('whip'), note: 'Angers their faction. If they call it, they leave the government benches.' },
  ];
}

/** The newest thing a rebel said back, shown over their seat for a few seconds. */
function useLatestReaction(g: GameState): Bubble | null {
  const handled = currentRound(g).handled;
  const sizes = Object.entries(handled).map(([id, l]) => [id, l.length, l[l.length - 1]?.text ?? ''] as const);
  const prev = useRef<Record<string, string>>(Object.fromEntries(sizes.map(([id, n, t]) => [id, `${n}:${t}`])));
  const [b, setB] = useState<Bubble | null>(null);
  const sig = sizes.map(([id, n, t]) => `${id}:${n}:${t}`).join('|');
  useEffect(() => {
    for (const [id, n, text] of sizes) {
      if (prev.current[id] !== `${n}:${text}`) {
        const last = handled[id][n - 1];
        setB({ id, text, tone: last.outcome === 'won' ? 'pos' : last.outcome === 'softened' ? 'neutral' : 'neg' });
      }
    }
    prev.current = Object.fromEntries(sizes.map(([id, n, t]) => [id, `${n}:${t}`]));
    const t = setTimeout(() => setB(null), 9000);
    return () => clearTimeout(t);
  }, [sig]);
  return b;
}

// ------------------------------------------------------------------ the division

/** Plays a division seat by seat. The council chamber passes its own members and room. */
export function DivisionMode({ g, spec, div, narrow, room, chairLabel }: { g: GameState; spec: ChamberSpec; div: Division; narrow: boolean; room?: { members: Member[]; placed: Placed }; chairLabel?: string }) {
  const national = useMemo(() => (room ? null : chamberMembers(g)), [room, g]);
  const members = room?.members ?? national!;
  const nationalPlaced = usePlaced(g, spec, national ?? []);
  const placed = room?.placed ?? nationalPlaced;
  const done = useDivision((s) => s.done);
  const style = div.kind === 'council' ? 'electronic' : spec.vote;
  const order = useMemo(() => countOrder(div, style, g.seed), [div.key]);
  const k = useReveal(order.length, div.tense ? 9000 : 5200, div.key);
  const finished = k >= order.length;
  const timing = useTiming();
  const [verdict, setVerdict] = useState(false);
  useEffect(() => {
    if (!finished) return;
    const t = setTimeout(() => setVerdict(true), timing(div.tense ? 900 : 500));
    return () => clearTimeout(t);
  }, [finished]);
  const { counted, inLobby, risen, yes, no, abstain } = useMemo(() => {
    const counted: Record<string, Stance> = {};
    const inLobby: Record<string, { stance: Stance; n: number }> = {};
    const risen = new Set<string>();
    let yes = 0;
    let no = 0;
    let abstain = 0;
    const batch = Math.max(1, Math.round(order.length * 0.06));
    order.slice(0, k).forEach((id, i) => {
      const st = div.stances[id];
      counted[id] = st;
      if (st === 'yes') yes++;
      else if (st === 'no') no++;
      else abstain++;
      if (style === 'lobby' && st !== 'abstain') inLobby[id] = { stance: st, n: st === 'yes' ? yes - 1 : no - 1 };
      if (style === 'rise' && st !== 'abstain' && i >= k - batch && !finished) risen.add(id);
    });
    return { counted, inLobby, risen, yes, no, abstain };
  }, [k, div.key]);
  const total = order.length;
  const finish = () => done(div.key);
  const tally = (
    <div className={`ch-board ${div.tense ? 'is-tense' : ''}`}>
      <VoteTally yes={yes} no={no} abstain={abstain} total={total} need={div.need} labels={div.labels} tense={div.tense} />
      <span className="ch-note">
        {finished ? 'The count is in.' : `Counting… ${k} of ${total}`} · {spec.voteNote}
      </span>
    </div>
  );
  const moment = verdict && (
    <Verdict kicker={div.title} big={div.passed ? div.verdict.yes : div.verdict.no} sub={`${yes} to ${no}. ${div.verdict.sub ?? ''}`} tone={div.passed ? 'pos' : 'neg'} onDone={finish} ms={div.tense ? 5200 : 4200} />
  );
  if (narrow)
    return (
      <div className="ch-narrow">
        <Header g={g} kicker={div.kind === 'confidence' ? 'Division' : 'Division'} title={div.title} />
        {tally}
        {moment}
      </div>
    );
  return (
    <ChamberView spec={spec} placed={placed} members={members} partyName={partyNamer(g)} counted={counted} inLobby={inLobby} showLobbies={style === 'lobby'} risen={risen} tense={div.tense} chairLabel={chairLabel} idPrefix={room ? 'cc' : undefined}>
      <Header g={g} kicker={div.kind === 'council' ? `${g.country.titles.council} votes` : div.tense ? 'The house divides · motion of no confidence' : 'The house divides'} title={div.title} />
      {!finished && (
        <div className="ch-tools">
          <button type="button" className="sc-btn" onClick={finish} title="Skip to the result">
            Skip
          </button>
        </div>
      )}
      {tally}
      {moment}
    </ChamberView>
  );
}

// ------------------------------------------------------------------ Leaders' Questions / PMQs

const CHEERS = ['Hear, hear!', 'Hear, hear!', 'More!', 'Yes!'];
const JEERS = ['Shame!', 'Answer the question!', 'Rubbish!', 'Resign!', 'Order!'];

function QuestionsMode({ g, spec, narrow }: { g: GameState; spec: ChamberSpec; narrow: boolean }) {
  const conv = questionsConv(g)!;
  const members = chamberMembers(g);
  const placed = usePlaced(g, spec, members);
  const timing = useTiming();
  const line: ConversationLine | undefined = conv.lines[conv.lines.length - 1];
  const speaker = useMemo(() => {
    if (!line) return null;
    if (line.isPlayer) return members.find((m) => m.isPlayer) ?? null;
    return members.find((m) => m.name === line.speaker) ?? null;
  }, [line?.speaker, line?.isPlayer, members]);
  const chairSpeaks = !!line && !speaker && /chair|speaker|ceann/i.test(`${line.speaker} ${line.role}`);
  const seat = speaker ? placed.seats.get(speaker.id) : null;
  const focus = seat ? { x: seat.x, y: seat.y, k: 1.8 } : chairSpeaks ? { x: placed.chair.x, y: placed.chair.y - 40, k: 1.6 } : null;
  const typed = useReveal(line?.text.length ?? 0, Math.min(5000, (line?.text.length ?? 0) * 22), `${conv.lines.length}`);

  // benches react to how each exchange lands
  const prev = useRef(conv.meter);
  const [react, setReact] = useState<{ ids: Set<string>; bubbles: Bubble[]; kind: 'cheer' | 'jeer' } | null>(null);
  useEffect(() => {
    const d = conv.meter - prev.current;
    prev.current = conv.meter;
    if (Math.abs(d) < 1) return;
    const playerSide = (m: Member) => (g.phase === 'government' ? m.gov : m.partyId === g.playerPartyId);
    const good = d > 0;
    const side = members.filter((m) => !m.isPlayer && (good ? playerSide(m) : !playerSide(m)));
    const ids = new Set(side.filter((m) => jitter(m.id, String(conv.lines.length)) < Math.min(0.35, 0.08 + Math.abs(d) * 0.03)).map((m) => m.id));
    const voices = side.filter((m) => ids.has(m.id)).slice(0, 3);
    const words = good ? CHEERS : JEERS;
    setReact({ ids, kind: good ? 'cheer' : 'jeer', bubbles: voices.map((m, i) => ({ id: m.id, text: words[(conv.lines.length + i) % words.length], tone: good ? 'pos' : 'neg' })) });
    const t = setTimeout(() => setReact(null), timing(2600) || 1200);
    return () => clearTimeout(t);
  }, [conv.meter, conv.lines.length]);

  const caption = line && (
    <div className="ch-caption" aria-live="polite">
      <span className="ch-cap-who num">
        {line.isPlayer ? `${g.player.name} (you)` : line.speaker} · {line.role}
      </span>
      <p>{line.text.slice(0, typed)}</p>
    </div>
  );
  if (narrow)
    return (
      <div className="ch-narrow">
        <Header g={g} kicker={g.country.titles.legislature} title={conv.title} />
        {caption}
      </div>
    );
  return (
    <ChamberView spec={spec} placed={placed} members={members} partyName={partyNamer(g)} focus={react ? null : focus} speakingId={react ? null : speaker?.id} risen={react?.ids} bubbles={react?.bubbles}>
      <Header g={g} kicker={`${g.country.titles.legislature} · live`} title={conv.title} />
      {react && <div className={`ch-murmur is-${react.kind}`}>{react.kind === 'cheer' ? 'Cheers from the benches' : 'Uproar on the benches'}</div>}
      <div className="ch-meter num" title="How the exchange is landing">
        <span>House</span>
        <i style={{ left: `${50 + Math.max(-50, Math.min(50, conv.meter * 2.5))}%` }} />
      </div>
      {caption}
    </ChamberView>
  );
}

// ------------------------------------------------------------------ phones

function ChamberList({ g, members, title, stances, actionsFor }: { g: GameState; members: Member[]; title: string; stances?: Record<string, Stance>; actionsFor?: (m: Member) => CardAction[] | undefined }) {
  const names = partyNamer(g);
  const blocks = partyBlocks(g);
  const flagged = members.filter((m) => m.rebel && m.rebel !== 'loyal');
  return (
    <div className="ch-narrow">
      <Header g={g} title={title} />
      <div className="ch-strip" role="img" aria-label="Seats by party">
        {blocks.map((b) => (
          <i key={b.id} style={{ flex: b.seats, background: b.color }} title={`${b.name} ${b.seats}`} />
        ))}
      </div>
      <ul className="sc-list">
        {flagged.map((m) => (
          <li key={m.id}>
            <i style={{ background: m.rebel === 'against' ? '#ff6a50' : m.rebel === 'won' ? '#5cd6a0' : '#f5b700' }} />
            <button type="button" className="ch-li-btn" onClick={() => useSceneUi.getState().openCard(m, actionsFor?.(m))}>
              {m.name}
            </button>
            <span className="faint">{m.rebel}</span>
            {stances?.[m.id] && <span style={{ color: STANCE_COLOR[stances[m.id]] }}>{stances[m.id]}</span>}
          </li>
        ))}
        {!flagged.length &&
          blocks.map((b) => (
            <li key={b.id}>
              <i style={{ background: b.color }} />
              <span className="grow">{names(b.id)}</span>
              <b className="num">{b.seats}</b>
            </li>
          ))}
      </ul>
      {g.playerPartyId && playerSeated(g) && <p className="ch-li-note faint">You sit with {playerParty(g).name}.</p>}
    </div>
  );
}

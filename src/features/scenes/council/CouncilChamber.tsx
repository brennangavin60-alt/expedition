// The player's local council: a small horseshoe with the seats the last local election produced, the same voting
// lights as the national chamber when the council votes on a local issue, and the step up to national politics:
// the council chamber, out to the map, then into the national chamber where the player's new seat is waiting.
import { useEffect, useMemo, useRef } from 'react';
import { create } from 'zustand';
import type { ElectionResult, LocalIssue } from '../../../../shared/types';
import { makeNames } from '../../../engine/names';
import { makeRng } from '../../../engine/rng';
import { homeRegion, playerParty } from '../../../game/selectors';
import type { GameState } from '../../../game/state';
import { getGame } from '../../../game/store';
import { ChamberView } from '../chamber/ChamberView';
import { useDivision, type Division, type Stance } from '../chamber/division';
import { DivisionMode, partyNamer } from '../chamber/index';
import { chamberSpec, place, type ChamberSpec } from '../chamber/layouts';
import { SceneTitle, VoteTally, Verdict, isCalm } from '../kit';
import type { SceneProps } from '../registry';
import { chamberMembers, partyBlocks, playerSeated } from '../roster';
import { useSceneUi, type Member } from '../store';

const cap = (s: string) => s.replace(/^\w/, (c) => c.toUpperCase());

const CHAIRS: Record<string, string> = { ireland: 'Cathaoirleach', uk: 'Mayor', usa: 'Council President', france: 'Maire', germany: 'Bürgermeister', spain: 'Alcalde', italy: 'Sindaco', portugal: 'Presidente da Câmara', netherlands: 'Burgemeester', sweden: 'Ordförande', poland: 'Przewodniczący', argentina: 'Intendente', greece: 'Dimarchos', japan: 'Chair', canada: 'Mayor', australia: 'Mayor' };
const chairOf = (g: GameState) => (g.country.custom ? 'Chair' : CHAIRS[Object.keys(CHAIRS).find((k) => g.country.id === k || g.country.id.startsWith(`${k}-`)) ?? ''] ?? 'Chair');

export const lastLocal = (g: GameState): ElectionResult | undefined => [...g.elections].reverse().find((e) => e.kind === 'local' && e.totalSeats > 0);

const spec = (g: GameState): ChamberSpec => ({ ...chamberSpec({ ...g.country, custom: true }), span: 200, squash: 0.62, bench: '#4a3a2c', chair: chairOf(g), voteNote: 'Show of hands, counted by the clerk' });

const cache = new Map<string, Member[]>();

/** One member per council seat from the last local election; the player takes their party's front seat. */
export function councilMembers(g: GameState): Member[] {
  const r = lastLocal(g);
  if (!r) return [];
  const key = `${g.id}:${r.id}:${g.career.councilSeat}:${g.player.name}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const wards: Record<string, string[]> = {};
  for (const w of r.constituencies) for (const p of w.winners) (wards[p] ??= []).push(w.name);
  const parties = [...g.parties].filter((p) => (r.seats[p.id] ?? 0) > 0).sort((a, b) => a.econ - b.econ);
  const exclude = [g.player.name, ...g.characters.map((c) => c.name)];
  const out: Member[] = [];
  for (const p of parties) {
    const n = r.seats[p.id] ?? 0;
    const mine = p.id === g.playerPartyId && g.career.councilSeat;
    const names = makeNames(g.country.id, makeRng(g.seed, `cllr-${r.id}-${p.id}`), n, exclude);
    for (let i = 0; i < n; i++) {
      const you = mine && i === 0;
      const rng = makeRng(g.seed, `cllr-${r.id}-${p.id}-${i}`);
      out.push({
        id: you ? 'player' : `cllr-${p.id}-${i}`,
        name: you ? g.player.name : names[i] ?? `${p.short} councillor ${i + 1}`,
        partyId: p.id,
        color: p.color,
        isPlayer: you,
        loyalty: you ? 100 : Math.max(10, Math.min(98, Math.round(66 + rng.normal(14)))),
        gov: false,
        role: cap(g.country.titles.councillor),
        constituency: wards[p.id]?.[i],
      });
    }
  }
  if (cache.size > 10) cache.clear();
  cache.set(key, out);
  return out;
}

function useRoom(g: GameState) {
  const sp = useMemo(() => spec(g), [g.country]);
  const members = councilMembers(g);
  const placed = useMemo(() => place(sp, members, g.country, members.length), [sp, members]);
  return { spec: sp, members, placed };
}

// ------------------------------------------------------------------ a council vote on a local issue

/**
 * The council votes on the player's position. Your party votes with you; the other groups follow how the issue
 * landed locally, nearest in outlook first. A party with a majority on its own carries it regardless.
 */
export function councilVoteOnIssue(g: GameState, issue: LocalIssue, tone: 'good' | 'bad' | 'neutral') {
  if (!g.career.councilSeat) return;
  const members = councilMembers(g);
  if (!members.length) return;
  const pp = playerParty(g);
  const total = members.length;
  const rng = makeRng(g.seed, `cvote-${issue.id}`);
  const want = tone === 'good' ? true : tone === 'bad' ? false : rng.chance(0.5);
  const stances: Record<string, Stance> = {};
  let yes = 0;
  for (const m of members) if (m.partyId === pp.id) (stances[m.id] = 'yes'), yes++;
  const others = [...new Set(members.filter((m) => m.partyId !== pp.id).map((m) => m.partyId))].sort((a, b) => {
    const ea = g.parties.find((p) => p.id === a)?.econ ?? 0;
    const eb = g.parties.find((p) => p.id === b)?.econ ?? 0;
    return Math.abs(ea - pp.econ) - Math.abs(eb - pp.econ);
  });
  for (const id of others) {
    const bloc = members.filter((m) => m.partyId === id);
    const join = want ? yes <= total / 2 : yes + bloc.length <= total / 2 && rng.chance(0.4);
    for (const m of bloc) stances[m.id] = join ? 'yes' : rng.chance(0.12) ? 'abstain' : 'no';
    if (join) yes += bloc.length;
  }
  const y = Object.values(stances).filter((s) => s === 'yes').length;
  const n = Object.values(stances).filter((s) => s === 'no').length;
  const d: Division = {
    key: `council:${g.id}:${issue.id}`,
    kind: 'council',
    title: issue.title,
    stances,
    need: Math.floor(total / 2) + 1,
    passed: y > n,
    labels: ['For', 'Against', 'Abstain'],
    verdict: { yes: 'Carried', no: 'Lost', sub: y > n ? `The ${g.country.titles.council} backs your position.` : `The ${g.country.titles.council} votes your position down.` },
  };
  useDivision.getState().begin(d);
}

// ------------------------------------------------------------------ the step up to national politics

type StepPhase = 'council' | 'map' | 'chamber';
interface StepUp {
  phase: StepPhase | null;
  /** the change was seen on the election screen; play it once the player leaves it */
  pending: boolean;
  set: (p: Partial<Pick<StepUp, 'phase' | 'pending'>>) => void;
}
export const useStepUp = create<StepUp>()((set) => ({
  phase: null,
  pending: false,
  set: (p) => {
    set(p);
    useSceneUi.getState().bump();
  },
}));

/** Watches for a councillor winning a national seat and plays council chamber, map, national chamber. */
export function useStepUpWatch(g: GameState | null, screenId: string) {
  const prev = useRef<{ id: string; council: boolean; seated: boolean } | null>(null);
  const timers = useRef<number[]>([]);
  useEffect(() => {
    if (!g) return;
    const now = { id: g.id, council: !!g.career.councilSeat, seated: playerSeated(g) };
    const was = prev.current;
    prev.current = now;
    if (was && was.id === now.id && was.council && !was.seated && now.seated) useStepUp.getState().set({ pending: true });
  }, [g?.id, g && playerSeated(g), g?.career.councilSeat]);
  const pending = useStepUp((s) => s.pending);
  useEffect(() => {
    if (!pending || screenId === 'election') return;
    const st = useStepUp.getState();
    const calm = isCalm();
    st.set({ pending: false, phase: 'council' });
    const at = (ms: number, f: () => void) => timers.current.push(window.setTimeout(f, ms));
    at(calm ? 1600 : 3400, () => useStepUp.getState().set({ phase: 'map' }));
    at(calm ? 1700 : 5400, () => useStepUp.getState().set({ phase: 'chamber' }));
  }, [pending, screenId]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
}

// ------------------------------------------------------------------ the scenes

export function CouncilChamber({ g, narrow }: SceneProps) {
  const room = useRoom(g);
  const div = useDivision((s) => s.div);
  const phase = useStepUp((s) => s.phase);
  const t = g.country.titles;
  const r = lastLocal(g);
  const names = partyNamer(g);
  if (div?.kind === 'council') return <DivisionMode g={g} spec={room.spec} div={div} narrow={narrow} room={room} chairLabel={room.spec.chair} />;
  const leaving = phase === 'council';
  const mine = room.members.filter((m) => m.partyId === g.playerPartyId).length;
  const need = Math.floor(room.members.length / 2) + 1;
  const open = g.career.localIssues.filter((i) => !i.resolved).slice(-1)[0];
  const title = `${cap(t.council)}`;
  const sub = leaving
    ? `Your last day in this chamber. You have been elected to ${t.legislature}.`
    : `${homeRegion(g).name}. ${room.members.length} seats from the ${r?.label ?? 'last local elections'}; ${playerParty(g).short} holds ${mine}.${open ? ` On the agenda: ${open.title}.` : ''}`;
  if (narrow)
    return (
      <div className="ch-narrow">
        <SceneTitle kicker={homeRegion(g).name} title={title} sub={sub} />
        <ul className="sc-list">
          {partyBlocksOf(room.members).map((b) => (
            <li key={b.id}>
              <i style={{ background: b.color }} />
              <span className="grow">{names(b.id)}</span>
              <b className="num">{b.n}</b>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <ChamberView spec={room.spec} placed={room.placed} members={room.members} partyName={names} chairLabel={room.spec.chair} idPrefix="cc" focus={leaving ? focusOn(room, 'player') : null} speakingId={leaving ? 'player' : null}>
      <SceneTitle kicker={`${homeRegion(g).name} · ${g.year}`} title={title} sub={sub} />
      {leaving && <Verdict kicker={cap(t.councillor)} big={`To ${t.legislatureShort}`} sub={`${g.player.name} steps up from the ${t.council}.`} tone="pos" ms={3000} />}
      <div className="ch-board">
        <VoteTally yes={mine} no={room.members.length - mine} total={room.members.length} need={need} labels={[playerParty(g).short, 'Others']} />
        <span className="ch-note">{room.spec.voteNote}. Take a position on a local issue and the {t.council} votes on it.</span>
      </div>
    </ChamberView>
  );
}

function focusOn(room: ReturnType<typeof useRoom>, id: string) {
  const s = room.placed.seats.get(id);
  return s ? { x: s.x, y: s.y, k: 1.6 } : null;
}

function partyBlocksOf(members: Member[]) {
  const out: { id: string; color: string; n: number }[] = [];
  for (const m of members) {
    const b = out.find((x) => x.id === m.partyId);
    if (b) b.n++;
    else out.push({ id: m.partyId, color: m.color, n: 1 });
  }
  return out;
}

/** The national chamber the moment the player arrives: their new seat lit, the house around them. */
export function ArrivalChamber({ g, narrow }: SceneProps) {
  const sp = useMemo(() => chamberSpec(g.country), [g.country]);
  const members = chamberMembers(g);
  const placed = useMemo(() => place(sp, members, g.country, g.country.seats), [sp, members]);
  const t = g.country.titles;
  const seat = placed.seats.get('player');
  const finish = () => useStepUp.getState().set({ phase: null });
  const blocks = partyBlocks(g);
  useEffect(() => {
    const id = setTimeout(finish, 9000);
    return () => clearTimeout(id);
  }, []);
  const title = t.legislature;
  if (narrow)
    return (
      <div className="ch-narrow">
        <SceneTitle kicker="Your first day" title={title} sub={`You take your seat with ${playerParty(g).name}.`} />
        <div className="ch-strip">{blocks.map((b) => <i key={b.id} style={{ flex: b.seats, background: b.color }} />)}</div>
        <Verdict kicker={cap(t.member)} big="Elected" sub={`${g.player.name} takes a seat in ${t.legislature}.`} tone="pos" onDone={finish} ms={4200} />
      </div>
    );
  return (
    <ChamberView spec={sp} placed={placed} members={members} partyName={partyNamer(g)} focus={seat ? { x: seat.x, y: seat.y, k: 1.5 } : null} speakingId="player">
      <SceneTitle kicker="Your first day" title={title} sub={`${g.country.seats} seats. You sit with ${playerParty(g).name}, ${g.gov.seats[g.playerPartyId] ?? 0} strong. The career step is made.`} />
      <Verdict kicker={cap(t.member)} big="Elected" sub={`${g.player.name} takes a seat in ${t.legislature}.`} tone="pos" ms={4600} />
      <div className="ch-tools">
        <button type="button" className="sc-btn" onClick={finish}>
          Continue
        </button>
      </div>
    </ChamberView>
  );
}

export const isCouncillorView = (g: GameState) => g.phase === 'career' && !!g.career.councilSeat && !playerSeated(g) && !!lastLocal(g);
export const councilDivision = () => useDivision.getState().div?.kind === 'council';
export const stepUpPhase = () => useStepUp.getState().phase;
// keep the game import used for callers that resolve issues outside React
export const councilVoteNow = (issue: LocalIssue, tone: 'good' | 'bad' | 'neutral') => councilVoteOnIssue(getGame(), issue, tone);

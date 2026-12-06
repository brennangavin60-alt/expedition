// A vote the chamber plays out seat by seat. The game decides the result; this only works out who voted which
// way so the per-seat picture adds up to the real count, and remembers which divisions have been shown.
import { create } from 'zustand';
import { makeRng } from '../../../engine/rng';
import { core } from '../../../game/coreState';
import { majorityNeeded } from '../../../game/selectors';
import type { GameState } from '../../../game/state';
import { independentBloc, rebelRoster } from '../../parliament/engine';
import { chamberMembers } from '../roster';
import { useSceneUi, type Member } from '../store';

export type Stance = 'yes' | 'no' | 'abstain';

export interface Division {
  key: string;
  kind: 'bill' | 'confidence' | 'council';
  title: string;
  stances: Record<string, Stance>;
  need: number;
  passed: boolean;
  /** dimmer lights, slower count */
  tense?: boolean;
  labels: [string, string, string];
  verdict: { yes: string; no: string; sub?: string };
}

const KEY = 'mandate:divisions-seen';
const load = (): Record<string, true> => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '{}');
  } catch {
    return {};
  }
};

interface DivisionStore {
  div: Division | null;
  played: Record<string, true>;
  /** when a result was first noticed, so a modal waiting on the scene never waits forever */
  seenAt: Record<string, number>;
  /** in the review step: the cabinet meeting or the chamber, for the review it was chosen in */
  reviewView: { key: string; v: 'cabinet' | 'chamber' } | null;
  begin: (d: Division) => void;
  done: (key: string) => void;
  setReviewView: (key: string, v: 'cabinet' | 'chamber') => void;
}

export const useDivision = create<DivisionStore>()((set, get) => ({
  div: null,
  played: load(),
  seenAt: {},
  reviewView: null,
  begin: (d) => {
    if (get().played[d.key]) return;
    set({ div: d, seenAt: { ...get().seenAt, [d.key]: Date.now() } });
    useSceneUi.getState().bump();
  },
  done: (key) => {
    const played = { ...get().played, [key]: true as const };
    try {
      sessionStorage.setItem(KEY, JSON.stringify(played));
    } catch {
      /* private mode */
    }
    set({ played, div: get().div?.key === key ? null : get().div });
    useSceneUi.getState().bump();
  },
  setReviewView: (key, v) => {
    set({ reviewView: { key, v } });
    useSceneUi.getState().bump();
  },
}));

const reviewKey = (g: GameState) => `${g.id}:${g.year}`;

/** Which room the review step shows: the cabinet meets first when there is one, then the chamber counts. */
export function reviewViewOf(g: GameState, rv = useDivision.getState().reviewView): 'cabinet' | 'chamber' {
  if (!g.cabinet.length) return 'chamber';
  return rv && rv.key === reviewKey(g) ? rv.v : 'cabinet';
}
export const showReview = (g: GameState, v: 'cabinet' | 'chamber') => useDivision.getState().setReviewView(reviewKey(g), v);

export const confidenceKey = (g: GameState) => `conf:${g.id}:${g.t}`;

/** True while the chamber is still counting the confidence vote: its result modal waits for the moment to land. */
export function useHoldConfidence(g: GameState | null | undefined): boolean {
  const played = useDivision((s) => s.played);
  const seenAt = useDivision((s) => s.seenAt);
  if (!g || !core(g).confidence) return false;
  const key = confidenceKey(g);
  if (played[key]) return false;
  const t = seenAt[key];
  return t === undefined || Date.now() - t < 30000;
}

// ------------------------------------------------------------------ who votes which way

/** Spread counts over a list of members in order. */
function deal(list: Member[], counts: [Stance, number][], into: Record<string, Stance>) {
  let i = 0;
  for (const [st, n] of counts) for (let k = 0; k < n && i < list.length; k++) into[list[i++].id] = st;
  for (; i < list.length; i++) into[list[i].id] = 'abstain';
}

/**
 * The projected or final vote on the package under review, one stance per seat. Matches the whips' count: parties
 * vote as blocs, named rebels and the MPs they carry follow their own stance, and the independents split.
 */
export function packageStances(g: GameState, members = chamberMembers(g)): { stances: Record<string, Stance>; rebels: Map<string, Member['rebel']> } {
  const pf = g.gov.preflight;
  const stances: Record<string, Stance> = {};
  const rebels = new Map<string, Member['rebel']>();
  if (!pf) return { stances, rebels };
  const v = pf.vote;
  const forced = !!pf.forced;
  const indIds = independentBloc(g);
  const pool: Member[] = [];
  const roster = rebelRoster(g);
  const own = members.filter((m) => m.partyId === g.playerPartyId);
  const taken = new Set<string>();
  let removedNo = 0;
  for (const r of roster) {
    rebels.set(r.char.id, r.status);
    const lead = own.find((m) => m.charId === r.char.id);
    if (!lead) continue;
    // the rebel plus followers from their faction, then anyone, up to the votes they carry
    const followers = own.filter((m) => !taken.has(m.id) && m.id !== lead.id && !m.charId && !m.isPlayer);
    const same = followers.filter((m) => m.factionId && m.factionId === r.char.factionId);
    const group = [lead, ...[...same, ...followers.filter((m) => !same.includes(m))].slice(0, r.weight - 1)];
    const st: Stance = r.status === 'removed' ? 'no' : forced ? 'yes' : r.stance;
    for (const m of group) {
      taken.add(m.id);
      stances[m.id] = st;
    }
    if (r.status === 'removed') removedNo += group.length;
  }
  for (const m of members) {
    if (taken.has(m.id)) continue;
    if (m.partyId === g.playerPartyId) stances[m.id] = 'yes';
    else if (indIds.has(m.partyId) || m.partyId === 'others' || m.partyId === 'independents' || !(m.partyId in v.byParty)) pool.push(m);
    else stances[m.id] = v.byParty[m.partyId];
  }
  const ind = v.blocs?.ind;
  if (ind) deal(pool, [['yes', ind.yes], ['no', Math.max(0, ind.no - removedNo)], ['abstain', ind.abstain]], stances);
  else deal(pool, [['no', pool.length]], stances);
  return { stances, rebels };
}

export function billDivision(g: GameState): Division | null {
  const pf = g.gov.preflight;
  if (!pf) return null;
  const { stances } = packageStances(g);
  const t = g.country.titles;
  return {
    key: `bill:${g.id}:${g.year}`,
    kind: 'bill',
    title: `${g.year} budget and programme`,
    stances,
    need: majorityNeeded(g),
    passed: pf.vote.yes > pf.vote.no,
    labels: g.country.id.startsWith('uk') || g.country.id.startsWith('australia') ? ['Ayes', 'Noes', 'Abstain'] : ['Yes', 'No', 'Abstain'],
    verdict: { yes: 'Passed', no: 'Defeated', sub: pf.vote.yes > pf.vote.no ? `The programme clears ${t.legislatureShort}.` : `${t.legislatureShort.replace(/^\w/, (c) => c.toUpperCase())} has voted down the government's own programme.` },
  };
}

/** Put the package to the house: the chamber plays the division while the year is worked out. */
export function divideOnPackage(g: GameState) {
  const d = billDivision(g);
  if (d) useDivision.getState().begin(d);
}

/** Seat-level picture of a confidence vote from its result: government blocs first, then the rest against. */
export function confidenceDivision(g: GameState): Division | null {
  const r = core(g).confidence;
  if (!r) return null;
  const members = chamberMembers(g);
  const stances: Record<string, Stance> = {};
  const byParty = new Map<string, Member[]>();
  for (const m of members) byParty.set(m.partyId, [...(byParty.get(m.partyId) ?? []), m]);
  let yesLeft = r.yes;
  let noLeft = r.no;
  // the government's own bloc numbers come straight from the result
  for (const b of r.blocs) {
    const party = g.parties.find((p) => p.name === b.label);
    const list = party ? byParty.get(party.id) ?? [] : b.label === 'Independents' ? byParty.get('independents') ?? [] : [];
    const yes = Math.min(b.yes, yesLeft, list.length);
    const away = list.slice(yes);
    deal(list, [['yes', yes]], stances);
    yesLeft -= yes;
    // rebels in the government's ranks: some against, some away
    const rng = makeRng(g.seed, `conf-rebels-${g.t}`);
    for (const m of away) {
      if (noLeft > 0 && rng.chance(0.5)) {
        stances[m.id] = 'no';
        noLeft--;
      }
    }
  }
  const rest = members.filter((m) => !(m.id in stances));
  deal(rest, [['yes', Math.max(0, yesLeft)], ['no', Math.max(0, noLeft)]], stances);
  return {
    key: confidenceKey(g),
    kind: 'confidence',
    title: 'Motion of no confidence',
    stances,
    need: majorityNeeded(g),
    passed: r.survived,
    tense: true,
    labels: ['For the government', 'Against', 'Absent'],
    verdict: { yes: 'Survived', no: 'Fallen', sub: r.detail },
  };
}

/** The order members are counted in: shuffled for electronic and lobby votes, yes then no for standing votes. */
export function countOrder(div: Division, style: 'electronic' | 'lobby' | 'rise', seed: number): string[] {
  const ids = Object.keys(div.stances);
  const rng = makeRng(seed, `count-${div.key}`);
  const shuffled = ids.map((id) => ({ id, k: rng.next() })).sort((a, b) => a.k - b.k).map((x) => x.id);
  if (style !== 'rise') return shuffled;
  const rank: Record<Stance, number> = { yes: 0, no: 1, abstain: 2 };
  return shuffled.sort((a, b) => rank[div.stances[a]] - rank[div.stances[b]]);
}

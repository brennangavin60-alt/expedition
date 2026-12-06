import type { Country, Party } from '../../shared/types';
import { clamp, makeRng, round, type Rng } from './rng';
import { makeNames } from './names';

/** Countries that elect multi-member districts by single transferable vote. */
export const isStv = (country: Country) => country.electoral === 'pr' && country.id.startsWith('ireland');

export interface StvCandidate {
  id: string;
  name: string;
  partyId: string;
  /** relative pull on the party's first preferences */
  strength: number;
  isPlayer?: boolean;
  /** stands for the player's own party */
  ownParty?: boolean;
  incumbent?: boolean;
}

export interface StvFlow {
  from: string;
  to: string;
  votes: number;
}

export interface StvStage {
  n: number;
  kind: 'first' | 'surplus' | 'elimination' | 'final';
  /** whose votes moved in this count */
  from: string[];
  /** every candidate's votes after the count; the elected sit at their quota or more */
  votes: Record<string, number>;
  flows: StvFlow[];
  /** votes that ran out of preferences in this count */
  lost: number;
  elected: string[];
  eliminated: string[];
  note: string;
}

export interface StvCount {
  seats: number;
  valid: number;
  quota: number;
  candidates: StvCandidate[];
  stages: StvStage[];
  /** in the order they were elected */
  elected: string[];
}

export const droop = (valid: number, seats: number) => Math.floor(valid / (seats + 1)) + 1;

/** How willingly votes pass from one candidate to another: own party first, then ideological neighbours. */
function affinity(from: StvCandidate, to: StvCandidate, parties: Record<string, Party>): number {
  const base = (to.strength || 1) ** 0.5;
  if (from.partyId === to.partyId && to.partyId !== 'independents') return 7 * base;
  const a = parties[from.partyId];
  const b = parties[to.partyId];
  if (!a || !b) return 0.5 * base;
  const d = Math.hypot(a.econ - b.econ, a.social - b.social);
  const indep = to.partyId === 'independents' ? 0.9 : 1;
  return Math.exp(-d / 32) * base * indep;
}

/** Share of a candidate's votes that carry no further preference. Fringe voters transfer less. */
function leakage(from: StvCandidate, kind: 'surplus' | 'elimination', parties: Record<string, Party>): number {
  const p = parties[from.partyId];
  const fringe = p ? clamp((Math.abs(p.econ) + Math.abs(p.social)) / 160, 0, 1) : 0.3;
  const base = kind === 'surplus' ? 0.06 : 0.14;
  return clamp(base + fringe * 0.12 + (from.partyId === 'independents' ? 0.08 : 0), 0.04, 0.4);
}

/**
 * Counts one constituency. First preferences are given; the rest follows the Irish rules in simplified form:
 * Droop quota, surpluses before eliminations, bulk elimination of the tail, and the last candidates elected without a quota.
 */
export function runStvCount(inp: { seats: number; candidates: StvCandidate[]; first: Record<string, number>; parties: Party[] }): StvCount {
  const parties = Object.fromEntries(inp.parties.map((p) => [p.id, p]));
  const cands = inp.candidates;
  const byId = Object.fromEntries(cands.map((c) => [c.id, c]));
  const valid = Math.round(Object.values(inp.first).reduce((s, v) => s + v, 0));
  const quota = droop(valid, inp.seats);
  const votes: Record<string, number> = { ...inp.first };
  const live = new Set(cands.map((c) => c.id));
  const elected: string[] = [];
  const pendingSurplus: string[] = [];
  const stages: StvStage[] = [];
  const snapshot = () => Object.fromEntries(Object.entries(votes).map(([k, v]) => [k, Math.round(v)]));
  const nameOf = (id: string) => byId[id]?.name ?? id;

  const sweep = (): string[] => {
    const got = [...live].filter((id) => votes[id] >= quota).sort((a, b) => votes[b] - votes[a]);
    for (const id of got) {
      live.delete(id);
      elected.push(id);
      if (votes[id] > quota + 0.5) pendingSurplus.push(id);
    }
    return got;
  };

  const transfer = (fromIds: string[], amounts: number[], kind: 'surplus' | 'elimination') => {
    const flows: StvFlow[] = [];
    let lost = 0;
    fromIds.forEach((fid, i) => {
      const amount = amounts[i];
      const to = [...live];
      const w = to.map((id) => affinity(byId[fid], byId[id], parties));
      const z = w.reduce((s, x) => s + x, 0);
      const leak = z > 0 ? leakage(byId[fid], kind, parties) : 1;
      lost += amount * leak;
      if (z > 0) to.forEach((id, k) => {
        const v = (amount * (1 - leak) * w[k]) / z;
        votes[id] += v;
        flows.push({ from: fid, to: id, votes: v });
      });
    });
    return { flows, lost };
  };

  const first = sweep();
  stages.push({
    n: 1,
    kind: 'first',
    from: [],
    votes: snapshot(),
    flows: [],
    lost: 0,
    elected: first,
    eliminated: [],
    note: first.length ? `First preferences. ${first.map(nameOf).join(' and ')} reach${first.length === 1 ? 'es' : ''} the quota of ${quota.toLocaleString('en-IE')}.` : `First preferences. Nobody reaches the quota of ${quota.toLocaleString('en-IE')}.`,
  });

  let guard = 0;
  while (elected.length < inp.seats && live.size && guard++ < 60) {
    const need = inp.seats - elected.length;
    if (pendingSurplus.length) {
      const id = pendingSurplus.shift()!;
      const surplus = votes[id] - quota;
      // a few dozen votes cannot change anything, so no count is held for them
      if (surplus < quota * 0.01) continue;
      votes[id] = quota;
      const { flows, lost } = transfer([id], [surplus], 'surplus');
      const got = sweep();
      stages.push({ n: stages.length + 1, kind: 'surplus', from: [id], votes: snapshot(), flows, lost, elected: got, eliminated: [], note: `${nameOf(id)}'s surplus of ${Math.round(surplus).toLocaleString('en-IE')} is distributed.${got.length ? ` ${got.map(nameOf).join(' and ')} elected.` : ''}` });
      continue;
    }
    if (live.size <= need) {
      const rest = [...live].sort((a, b) => votes[b] - votes[a]);
      for (const id of rest) elected.push(id);
      live.clear();
      stages.push({ n: stages.length + 1, kind: 'final', from: [], votes: snapshot(), flows: [], lost: 0, elected: rest, eliminated: [], note: `${rest.map(nameOf).join(' and ')} filled the last ${rest.length === 1 ? 'seat' : 'seats'} without reaching the quota.` });
      break;
    }
    const order = [...live].sort((a, b) => votes[a] - votes[b]);
    // eliminate the tail together when it cannot catch the next candidate and the field stays big enough
    let k = 1;
    let sum = votes[order[0]];
    while (k < order.length - need - 1 && sum + votes[order[k]] < votes[order[k + 1] ?? order[k]]) {
      sum += votes[order[k]];
      k++;
    }
    const out = order.slice(0, k);
    const amounts = out.map((id) => votes[id]);
    for (const id of out) {
      live.delete(id);
      votes[id] = 0;
    }
    const { flows, lost } = transfer(out, amounts, 'elimination');
    const got = sweep();
    stages.push({
      n: stages.length + 1,
      kind: 'elimination',
      from: out,
      votes: { ...snapshot(), ...Object.fromEntries(out.map((id) => [id, 0])) },
      flows,
      lost,
      elected: got,
      eliminated: out,
      note: `${out.map(nameOf).join(' and ')} eliminated, ${Math.round(amounts.reduce((s, v) => s + v, 0)).toLocaleString('en-IE')} votes transfer.${got.length ? ` ${got.map(nameOf).join(' and ')} elected.` : ''}`,
    });
  }
  return { seats: inp.seats, valid, quota, candidates: cands, stages, elected };
}

/** Who stands for one party in a district, and how first preferences split between them. */
export function candidateField(opts: {
  country: Country;
  parties: Party[];
  shares: Record<string, number>;
  seats: number;
  constituencyId: string;
  seed: number;
  /** override for the player's own party: candidates already chosen */
  own?: { partyId: string; list: StvCandidate[] };
  player?: { name: string; boost: number };
}): StvCandidate[] {
  const rng = makeRng(opts.seed, `stv-field-${opts.constituencyId}`);
  const out: StvCandidate[] = [];
  const total = Object.values(opts.shares).reduce((s, v) => s + v, 0) || 100;
  const names = makeNames(opts.country.id, rng, 40);
  let ni = 0;
  for (const p of opts.parties) {
    const share = ((opts.shares[p.id] ?? 0) / total) * 100;
    if (opts.own && p.id === opts.own.partyId) {
      out.push(...opts.own.list);
      continue;
    }
    if (share < 0.8) continue;
    const exp = (share / 100) * opts.seats;
    let n: number;
    if (p.id === 'independents') n = clamp(Math.round(exp * 2.2 + 0.8), 1, 5);
    else if (share < 3) n = rng.chance(0.4 + share / 6) ? 1 : 0;
    else n = clamp(Math.round(exp + 0.55), 1, Math.min(opts.seats, 4));
    for (let i = 0; i < n; i++) {
      const strength = Math.exp(rng.normal(0.4)) * (i === 0 ? 1.25 : 1);
      out.push({ id: `${opts.constituencyId}:${p.id}:${i}`, name: names[ni++ % names.length], partyId: p.id, strength: round(strength, 2), incumbent: i === 0 && rng.chance(0.6) });
    }
  }
  return out;
}

/** Splits each party's vote between its candidates by strength and returns first preference votes. */
export function firstPreferences(cands: StvCandidate[], shares: Record<string, number>, valid: number): Record<string, number> {
  const total = Object.values(shares).reduce((s, v) => s + v, 0) || 100;
  const out: Record<string, number> = {};
  const byParty: Record<string, StvCandidate[]> = {};
  for (const c of cands) (byParty[c.partyId] ??= []).push(c);
  for (const [pid, list] of Object.entries(byParty)) {
    const votes = ((shares[pid] ?? 0) / total) * valid;
    const w = list.map((c) => c.strength * (c.incumbent ? 1.15 : 1));
    const z = w.reduce((s, x) => s + x, 0) || 1;
    list.forEach((c, i) => (out[c.id] = (votes * w[i]) / z));
  }
  return out;
}

export function stvRng(seed: number, id: string): Rng {
  return makeRng(seed, `stv-valid-${id}`);
}

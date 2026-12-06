import type { Country, ElectionResult, ElectionSeatResult, Party, Region } from '../../shared/types';
import { hashString, makeRng, round, clamp } from './rng';
import { makeNames } from './names';
import { normaliseShares, rawShares, regionGroupMix, type PollContext } from './politics';
import { candidateField, firstPreferences, isStv, runStvCount, type StvCandidate, type StvCount } from './stv';

const SUFFIX = ['Central', 'North', 'South', 'East', 'West', 'North-East', 'South-West', 'North-West', 'South-East', 'Inner', 'Outer', 'Upper', 'Lower', 'Mid'];

export interface Constituency {
  id: string;
  name: string;
  regionId: string;
  seats: number;
}

/** Deterministic constituency map: single-member seats for FPTP, 3–5 seat districts for PR. */
export function buildConstituencies(country: Country): Constituency[] {
  const out: Constituency[] = [];
  const total = country.seats;
  const perRegion = allocate(country.regions, total);
  for (const r of country.regions) {
    let seats = perRegion[r.id];
    if (country.electoral === 'fptp') {
      for (let i = 0; i < seats; i++) out.push({ id: `${r.id}-${i}`, name: seatName(r, i, seats), regionId: r.id, seats: 1 });
    } else {
      let i = 0;
      const districts = Math.max(1, Math.round(seats / 4));
      while (seats > 0) {
        const left = districts - i;
        const size = left <= 1 ? seats : clamp(Math.round(seats / left), 3, 5);
        out.push({ id: `${r.id}-${i}`, name: seatName(r, i, districts), regionId: r.id, seats: Math.min(size, seats) });
        seats -= Math.min(size, seats);
        i++;
      }
    }
  }
  return out;
}

function seatName(r: Region, i: number, n: number): string {
  if (n === 1) return r.name;
  // avoid "Galway & West West" or "Munster South North" when the region name already ends in a direction
  const directional = /(North|South|East|West)$/.test(r.name);
  const sfx = directional ? ['Central', 'Inner', 'Outer', 'Upper', 'Lower', 'Mid', 'Coast', 'Rural'] : SUFFIX;
  if (i < sfx.length) return `${r.name} ${sfx[i]}`;
  return `${r.name} ${sfx[i % sfx.length]} ${Math.floor(i / sfx.length) + 1}`;
}

function allocate(regions: Region[], total: number): Record<string, number> {
  const popTotal = regions.reduce((s, r) => s + r.pop, 0) || 1;
  const raw = regions.map((r) => ({ id: r.id, exact: (r.pop / popTotal) * total }));
  const out: Record<string, number> = {};
  let used = 0;
  for (const r of raw) {
    out[r.id] = Math.max(1, Math.floor(r.exact));
    used += out[r.id];
  }
  const order = [...raw].sort((a, b) => (b.exact % 1) - (a.exact % 1));
  let i = 0;
  while (used < total) {
    out[order[i % order.length].id]++;
    used++;
    i++;
  }
  while (used > total) {
    const biggest = Object.entries(out).sort((a, b) => b[1] - a[1])[0][0];
    out[biggest]--;
    used--;
  }
  return out;
}

/** Countries whose single-member seats are decided by a second round or preferences. */
const RUNOFF = ['france', 'australia'];

/** Eliminate the weakest party and pass its votes to the remaining parties closest in ideology, until someone has a majority. */
export function runoffWinner(shares: Record<string, number>, parties: Party[]): string {
  const live: Record<string, number> = { ...shares };
  const pos = Object.fromEntries(parties.map((p) => [p.id, p]));
  while (Object.keys(live).length > 2) {
    const sorted = Object.entries(live).sort((a, b) => b[1] - a[1]);
    if (sorted[0][1] > 50) return sorted[0][0];
    const [outId, outVotes] = sorted[sorted.length - 1];
    delete live[outId];
    const from = pos[outId];
    const weights = Object.keys(live).map((id) => {
      const to = pos[id];
      const d = from && to ? Math.hypot(from.econ - to.econ, from.social - to.social) : 60;
      return { id, w: Math.exp(-d / 35) };
    });
    const z = weights.reduce((s, x) => s + x.w, 0) || 1;
    // some voters abstain rather than transfer
    for (const x of weights) live[x.id] += (outVotes * 0.8 * x.w) / z;
  }
  return Object.entries(live).sort((a, b) => b[1] - a[1])[0][0];
}

export function dhondt(shares: Record<string, number>, seats: number): string[] {
  const quot = Object.entries(shares).map(([id, v]) => ({ id, v, won: 0 }));
  const winners: string[] = [];
  for (let s = 0; s < seats; s++) {
    quot.sort((a, b) => b.v / (b.won + 1) - a.v / (a.won + 1));
    quot[0].won++;
    winners.push(quot[0].id);
  }
  return winners;
}

/** The player's own-party slate, chosen on the campaign screens. Absent for AI-run parties. */
export interface SlateInput {
  /** candidates the party runs per constituency id; 0 means it does not stand there */
  run: Record<string, number>;
  /** named candidates by constituency id (the rest are paper candidates) */
  named: Record<string, { id: string; name: string; strength: number }[]>;
  /** a party on few ballots concentrates its vote where it stands; multiplies its share there */
  concentration?: number;
}

export interface GeneralElectionInput {
  country: Country;
  parties: Party[];
  ctx: PollContext;
  national: Record<string, number>;
  seed: number;
  label: string;
  t: number;
  playerPartyId: string;
  playerRegionId: string;
  /** personal vote boost for the player's party in their own seat, in points */
  playerBoost: number;
  /** whether the player is standing at all */
  playerStanding: boolean;
  /** campaign effort: extra points of vote share for the player's party, by region id */
  regionBoost?: Record<string, number>;
  /** the player's candidates and how many run where */
  slate?: SlateInput;
  /** the player's name, used for their own candidacy in the STV count */
  playerName?: string;
}

export interface ElectionResultX extends ElectionResult {
  /** full PR-STV counts by constituency id, for countries that use STV */
  stv?: Record<string, StvCount>;
}

function regionBaseShares(inp: GeneralElectionInput) {
  const regionBase: Record<string, Record<string, number>> = {};
  const nationalModel = rawShares(inp.ctx);
  for (const r of inp.country.regions) {
    const reg = rawShares(inp.ctx, regionGroupMix(r), r.lean);
    // scale region model so the national picture matches the polls
    const adj: Record<string, number> = {};
    for (const p of inp.parties) adj[p.id] = reg[p.id] * ((inp.national[p.id] ?? 0.1) / Math.max(0.1, nationalModel[p.id]));
    const scaled = normaliseShares(adj);
    // the group model exaggerates regional differences, so blend back towards the national picture
    const blended: Record<string, number> = {};
    for (const p of inp.parties) blended[p.id] = 0.55 * (inp.national[p.id] ?? 0) + 0.45 * (scaled[p.id] ?? 0);
    regionBase[r.id] = normaliseShares(blended);
  }
  return regionBase;
}

/** The player's constituency: the first one in their home region. */
export function playerConstituency(cons: Constituency[], regionId: string) {
  return cons.find((c) => c.regionId === regionId) ?? cons[0];
}

/** Applies the player's slate to a constituency's vote shares: not standing, weaker or stronger candidates, split vote. */
function applySlate(country: Country, shares: Record<string, number>, c: Constituency, pid: string, slate: SlateInput) {
  const n = slate.run[c.id] ?? 1;
  if (n <= 0) {
    shares[pid] = 0.2;
    return;
  }
  const named = slate.named[c.id] ?? [];
  const avg = named.length ? named.reduce((s, x) => s + x.strength, 0) / named.length : 1;
  const quality = 1 + clamp((avg - 1) * 0.12, -0.1, 0.15);
  // in STV the count itself shows the split; in other systems a second candidate takes votes from the first
  const dilution = isStv(country) ? 1 : Math.max(0.6, 1 - (n - 1) * (c.seats === 1 ? 0.14 : 0.03));
  shares[pid] = (shares[pid] ?? 0) * quality * dilution * (slate.concentration ?? 1);
}

/**
 * Deterministic local polling for every constituency: regional base plus the seat's fixed character, no night-of noise.
 * Uses the same inputs as the election, so the polls and the count agree on average.
 */
export function localPolling(inp: GeneralElectionInput): Record<string, Record<string, number>> {
  const cons = buildConstituencies(inp.country);
  const regionBase = regionBaseShares(inp);
  const playerSeat = playerConstituency(cons, inp.playerRegionId);
  const out: Record<string, Record<string, number>> = {};
  for (const c of cons) {
    const local = makeRng(hashString(c.id), 'seat-character');
    const shares: Record<string, number> = {};
    for (const p of inp.parties) {
      const base = regionBase[c.regionId][p.id] ?? 0;
      const character = local.normal(c.seats === 1 ? base * 0.34 + 1.5 : base * 0.2 + 0.8);
      shares[p.id] = Math.max(0.2, base + character);
    }
    shares[inp.playerPartyId] = (shares[inp.playerPartyId] ?? 0) + (inp.regionBoost?.[c.regionId] ?? 0);
    if (inp.playerStanding && c.id === playerSeat.id) shares[inp.playerPartyId] += inp.playerBoost;
    if (inp.slate) applySlate(inp.country, shares, c, inp.playerPartyId, inp.slate);
    out[c.id] = normaliseShares(shares);
  }
  return out;
}

/** Simulates every constituency. National swing comes from the poll model; each seat has fixed local character plus night-of noise. */
export function runGeneralElection(inp: GeneralElectionInput): ElectionResultX {
  const rng = makeRng(inp.seed, `ge-${inp.label}`);
  const cons = buildConstituencies(inp.country);
  const regionBase = regionBaseShares(inp);
  // one national polling error for the night
  const pollError: Record<string, number> = {};
  for (const p of inp.parties) pollError[p.id] = rng.normal(1.2);

  const stv = isStv(inp.country);
  const counts: Record<string, StvCount> = {};
  const playerSeat = playerConstituency(cons, inp.playerRegionId);
  const results: ElectionSeatResult[] = cons.map((c) => {
    const local = makeRng(hashString(c.id), 'seat-character');
    const shares: Record<string, number> = {};
    for (const p of inp.parties) {
      const base = regionBase[c.regionId][p.id] ?? 0;
      // single-member seats vary far more than multi-member districts (incumbency, local candidates, tactical voting)
      const character = local.normal(c.seats === 1 ? base * 0.34 + 1.5 : base * 0.2 + 0.8);
      shares[p.id] = Math.max(0.2, base + character + pollError[p.id] + rng.normal(base * 0.06));
    }
    shares[inp.playerPartyId] = (shares[inp.playerPartyId] ?? 0) + (inp.regionBoost?.[c.regionId] ?? 0);
    const isPlayer = inp.playerStanding && c.id === playerSeat.id;
    if (isPlayer) shares[inp.playerPartyId] = (shares[inp.playerPartyId] ?? 0) + inp.playerBoost;
    if (inp.slate) applySlate(inp.country, shares, c, inp.playerPartyId, inp.slate);
    const norm = normaliseShares(shares);
    let winners: string[];
    if (stv) {
      const own = inp.slate
        ? {
            partyId: inp.playerPartyId,
            list: ownCandidates(c, inp, isPlayer),
          }
        : undefined;
      const field = candidateField({ country: inp.country, parties: inp.parties, shares: norm, seats: c.seats, constituencyId: c.id, seed: inp.seed, own });
      if (isPlayer && !own) {
        const mine = field.find((f) => f.partyId === inp.playerPartyId);
        if (mine) {
          mine.isPlayer = true;
          mine.ownParty = true;
          if (inp.playerName) mine.name = inp.playerName;
          mine.strength = round(mine.strength * (1 + Math.max(0, inp.playerBoost) / 8), 2);
        }
      }
      for (const f of field) if (f.partyId === inp.playerPartyId) f.ownParty = true;
      const valid = makeRng(inp.seed, `stv-valid-${c.id}`).int(13000, 19000) * c.seats;
      const first = firstPreferences(field, norm, valid);
      const count = runStvCount({ seats: c.seats, candidates: field, first, parties: inp.parties });
      counts[c.id] = count;
      const byId = Object.fromEntries(field.map((f) => [f.id, f]));
      winners = count.elected.map((id) => byId[id].partyId);
      // report first-preference shares so the declared vote matches what was counted
      const total = Object.values(first).reduce((s, v) => s + v, 0) || 1;
      const fp: Record<string, number> = {};
      for (const f of field) fp[f.partyId] = (fp[f.partyId] ?? 0) + (first[f.id] / total) * 100;
      for (const p of inp.parties) fp[p.id] ??= 0;
      return { id: c.id, name: c.name, regionId: c.regionId, seats: c.seats, winners, shares: fp, isPlayer };
    } else if (c.seats === 1) {
      winners = [RUNOFF.some((id) => inp.country.id.startsWith(id)) ? runoffWinner(norm, inp.parties) : Object.entries(norm).sort((a, b) => b[1] - a[1])[0][0]];
    } else {
      winners = dhondt(norm, c.seats);
    }
    return { id: c.id, name: c.name, regionId: c.regionId, seats: c.seats, winners, shares: norm, isPlayer };
  });

  const seats: Record<string, number> = {};
  const voteSum: Record<string, number> = {};
  let weight = 0;
  for (const p of inp.parties) {
    seats[p.id] = 0;
    voteSum[p.id] = 0;
  }
  for (const r of results) {
    for (const w of r.winners) seats[w] = (seats[w] ?? 0) + 1;
    for (const [k, v] of Object.entries(r.shares)) voteSum[k] += v * r.seats;
    weight += r.seats;
  }
  const shares: Record<string, number> = {};
  for (const k of Object.keys(voteSum)) shares[k] = round(voteSum[k] / weight, 1);
  const mine = results.find((r) => r.isPlayer);
  return {
    id: `ge-${inp.t}`,
    kind: 'general',
    label: inp.label,
    t: inp.t,
    shares,
    seats,
    totalSeats: inp.country.seats,
    // reveal order: shuffled so the night feels live, player's seat lands mid-way
    constituencies: rng.shuffle(results),
    playerWonSeat: mine ? mine.winners.includes(inp.playerPartyId) : undefined,
    outcome: '',
    ...(stv ? { stv: counts } : {}),
  };
}

/** The player's party list in one STV district: the named candidates, then paper candidates up to the number chosen. */
function ownCandidates(c: Constituency, inp: GeneralElectionInput, isPlayer: boolean): StvCandidate[] {
  const slate = inp.slate!;
  const n = slate.run[c.id] ?? 1;
  if (n <= 0) return [];
  const rng = makeRng(inp.seed, `stv-own-${c.id}`);
  const list: StvCandidate[] = [];
  if (isPlayer) list.push({ id: `${c.id}:me`, name: inp.playerName ?? 'You', partyId: inp.playerPartyId, strength: round(1.3 * (1 + Math.max(0, inp.playerBoost) / 8), 2), isPlayer: true, ownParty: true });
  for (const x of slate.named[c.id] ?? []) if (list.length < n) list.push({ id: x.id, name: x.name, partyId: inp.playerPartyId, strength: x.strength, ownParty: true });
  const names = makeNames(inp.country.id, rng, 6);
  while (list.length < n) {
    const i = list.length;
    list.push({ id: `${c.id}:${inp.playerPartyId}:p${i}`, name: names[i % names.length], partyId: inp.playerPartyId, strength: round(0.7 + rng.next() * 0.3, 2), ownParty: true });
  }
  return list;
}

/** Possible governments: the largest party first, then any combination of up to two partners reaching a majority. */
export function coalitionOptions(parties: Party[], seats: Record<string, number>, total: number, lead: string) {
  const need = Math.floor(total / 2) + 1;
  const others = parties.filter((p) => p.id !== lead && (seats[p.id] ?? 0) > 0);
  const leadParty = parties.find((p) => p.id === lead)!;
  // mainstream parties keep a cordon sanitaire around the far ends of the spectrum
  const fringe = (p: Party) => Math.abs(p.social) >= 55 || Math.abs(p.econ) >= 70;
  const dist = (a: Party, b: Party) => Math.hypot(a.econ - b.econ, a.social - b.social) + (fringe(b) && !fringe(a) ? 90 : 0) + (b.id === 'independents' ? -10 : 0);
  const opts: { partners: string[]; seats: number; distance: number }[] = [];
  const base = seats[lead] ?? 0;
  if (base >= need) opts.push({ partners: [], seats: base, distance: 0 });
  for (let i = 0; i < others.length; i++) {
    const a = others[i];
    const s1 = base + (seats[a.id] ?? 0);
    if (s1 >= need) opts.push({ partners: [a.id], seats: s1, distance: dist(leadParty, a) });
    for (let j = i + 1; j < others.length; j++) {
      const b = others[j];
      const s2 = s1 + (seats[b.id] ?? 0);
      if (s2 >= need && s1 < need && base + (seats[b.id] ?? 0) < need) opts.push({ partners: [a.id, b.id], seats: s2, distance: (dist(leadParty, a) + dist(leadParty, b)) / 2 + 10 });
    }
  }
  return opts.sort((x, y) => x.distance - y.distance).slice(0, 4);
}

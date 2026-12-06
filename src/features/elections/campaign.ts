import type { Country } from '../../../shared/types';
import { buildConstituencies, localPolling, playerConstituency, type Constituency, type GeneralElectionInput, type SlateInput } from '../../engine/elections';
import { makeNames } from '../../engine/names';
import { hashString, makeRng, round } from '../../engine/rng';
import { isStv } from '../../engine/stv';

import { currentShares, isLeader, pollContext } from '../../game/selectors';
import type { GameState } from '../../game/state';

import { elSys, readEl, type CandidateProfile } from './state';

export const CAMPAIGN_DAYS = 24;
/** Cost of one more recruit, thousands of local currency. Matches the career screen's recruit action. */
export const RECRUIT_COST = 5;
/** Money that buys the same effect as one campaign day, in thousands. */
export const MONEY_PER_DAY = 5;

export const electionYear = (s: GameState) => s.gov.nextElectionYear;

/** Party funds available for the campaign, thousands. Found-path parties spend what they actually have. */
export function moneyPool(s: GameState): number {
  return s.career.path === 'found' ? Math.max(0, Math.floor(s.career.funds)) : 60;
}

/** Whether the campaign screens should open before this election. Voters, not leaders only: any standing player gets one. */
export function wantsCampaign(s: GameState): boolean {
  const c = readEl(s).campaign;
  return playerStanding(s) && !(c.year === electionYear(s) && c.run);
}

export interface Alloc {
  days: Record<string, number>;
  money: Record<string, number>;
}

/** Days spread by population: what a campaign does if the player does nothing. */
export function defaultAlloc(country: Country): Alloc {
  const days: Record<string, number> = {};
  let left = CAMPAIGN_DAYS;
  const order = [...country.regions].sort((a, b) => b.pop - a.pop);
  for (const r of order) {
    days[r.id] = Math.floor(CAMPAIGN_DAYS * r.pop);
    left -= days[r.id];
  }
  for (let i = 0; left > 0; i++, left--) days[order[i % order.length].id]++;
  return { days, money: Object.fromEntries(country.regions.map((r) => [r.id, 0])) };
}

/** The player's current allocation: their own if they touched it, otherwise the default. */
export function allocOf(s: GameState): Alloc {
  const c = readEl(s).campaign;
  if (c.year === electionYear(s) && c.touched) return { days: c.days, money: c.money };
  return defaultAlloc(s.country);
}

export const totals = (a: Alloc) => ({ days: Object.values(a.days).reduce((x, y) => x + y, 0), money: Object.values(a.money).reduce((x, y) => x + y, 0) });

/** Points of vote share the campaign adds for the player's party in one region. Diminishing returns on effort. */
export function regionShift(s: GameState, regionId: string, a: Alloc): number {
  const r = s.country.regions.find((x) => x.id === regionId);
  if (!r) return 0;
  const effort = (a.days[regionId] ?? 0) + (a.money[regionId] ?? 0) / MONEY_PER_DAY;
  const likeable = (s.player.ratings.likeability - 50) * 0.03 + (s.player.ratings.recognition - 40) * 0.015;
  const size = Math.sqrt(Math.max(1, (currentShares(s)[s.playerPartyId] ?? 5)) / 20);
  const max = Math.max(1.5, Math.min(5.5, (3.6 + likeable) * Math.max(0.6, Math.min(1.3, size))));
  const scale = 2 + 14 * r.pop;
  return round(max * (1 - Math.exp(-effort / scale)), 2);
}

export function regionBoosts(s: GameState, a: Alloc): Record<string, number> {
  return Object.fromEntries(s.country.regions.map((r) => [r.id, regionShift(s, r.id, a)]));
}

// ------------------------------------------------------------------ candidates

const BACKGROUNDS = ['Primary school principal', 'Solicitor', 'Dairy farmer', 'Nurse', 'Small builder', 'Trade union rep', 'GP', 'Restaurant owner', 'Community worker', 'Engineer', 'Journalist', 'Retired garda', 'Student union officer', 'Accountant', 'Charity director'];
const STRENGTHS = ['Knows every door in the area', 'Strong on local radio', 'Trusted by farmers', 'Respected by young voters', 'Raised money fast', 'Calm under questioning', 'Well known from sport', 'Hard worker on the doorstep', 'Good with the press', 'Local family name'];
const WEAKNESSES = ['Thin on detail', 'Old posts resurfaced', 'Short temper on air', 'Unknown outside one parish', 'Slow to answer questions', 'Prone to gaffes', 'Does not like canvassing', 'Weak on the economy'];

/** The recruits the party has, generated the same way every time from the save's seed. One profile per recruit. */
export function candidatePool(s: GameState): CandidateProfile[] {
  const n = s.career.candidates;
  if (n <= 0) return [];
  const rng0 = makeRng(s.seed, 'cand-pool');
  const names = makeNames(s.country.id, rng0, n + 2, [s.player.name]);
  const sys = readEl(s);
  const out: CandidateProfile[] = [];
  for (let i = 0; i < n; i++) {
    const rng = makeRng(s.seed, `cand-${i}`);
    const k = rng.int(1, 2);
    const strengths = rng.shuffle(STRENGTHS).slice(0, k);
    const weakness = rng.pick(WEAKNESSES);
    let region = s.country.regions[0];
    let pick = rng.next();
    for (const r of s.country.regions) {
      pick -= r.pop;
      if (pick <= 0) {
        region = r;
        break;
      }
    }
    const strength = round(Math.max(0.6, Math.min(1.7, 1 + (k - 1.5) * 0.3 + rng.normal(0.18))), 2);
    const id = `cand-${i}`;
    out.push({ id, name: names[i], age: rng.int(27, 68), background: rng.pick(BACKGROUNDS), regionId: region.id, strength, strengths, weakness, blurb: sys.blurbs[id] });
  }
  return out;
}

export function profileLine(c: CandidateProfile, regionName: string): string {
  if (c.blurb) return c.blurb;
  return `${c.name}, ${c.age}, ${c.background.toLowerCase()} from ${regionName}. ${c.strengths[0]}. ${c.weakness}.`;
}

// ------------------------------------------------------------------ slate

export interface SlateView {
  constituency: Constituency;
  run: number;
  named: CandidateProfile[];
  /** the party's expected share here, from local polling */
  share: number;
  recommended: number;
}

export function recommendRun(country: Country, share: number, seats: number): number {
  if (!isStv(country)) return 1;
  const expected = (share / 100) * seats;
  return Math.max(1, Math.min(3, Math.ceil(expected + 0.25)));
}

/** Where each recruit stands: their own pick, otherwise round-robin through the constituencies of their home region. */
function assignments(s: GameState, pool: CandidateProfile[], cons: Constituency[]): Record<string, string> {
  const out: Record<string, string> = {};
  const used: Record<string, number> = {};
  const assigned = readEl(s).slate.year === electionYear(s) ? readEl(s).slate.assign : {};
  for (const c of pool) {
    if (assigned[c.id] && cons.some((x) => x.id === assigned[c.id])) {
      out[c.id] = assigned[c.id];
      continue;
    }
    const mine = cons.filter((x) => x.regionId === c.regionId);
    const i = used[c.regionId] ?? 0;
    used[c.regionId] = i + 1;
    if (mine.length) out[c.id] = mine[i % mine.length].id;
  }
  return out;
}

/**
 * The player's own party slate, for founded parties. Parties that already exist run their own candidates, so this is absent for them.
 * A new party only stands where it has candidates or reach; the recruits it has stretch that reach.
 */
export function buildSlate(s: GameState, inp?: GeneralElectionInput): SlateInput | undefined {
  if (s.career.path !== 'found') return undefined;
  const cons = buildConstituencies(s.country);
  const pool = candidatePool(s);
  const assign = assignments(s, pool, cons);
  const sys = readEl(s);
  const picked = sys.slate.year === electionYear(s) ? sys.slate.run : {};
  const target = Math.max(8, s.country.regions.length * 4);
  const coverage = Math.min(1, 0.3 + 0.7 * (pool.length / target));
  const mine = playerConstituency(cons, s.player.regionId);
  const run: Record<string, number> = {};
  const named: SlateInput['named'] = {};
  for (const c of cons) {
    const hasNamed = pool.some((p) => assign[p.id] === c.id);
    const reach = (hashString(`${s.seed}:${c.id}`) % 1000) / 1000 < coverage;
    const auto = hasNamed || reach || c.id === mine.id ? 1 : 0;
    run[c.id] = picked[c.id] ?? auto;
    if (c.id === mine.id && run[c.id] < 1 && s.rung !== 'member') run[c.id] = 1;
    named[c.id] = pool.filter((p) => assign[p.id] === c.id).map((p) => ({ id: p.id, name: p.name, strength: p.strength }));
  }
  const contested = Object.values(run).filter((n) => n > 0).length / cons.length;
  const concentration = Math.min(1.8, 1 + 0.5 * (1 / Math.max(0.15, contested) - 1));
  void inp;
  return { run, named, concentration };
}

export function slateViews(s: GameState): SlateView[] {
  const cons = buildConstituencies(s.country);
  const slate = buildSlate(s);
  const pool = candidatePool(s);
  const poll = localPolling(electionInput(s, { slate: undefined, boosts: false }));
  return cons.map((c) => {
    const share = poll[c.id]?.[s.playerPartyId] ?? 0;
    return { constituency: c, run: slate?.run[c.id] ?? 1, named: pool.filter((p) => slate?.named[c.id]?.some((x) => x.id === p.id)), share, recommended: recommendRun(s.country, share, c.seats) };
  });
}

// ------------------------------------------------------------------ election input

/** Personal vote boost for the player's own seat, from local support and ratings. */
export function personalBoost(s: GameState): number {
  return Math.max(-2, Math.min(9, (s.career.localSupport - 40) * 0.12 + (s.player.ratings.recognition - 30) * 0.03 + (s.player.ratings.likeability - 50) * 0.04));
}

export function electionInput(s: GameState, opts: { slate?: SlateInput; boosts?: boolean; alloc?: Alloc } = {}): GeneralElectionInput {
  const alloc = opts.alloc ?? allocOf(s);
  return {
    country: s.country,
    parties: s.parties,
    ctx: pollContext(s),
    national: currentShares(s),
    seed: s.seed,
    label: `${s.country.titles.legislature} election ${s.year}`,
    t: s.t,
    playerPartyId: s.playerPartyId,
    playerRegionId: s.player.regionId,
    playerBoost: personalBoost(s),
    playerStanding: playerStanding(s),
    regionBoost: opts.boosts === false ? undefined : regionBoosts(s, alloc),
    slate: 'slate' in opts ? opts.slate : buildSlate(s),
    playerName: s.player.name,
  };
}

/** Local polling for every constituency under the current plan (campaign effort and slate included). */
export function currentLocalPolling(s: GameState, alloc?: Alloc) {
  return localPolling(electionInput(s, { alloc }));
}

/** Writes the player's allocation into the save. */
export function saveAlloc(s: GameState, a: Alloc) {
  const e = elSys(s);
  e.campaign = { year: electionYear(s), days: a.days, money: a.money, touched: true, run: e.campaign.run };
}

/** Thousands of local currency, e.g. "€60k". */
export const fmtK = (s: GameState, k: number) => `${s.country.currency}${Math.round(k).toLocaleString('en-IE')}k`;

/** Same test the rest of the game uses for "is the player on a ballot". */
export function playerStanding(s: GameState) {
  return s.career.parliamentSeat || s.career.selected || isLeader(s) || s.rung === 'minister' || s.rung === 'frontbench' || s.rung === 'backbencher';
}

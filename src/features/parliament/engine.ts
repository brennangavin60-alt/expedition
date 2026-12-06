// Deterministic parliament logic: seat counts, rebels, persuasion, cabinet. No AI and no React here.
import type { Character, GroupKey, Minister } from '../../../shared/types';
import { GROUP_LABELS } from '../../../shared/types';
import { clamp, makeRng, round } from '../../engine/rng';
import { makeNames } from '../../engine/names';
import { remember } from '../../game/common';
import { governingSeats, isHead, majorityNeeded, playerParty, rivals } from '../../game/selectors';
import type { GameState, Preflight } from '../../game/state';
import { addCapital, spendCapital } from '../../game/systems';
import { currentRound, parliament, type DealKind, type RebelAction, type RebelResult } from './state';

// ------------------------------------------------------------------ costs

export const COST = { force: 15, overrule: 8, favour: 6, sack: 5, reshuffle: 8, whatIf: 8, honour: 3, whatIfFree: 3 };
const ROSTER_MAX = 10;
const BACKBENCH_TARGET = 14;
/** risk at or above which a rebel votes no; between the two they abstain */
const NO_AT = 58;
const ABSTAIN_AT = 42;

export const DEAL_TEXT: Record<DealKind, string> = {
  post: 'A better job at the next reshuffle',
  say: 'A say in next year’s budget',
  project: 'A capital project in their constituency',
};

// ------------------------------------------------------------------ portfolios and titles

export type PortfolioKey = 'finance' | 'health' | 'housing' | 'education' | 'justice' | 'foreign';
export const PORTFOLIOS: { key: PortfolioKey; short: string; area: string }[] = [
  { key: 'finance', short: 'Finance', area: 'the deficit' },
  { key: 'health', short: 'Health', area: 'waiting lists and pensioner care' },
  { key: 'housing', short: 'Housing', area: 'house prices and renters' },
  { key: 'education', short: 'Education', area: 'schools, skills and growth' },
  { key: 'justice', short: 'Justice', area: 'scandals and public trust' },
  { key: 'foreign', short: 'Foreign Affairs', area: 'trade and relations' },
];

export function portfolioTitle(s: GameState, key: PortfolioKey): string {
  const t = s.country.titles;
  if (key === 'finance') return t.financeMinister;
  const short = PORTFOLIOS.find((p) => p.key === key)!.short;
  if (key === 'foreign' && s.country.id.startsWith('usa')) return 'Secretary of State';
  const prep = /^Secretary$/.test(t.minister) ? 'of' : 'for';
  return `${t.minister} ${prep} ${short}`;
}

export const factionName = (s: GameState, id?: string) => s.factions.find((f) => f.id === id)?.name;

// ------------------------------------------------------------------ people

const STRENGTHS = ['Strong in the media', 'Knows the detail', 'Wins over colleagues', 'Trusted by unions and business alike', 'Calm in a crisis', 'Good in the chamber'];
const WEAKNESSES = ['Prone to leaks', 'Short temper', 'Weak on the numbers', 'Slow to decide', 'Thin skin with the press', 'Plays to one faction'];
const TRAITS = [
  'Cautious, reads every brief twice and trusts few people.',
  'Restless. Thinks the party has lost its nerve.',
  'A local figure who answers to the constituency first.',
  'Loyal in public, keeps a private list of grievances.',
  'Blunt, popular with the grassroots, uninterested in spin.',
  'Polished and patient, waiting for an opening.',
  'Practical, dislikes ideology, likes results.',
  'Proud of a long record and sensitive about being overlooked.',
];
const VOICES = ['Measured, dry', 'Quick, a little combative', 'Warm, local turns of phrase', 'Formal, careful', 'Plain-spoken, impatient', 'Smooth, hedged'];

export function profile(s: GameState, c: Character): { competence: number; strength: string; weakness: string } {
  const rng = makeRng(s.seed, `profile-${c.id}`);
  return { competence: Math.round(rng.range(28, 92)), strength: rng.pick(STRENGTHS), weakness: rng.pick(WEAKNESSES) };
}
export const loyaltyOf = (c: Character) => clamp(Math.round((c.relationship + 100) / 2), 0, 100);

/** Party members who could rebel or serve: the named characters plus generated backbenchers. */
export const partyMembers = (s: GameState) => s.characters.filter((c) => c.active && c.partyId === s.playerPartyId && (c.role === 'rival' || c.role === 'colleague'));

/** Create backbenchers so the party has enough named people. Idempotent. */
export function ensureBackbench(s: GameState) {
  const have = partyMembers(s).length;
  if (have >= BACKBENCH_TARGET) return;
  const pp = playerParty(s);
  const rng = makeRng(s.seed, 'backbench');
  const used = [...s.characters.map((c) => c.name), s.player.name];
  const names = makeNames(s.country.id, rng, BACKBENCH_TARGET - have, used);
  let n = 0;
  for (const name of names) {
    while (s.characters.some((c) => c.id === `bb-${n}`)) n++;
    const idx = pickFaction(s, rng.next());
    const f = idx >= 0 ? s.factions[idx] : undefined;
    const region = rng.pick(s.country.regions);
    const econShift = idx === 0 ? 15 : idx === 1 ? -15 : 0;
    const socialShift = idx === 0 ? -10 : idx === 1 ? 15 : 0;
    s.characters.push({
      id: `bb-${n}`,
      name,
      role: 'colleague',
      title: `${pp.short} backbencher, ${region.name}`,
      partyId: s.playerPartyId,
      econ: clamp(Math.round(pp.econ + econShift + rng.normal(8)), -100, 100),
      social: clamp(Math.round(pp.social + socialShift + rng.normal(8)), -100, 100),
      personality: rng.pick(TRAITS),
      voice: rng.pick(VOICES),
      ambition: Math.round(rng.range(12, 92)),
      relationship: Math.round(rng.range(-25, 35)),
      memory: [],
      factionId: f?.id,
      active: true,
    });
    n++;
  }
}

function pickFaction(s: GameState, u: number): number {
  if (!s.factions.length || u > 0.88) return -1;
  const total = s.factions.reduce((t, f) => t + f.strength, 0) || 1;
  let acc = 0;
  for (let i = 0; i < s.factions.length; i++) {
    acc += s.factions[i].strength / total;
    if (u / 0.88 <= acc) return i;
  }
  return s.factions.length - 1;
}

// ------------------------------------------------------------------ cabinet

export const ministerFor = (s: GameState, key: string) => s.cabinet.find((m) => m.key === key);
export const isMinister = (s: GameState, charId: string) => s.cabinet.some((m) => m.characterId === charId);
export const charOf = (s: GameState, id: string) => s.characters.find((c) => c.id === id);

function makeMinister(s: GameState, c: Character, key: PortfolioKey): Minister {
  const pr = profile(s, c);
  const p = parliament(s);
  if (!(c.id in p.oldTitles)) p.oldTitles[c.id] = c.title;
  const portfolio = portfolioTitle(s, key);
  c.title = `${portfolio}, ${playerParty(s).short}`;
  return {
    id: `min-${key}`,
    characterId: c.id,
    key,
    portfolio,
    competence: pr.competence,
    loyalty: loyaltyOf(c),
    ambition: c.ambition,
    factionId: c.factionId,
    performance: 0,
    appointedYear: s.year,
    strength: pr.strength,
    weakness: pr.weakness,
    grievance: p.grievance[c.id] ?? 0,
  };
}

export function appointMinister(s: GameState, charId: string, key: PortfolioKey): boolean {
  const c = charOf(s, charId);
  if (!c || isMinister(s, charId)) return false;
  s.cabinet = s.cabinet.filter((m) => m.key !== key);
  s.cabinet.push(makeMinister(s, c, key));
  s.cabinet.sort((a, b) => order(a.key) - order(b.key));
  c.relationship = clamp(c.relationship + 8, -100, 100);
  remember(s, c.id, `${s.year}: ${s.player.name} made me ${portfolioTitle(s, key)}`);
  // a promised post counts as kept
  for (const d of parliament(s).deals) if (d.kind === 'post' && d.charId === charId && d.status === 'open') keepDeal(s, d.id, true);
  return true;
}
const order = (key?: string) => PORTFOLIOS.findIndex((p) => p.key === key);

function dropToBackbench(s: GameState, charId: string) {
  const c = charOf(s, charId);
  const p = parliament(s);
  if (c && p.oldTitles[c.id]) {
    c.title = p.oldTitles[c.id];
    delete p.oldTitles[c.id];
  }
}

/** Fill the cabinet from the party's named people, balancing factions and rewarding ability. */
export function ensureCabinet(s: GameState) {
  s.cabinet = s.cabinet.filter((m) => charOf(s, m.characterId));
  if (!(s.gov.inPower && isHead(s))) return;
  const free = PORTFOLIOS.filter((p) => !ministerFor(s, p.key));
  if (!free.length || (s.cabinet.length > 0 && parliament(s).govReady)) return;
  const picked: Character[] = [];
  for (const p of free) {
    const pool = partyMembers(s).filter((c) => !isMinister(s, c.id) && !picked.includes(c));
    if (!pool.length) break;
    const countFac = (id?: string) => s.cabinet.filter((m) => m.factionId === id).length + picked.filter((x) => x.factionId === id).length;
    const scored = pool
      .map((c) => ({ c, v: profile(s, c).competence * 0.55 + loyaltyOf(c) * 0.3 + (c.role === 'rival' && c.ambition > 70 ? 8 : 0) - countFac(c.factionId) * 9 + (p.key === 'finance' ? profile(s, c).competence * 0.15 - (profile(s, c).weakness === 'Weak on the numbers' ? 20 : 0) : 0) }))
      .sort((a, b) => b.v - a.v || a.c.id.localeCompare(b.c.id));
    const best = scored[0].c;
    picked.push(best);
    s.cabinet.push(makeMinister(s, best, p.key));
  }
  s.cabinet.sort((a, b) => order(a.key) - order(b.key));
}

/** Set up backbench and cabinet when the player governs; clear the cabinet when they do not. */
export function ensureGovernment(s: GameState) {
  const p = parliament(s);
  if (s.gov.inPower && isHead(s)) {
    ensureBackbench(s);
    ensureCabinet(s);
    p.govReady = true;
  } else if (s.cabinet.length) {
    for (const m of s.cabinet) dropToBackbench(s, m.characterId);
    s.cabinet = [];
    p.govReady = false;
  }
}

export function dismissMinister(s: GameState, key: PortfolioKey, why: 'sacked' | 'resigned' = 'sacked'): Minister | null {
  const m = ministerFor(s, key);
  if (!m) return null;
  const c = charOf(s, m.characterId);
  s.cabinet = s.cabinet.filter((x) => x.key !== key);
  dropToBackbench(s, m.characterId);
  if (c) {
    const p = parliament(s);
    if (why === 'sacked') {
      c.relationship = clamp(c.relationship - 22, -100, 100);
      c.ambition = clamp(c.ambition + 6, 0, 100);
      p.grievance[c.id] = clamp((p.grievance[c.id] ?? 0) + 18, 0, 60);
      if (c.factionId) p.anger[c.factionId] = clamp((p.anger[c.factionId] ?? 0) + 5, 0, 30);
      s.gov.partyUnity = clamp(s.gov.partyUnity - 3, 5, 95);
      remember(s, c.id, `${s.year}: ${s.player.name} sacked me as ${m.portfolio}`);
    } else {
      c.relationship = clamp(c.relationship - 10, -100, 100);
      p.grievance[c.id] = clamp((p.grievance[c.id] ?? 0) + 10, 0, 60);
    }
  }
  return m;
}

/** Sack (5 capital) or reshuffle into a post (8 capital). Appointing to a vacancy is free. */
export function reshuffle(s: GameState, key: PortfolioKey, newCharId: string | null): { ok: boolean; reason?: string } {
  const current = ministerFor(s, key);
  if (newCharId && isMinister(s, newCharId)) return { ok: false, reason: 'Already in the cabinet.' };
  if (!current && newCharId) return appointMinister(s, newCharId, key) ? { ok: true } : { ok: false, reason: 'Could not appoint.' };
  if (!current) return { ok: false, reason: 'Nobody is in that post.' };
  const cost = newCharId ? COST.reshuffle : COST.sack;
  if (s.capital < cost) return { ok: false, reason: `Needs ${cost} political capital.` };
  spendCapital(s, cost, newCharId ? `Reshuffled the ${current.portfolio}` : `Sacked the ${current.portfolio}`);
  dismissMinister(s, key, 'sacked');
  if (newCharId) appointMinister(s, newCharId, key);
  return { ok: true };
}

/** Annual effect of a department on the country: [indicator, per-unit effect] and group swings, scaled by performance/100. */
export const DEPARTMENT_EFFECTS: Record<PortfolioKey, { indicator?: [import('../../../shared/types').IndicatorKey, number]; groups?: Partial<Record<GroupKey, number>>; scandal?: number }> = {
  finance: { indicator: ['deficit', -0.25], groups: { business: 0.8 } },
  health: { groups: { pensioners: 2, public_sector: 0.6 } },
  housing: { indicator: ['house_prices', -1], groups: { renters: 1.5 } },
  education: { indicator: ['gdp_growth', 0.08], groups: { students: 1.5, young: 0.6 } },
  justice: { scandal: 1.2, groups: { business: 0.4 } },
  foreign: { indicator: ['gdp_growth', 0.06], groups: { farmers: 0.5, business: 0.5 } },
};

// ------------------------------------------------------------------ what the package does to the party

/** -100 (left) to 100 (right) shift in econ, and social shift, from the budget and the wording of the package. */
export function packageDirection(s: GameState): { econ: number; social: number; label: string } {
  const b = s.draft.budget;
  const lb = s.lastBudget;
  let econ = 0;
  let social = 0;
  for (const k of ['income_tax', 'corporate_tax', 'vat'] as const) econ -= (b.taxes[k] - lb.taxes[k]) * (k === 'vat' ? 3 : 5);
  for (const k of Object.keys(b.spending) as (keyof typeof b.spending)[]) {
    const d = b.spending[k] - lb.spending[k];
    econ -= d * (k === 'defence' ? -12 : 30);
    if (k === 'climate') social -= d * 25;
  }
  const text = (s.gov.preflight?.decisions.map((d) => d.summary) ?? []).join(' ').toLowerCase();
  if (/cut[^.]*tax|privati|deregulat|sell[^.]*stake|freeze[^.]*pay|reduce[^.]*spending|scrap[^.]*regulation/.test(text)) econ += 18;
  if (/(raise|increase|introduce)[^.]*(tax|levy)|wealth|nationalis|free |subsid|hire|fund[^.]*public/.test(text)) econ -= 18;
  if (/immigration[^.]*(limit|cap|tighten)|border/.test(text)) social += 15;
  if (/decriminal|liberali|same-sex|abortion|climate|green|refugee/.test(text)) social -= 15;
  econ = clamp(Math.round(econ), -100, 100);
  social = clamp(Math.round(social), -100, 100);
  const label = Math.abs(econ) < 10 && Math.abs(social) < 10 ? 'a modest package' : econ > 0 ? 'a shift to the right on tax and spending' : econ < 0 ? 'a shift to the left on tax and spending' : 'a socially charged package';
  return { econ, social, label };
}

// ------------------------------------------------------------------ rebels

export interface Rebel {
  char: Character;
  /** MPs this rebel carries with them */
  weight: number;
  risk: number;
  stance: 'yes' | 'abstain' | 'no';
  status: 'won' | 'removed' | 'loyal' | 'wavering' | 'against';
  reasons: string[];
  handled: RebelResult[];
}

function baseRisk(s: GameState, c: Character): { risk: number; reasons: string[] } {
  const p = parliament(s);
  const pp = playerParty(s);
  const pkg = packageDirection(s);
  const mag = Math.max(Math.abs(pkg.econ), Math.abs(pkg.social) * 0.6);
  const lean = c.econ - pp.econ;
  const slean = c.social - pp.social;
  const conflictEcon = clamp((Math.max(0, -Math.sign(pkg.econ) * lean) * Math.abs(pkg.econ)) / 25, 0, 40);
  const conflictSocial = clamp((Math.max(0, -Math.sign(pkg.social) * slean) * Math.abs(pkg.social)) / 40, 0, 20);
  const loyal = loyaltyOf(c);
  const anger = c.factionId ? p.anger[c.factionId] ?? 0 : 0;
  const grievance = p.grievance[c.id] ?? 0;
  const risk =
    8 + conflictEcon + conflictSocial + 0.15 * mag + c.ambition * 0.22 + (55 - s.gov.partyUnity) * 0.5 - (loyal - 50) * 0.36 + anger + grievance - (s.approval - 40) * 0.3;
  const reasons: string[] = [];
  const f = factionName(s, c.factionId);
  if (conflictEcon + conflictSocial >= 10) reasons.push(`Uneasy about ${pkg.label}${f ? `, and speaks for ${f}` : ''}`);
  if (c.ambition >= 65) reasons.push('Has ambitions of their own');
  if (s.gov.partyUnity < 45) reasons.push('Party unity is low');
  if (loyal < 40) reasons.push('Cool towards you');
  if (grievance >= 10) reasons.push('Still sore after a past slight');
  if (anger >= 8) reasons.push(`${f ?? 'Their faction'} is angry with you`);
  if (s.approval < 35) reasons.push('Worried about their seat at current approval');
  if (!reasons.length) reasons.push('Generally loyal');
  return { risk: clamp(risk, 0, 100), reasons };
}

function rosterIds(s: GameState): string[] {
  const p = parliament(s);
  const members = partyMembers(s).filter((c) => !isMinister(s, c.id));
  const keep = new Set([...p.removed, ...Object.keys(currentRound(s).handled)]);
  const own = s.gov.seats[s.playerPartyId] ?? 0;
  const max = Math.min(ROSTER_MAX, Math.round(own / 3));
  // restlessness is independent of the current package so the list does not shuffle between previews
  const rest = (c: Character) => c.ambition * 0.5 + (100 - loyaltyOf(c)) * 0.4 + (p.grievance[c.id] ?? 0) + (keep.has(c.id) ? 1000 : 0) + makeRng(s.seed, `rest-${c.id}`).range(0, 6);
  return members
    .map((c) => ({ c, v: rest(c) }))
    .sort((a, b) => b.v - a.v)
    .slice(0, max)
    .map((x) => x.c.id);
}

export function rebelRoster(s: GameState): Rebel[] {
  const own = s.gov.seats[s.playerPartyId] ?? 0;
  const ids = rosterIds(s);
  if (!ids.length) return [];
  const p = parliament(s);
  const round = currentRound(s);
  const out: Rebel[] = [];
  for (const id of ids) {
    const c = charOf(s, id)!;
    const f = s.factions.find((x) => x.id === c.factionId);
    const weight = Math.max(1, Math.round(((own * 0.22) / ids.length) * (0.6 + (f?.strength ?? 0.3))));
    const b = baseRisk(s, c);
    const risk = clamp(b.risk - (round.adj[id] ?? 0), 0, 100);
    const removed = p.removed.includes(id);
    const won = round.won.includes(id);
    const stance: Rebel['stance'] = removed ? 'no' : won ? 'yes' : risk >= NO_AT ? 'no' : risk >= ABSTAIN_AT ? 'abstain' : 'yes';
    const status: Rebel['status'] = removed ? 'removed' : won ? 'won' : stance === 'no' ? 'against' : stance === 'abstain' ? 'wavering' : 'loyal';
    out.push({ char: c, weight, risk: round_(risk), stance, status, reasons: b.reasons, handled: round.handled[id] ?? [] });
  }
  // never let the named bloc outweigh a quarter of the party
  let total = out.reduce((t, r) => t + r.weight, 0);
  const cap = Math.max(1, Math.round(own * 0.25));
  for (let i = out.length - 1; total > cap && i >= 0; i--) {
    while (out[i].weight > 1 && total > cap) {
      out[i].weight--;
      total--;
    }
  }
  return out;
}
const round_ = (v: number) => Math.round(v);

// ------------------------------------------------------------------ the count

/** Opposition and unaffiliated seats that vote as individuals: the independents party, unknown ids and, failing that, the smallest opposition parties. */
export function independentBloc(s: GameState): Set<string> {
  const total = s.country.seats;
  const ids = new Set<string>();
  const known = new Set(s.parties.map((p) => p.id));
  for (const id of Object.keys(s.gov.seats)) if ((!known.has(id) || id === 'independents') && !s.gov.governing.includes(id)) ids.add(id);
  if (ids.size === 0) {
    let acc = 0;
    const small = s.parties
      .filter((p) => !s.gov.governing.includes(p.id) && (s.gov.seats[p.id] ?? 0) > 0 && (s.gov.seats[p.id] ?? 0) <= total * 0.03)
      .sort((a, b) => (s.gov.seats[a.id] ?? 0) - (s.gov.seats[b.id] ?? 0));
    for (const p of small) {
      const n = s.gov.seats[p.id] ?? 0;
      if (acc + n > total * 0.07) break;
      acc += n;
      ids.add(p.id);
    }
  }
  return ids;
}

/** Seats in the independent bloc, including any seats the party table does not account for (speaker, vacancies, unlisted independents). */
export function independentSeats(s: GameState): number {
  const listed = [...independentBloc(s)].reduce((n, id) => n + (s.gov.seats[id] ?? 0), 0);
  const all = Object.values(s.gov.seats).reduce((n, x) => n + x, 0);
  return listed + Math.max(0, s.country.seats - all);
}

/** How many of the independent bloc back the package, without and with a favour called in. */
function independentVotes(s: GameState, seats: number, favour: boolean) {
  const rng = makeRng(s.seed, `ind-${s.year}`);
  const p = favour ? 0.88 : clamp(0.3 + (s.approval - 40) / 110 + rng.normal(0.04), 0.05, 0.8);
  const yes = Math.round(seats * p);
  const abstain = Math.round((seats - yes) * 0.25);
  return { yes, abstain, no: seats - yes - abstain };
}

/** When the advisers gave no stance for an opposition party: close parties abstain, very close ones back the package. */
function defaultStance(s: GameState, party: { econ: number; social: number }, pkg: { econ: number }): 'yes' | 'no' | 'abstain' {
  const pp = playerParty(s);
  let d = Math.hypot(party.econ - pp.econ, (party.social - pp.social) * 0.7);
  // a package that moves towards a party's own position is easier for it to wave through
  if (Math.abs(pkg.econ) >= 15 && Math.sign(pkg.econ) === Math.sign(party.econ - pp.econ)) d -= 8;
  if (d < 14) return 'yes';
  // a minority government survives on opposition parties that would rather not force an election
  const minority = s.gov.governing.reduce((n, id) => n + (s.gov.seats[id] ?? 0), 0) < majorityNeeded(s);
  if (d < 40 + (minority ? 25 : 0) + clamp((s.approval - 45) * 0.6, -10, 10)) return 'abstain';
  return 'no';
}

export const votePasses = (v: Preflight['vote']) => v.yes > v.no;

/** Count the house for the package in `pf`, using stances, named rebels, whip removals, favours and forcing. */
export function tally(s: GameState, pf: Preflight): Preflight['vote'] {
  const p = parliament(s);
  const round = currentRound(s);
  const forced = !!pf.forced;
  const overruled = pf.overruled ?? [];
  const stances = pf.stances ?? {};
  const breaches = pf.coalition.filter((c) => c.redLineBreached && !overruled.includes(c.partyId)).map((c) => c.partyId);
  const bloc = { gov: { seats: 0, yes: 0, no: 0, abstain: 0 }, opp: { seats: 0, yes: 0, no: 0, abstain: 0 }, ind: { seats: 0, yes: 0, no: 0, abstain: 0 } };
  const add = (b: keyof typeof bloc, n: number, st: 'yes' | 'no' | 'abstain') => {
    if (n <= 0) return;
    bloc[b].seats += n;
    bloc[b][st] += n;
  };
  const indIds = independentBloc(s);
  const byParty: Preflight['vote']['byParty'] = {};
  let rebelMps = 0;
  let wavering = 0;
  const roster = rebelRoster(s);
  const pkgDir = packageDirection(s);
  for (const party of s.parties) {
    const seats = s.gov.seats[party.id] ?? 0;
    if (!seats || indIds.has(party.id)) continue;
    const gov = s.gov.governing.includes(party.id);
    let st: 'yes' | 'no' | 'abstain' = stances[party.id] ?? (gov ? 'yes' : defaultStance(s, party, pkgDir));
    if (party.id === s.playerPartyId) st = 'yes';
    if (breaches.includes(party.id)) st = 'no';
    if (gov && overruled.includes(party.id)) st = 'yes';
    if (!gov && st !== 'yes' && round.favours.includes(party.id)) st = 'yes';
    if (forced && gov && st === 'abstain') st = 'yes';
    byParty[party.id] = st;
    if (party.id !== s.playerPartyId) {
      add(gov ? 'gov' : 'opp', seats, st);
      continue;
    }
    let named = 0;
    for (const r of roster) {
      const w = Math.min(r.weight, seats - named);
      if (w <= 0) break;
      named += w;
      if (r.status === 'removed') {
        add('ind', w, 'no');
        rebelMps += w;
        continue;
      }
      const rs = forced ? 'yes' : r.stance;
      add('gov', w, rs);
      if (rs !== 'yes') rebelMps += w;
      if (r.stance !== 'yes') wavering += w;
    }
    add('gov', seats - named, 'yes');
  }
  const indSeats = independentSeats(s);
  if (indSeats > 0) {
    const v = independentVotes(s, indSeats, round.favours.includes('independents'));
    add('ind', v.yes, 'yes');
    add('ind', v.no, 'no');
    add('ind', v.abstain, 'abstain');
  }
  void p;
  const yes = bloc.gov.yes + bloc.opp.yes + bloc.ind.yes;
  const no = bloc.gov.no + bloc.opp.no + bloc.ind.no;
  const abstain = bloc.gov.abstain + bloc.opp.abstain + bloc.ind.abstain;
  return { yes, no, abstain, byParty, rebels: rebelMps, blocs: bloc, wavering };
}

/** Re-count after any change the player makes in the review step. */
export function refreshVote(s: GameState) {
  const pf = s.gov.preflight;
  if (!pf) return;
  const round = currentRound(s);
  pf.forced = round.forced;
  pf.overruled = [...round.overruled];
  pf.vote = tally(s, pf);
  pf.advisors.party_whip = whipNote(s, pf.advisors.party_whip);
}

export function whipNote(s: GameState, aiText: string): string {
  const roster = rebelRoster(s).filter((r) => r.status === 'against' || r.status === 'wavering');
  if (!roster.length) return aiText && !/following the leadership/.test(aiText) ? aiText : 'No one on our side is wavering. The party will go through the lobby with us.';
  const names = roster.slice(0, 3).map((r) => `${r.char.name}${factionName(s, r.char.factionId) ? ` (${factionName(s, r.char.factionId)})` : ''}`);
  const mps = roster.reduce((t, r) => t + r.weight, 0);
  return `${mps} of our MPs are wavering. The ones to worry about: ${names.join(', ')}. Speak to them before the vote.`;
}

// ------------------------------------------------------------------ persuasion

const oddsRng = (s: GameState, id: string, action: RebelAction) => makeRng(s.seed, `persuade-${s.year}-${id}-${action}`);

export function oddsOf(s: GameState, r: Rebel, action: RebelAction): number {
  const p = parliament(s);
  if (action === 'deal') return clamp(0.88 - r.risk / 160 - r.char.ambition / 400 - (p.grievance[r.char.id] ?? 0) / 200, 0.12, 0.9);
  if (action === 'whip') return clamp(0.7 - r.char.ambition / 200 + (s.gov.partyUnity - 50) / 150 - (p.grievance[r.char.id] ?? 0) / 150 - Math.max(0, r.risk - 60) / 200, 0.1, 0.85);
  return 1;
}

export function capitalCost(r: Rebel) {
  return 3 + Math.round(r.risk / 30);
}

/** What a concession would cost, and with whom. */
export function concessionTarget(s: GameState): { group: GroupKey; label: string } {
  const pkg = packageDirection(s);
  const group: GroupKey = pkg.econ >= 0 ? 'business' : 'public_sector';
  return { group, label: `${GROUP_LABELS[group]} lose out as the package is softened` };
}

const LINES: Record<string, string[]> = {
  'deal:won': ['I will hold you to that. I will be in the lobby.', 'Put it in writing and I am with you.', 'Fine. But I am counting the days.'],
  'deal:refused': ['A promise is cheap. I need more than that.', 'I have heard this before. No.', 'Not this time.'],
  'concession:won': ['That changes things. You can count on me.', 'You listened. I will vote for it.'],
  'concession:softened': ['Better. I am still not happy.', 'It is a start. I will think about it.'],
  'capital:won': ['You have called in a favour and I will honour it.', 'Because it is you. Once.'],
  'capital:softened': ['I will not vote against. I will not vote for either.', 'I will stay out of the chamber.'],
  'whip:won': ['Do not threaten me again. I will vote with you.', 'You have made your point. This time.'],
  'whip:removed': ['Take the whip. I will vote with my conscience.', 'Then take it. We will see who the party backs.'],
};
export function lineFor(key: string, seed: string): string {
  const arr = LINES[key] ?? ['No comment.'];
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return arr[h % arr.length];
}

export interface PersuadeResult {
  ok: boolean;
  reason?: string;
  result?: RebelResult;
}

export function persuade(s: GameState, charId: string, action: RebelAction, deal?: DealKind): PersuadeResult {
  const pf = s.gov.preflight;
  if (!pf) return { ok: false, reason: 'No vote is pending.' };
  const round = currentRound(s);
  const p = parliament(s);
  const r = rebelRoster(s).find((x) => x.char.id === charId);
  if (!r) return { ok: false, reason: 'Not on the whips’ list.' };
  if (r.status === 'won' || r.status === 'removed') return { ok: false, reason: 'Already settled.' };
  if ((round.handled[charId] ?? []).some((h) => h.action === action)) return { ok: false, reason: 'You have already tried that.' };
  const c = r.char;
  const rng = oddsRng(s, charId, action);
  let result: RebelResult;
  if (action === 'capital') {
    const cost = capitalCost(r);
    if (!spendCapital(s, cost, `Called in a favour with ${c.name}`)) return { ok: false, reason: `Needs ${cost} political capital.` };
    round.adj[charId] = (round.adj[charId] ?? 0) + 35;
    const win = r.risk - 35 < ABSTAIN_AT;
    if (win) round.won.push(charId);
    result = { action, outcome: win ? 'won' : 'softened', text: lineFor(`capital:${win ? 'won' : 'softened'}`, c.id + s.year) };
  } else if (action === 'concession') {
    round.adj[charId] = (round.adj[charId] ?? 0) + 28;
    const tgt = concessionTarget(s);
    round.concessions.push({ charId, label: tgt.label, group: tgt.group });
    const win = r.risk - 28 < ABSTAIN_AT;
    if (win) round.won.push(charId);
    result = { action, outcome: win ? 'won' : 'softened', text: lineFor(`concession:${win ? 'won' : 'softened'}`, c.id + s.year) };
  } else if (action === 'deal') {
    const win = rng.chance(oddsOf(s, r, 'deal'));
    if (win) {
      round.won.push(charId);
      const kind = deal ?? 'say';
      p.deals.push({ id: `deal-${s.year}-${charId}`, charId, kind, text: DEAL_TEXT[kind], madeYear: s.year, dueYear: s.year + 1, status: 'open' });
      remember(s, charId, `${s.year}: ${s.player.name} promised me ${DEAL_TEXT[kind].toLowerCase()} for my vote`);
    }
    result = { action, outcome: win ? 'won' : 'refused', text: lineFor(`deal:${win ? 'won' : 'refused'}`, c.id + s.year) };
  } else {
    const win = rng.chance(oddsOf(s, r, 'whip'));
    if (c.factionId) p.anger[c.factionId] = clamp((p.anger[c.factionId] ?? 0) + (win ? 4 : 10), 0, 30);
    if (win) {
      round.won.push(charId);
      c.relationship = clamp(c.relationship - 12, -100, 100);
      p.grievance[charId] = clamp((p.grievance[charId] ?? 0) + 10, 0, 60);
    } else {
      p.removed.push(charId);
      c.relationship = clamp(c.relationship - 25, -100, 100);
      c.ambition = clamp(c.ambition + 8, 0, 100);
      remember(s, charId, `${s.year}: ${s.player.name} took the whip from me`);
    }
    result = { action, outcome: win ? 'won' : 'removed', text: lineFor(`whip:${win ? 'won' : 'removed'}`, c.id + s.year) };
  }
  (round.handled[charId] ??= []).push(result);
  refreshVote(s);
  return { ok: true, result };
}

export function setReaction(s: GameState, charId: string, action: RebelAction, text: string) {
  const h = currentRound(s).handled[charId]?.find((x) => x.action === action);
  if (h) h.text = text;
}

export function forceThrough(s: GameState): { ok: boolean; reason?: string } {
  const round = currentRound(s);
  if (round.forced) return { ok: false, reason: 'Already whipped.' };
  if (!spendCapital(s, COST.force, 'Forced the package through the house')) return { ok: false, reason: `Needs ${COST.force} political capital.` };
  round.forced = true;
  refreshVote(s);
  return { ok: true };
}

export function overrulePartner(s: GameState, partyId: string): { ok: boolean; reason?: string } {
  const round = currentRound(s);
  if (round.overruled.includes(partyId)) return { ok: false, reason: 'Already overruled.' };
  if (!spendCapital(s, COST.overrule, `Overruled ${s.parties.find((x) => x.id === partyId)?.name ?? 'a partner'}`)) return { ok: false, reason: `Needs ${COST.overrule} political capital.` };
  round.overruled.push(partyId);
  refreshVote(s);
  return { ok: true };
}

export function callFavour(s: GameState, target: string): { ok: boolean; reason?: string } {
  const round = currentRound(s);
  if (round.favours.includes(target)) return { ok: false, reason: 'Already done.' };
  const label = target === 'independents' ? 'the independents' : s.parties.find((x) => x.id === target)?.name ?? 'a party';
  if (!spendCapital(s, COST.favour, `Called in favours with ${label}`)) return { ok: false, reason: `Needs ${COST.favour} political capital.` };
  round.favours.push(target);
  refreshVote(s);
  return { ok: true };
}

export function keepDeal(s: GameState, id: string, free = false): { ok: boolean; reason?: string } {
  const p = parliament(s);
  const d = p.deals.find((x) => x.id === id);
  if (!d || d.status !== 'open') return { ok: false };
  if (!free && !spendCapital(s, COST.honour, `Kept a promise to ${charOf(s, d.charId)?.name ?? 'a colleague'}`)) return { ok: false, reason: `Needs ${COST.honour} political capital.` };
  d.status = 'kept';
  const c = charOf(s, d.charId);
  if (c) {
    c.relationship = clamp(c.relationship + 8, -100, 100);
    p.grievance[c.id] = clamp((p.grievance[c.id] ?? 0) - 20, 0, 60);
  }
  return { ok: true };
}

export function restoreWhip(s: GameState, charId: string) {
  const p = parliament(s);
  p.removed = p.removed.filter((x) => x !== charId);
  const c = charOf(s, charId);
  if (c) c.relationship = clamp(c.relationship + 6, -100, 100);
  refreshVote(s);
}

/** Who and what can still be done about a particular count. */
export function favourTargets(s: GameState): { id: string; label: string; seats: number }[] {
  const pf = s.gov.preflight;
  const round = currentRound(s);
  const out: { id: string; label: string; seats: number }[] = [];
  const ind = independentSeats(s);
  if (ind > 0 && !round.favours.includes('independents')) out.push({ id: 'independents', label: 'Independents and small parties', seats: ind });
  if (pf) {
    const indIds = independentBloc(s);
    for (const [id, st] of Object.entries(pf.vote.byParty)) {
      const small = (s.gov.seats[id] ?? 0) <= s.country.seats * 0.06;
      if (st === 'yes' || (st === 'no' && !small) || s.gov.governing.includes(id) || indIds.has(id) || round.favours.includes(id)) continue;
      const party = s.parties.find((x) => x.id === id);
      if (party) out.push({ id, label: party.name, seats: s.gov.seats[id] ?? 0 });
    }
  }
  return out;
}

// ------------------------------------------------------------------ after the vote

/** Promises that fell due without being kept turn into resentment. Returns notes for the results screen. */
export function breakOverdueDeals(s: GameState): string[] {
  const p = parliament(s);
  const notes: string[] = [];
  for (const d of p.deals) {
    if (d.status !== 'open' || d.dueYear > s.year) continue;
    d.status = 'broken';
    const c = charOf(s, d.charId);
    if (!c) continue;
    c.relationship = clamp(c.relationship - 20, -100, 100);
    p.grievance[c.id] = clamp((p.grievance[c.id] ?? 0) + 25, 0, 60);
    if (c.factionId) p.anger[c.factionId] = clamp((p.anger[c.factionId] ?? 0) + 5, 0, 30);
    s.gov.partyUnity = clamp(s.gov.partyUnity - 3, 5, 95);
    remember(s, c.id, `${s.year}: ${s.player.name} broke the promise of ${d.text.toLowerCase()}`);
    notes.push(`${c.name} says you broke your promise of ${d.text.toLowerCase()}.`);
  }
  return notes;
}

/** Coalition stability, party unity and rival ambition after the year's vote (replaces the old inline block). */
export function settleCoalitionAndParty(s: GameState, defeated: boolean): string[] {
  const pf = s.gov.preflight;
  const round = currentRound(s);
  const notes: string[] = [];
  const overruled = pf?.overruled ?? [];
  const breaches = pf?.coalition.filter((c) => c.redLineBreached) ?? [];
  const hard = breaches.filter((b) => !overruled.includes(b.partyId)).length;
  const waived = breaches.length - hard;
  let stab = hard || waived ? -22 * hard - 8 * waived : 4;
  if (defeated) stab -= 10;
  if (round.forced && s.gov.governing.length > 1) stab -= 3;
  s.gov.coalitionStability = clamp(s.gov.coalitionStability + stab, 0, 100);
  const p = parliament(s);
  const removedNow = p.removed.length;
  let unity = (s.approval - 40) * 0.25 - Math.min(4, (pf?.vote.rebels ?? 0) * 0.3) - removedNow * 2;
  if (round.forced) {
    unity -= 5;
    for (const r of rebelRoster(s)) {
      if (r.stance !== 'yes' && r.char.factionId) p.anger[r.char.factionId] = clamp((p.anger[r.char.factionId] ?? 0) + 3, 0, 30);
      if (r.stance !== 'yes') r.char.relationship = clamp(r.char.relationship - 4, -100, 100);
    }
    notes.push('You whipped the vote through. The backbenches have noticed what it cost.');
  }
  if (defeated) unity -= 6;
  s.gov.partyUnity = clamp(s.gov.partyUnity + unity, 5, 95);
  for (const c of rivals(s)) c.ambition = clamp(c.ambition + (s.approval < 35 ? 6 : -2) + (defeated ? 8 : 0), 0, 100);
  // anger fades slowly
  for (const k of Object.keys(p.anger)) p.anger[k] = Math.max(0, round_(p.anger[k] * 0.8));
  for (const k of Object.keys(p.grievance)) p.grievance[k] = Math.max(0, round_(p.grievance[k] * 0.9));
  notes.push(...breakOverdueDeals(s));
  return notes;
}

/** Leadership pressure and possible collapse after losing the vote. */
export function defeatAftermath(s: GameState): string[] {
  const pf = s.gov.preflight;
  const notes: string[] = [];
  const v = pf?.vote;
  const total = s.country.seats;
  for (const c of rivals(s)) c.ambition = clamp(c.ambition + 6, 0, 100);
  s.career.mpSupport = clamp(round(s.career.mpSupport - 6, 1), 5, 95);
  const margin = v ? v.no - v.yes : 0;
  const short = governingSeats(s) < majorityNeeded(s);
  const bigLoss = margin >= Math.round(total * 0.03);
  const shaky = s.gov.coalitionStability < 45 && s.gov.governing.length > 1;
  if (short || bigLoss || shaky) {
    s.gov.confidenceDue = true;
    notes.push(v ? `You lost the vote ${v.yes} to ${v.no}. ${short ? 'You do not command a majority, so the opposition has tabled a motion of no confidence.' : 'The margin is too big to shrug off and the opposition has tabled a motion of no confidence.'}` : 'The opposition has tabled a motion of no confidence.');
  } else {
    const top = rivals(s).sort((a, b) => b.ambition - a.ambition)[0];
    notes.push(v ? `You lost the vote ${v.yes} to ${v.no}. The house is not ready to bring you down, but ${top?.name ?? 'a senior colleague'} is counting heads in your own party.` : 'Leadership rivals are counting heads.');
    if (top && top.ambition > 70 && makeRng(s.seed, `defeat-${s.year}`).chance(0.5)) s.gov.challengeDue = true;
  }
  return notes;
}

// ------------------------------------------------------------------ capital earning

export function earnYearlyCapital(s: GameState, passed: boolean, forced: boolean, contested = true) {
  if (passed && !forced) addCapital(s, contested ? 3 : 1, contested ? 'Won a contested vote in the house' : 'Won the vote in the house');
  if (s.approval >= 55) addCapital(s, 2.5, 'High approval');
  else if (s.approval >= 45) addCapital(s, 1, 'Steady approval');
  else if (s.approval < 30) addCapital(s, -2, 'Low approval drains your standing');
  if (s.capital > 75) addCapital(s, -2, 'Unspent standing fades');
}

export const capitalBand = (n: number) => (n >= 70 ? 'Strong' : n >= 40 ? 'Adequate' : n >= 15 ? 'Thin' : 'Spent');

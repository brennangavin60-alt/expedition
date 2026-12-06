import type { Character, Party, Region } from '../../shared/types';
import { majority, normaliseShares, rawShares, type PollContext } from '../engine/politics';
import type { GameState } from './state';
import { systemContext } from './systems';

export const playerParty = (s: GameState): Party => s.parties.find((p) => p.id === s.playerPartyId) ?? s.parties[0];
export const partyById = (s: GameState, id: string): Party | undefined => s.parties.find((p) => p.id === id);
export const homeRegion = (s: GameState): Region => s.country.regions.find((r) => r.id === s.player.regionId) ?? s.country.regions[0];
export const isLeader = (s: GameState) => s.rung === 'leader' || s.rung === 'head';
export const isHead = (s: GameState) => s.rung === 'head';

export function tickLabel(s: Pick<GameState, 'phase' | 't' | 'year'>): string {
  if (s.phase === 'career') return `${s.t % 2 === 0 ? 'Spring' : 'Autumn'} ${s.year}`;
  return String(s.year);
}

export function pollContext(s: GameState): PollContext {
  return {
    parties: s.parties,
    publicLean: s.country.publicLean,
    governing: s.gov.governing,
    govApproval: s.gov.inPower ? s.approval : governmentApprovalAI(s),
    playerPartyId: s.playerPartyId,
    playerApproval: s.approval,
    playerIsLeader: isLeader(s),
    calib: s.calib,
    momentum: s.momentum,
  };
}

/** When an AI runs the country, its approval drifts with the economy. */
export function governmentApprovalAI(s: GameState): number {
  const i = s.indicators;
  const b = s.country.baseline;
  const v = 38 + (i.gdp_growth - b.gdp_growth) * 2 - (i.unemployment - b.unemployment) * 2.5 - Math.max(0, i.inflation - 3) * 1.2;
  return Math.max(15, Math.min(65, v));
}

export function currentShares(s: GameState): Record<string, number> {
  return normaliseShares(rawShares(pollContext(s)));
}

export function latestPoll(s: GameState): Record<string, number> {
  return s.polls.length ? s.polls[s.polls.length - 1].shares : currentShares(s);
}

export function governingSeats(s: GameState): number {
  return s.gov.governing.reduce((n, id) => n + (s.gov.seats[id] ?? 0), 0);
}

export const majorityNeeded = (s: GameState) => majority(s.country.seats);

export function chars(s: GameState, role: Character['role']): Character[] {
  return s.characters.filter((c) => c.role === role && c.active);
}

export function oppositionLeader(s: GameState): Character | undefined {
  if (!s.gov.inPower) return undefined;
  const opp = s.parties
    .filter((p) => !s.gov.governing.includes(p.id))
    .sort((a, b) => (s.gov.seats[b.id] ?? 0) - (s.gov.seats[a.id] ?? 0))[0];
  return s.characters.find((c) => c.active && c.partyId === opp?.id && (c.role === 'opposition_leader' || c.role === 'other_leader'));
}

/** Leader of the government when the player is not running it. */
export function headOfGovernment(s: GameState): Character | undefined {
  const lead = s.gov.governing[0];
  return s.characters.find((c) => c.active && c.partyId === lead && (c.role === 'other_leader' || c.role === 'party_leader' || c.role === 'opposition_leader'));
}

export function leaderOf(s: GameState, partyId: string): Character | undefined {
  return s.characters.find((c) => c.active && c.partyId === partyId && ['other_leader', 'party_leader', 'opposition_leader', 'coalition_partner'].includes(c.role));
}

export function rivals(s: GameState): Character[] {
  return s.characters.filter((c) => c.active && c.role === 'rival' && c.partyId === s.playerPartyId);
}

export function fmtMoney(s: GameState, bn: number): string {
  const c = s.country.currency;
  if (Math.abs(bn) >= 1000) return `${c}${(bn / 1000).toFixed(1)}tn`;
  if (Math.abs(bn) >= 10) return `${c}${Math.round(bn)}bn`;
  if (Math.abs(bn) >= 1) return `${c}${bn.toFixed(1)}bn`;
  return `${c}${Math.round(bn * 1000)}m`;
}

/** Compact state summary sent to the AI with most calls. */
export function aiContext(s: GameState) {
  const pp = playerParty(s);
  const shares = latestPoll(s);
  return {
    country: s.country.name,
    year: s.year,
    custom: !!s.country.custom,
    backstory: s.country.backstory,
    system: `${s.country.system}, ${s.country.electoral === 'pr' ? 'proportional representation' : 'first-past-the-post'}`,
    titles: s.country.titles,
    currency: s.country.currency,
    gdp_bn_usd: s.country.gdpBn,
    indicators: s.indicators,
    budget: s.budget,
    player: {
      name: s.player.name,
      office: s.office,
      party: pp.name,
      background: s.player.background,
      beliefs: s.player.beliefs,
      ratings: s.player.ratings,
      approval: s.approval,
      in_power: s.gov.inPower,
    },
    parties: s.parties.map((p) => ({ id: p.id, name: p.name, econ: p.econ, social: p.social, poll: shares[p.id], seats: s.gov.seats[p.id] ?? 0, governing: s.gov.governing.includes(p.id) })),
    groups: s.groups,
    pledges: s.gov.pledges.filter((p) => (p.status === 'open' || p.status === 'in_progress')).map((p) => p.text),
    recent_decisions: s.decisions.slice(-6).map((d) => `${d.year}: ${d.summary}`),
    scandals: s.scandals.slice(-3).map((x) => `${x.year}: ${x.title}`),
    difficulty: s.difficulty,
    /** facts contributed by game systems (markets, cabinet, storylines…) */
    ...systemContext(s),
  };
}

export function charBrief(c: Character) {
  return {
    id: c.id,
    name: c.name,
    title: c.title,
    role: c.role,
    personality: c.personality,
    voice: c.voice,
    econ: c.econ,
    social: c.social,
    relationship_with_player: c.relationship,
    red_lines: c.redLines,
    memory: c.memory.slice(-8),
    outlet: c.outlet,
  };
}

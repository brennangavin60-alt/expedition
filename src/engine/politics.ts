import type { Budget, Country, GroupKey, Indicators, Party, Ratings, Region } from '../../shared/types';
import { GROUP_KEYS, GROUP_WEIGHTS } from '../../shared/types';
import { clamp, round } from './rng';

/** Where each voter group sits: [economic left/right, social progressive/conservative]. */
export const GROUP_POS: Record<GroupKey, [number, number]> = {
  young: [-25, -40],
  pensioners: [10, 30],
  farmers: [30, 45],
  business: [55, 5],
  public_sector: [-40, -15],
  renters: [-35, -25],
  homeowners: [25, 15],
  students: [-45, -55],
};

export function partyFit(party: { econ: number; social: number }, g: GroupKey, lean = 0): number {
  const [ge, gs] = GROUP_POS[g];
  const d = Math.hypot(party.econ - (ge + lean * 0.4), (party.social - (gs + lean * 0.3)) * 0.8);
  return d;
}

/** Partisan resting point for a group's view of a party leader, before events. */
export function restingApproval(party: { econ: number; social: number }, g: GroupKey, ratings: Ratings, lean: number): number {
  const fit = 62 - partyFit(party, g, lean) * 0.32;
  const personal = (ratings.trust - 50) * 0.18 + (ratings.competence - 50) * 0.18 + (ratings.likeability - 50) * 0.12;
  return clamp(fit + personal, 8, 85);
}

export function overallApproval(groups: Record<GroupKey, number>): number {
  let s = 0;
  let w = 0;
  for (const g of GROUP_KEYS) {
    s += groups[g] * GROUP_WEIGHTS[g];
    w += GROUP_WEIGHTS[g];
  }
  return round(s / w, 1);
}

/** How each group feels the economy and the budget this year. */
export function economicMood(prev: Indicators, next: Indicators, prevB: Budget, nextB: Budget, base: Indicators): Record<GroupKey, number> {
  const d = (k: keyof Indicators) => next[k] - prev[k];
  const ds = (k: keyof Budget['spending']) => nextB.spending[k] - prevB.spending[k];
  const dt = (k: keyof Budget['taxes']) => nextB.taxes[k] - prevB.taxes[k];
  const inflPain = Math.max(0, next.inflation - 3) * 0.6 + d('inflation') * 0.5;
  // voters judge levels as well as changes: sustained strong growth and low unemployment keep paying, a slump keeps costing
  const level = 0.15 * (next.gdp_growth - 2) - 0.25 * (next.unemployment - base.unemployment);
  const generic = d('gdp_growth') * 0.6 - d('unemployment') * 1.4 - inflPain + level;
  return {
    young: generic * 0.6 - d('unemployment') * 0.8 - d('emigration') * 0.5 - Math.max(0, next.house_prices - 4) * 0.25 + ds('housing') * 4 + ds('education') * 2,
    pensioners: generic * 0.5 - inflPain * 0.8 + ds('welfare') * 2.5 + ds('health') * 3 - dt('vat') * 0.6,
    farmers: generic * 0.6 - ds('climate') * 3 + ds('infrastructure') * 1.5 - dt('vat') * 0.3,
    business: generic + d('gdp_growth') * 0.8 - dt('corporate_tax') * 0.9 - dt('income_tax') * 0.3 - Math.max(0, next.deficit - 5) * 0.4,
    public_sector: generic * 0.5 + (ds('health') + ds('education')) * 4 + ds('welfare') * 1 - inflPain * 0.5,
    renters: generic * 0.5 - Math.max(0, next.house_prices - 3) * 0.35 - inflPain * 0.6 + ds('housing') * 6 - dt('vat') * 0.4,
    homeowners: generic * 0.7 + clamp(d('house_prices'), -6, 6) * 0.3 - dt('income_tax') * 0.4 - (next.unemployment - base.unemployment) * 0.2,
    students: generic * 0.4 - d('unemployment') * 0.6 + ds('education') * 5 - d('emigration') * 0.3 + ds('housing') * 2,
  };
}

export interface ApprovalUpdate {
  prev: Record<GroupKey, number>;
  decisionDeltas: Partial<Record<GroupKey, number>>;
  mood: Record<GroupKey, number>;
  party: { econ: number; social: number };
  ratings: Ratings;
  lean: number;
  yearsInPower: number;
  scandal: number;
}

/** Annual group approval update: decisions + economy + scandal, pulled gently back to the partisan resting point. */
export function updateGroups(u: ApprovalUpdate): Record<GroupKey, number> {
  const out = {} as Record<GroupKey, number>;
  const fatigue = u.yearsInPower > 1 ? Math.min(2.4, 0.6 * (u.yearsInPower - 1)) : 0;
  for (const g of GROUP_KEYS) {
    const rest = restingApproval(u.party, g, u.ratings, u.lean) - fatigue * 2;
    const dec = clamp(u.decisionDeltas[g] ?? 0, -15, 15);
    const mood = clamp(u.mood[g], -10, 10);
    const pull = (rest - u.prev[g]) * 0.2;
    out[g] = round(clamp(u.prev[g] + dec + mood + pull - fatigue - u.scandal, 3, 92), 1);
  }
  return out;
}

export function regionGroupMix(r: Region): Record<GroupKey, number> {
  const u = r.urban;
  return {
    young: 0.12 + 0.08 * u,
    pensioners: 0.24 - 0.08 * u,
    farmers: 0.1 * (1 - u) + 0.005,
    business: 0.07 + 0.03 * u,
    public_sector: 0.12,
    renters: 0.08 + 0.14 * u,
    homeowners: 0.26 - 0.08 * u,
    students: 0.03 + 0.06 * u,
  };
}

export function regionApproval(r: Region, groups: Record<GroupKey, number>, party: { econ: number }): number {
  const mix = regionGroupMix(r);
  let s = 0;
  let w = 0;
  for (const g of GROUP_KEYS) {
    s += mix[g] * groups[g];
    w += mix[g];
  }
  return round(clamp(s / w + r.lean * (party.econ / 100) * 10, 2, 95), 1);
}

/**
 * Vote intention model: each group's utility for each party, softmaxed and
 * weighted, then calibrated with per-party offsets so the start matches real polls.
 */
export interface PollContext {
  parties: Party[];
  publicLean: number;
  /** parties currently governing */
  governing: string[];
  /** approval of the government (0..100) */
  govApproval: number;
  /** id of the player's party and the player's own approval and standing */
  playerPartyId: string;
  playerApproval: number;
  playerIsLeader: boolean;
  /** per-party calibration offsets in utility units */
  calib: Record<string, number>;
  /** extra momentum per party, e.g. new party attention */
  momentum?: Record<string, number>;
}

export function rawShares(ctx: PollContext, groupMix?: Record<GroupKey, number>, regionLean = 0): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const p of ctx.parties) totals[p.id] = 0;
  const weights = groupMix ?? GROUP_WEIGHTS;
  let wsum = 0;
  for (const g of GROUP_KEYS) {
    const w = weights[g];
    wsum += w;
    const utils = ctx.parties.map((p) => {
      let u = -partyFit(p, g, ctx.publicLean / 100 * 30 + regionLean * 40) / 22 + (ctx.calib[p.id] ?? 0) + (ctx.momentum?.[p.id] ?? 0);
      if (ctx.governing.includes(p.id)) u += (ctx.govApproval - 40) / 16;
      if (p.id === ctx.playerPartyId && ctx.playerIsLeader) u += (ctx.playerApproval - 45) / 30;
      return u;
    });
    const m = Math.max(...utils);
    const ex = utils.map((u) => Math.exp(u - m));
    const z = ex.reduce((a, b) => a + b, 0);
    ctx.parties.forEach((p, i) => (totals[p.id] += (w * ex[i]) / z));
  }
  for (const k of Object.keys(totals)) totals[k] = (totals[k] / wsum) * 100;
  return totals;
}

/** Offsets so that rawShares reproduces the real starting shares. */
export function calibrate(ctx: Omit<PollContext, 'calib'>): Record<string, number> {
  const calib: Record<string, number> = {};
  for (const p of ctx.parties) calib[p.id] = 0;
  const totalShare = ctx.parties.reduce((s, p) => s + p.share, 0) || 1;
  for (let iter = 0; iter < 60; iter++) {
    const s = rawShares({ ...ctx, calib });
    for (const p of ctx.parties) {
      const target = Math.max(0.3, (p.share / totalShare) * 100);
      calib[p.id] += Math.log(target / Math.max(0.1, s[p.id])) * 0.8;
    }
  }
  return calib;
}

export function normaliseShares(s: Record<string, number>): Record<string, number> {
  const total = Object.values(s).reduce((a, b) => a + b, 0) || 1;
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(s)) out[k] = round((v / total) * 100, 1);
  return out;
}

export function majority(seats: number) {
  return Math.floor(seats / 2) + 1;
}

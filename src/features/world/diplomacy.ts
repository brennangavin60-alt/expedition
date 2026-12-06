import type { GroupKey, IndicatorKey, TradePartner } from '../../../shared/types';
import { GROUP_LABELS, INDICATOR_META } from '../../../shared/types';
import { clamp, makeRng, round, uid } from '../../engine/rng';
import type { Rng } from '../../engine/rng';
import { addNews } from '../../game/common';
import { isHead } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { addEffect, addGroupDeltas, type YearCtx } from '../../game/systems';
import { baseIssue, leaderOfPartner, partnerById, shiftRelationship } from './partners';
import type { DiplomacyIssue, IssueEffects, IssueKind, IssueOption, Negotiation, OfferDef } from './types';
import { world } from './types';

const fx = (e: Partial<IssueEffects> & { ind?: Partial<Record<IndicatorKey, number>> }): IssueEffects => ({ indicators: e.ind ?? e.indicators ?? {}, groups: e.groups ?? {}, rel: e.rel ?? 0, relOthers: e.relOthers });

export const governs = (s: GameState) => s.phase === 'government' && s.gov.inPower && isHead(s);

// ------------------------------------------------------------------ issue templates

interface Ctx {
  s: GameState;
  p: TradePartner;
  /** size of trade effects: bigger for partners we sell a lot to */
  f: number;
  rng: Rng;
  issue: string;
  demonym: string;
}

type Builder = (c: Ctx) => Omit<DiplomacyIssue, 'id' | 'year' | 'kind' | 'partnerId'>;

const r2 = (v: number) => round(v, 2);

const BUILDERS: Record<IssueKind, Builder> = {
  trade_deal: ({ p, f, issue }) => ({
    title: `Trade talks with ${p.name}`,
    brief: `${p.name} wants a deal cutting tariffs and red tape on goods and services. ${issue}. Exporters would gain; some home producers would face new competition.`,
    negotiable: true,
    options: [
      { id: 'full', label: 'Sign the full agreement', detail: 'Everything on the table, including farm produce.', effects: fx({ ind: { gdp_growth: r2(0.18 * f), inflation: r2(-0.08 * f) }, groups: { business: 3, farmers: -3.5, young: 0.8 }, rel: 10 }) },
      { id: 'limited', label: 'Sign a deal without farm produce', detail: 'Industrial goods and services only.', effects: fx({ ind: { gdp_growth: r2(0.12 * f) }, groups: { business: 1.5, farmers: -0.5 }, rel: 4 }) },
      { id: 'walk', label: 'Decline for now', detail: 'Keep today\'s terms and protect home producers.', effects: fx({ ind: { gdp_growth: r2(-0.05 * f) }, groups: { farmers: 1, business: -1 }, rel: -6 }) },
    ],
    dealEffects: fx({ ind: { gdp_growth: r2(0.2 * f), inflation: r2(-0.08 * f) }, groups: { business: 3 }, rel: 12 }),
    noDealEffects: fx({ ind: { gdp_growth: r2(-0.05 * f) }, groups: { business: -1 }, rel: -6 }),
    offers: [
      { id: 'ag', type: 'concede', label: 'Open farm quotas', detail: 'Larger duty-free quotas for their farm produce.', gen: 2, cost: { groups: { farmers: -3 } } },
      { id: 'std', type: 'concede', label: 'Align product standards', detail: 'Accept their standards and drop duplicate testing.', gen: 1.6, cost: { groups: { business: -1 } } },
      { id: 'proc', type: 'sweeten', label: 'Open public contracts', detail: 'Let their firms bid for state contracts.', gen: 1.5, cost: { groups: { public_sector: -1.5 } } },
      { id: 'fund', type: 'trade', label: 'Offer a joint investment fund', detail: 'Co-fund infrastructure that both sides use.', gen: 1.2, cost: { indicators: { deficit: 0.08 } } },
      { id: 'hold', type: 'hold', label: 'Hold the line', detail: 'Say you have gone as far as you can.', gen: 0 },
      { id: 'walkout', type: 'threaten', label: 'Threaten to walk away', detail: 'Risky: it works only if they need this deal as much as you do.', gen: 0 },
    ],
  }),
  tariff_dispute: ({ p, f, issue }) => ({
    title: `${p.name} threatens tariffs`,
    brief: `${p.name} says our exporters are being unfairly helped and will put duties on a range of goods within months. ${issue}.`,
    negotiable: true,
    options: [
      { id: 'retaliate', label: 'Retaliate with matching duties', detail: 'Hit their exports to us at the same rate.', effects: fx({ ind: { gdp_growth: r2(-0.18 * f), inflation: r2(0.22 * f) }, groups: { business: -2, farmers: -1 }, rel: -14 }) },
      { id: 'compensate', label: 'Absorb it and compensate exporters', detail: 'Direct support for the firms that lose sales.', effects: fx({ ind: { gdp_growth: r2(-0.08 * f), deficit: r2(0.12 * f) }, groups: { business: 1.5 }, rel: -3 }) },
      { id: 'concede', label: 'Make a quiet concession', detail: 'Drop the measure they complain about and ask them to hold off.', effects: fx({ ind: { gdp_growth: r2(-0.03 * f) }, groups: { business: -0.5, public_sector: -0.5 }, rel: 6 }) },
    ],
    dealEffects: fx({ ind: { gdp_growth: r2(-0.02 * f) }, groups: {}, rel: 8 }),
    noDealEffects: fx({ ind: { gdp_growth: r2(-0.2 * f), inflation: r2(0.2 * f) }, groups: { business: -2 }, rel: -10 }),
    offers: [
      { id: 'quota', type: 'concede', label: 'Accept an export quota', detail: 'Cap our shipments of the goods in question.', gen: 2, cost: { indicators: { gdp_growth: -0.04 }, groups: { business: -1 } } },
      { id: 'probe', type: 'concede', label: 'Drop our anti-dumping case', detail: 'Withdraw the complaint we filed against their exporters.', gen: 1.5, cost: { groups: { business: -1 } } },
      { id: 'audit', type: 'sweeten', label: 'Offer a joint subsidy audit', detail: 'Open our books on state aid to an independent panel.', gen: 1.3 },
      { id: 'fund', type: 'trade', label: 'Fund compliance costs', detail: 'Help their importers meet our rules.', gen: 1.1, cost: { indicators: { deficit: 0.06 } } },
      { id: 'hold', type: 'hold', label: 'Hold the line', detail: 'Say the measures are lawful and will stay.', gen: 0 },
      { id: 'walkout', type: 'threaten', label: 'Threaten counter-tariffs', detail: 'Works only if they have more to lose than you do.', gen: 0 },
    ],
  }),
  migration: ({ p, f, issue }) => ({
    title: `Migration agreement with ${p.name}`,
    brief: `${p.name} proposes a deal on asylum processing, returns and resettlement, with money attached. ${issue}.`,
    negotiable: true,
    options: [
      { id: 'share', label: 'Accept a larger resettlement share', detail: 'More arrivals, more funding, a better working relationship.', effects: fx({ ind: { emigration: r2(-0.35 * f), gdp_growth: r2(0.05 * f) }, groups: { renters: -1.5, business: 1.5 }, rel: 10 }) },
      { id: 'funds', label: 'Pay into the border fund instead', detail: 'Money, not places.', effects: fx({ ind: { deficit: r2(0.1 * f) }, groups: { pensioners: 0.5 }, rel: 4 }) },
      { id: 'optout', label: 'Opt out and tighten at home', detail: 'Keep control of numbers; expect a cool reception.', effects: fx({ ind: { emigration: r2(0.15 * f) }, groups: { business: -1.5, pensioners: 1.5 }, rel: -9 }) },
    ],
    dealEffects: fx({ ind: { emigration: r2(-0.2 * f) }, groups: { business: 1 }, rel: 9 }),
    noDealEffects: fx({ ind: {}, groups: { pensioners: 0.5 }, rel: -6 }),
    offers: [
      { id: 'places', type: 'concede', label: 'Take a larger quota', detail: 'Accept more resettlement places than today.', gen: 2, cost: { groups: { renters: -1.2 }, indicators: { emigration: -0.15 } } },
      { id: 'funds', type: 'sweeten', label: 'Add to the border fund', detail: 'A larger contribution to joint processing.', gen: 1.4, cost: { indicators: { deficit: 0.07 } } },
      { id: 'visas', type: 'trade', label: 'Create a skilled visa route', detail: 'Legal routes for workers in shortage jobs.', gen: 1.2, cost: { groups: { pensioners: -0.5 } } },
      { id: 'returns', type: 'trade', label: 'Speed up returns', detail: 'Faster decisions and removals for failed claims.', gen: 1, cost: { indicators: { deficit: 0.04 } } },
      { id: 'hold', type: 'hold', label: 'Hold the line', detail: 'Say current commitments are what you can deliver.', gen: 0 },
      { id: 'walkout', type: 'threaten', label: 'Threaten to opt out', detail: 'Risky if they think you need the funding.', gen: 0 },
    ],
  }),
  sanctions: ({ p, f }) => ({
    title: `Sanctions vote: ${p.name} wants us on board`,
    brief: `${p.name} is assembling sanctions on a state that seized part of a neighbour. It wants a yes before the summit. Energy and trade with the target would be hit on both sides.`,
    negotiable: false,
    options: [
      { id: 'join', label: 'Join the full package', detail: 'Financial and trade measures, with the rest of the group.', effects: fx({ ind: { gdp_growth: r2(-0.14 * f), inflation: r2(0.2 * f) }, groups: { business: -1.5, pensioners: -0.5 }, rel: 12, relOthers: 2 }) },
      { id: 'partial', label: 'Join the financial measures only', detail: 'Freeze assets, but keep energy and goods trade open.', effects: fx({ ind: { gdp_growth: r2(-0.05 * f), inflation: r2(0.06 * f) }, groups: {}, rel: 5 }) },
      { id: 'abstain', label: 'Abstain', detail: 'Say you will review the case in a year.', effects: fx({ ind: {}, groups: { business: 0.5 }, rel: -8, relOthers: -1 }) },
    ],
  }),
  investment: ({ p, f }) => ({
    title: `${p.name} proposes a large investment`,
    brief: `A state-backed investor from ${p.name} wants to build a plant and a data centre here and asks for tax relief and a faster planning route.`,
    negotiable: true,
    options: [
      { id: 'full', label: 'Accept with relief and fast-track', detail: 'Tax relief for ten years and a streamlined permit.', effects: fx({ ind: { gdp_growth: r2(0.2 * f), deficit: r2(0.08 * f) }, groups: { business: 2, homeowners: -1 }, rel: 8 }) },
      { id: 'jobs', label: 'Accept with local-jobs conditions', detail: 'Local hiring and supplier targets, no tax relief.', effects: fx({ ind: { gdp_growth: r2(0.1 * f) }, groups: { public_sector: 0.8, business: 0.5 }, rel: 3 }) },
      { id: 'decline', label: 'Decline', detail: 'Keep the land and the tax base.', effects: fx({ ind: { gdp_growth: r2(-0.03 * f) }, groups: { business: -1 }, rel: -5 }) },
    ],
    dealEffects: fx({ ind: { gdp_growth: r2(0.18 * f) }, groups: { business: 1.5 }, rel: 8 }),
    noDealEffects: fx({ ind: { gdp_growth: r2(-0.03 * f) }, groups: { business: -1 }, rel: -5 }),
    offers: [
      { id: 'tax', type: 'concede', label: 'Offer ten years of tax relief', detail: 'A holiday on corporate tax for the new plant.', gen: 2, cost: { indicators: { deficit: 0.08 } } },
      { id: 'permit', type: 'sweeten', label: 'Fast-track the planning permit', detail: 'A single decision in six months.', gen: 1.5, cost: { groups: { homeowners: -1 } } },
      { id: 'grid', type: 'trade', label: 'Guarantee grid capacity', detail: 'Promise connection to the grid by a fixed date.', gen: 1.2, cost: { indicators: { deficit: 0.05 } } },
      { id: 'jobs', type: 'trade', label: 'Ask for local-jobs targets', detail: 'Local hiring in return for the relief.', gen: -0.4, cost: { groups: { public_sector: 1.5 } } },
      { id: 'hold', type: 'hold', label: 'Hold the line', detail: 'Say the offer is the offer.', gen: 0 },
      { id: 'walkout', type: 'threaten', label: 'Say you have other bidders', detail: 'Works only if they really want this site.', gen: 0 },
    ],
  }),
  security: ({ p }) => ({
    title: `${p.name} asks for more on defence`,
    brief: `${p.name} wants a firmer commitment to joint defence: more spending, more exercises, and a place in a shared procurement scheme.`,
    negotiable: false,
    options: [
      { id: 'raise', label: 'Raise defence spending this year', detail: 'About 0.2% of GDP more, borrowed if need be.', effects: fx({ ind: { deficit: 0.2, gdp_growth: 0.03 }, groups: { young: -0.8, public_sector: 0.5 }, rel: 10 }) },
      { id: 'kind', label: 'Offer facilities and training instead', detail: 'Bases, ports and exercises, no new money.', effects: fx({ ind: { deficit: 0.04 }, groups: { pensioners: 0.3 }, rel: 4 }) },
      { id: 'refuse', label: 'Refuse', detail: 'Say spending priorities are for the house to decide.', effects: fx({ ind: {}, groups: { young: 0.5 }, rel: -9 }) },
    ],
  }),
  budget_row: ({ p, f, issue }) => ({
    title: `${p.name} budget round`,
    brief: `${p.name} is setting its next multi-year budget. Net contributors are being asked for more, and ${issue.toLowerCase()}.`,
    negotiable: true,
    options: [
      { id: 'pay', label: 'Accept the higher contribution', detail: 'Pay up and keep the goodwill.', effects: fx({ ind: { deficit: r2(0.12 * f) }, groups: { farmers: 1 }, rel: 8 }) },
      { id: 'rebate', label: 'Demand a rebate', detail: 'Refuse to pay more unless the formula changes.', effects: fx({ ind: { deficit: r2(-0.04 * f) }, groups: { pensioners: 1, farmers: -1.5 }, rel: -10 }) },
      { id: 'reform', label: 'Back a reform of farm and regional funds', detail: 'Ask for spending to be redirected rather than raised.', effects: fx({ ind: { deficit: r2(0.03 * f) }, groups: { farmers: -2, young: 0.8 }, rel: 2 }) },
    ],
    dealEffects: fx({ ind: { deficit: r2(0.04 * f) }, groups: {}, rel: 9 }),
    noDealEffects: fx({ ind: { deficit: r2(0.1 * f) }, groups: { farmers: -0.5 }, rel: -7 }),
    offers: [
      { id: 'pay', type: 'concede', label: 'Agree a bigger contribution', detail: 'Raise our share of the budget.', gen: 2, cost: { indicators: { deficit: 0.08 } } },
      { id: 'farm', type: 'concede', label: 'Accept farm payment cuts', detail: 'Trim direct payments to farmers.', gen: 1.7, cost: { groups: { farmers: -2.5 } } },
      { id: 'borrow', type: 'trade', label: 'Back joint borrowing', detail: 'Support a common fund for investment.', gen: 1.2 },
      { id: 'hold', type: 'hold', label: 'Hold the line', detail: 'Say the formula is unfair as it stands.', gen: 0 },
      { id: 'walkout', type: 'threaten', label: 'Threaten a veto', detail: 'Works only if they need unanimity.', gen: 0 },
    ],
  }),
};

// ------------------------------------------------------------------ choosing and scheduling issues

function eligible(s: GameState, p: TradePartner): { kind: IssueKind; w: number }[] {
  const out: { kind: IssueKind; w: number }[] = [];
  const big = p.tradeShare >= 8;
  if (p.member) {
    out.push({ kind: 'budget_row', w: 1.2 });
    if (p.id === 'eu' && s.year >= 2000) out.push({ kind: 'security', w: 0.35 });
    out.push({ kind: 'migration', w: 1 });
    out.push({ kind: 'sanctions', w: 0.5 });
    return out;
  }
  if (big && p.relationship > -45) out.push({ kind: 'trade_deal', w: 1 + Math.max(0, p.relationship) / 80 });
  if (big) out.push({ kind: 'tariff_dispute', w: 0.7 + Math.max(0, -p.relationship) / 40 + (p.id === 'china' || p.id === 'us' ? 0.4 : 0) });
  if (p.kind === 'bloc' || ['uk', 'turkey', 'ukraine', 'brazil', 'norway', 'korea'].includes(p.id)) out.push({ kind: 'migration', w: 0.6 });
  if (['us', 'eu', 'uk', 'namerica', 'indopac', 'norway'].includes(p.id)) out.push({ kind: 'sanctions', w: 0.45 }, { kind: 'security', w: s.year >= 2000 ? 0.3 : 0.1 });
  if (p.relationship > 0 && p.id !== 'uk') out.push({ kind: 'investment', w: 0.7 });
  if (!out.length) out.push({ kind: 'trade_deal', w: 0.5 });
  return out;
}

export function buildIssue(s: GameState, p: TradePartner, kind: IssueKind, rng: Rng): DiplomacyIssue {
  const f = clamp((p.exposure ?? 10) / 12, 0.35, 1.8);
  const b = BUILDERS[kind]({ s, p, f, rng, demonym: s.country.demonym, issue: baseIssue(s, p.id) });
  return { id: uid('dip'), year: s.year, kind, partnerId: p.id, ...b };
}

/**
 * Sets up this year's summits and disputes. Idempotent per year. Roughly one a year, a second one now and
 * then, never the same partner and kind in consecutive years.
 */
export function prepareDiplomacy(s: GameState) {
  const w = world(s);
  const d = w.diplomacy;
  if (d.preparedYear === s.year) return;
  d.preparedYear = s.year;
  d.neg = undefined;
  // relationships drift back towards where they started
  for (const p of s.partners) {
    const base = p.baseline ?? 0;
    shiftRelationship(s, p.id, (base - p.relationship) * 0.15);
  }
  if (!governs(s)) return;
  const rng = makeRng(s.seed, `dip-${s.year}`);
  const count = rng.chance(0.8) ? (rng.chance(0.22) ? 2 : 1) : 0;
  const recent = d.issues.filter((i) => i.year >= s.year - 2);
  const pool = s.partners.flatMap((p) => eligible(s, p).map((e) => ({ p, kind: e.kind, w: e.w * (0.5 + p.tradeShare / 25) })));
  for (let n = 0; n < count; n++) {
    const picks = pool.filter((x) => !recent.some((i) => i.partnerId === x.p.id && i.kind === x.kind) && !d.issues.some((i) => i.year === s.year && (i.partnerId === x.p.id || i.kind === x.kind)));
    if (!picks.length) break;
    let r = rng.next() * picks.reduce((t, x) => t + x.w, 0);
    let chosen = picks[0];
    for (const x of picks) {
      r -= x.w;
      if (r <= 0) {
        chosen = x;
        break;
      }
    }
    const issue = buildIssue(s, chosen.p, chosen.kind, rng);
    d.issues.push(issue);
    chosen.p.issue = issue.title;
  }
  d.issues = d.issues.slice(-16);
}

export const issuesOf = (s: GameState, year = s.year) => world(s).diplomacy.issues.filter((i) => i.year === year);
export const openIssues = (s: GameState) => issuesOf(s).filter((i) => !i.resolved);

// ------------------------------------------------------------------ resolving

function applyRel(s: GameState, issue: DiplomacyIssue, e: IssueEffects) {
  shiftRelationship(s, issue.partnerId, e.rel);
  if (e.relOthers) for (const p of s.partners) if (p.id !== issue.partnerId) shiftRelationship(s, p.id, e.relOthers);
}

export function resolveIssue(s: GameState, issueId: string, optionId: string) {
  const issue = world(s).diplomacy.issues.find((i) => i.id === issueId);
  const opt = issue?.options.find((o) => o.id === optionId);
  if (!issue || !opt || issue.resolved) return;
  issue.resolved = { optionId, label: opt.label, how: 'chosen', effects: opt.effects, year: s.year };
  applyRel(s, issue, opt.effects);
  settleLine(s, issue, opt.label, opt.effects.rel);
}

function settleLine(s: GameState, issue: DiplomacyIssue, label: string, rel: number) {
  const p = partnerById(s, issue.partnerId);
  if (p) p.issue = `${issue.title}: ${label.toLowerCase()} (${s.year})`;
  addNews(s, 'Foreign Office', `${issue.title}: ${label.toLowerCase()}.`, rel >= 4 ? 'good' : rel <= -4 ? 'bad' : 'neutral');
}

// ------------------------------------------------------------------ negotiation engine

export const MAX_ROUNDS = 4;

export function startNegotiation(s: GameState, issueId: string): Negotiation | undefined {
  const w = world(s);
  const issue = w.diplomacy.issues.find((i) => i.id === issueId);
  if (!issue || issue.resolved || !issue.negotiable || !issue.offers) return;
  const p = partnerById(s, issue.partnerId);
  if (!p) return;
  const leader = leaderOfPartner(s, p);
  const toughness = ((leader?.ambition ?? 60) - 60) / 40;
  const threshold = round(clamp(4.6 - p.relationship / 30 + toughness - (p.tradeShare >= 30 ? 0.3 : 0), 2.5, 7), 1);
  const neg: Negotiation = { issueId, partnerId: p.id, round: 0, maxRounds: MAX_ROUNDS, score: 0, threshold, lines: [], costs: fx({}), used: [] };
  w.diplomacy.neg = neg;
  return neg;
}

export const offerById = (issue: DiplomacyIssue, id: string) => issue.offers?.find((o) => o.id === id);

/** A typed offer, read by keywords when the AI is offline. */
export function classifyText(text: string): { type: OfferDef['type']; gen: number; tag: string } {
  const t = text.toLowerCase();
  if (/walk (away|out)|retaliat|veto|counter.?tariff|other bidders|opt out|or else|ultimatum/.test(t)) return { type: 'threaten', gen: 0, tag: 'Pressure' };
  if (/refuse|no deal|won't|will not|hold|not moving|final offer|take it or leave/.test(t)) return { type: 'hold', gen: 0, tag: 'Holding firm' };
  if (/open|accept|agree|drop|lower|cut|waive|allow|concede|quota|align|match/.test(t)) return { type: 'concede', gen: 1.4, tag: 'A concession' };
  if (/fund|invest|support|help|grant|pay|contribut|share/.test(t)) return { type: 'sweeten', gen: 1.1, tag: 'A sweetener' };
  return { type: 'trade', gen: 0.7, tag: 'A proposal' };
}

export interface OfferResult {
  gain: number;
  /** how the leader should sound */
  signal: 'close' | 'moving' | 'far' | 'cold';
  tag: string;
  type: OfferDef['type'];
}

/** Applies one player offer (a preset or classified typed text). Does not write the leader's reply. */
export function applyOffer(s: GameState, offer: { id?: string; text?: string; gen?: number; type?: OfferDef['type']; tag?: string }): OfferResult | undefined {
  const w = world(s);
  const neg = w.diplomacy.neg;
  const issue = neg && w.diplomacy.issues.find((i) => i.id === neg.issueId);
  const p = neg && partnerById(s, neg.partnerId);
  if (!neg || !issue || !p || neg.done || neg.round >= neg.maxRounds) return;
  let gen = 0;
  let type: OfferDef['type'] = 'trade';
  let tag = 'A proposal';
  let text = offer.text ?? '';
  const def = offer.id ? offerById(issue, offer.id) : undefined;
  if (def) {
    if (neg.used.includes(def.id) && def.type !== 'hold') return;
    gen = def.gen;
    type = def.type;
    tag = def.label;
    text = text || def.label;
    neg.used.push(def.id);
    if (def.cost) {
      for (const [k, v] of Object.entries(def.cost.indicators ?? {})) neg.costs.indicators[k as IndicatorKey] = round((neg.costs.indicators[k as IndicatorKey] ?? 0) + (v as number), 2);
      for (const [k, v] of Object.entries(def.cost.groups ?? {})) neg.costs.groups[k as GroupKey] = round((neg.costs.groups[k as GroupKey] ?? 0) + (v as number), 1);
    }
  } else {
    const c = offer.type ? { type: offer.type, gen: offer.gen ?? 0, tag: offer.tag ?? 'A proposal' } : classifyText(text);
    gen = clamp(offer.gen ?? c.gen, -1, 2.2);
    type = c.type;
    tag = offer.tag ?? c.tag;
    // free-form concessions carry a vague cost at home, proportional to what they give away
    if (gen > 0.5) neg.costs.groups.business = round((neg.costs.groups.business ?? 0) - gen * 0.5, 1);
  }
  let gain = gen * (1 + p.relationship / 250);
  if (type === 'threaten') gain = p.relationship >= 15 && (p.exposure ?? 10) < 25 ? 1.8 : -1.5;
  if (type === 'hold') gain = p.relationship > 30 ? 0.2 : 0;
  neg.score = round(neg.score + gain, 2);
  neg.round += 1;
  neg.lines.push({ who: 'player', text: text.slice(0, 220), tag });
  const ratio = neg.score / neg.threshold;
  const signal: OfferResult['signal'] = gain < 0 ? 'cold' : ratio >= 0.85 ? 'close' : ratio >= 0.45 ? 'moving' : 'far';
  neg.signal = signal;
  return { gain, signal, tag, type };
}

export function addLeaderLine(s: GameState, text: string) {
  const neg = world(s).diplomacy.neg;
  if (neg) neg.lines.push({ who: 'leader', text: text.slice(0, 400) });
}

/** Ends the talks. Applies the outcome as this issue's resolution. */
export function settleNegotiation(s: GameState, leaderLine?: string): Negotiation | undefined {
  const w = world(s);
  const neg = w.diplomacy.neg;
  const issue = neg && w.diplomacy.issues.find((i) => i.id === neg.issueId);
  if (!neg || !issue || neg.done || issue.resolved) return neg;
  const deal = neg.score >= neg.threshold;
  const quality = deal ? clamp(round(0.55 + (neg.score - neg.threshold) / 5, 2), 0.55, 1) : 0;
  const base = deal ? issue.dealEffects! : issue.noDealEffects!;
  const k = deal ? quality : 1;
  const effects: IssueEffects = {
    indicators: {},
    groups: {},
    rel: round(base.rel * (deal ? 0.8 + quality * 0.4 : 1), 1),
  };
  for (const [key, v] of Object.entries(base.indicators)) effects.indicators[key as IndicatorKey] = r2((v as number) * k);
  for (const [key, v] of Object.entries(base.groups)) effects.groups[key as GroupKey] = round((v as number) * k, 1);
  if (deal) {
    // concessions only cost anything if a deal was struck
    for (const [key, v] of Object.entries(neg.costs.indicators)) effects.indicators[key as IndicatorKey] = r2((effects.indicators[key as IndicatorKey] ?? 0) + (v as number));
    for (const [key, v] of Object.entries(neg.costs.groups)) effects.groups[key as GroupKey] = round((effects.groups[key as GroupKey] ?? 0) + (v as number), 1);
  }
  const label = deal ? (quality >= 0.85 ? 'Strong deal reached' : 'Deal reached') : 'Talks ended without a deal';
  issue.resolved = { optionId: deal ? 'deal' : 'no_deal', label, how: deal ? 'negotiated' : 'no_deal', effects, quality: deal ? quality : undefined, year: s.year };
  neg.done = { deal, quality, line: leaderLine ?? '' };
  if (leaderLine) neg.lines.push({ who: 'leader', text: leaderLine.slice(0, 400) });
  applyRel(s, issue, effects);
  settleLine(s, issue, label, effects.rel);
  return neg;
}

// ------------------------------------------------------------------ chips and yearly effects

export interface Chip {
  label: string;
  value: number;
  /** sign that counts as good */
  good: boolean;
  text: string;
}

const fmt = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;

/** Labelled effect chips for one choice: growth, inflation, emigration, deficit, group approval, relationships. */
export function effectChips(e: IssueEffects, partnerName: string): Chip[] {
  const chips: Chip[] = [];
  const names: Partial<Record<IndicatorKey, string>> = { gdp_growth: 'Growth', inflation: 'Inflation', emigration: 'Net emigration', deficit: 'Deficit', unemployment: 'Unemployment' };
  for (const [k, v] of Object.entries(e.indicators)) {
    const val = v as number;
    if (Math.abs(val) < 0.005) continue;
    const meta = INDICATOR_META[k as IndicatorKey];
    const good = meta.good === 0 ? true : (val > 0 ? 1 : -1) === meta.good;
    chips.push({ label: names[k as IndicatorKey] ?? meta.label, value: val, good, text: `${names[k as IndicatorKey] ?? meta.label} ${fmt(val, 2)}${meta.unit === '%' ? ' pts' : meta.unit === '% GDP' ? ' pts of GDP' : ''}` });
  }
  for (const [k, v] of Object.entries(e.groups)) {
    const val = v as number;
    if (Math.abs(val) < 0.05) continue;
    chips.push({ label: GROUP_LABELS[k as GroupKey], value: val, good: val > 0, text: `${GROUP_LABELS[k as GroupKey]} ${fmt(val)}` });
  }
  if (Math.abs(e.rel) >= 0.5) chips.push({ label: partnerName, value: e.rel, good: e.rel > 0, text: `${partnerName} ${fmt(e.rel, 0)}` });
  return chips;
}

/** In preStep: lands the effects of this year's choices, labelled, and lets unanswered issues lapse. */
export function applyDiplomacy(s: GameState, ctx: YearCtx) {
  if (!governs(s)) return;
  const d = world(s).diplomacy;
  for (const issue of d.issues.filter((i) => i.year === ctx.year)) {
    const partner = partnerById(s, issue.partnerId);
    if (!issue.resolved) {
      const f = clamp((partner?.exposure ?? 10) / 12, 0.35, 1.8);
      const lapsed: IssueEffects = { indicators: issue.kind === 'trade_deal' || issue.kind === 'tariff_dispute' || issue.kind === 'investment' ? { gdp_growth: r2(-0.04 * f) } : {}, groups: {}, rel: -4 };
      issue.resolved = { optionId: 'lapsed', label: 'Left unanswered', how: 'lapsed', effects: lapsed, year: ctx.year };
      applyRel(s, issue, lapsed);
      if (partner) partner.issue = `${issue.title}: left unanswered (${ctx.year})`;
      ctx.notes.push(`You did not answer on "${issue.title}". ${partner?.name ?? 'They'} noticed.`);
    }
    const r = issue.resolved;
    if (!r || r.applied) continue;
    r.applied = true;
    const label = `${issue.title}: ${r.label.toLowerCase()}`;
    for (const [k, v] of Object.entries(r.effects.indicators)) if (Math.abs(v as number) >= 0.005) addEffect(ctx, k as IndicatorKey, v as number, label, 'system');
    if (Object.keys(r.effects.groups).length) addGroupDeltas(ctx, label, r.effects.groups);
    if (r.how === 'negotiated' || r.how === 'no_deal') ctx.notes.push(`${issue.title}: ${r.label.toLowerCase()}.`);
  }
  // standing relationships: warmer or cooler than at the start changes trade a little
  let total = 0;
  for (const p of s.partners) {
    const dev = p.relationship - (p.baseline ?? p.relationship);
    const e = clamp((dev / 100) * ((p.exposure ?? 10) / 60) * 0.5, -0.15, 0.15);
    if (Math.abs(e) < 0.03) continue;
    total += e;
    addEffect(ctx, 'gdp_growth', round(e, 2), `Trade relations with ${p.name}: ${dev > 0 ? 'warmer' : 'cooler'} than at the start`, 'system');
  }
  void total;
}

export function recordPartnerHistory(s: GameState) {
  for (const p of s.partners) {
    const h = (p.history ??= []);
    const last = h[h.length - 1];
    if (last?.year === s.year) last.relationship = p.relationship;
    else h.push({ year: s.year, relationship: p.relationship });
    if (h.length > 30) h.splice(0, h.length - 30);
  }
}

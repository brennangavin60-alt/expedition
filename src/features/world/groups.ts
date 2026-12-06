import type { Country, Donation, GroupKey, PressureGroup, PressureKind, Protest, Region, SpendKey, TaxKey } from '../../../shared/types';
import { GROUP_LABELS, SPEND_LABELS, TAX_LABELS } from '../../../shared/types';
import { clamp, makeRng, round, uid } from '../../engine/rng';
import { addNews } from '../../game/common';
import { playerParty } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { addCapital, addEffect, addGroupDeltas, addScandal, type YearCtx } from '../../game/systems';
import { governs } from './diplomacy';
import { world } from './types';

// ------------------------------------------------------------------ the organisations

interface GroupSpec {
  id: string;
  name: (c: Country) => string;
  kind: PressureKind;
  speaksFor: GroupKey[];
  influence: (c: Country) => number;
  /** which way the player's party leans moves the starting mood */
  mood: (p: { econ: number; social: number }) => number;
  /** a region type it is strongest in */
  base: 'urban' | 'rural';
}

const SECULAR = new Set(['sweden', 'japan', 'france', 'netherlands', 'uk', 'australia', 'germany', 'canada', 'uk-1979']);
const UNION_HEAVY: Record<string, number> = { sweden: 78, france: 68, germany: 66, italy: 66, 'uk-1979': 88, argentina: 72, 'argentina-2001': 70, greece: 66, 'greece-2010': 72, usa: 34, 'usa-2008': 34, japan: 40, poland: 48, ireland: 62, 'ireland-2008': 66 };
const FARM_HEAVY: Record<string, number> = { ireland: 55, 'ireland-2008': 52, france: 58, poland: 52, argentina: 62, 'argentina-2001': 62, australia: 48, canada: 42, usa: 38, 'uk-1979': 40, spain: 48, portugal: 36, italy: 44, greece: 46, 'greece-2010': 46, netherlands: 46 };
const CHURCH_HEAVY: Record<string, number> = { poland: 72, ireland: 52, 'ireland-2008': 62, italy: 55, spain: 40, portugal: 48, greece: 55, 'greece-2010': 58, argentina: 45, 'argentina-2001': 50, usa: 50, 'usa-2008': 52 };
const base = (id: string) => id.split('-')[0];

const SPECS: GroupSpec[] = [
  { id: 'union', name: (c) => `${c.demonym} Public Services Union`, kind: 'union', speaksFor: ['public_sector'], influence: (c) => UNION_HEAVY[c.id] ?? UNION_HEAVY[base(c.id)] ?? 55, mood: (p) => -p.econ * 0.25, base: 'urban' },
  { id: 'business', name: (c) => `${c.demonym} Business Council`, kind: 'business', speaksFor: ['business'], influence: (c) => (c.economy === 'tech' || c.economy === 'services' ? 72 : 62), mood: (p) => p.econ * 0.25, base: 'urban' },
  { id: 'farmers', name: (c) => `${c.demonym} Farmers' Alliance`, kind: 'farmers', speaksFor: ['farmers'], influence: (c) => (c.economy === 'agricultural' ? 70 : FARM_HEAVY[c.id] ?? FARM_HEAVY[base(c.id)] ?? 36), mood: (p) => p.econ * 0.1 + p.social * 0.1, base: 'rural' },
  { id: 'housing', name: () => 'Housing Justice Coalition', kind: 'ngo', speaksFor: ['renters', 'young', 'students'], influence: () => 42, mood: (p) => -p.econ * 0.1 - p.social * 0.1, base: 'urban' },
  { id: 'climate', name: () => 'Climate Action Forum', kind: 'ngo', speaksFor: ['young', 'students'], influence: () => 36, mood: (p) => -p.social * 0.12, base: 'urban' },
  { id: 'church', name: (c) => (SECULAR.has(c.id) ? 'Neighbourhood Associations Network' : 'Council of Churches and Faith Groups'), kind: 'church', speaksFor: ['pensioners', 'homeowners'], influence: (c) => (CHURCH_HEAVY[c.id] ?? CHURCH_HEAVY[base(c.id)] ?? 34), mood: (p) => p.social * 0.2, base: 'rural' },
];

const KIND_OF = (c: Country, spec: GroupSpec): PressureKind => (spec.id === 'church' && (SECULAR.has(c.id) || !(c.id in CHURCH_HEAVY || base(c.id) in CHURCH_HEAVY)) ? 'community' : spec.kind);

export function initGroups(s: GameState) {
  if (!s.country || s.pressure.length) return;
  const rng = makeRng(s.seed, 'world-groups');
  const pp = playerParty(s);
  const homeRural = [...s.country.regions].sort((a, b) => a.urban - b.urban)[0];
  const homeUrban = [...s.country.regions].sort((a, b) => b.urban - a.urban)[0];
  for (const spec of SPECS) {
    const kind = KIND_OF(s.country, spec);
    s.pressure.push({
      id: spec.id === 'church' && kind === 'community' ? 'community' : spec.id,
      name: spec.name(s.country),
      kind,
      influence: clamp(Math.round(spec.influence(s.country) + rng.int(-6, 6)), 15, 95),
      mood: clamp(Math.round(spec.mood(pp) + rng.int(-8, 8)), -60, 60),
      demands: [],
      speaksFor: spec.speaksFor,
      regionId: (spec.base === 'rural' ? homeRural : homeUrban).id,
    });
  }
}

export const groupById = (s: GameState, id: string) => s.pressure.find((g) => g.id === id);
export const moodLabel = (m: number) => (m >= 45 ? 'Supportive' : m >= 15 ? 'Friendly' : m > -15 ? 'Neutral' : m > -40 ? 'Critical' : m > -65 ? 'Angry' : 'Furious');

// ------------------------------------------------------------------ demands

const ASK_POOL: Record<string, { key: string; dir: 'up' | 'down' | 'hold'; text: (cur: number) => string }[]> = {
  union: [
    { key: 'spend.health', dir: 'up', text: (c) => `Raise health spending above ${c.toFixed(1)}% of GDP to fund staffing and pay` },
    { key: 'spend.education', dir: 'up', text: (c) => `Raise education spending above ${c.toFixed(1)}% of GDP: classes are too big` },
    { key: 'spend.welfare', dir: 'up', text: () => 'Index welfare payments and public pay to prices' },
  ],
  business: [
    { key: 'tax.corporate_tax', dir: 'down', text: (c) => `Cut the corporate tax rate below ${c.toFixed(1)}%` },
    { key: 'tax.corporate_tax', dir: 'hold', text: (c) => `Hold corporate tax at ${c.toFixed(1)}%` },
    { key: 'spend.infrastructure', dir: 'up', text: (c) => `Raise infrastructure spending above ${c.toFixed(1)}% of GDP: roads, grid, ports` },
    { key: 'tax.income_tax', dir: 'down', text: (c) => `Lower the top income tax rate below ${c.toFixed(1)}% to keep senior staff` },
  ],
  farmers: [
    { key: 'spend.infrastructure', dir: 'up', text: (c) => `Raise infrastructure spending above ${c.toFixed(1)}% of GDP: rural roads and broadband` },
    { key: 'spend.climate', dir: 'down', text: (c) => `Ease climate spending on farms below ${c.toFixed(1)}% of GDP` },
    { key: 'tax.vat', dir: 'hold', text: (c) => `Hold VAT at ${c.toFixed(1)}%: input costs are already too high` },
  ],
  housing: [
    { key: 'spend.housing', dir: 'up', text: (c) => `Raise housing spending above ${c.toFixed(1)}% of GDP and build public homes` },
    { key: 'spend.welfare', dir: 'up', text: (c) => `Raise welfare spending above ${c.toFixed(1)}% of GDP for people at risk of eviction` },
  ],
  climate: [
    { key: 'spend.climate', dir: 'up', text: (c) => `Raise climate spending above ${c.toFixed(1)}% of GDP` },
    { key: 'spend.infrastructure', dir: 'up', text: (c) => `Raise infrastructure spending above ${c.toFixed(1)}% of GDP for public transport and the grid` },
  ],
  church: [
    { key: 'spend.welfare', dir: 'up', text: (c) => `Raise welfare spending above ${c.toFixed(1)}% of GDP: food banks cannot cope` },
    { key: 'spend.education', dir: 'up', text: (c) => `Raise education spending above ${c.toFixed(1)}% of GDP for small schools` },
    { key: 'tax.vat', dir: 'hold', text: (c) => `Hold VAT at ${c.toFixed(1)}%` },
  ],
  community: [
    { key: 'spend.housing', dir: 'up', text: (c) => `Raise housing spending above ${c.toFixed(1)}% of GDP` },
    { key: 'spend.infrastructure', dir: 'up', text: (c) => `Raise infrastructure spending above ${c.toFixed(1)}% of GDP for local services` },
    { key: 'spend.welfare', dir: 'up', text: (c) => `Raise welfare spending above ${c.toFixed(1)}% of GDP` },
  ],
};

const current = (s: GameState, key: string) => {
  const [kind, k] = key.split('.');
  return kind === 'tax' ? s.budget.taxes[k as TaxKey] : s.budget.spending[k as SpendKey];
};

/** Fresh demands each year: unmet ones carry over, the rest are drawn from what the group cares about. */
export function refreshDemands(s: GameState) {
  const rng = makeRng(s.seed, `demands-${s.year}`);
  for (const g of s.pressure) {
    if (g.demandsYear === s.year) continue;
    const pool = ASK_POOL[g.id] ?? ASK_POOL.community;
    const carry = (g.asks ?? []).filter((a) => a.met === false).slice(0, 1).map((a) => pool.find((x) => x.key === a.key && x.dir === a.dir)).filter(Boolean) as typeof pool;
    const picks = [...carry];
    for (const p of rng.shuffle(pool)) {
      if (picks.length >= 2) break;
      if (!picks.includes(p) && !picks.some((x) => x.key === p.key)) picks.push(p);
    }
    g.asks = picks.map((p) => ({ text: p.text(current(s, p.key)), key: p.key, dir: p.dir }));
    g.demands = g.asks.map((a) => a.text);
    g.demandsYear = s.year;
  }
}

function askLabel(key: string, dir: 'up' | 'down' | 'hold'): string {
  const [kind, k] = key.split('.');
  const name = kind === 'tax' ? TAX_LABELS[k as TaxKey].toLowerCase() : `${SPEND_LABELS[k as SpendKey].toLowerCase()} spending`;
  return `${dir === 'up' ? 'raise' : dir === 'down' ? 'cut' : 'hold'} ${name}`;
}

function askMet(ctx: YearCtx, key: string, dir: 'up' | 'down' | 'hold'): { met: boolean; opposite: boolean } {
  const [kind, k] = key.split('.');
  const now = kind === 'tax' ? ctx.budget.taxes[k as TaxKey] : ctx.budget.spending[k as SpendKey];
  const was = kind === 'tax' ? ctx.prevBudget.taxes[k as TaxKey] : ctx.prevBudget.spending[k as SpendKey];
  const eps = kind === 'tax' ? 0.25 : 0.05;
  const d = now - was;
  if (dir === 'up') return { met: d > eps, opposite: d < -eps };
  if (dir === 'down') return { met: d < -eps, opposite: d > eps };
  return { met: d <= eps, opposite: d > eps * 4 };
}

// ------------------------------------------------------------------ how groups react

const BUDGET_W: Record<string, { spend?: Partial<Record<SpendKey, number>>; tax?: Partial<Record<TaxKey, number>> }> = {
  union: { spend: { health: 4, education: 3.5, welfare: 1.5, infrastructure: 0.5 }, tax: { income_tax: -0.2 } },
  business: { spend: { infrastructure: 1.5, education: 0.5 }, tax: { corporate_tax: -1.6, income_tax: -0.5, vat: -0.3 } },
  farmers: { spend: { infrastructure: 1.5, climate: -1.5, welfare: 0.3 }, tax: { vat: -0.4, income_tax: -0.1, corporate_tax: -0.1 } },
  housing: { spend: { housing: 4.5, welfare: 2.5, health: 1 }, tax: { vat: -0.3 } },
  climate: { spend: { climate: 4, infrastructure: 1 } },
  church: { spend: { welfare: 2, education: 1.5, health: 0.8 }, tax: { vat: -0.4 } },
  community: { spend: { housing: 1.5, infrastructure: 2, welfare: 1 }, tax: { vat: -0.3 } },
};

const WINNER_RE: Record<string, RegExp> = {
  union: /nurse|teacher|public sector|public servant|worker|union|wages|pay\b|staff/i,
  business: /business|employer|firm|compan|investor|enterprise|exporter/i,
  farmers: /farm|rural|agricultur|fisher/i,
  housing: /renter|tenant|homeless|first.time|young people|students?|low.income|poor/i,
  climate: /climate|environment|green|emission|renewable|young people/i,
  church: /famil|church|faith|school|parish|elderly|older|pensioner|charit/i,
  community: /famil|communit|local|elderly|older|pensioner|neighbour|small town|rural/i,
};

function reactionOf(s: GameState, g: PressureGroup, ctx: YearCtx): { impact: number; reasons: { label: string; value: number }[] } {
  const reasons: { label: string; value: number }[] = [];
  const add = (label: string, value: number) => {
    if (Math.abs(value) >= 0.15) reasons.push({ label, value: round(value, 1) });
  };
  const w = BUDGET_W[g.id] ?? BUDGET_W.community;
  for (const [k, wt] of Object.entries(w.spend ?? {})) {
    const d = ctx.budget.spending[k as SpendKey] - ctx.prevBudget.spending[k as SpendKey];
    if (Math.abs(d) >= 0.04) add(`${SPEND_LABELS[k as SpendKey]} spending ${d > 0 ? 'raised' : 'cut'} by ${Math.abs(d).toFixed(1)} pts of GDP`, d * (wt as number));
  }
  for (const [k, wt] of Object.entries(w.tax ?? {})) {
    const d = ctx.budget.taxes[k as TaxKey] - ctx.prevBudget.taxes[k as TaxKey];
    if (Math.abs(d) >= 0.2) add(`${TAX_LABELS[k as TaxKey]} ${d > 0 ? 'raised' : 'cut'} by ${Math.abs(d).toFixed(1)} pts`, d * (wt as number));
  }
  const re = WINNER_RE[g.id] ?? WINNER_RE.community;
  for (const r of ctx.reviews) {
    let v = 0;
    for (const ga of r.group_approval) if (g.speaksFor?.includes(ga.group)) v += ga.delta * 0.5;
    if (r.winners.some((x) => re.test(x))) v += 1.2;
    if (r.losers.some((x) => re.test(x))) v -= 1.2;
    if (r.source === 'budget') v = 0;
    add(`Decision: ${r.summary.slice(0, 70)}`, clamp(v, -3, 3));
  }
  const b = ctx.before;
  const nb = s.country.baseline;
  if (g.id === 'union') {
    add('Prices running ahead of pay', -clamp(b.inflation - 4, 0, 8) * 0.6);
    add('Unemployment above where it started', -clamp(b.unemployment - nb.unemployment, 0, 5) * 0.8);
  }
  if (g.id === 'business') {
    add('A weak economy', b.gdp_growth < 0.5 ? -1 : 0);
    add('Strong growth', b.gdp_growth > 3 ? 0.8 : 0);
    add('Inflation squeezing costs', -clamp(b.inflation - 5, 0, 8) * 0.3);
  }
  if (g.id === 'housing') add('House prices rising fast', -Math.max(0, b.house_prices - 8) * 0.25);
  // demands met or ignored
  for (const a of g.asks ?? []) {
    const r = askMet(ctx, a.key, a.dir);
    a.met = r.met;
    if (r.met) add(`Demand met: ${askLabel(a.key, a.dir)}`, 3);
    else if (r.opposite) add(`Unmet demand: ${askLabel(a.key, a.dir)}`, -2);
  }
  const impact = reasons.reduce((t, r) => t + r.value, 0);
  return { impact, reasons: reasons.sort((a, b2) => Math.abs(b2.value) - Math.abs(a.value)).slice(0, 6) };
}

const regionWeight = (g: PressureGroup, r: Region) => (g.id === 'farmers' || g.id === 'church' || g.id === 'community' ? 1 - r.urban + 0.2 : r.urban + 0.2) * r.pop + (r.id === g.regionId ? 0.3 : 0);

function protestTitle(g: PressureGroup, strike: boolean, region: Region, cause: string): string {
  const short = g.name.replace(/^The /, '');
  if (g.kind === 'business') return `${short} freezes investment plans`;
  if (strike) return `${short} calls a strike`;
  return `${short} marches in ${region.name}`;
}

/** In preStep: groups judge the year's decisions, then strike or protest when pushed past a threshold. */
export function reactGroups(s: GameState, ctx: YearCtx) {
  if (!governs(s)) return;
  refreshDemands(s);
  const w = world(s);
  const rng = makeRng(s.seed, `pressure-${ctx.year}`);
  const candidates: { g: PressureGroup; severity: number; impact: number; reasons: { label: string; value: number }[] }[] = [];
  for (const g of s.pressure) {
    w.prevMoods[g.id] = g.mood;
    const { impact, reasons } = reactionOf(s, g, ctx);
    g.mood = clamp(round(g.mood * 0.75 + impact * 3, 0), -100, 100);
    g.reasons = reasons;
    // a good year in the room slowly builds influence; a long grudge slowly burns it
    g.influence = clamp(round(g.influence + (g.mood > 30 ? 1 : g.mood < -40 ? -1 : 0), 0), 10, 95);
    const limit = g.kind === 'union' ? -35 : g.kind === 'business' ? -45 : -40;
    if (g.mood <= limit && (impact < 0 || g.mood <= -60)) {
      const struckLast = s.protests.some((x) => x.groupId === g.id && x.year === ctx.year - 1);
      const p = g.mood <= -60 ? 1 : clamp(0.3 + (limit - g.mood) / 60 + g.influence / 300, 0, 0.95) * (struckLast ? 0.5 : 1);
      if (rng.chance(p)) candidates.push({ g, severity: limit - g.mood, impact, reasons });
    }
  }
  candidates.sort((a, b) => b.severity - a.severity);
  for (const { g, severity, reasons } of candidates.slice(0, 2)) {
    const regions = s.country.regions;
    const region = rng.chance(0.55) ? regions.find((r) => r.id === g.regionId) ?? regions[0] : regions.reduce((best, r) => (regionWeight(g, r) * (0.6 + rng.next()) > regionWeight(g, best) * 0.8 ? r : best), regions[0]);
    const strike = g.kind === 'union' || g.kind === 'business';
    const popK = s.country.population * 1000 * region.pop;
    const rate = clamp(0.002 + (severity / 100) * 0.012, 0.002, 0.02) * (0.6 + g.influence / 100) * (strike ? 3.5 : 2.5);
    const size = g.kind === 'business' ? 0 : Math.max(1, Math.round(popK * rate));
    const cause = reasons.filter((r) => r.value < 0)[0]?.label ?? 'a run of decisions they dislike';
    const title = protestTitle(g, strike, region, cause);
    const sev = clamp(severity / 40, 0.2, 1);
    let detail = '';
    if (strike) {
      const hit = round(0.05 + 0.1 * clamp(g.kind === 'business' ? sev : size / 120, 0, 1), 2);
      addEffect(ctx, 'gdp_growth', -hit, `${g.kind === 'business' ? 'Investment freeze' : 'Strike'}: ${g.name}`, 'system');
      addGroupDeltas(ctx, `${g.kind === 'business' ? 'Investment freeze' : 'Strike'}: ${g.name}`, { [g.speaksFor?.[0] ?? 'public_sector']: -0.8 } as Partial<Record<GroupKey, number>>);
      detail = `Growth −${hit.toFixed(2)} pts this year. Cause: ${cause.charAt(0).toLowerCase()}${cause.slice(1)}.`;
    } else {
      const each = -round(0.5 + 0.9 * sev, 1);
      addGroupDeltas(ctx, `Protests: ${g.name}`, Object.fromEntries((g.speaksFor ?? []).map((k) => [k, each])) as Partial<Record<GroupKey, number>>);
      detail = `${(g.speaksFor ?? []).map((k) => GROUP_LABELS[k]).join(', ')} approval ${each.toFixed(1)}. Cause: ${cause.charAt(0).toLowerCase()}${cause.slice(1)}.`;
    }
    const pr: Protest = { id: uid('pr'), year: ctx.year, groupId: g.id, regionId: region.id, title, kind: strike ? 'strike' : 'protest', size, active: true, detail };
    s.protests.push(pr);
    g.mood = clamp(g.mood + 6, -100, 100);
    ctx.notes.push(`${title}${size ? ` (about ${size}k people)` : ''}. ${detail}`);
    addNews(s, 'Newsdesk', `${title}.`, 'bad');
  }
  s.protests = s.protests.slice(-30);
}

export function endOldProtests(s: GameState) {
  for (const p of s.protests) if (p.year < s.year) p.active = false;
}

/** Player meets a group in person: costs a little capital, calms it for a year. */
export function meetGroup(s: GameState, id: string): boolean {
  const g = groupById(s, id);
  if (!g || g.metYear === s.year) return false;
  if (s.capital < 2) return false;
  addCapital(s, -2, `Met ${g.name}`);
  g.metYear = s.year;
  g.mood = clamp(g.mood + 8, -100, 100);
  return true;
}

// ------------------------------------------------------------------ lobbyist donations

const DONORS: { name: string; interest: string; favour: NonNullable<Donation['favour']> }[] = [
  { name: 'Corvane Property Group', interest: 'Faster planning permission for large housing schemes.', favour: { kind: 'words', key: 'planning', dir: 'up', words: 'planning|zoning|density|fast-track|build' } },
  { name: 'Northgate Energy', interest: 'No windfall levy and a lower corporate tax rate.', favour: { kind: 'tax', key: 'corporate_tax', dir: 'down' } },
  { name: 'Halbrook Pharma', interest: 'More health money for medicines and quicker drug approvals.', favour: { kind: 'spend', key: 'health', dir: 'up' } },
  { name: 'Aldwyn Construction', interest: 'More public contracts for roads and rail.', favour: { kind: 'spend', key: 'infrastructure', dir: 'up' } },
  { name: 'Fenmark Foods', interest: 'A lower sales tax on food and drink.', favour: { kind: 'tax', key: 'vat', dir: 'down' } },
  { name: 'Sablestone Gaming', interest: 'A lighter licensing regime for betting.', favour: { kind: 'words', key: 'gambling', dir: 'down', words: 'gambl|betting|licen|casino' } },
  { name: 'Meridian Bank', interest: 'A softer bank levy and lighter rules on lending.', favour: { kind: 'tax', key: 'corporate_tax', dir: 'down' } },
];

export const donationScale = (s: GameState) => Math.max(0.5, Math.sqrt(s.country.population / 5));

export function offerDonation(s: GameState) {
  if (!governs(s)) return;
  const have = s.donations.filter((d) => d.status === 'offered' && d.year >= s.year - 1);
  if (have.length) return;
  const live = s.donations.filter((d) => d.status === 'accepted' && !d.exposed).length;
  const rng = makeRng(s.seed, `donor-${s.year}`);
  if (live >= 3 || !rng.chance(0.55)) return;
  const used = s.donations.filter((d) => d.year >= s.year - 3).map((d) => d.donor);
  const options = DONORS.filter((d) => !used.includes(d.name));
  if (!options.length) return;
  const d = rng.pick(options);
  const amount = Math.round((rng.int(60, 300) * donationScale(s)) / 10) * 10;
  s.donations.push({ id: uid('don'), year: s.year, donor: d.name, amount, interest: d.interest, status: 'offered', favour: d.favour });
  s.donations = s.donations.slice(-20);
}

export function answerDonation(s: GameState, id: string, accept: boolean) {
  const d = s.donations.find((x) => x.id === id);
  if (!d || d.status !== 'offered') return;
  const w = world(s);
  if (accept) {
    d.status = 'accepted';
    const boost = round(Math.min(1.5, (d.amount / (150 * donationScale(s))) * 0.35), 2);
    w.campaignBonus.funds += d.amount;
    w.campaignBonus.boost = round(Math.min(2, w.campaignBonus.boost + boost), 2);
  } else {
    d.status = 'declined';
    const ngos = s.pressure.filter((g) => g.kind === 'ngo');
    for (const g of ngos) g.mood = clamp(g.mood + 3, -100, 100);
    s.player.ratings.trust = clamp(s.player.ratings.trust + 1, 5, 95);
  }
}

function favoured(d: Donation, ctx: YearCtx): string | undefined {
  const f = d.favour;
  if (!f) return;
  if (f.kind === 'tax') {
    const dv = ctx.budget.taxes[f.key as TaxKey] - ctx.prevBudget.taxes[f.key as TaxKey];
    if ((f.dir === 'down' && dv <= -0.3) || (f.dir === 'up' && dv >= 0.3)) return `${TAX_LABELS[f.key as TaxKey]} ${dv < 0 ? 'cut' : 'raised'}`;
  } else if (f.kind === 'spend') {
    const dv = ctx.budget.spending[f.key as SpendKey] - ctx.prevBudget.spending[f.key as SpendKey];
    if ((f.dir === 'up' && dv >= 0.15) || (f.dir === 'down' && dv <= -0.15)) return `${SPEND_LABELS[f.key as SpendKey]} spending ${dv > 0 ? 'raised' : 'cut'}`;
  } else if (f.words) {
    const re = new RegExp(f.words, 'i');
    const r = ctx.reviews.find((x) => re.test(x.summary));
    if (r) return r.summary.slice(0, 70);
  }
}

/** In preStep: a decision that favours a donor can bring the donation out. */
export function checkDonations(s: GameState, ctx: YearCtx) {
  if (!governs(s)) return;
  const w = world(s);
  let exposedNow = false;
  for (const d of s.donations) {
    if (exposedNow || d.status !== 'accepted' || d.exposed || ctx.year - d.year > 5) continue;
    const hit = favoured(d, ctx);
    const rng = makeRng(s.seed, `donor-exposed-${d.id}-${ctx.year}`);
    const attention = s.career.mediaAttention ?? 40;
    const p = hit ? clamp(0.3 + (d.amount / (150 * donationScale(s))) * 0.08 + (attention - 40) / 400, 0.2, 0.65) : 0.03;
    if (!rng.chance(p)) continue;
    exposedNow = true;
    d.exposed = true;
    d.exposedYear = ctx.year;
    const sev = d.amount >= 200 * donationScale(s) ? 3 : 2;
    addScandal(ctx, 1.2 + sev * 0.5, `Donor scandal: ${d.donor}`);
    const story = hit ? `${d.donor} gave the party ${s.country.currency}${d.amount}k, then the government made a decision that suits it: ${hit.toLowerCase()}.` : `${d.donor}'s ${s.country.currency}${d.amount}k donation to the party has come to light.`;
    s.scandals.push({ id: uid('sc'), year: ctx.year, title: `Donor scandal: ${d.donor}`, story, severity: sev, fromDecision: hit });
    s.timeline.push({ t: s.t, label: String(ctx.year), title: `Donor scandal: ${d.donor}`, detail: story, kind: 'scandal' });
    addNews(s, 'Newsdesk', story, 'bad');
    s.player.ratings.trust = clamp(s.player.ratings.trust - 3 * (sev / 2), 5, 95);
    // the party hands the money back, and the bonus goes with it
    w.campaignBonus.funds = Math.max(0, w.campaignBonus.funds - d.amount);
    w.campaignBonus.boost = Math.max(0, round(w.campaignBonus.boost - Math.min(1.5, (d.amount / (150 * donationScale(s))) * 0.35), 2));
    ctx.notes.push(`${story} The money is being returned.`);
  }
}

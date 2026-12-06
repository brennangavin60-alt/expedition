import type { Budget, IndicatorKey, Pledge, PledgeTarget, SpendKey, TaxKey } from '../../../shared/types';
import { INDICATOR_META, SPEND_KEYS, SPEND_LABELS, TAX_KEYS, TAX_LABELS } from '../../../shared/types';
import { bnToPct, gdpLocalBn, pctToBn, revenueFor } from '../../engine/economy';
import { round } from '../../engine/rng';
import type { GameState } from '../../game/state';
import { fmtMoney } from '../../game/selectors';

export const MIN_PLEDGES = 4;
export const MAX_PLEDGES = 8;

/** Static yield per point of headline rate, as a campaign leaflet would claim it (% of GDP). */
const NAIVE_YIELD: Record<TaxKey, number> = { income_tax: 0.12, corporate_tax: 0.12, vat: 0.32 };
const STEP: Record<TaxKey, number> = { income_tax: 2, corporate_tax: 2, vat: 1 };
const SPEND_STEP = 0.4;

export const CATEGORY_LABELS: Record<string, string> = {
  ...SPEND_LABELS,
  tax: 'Tax',
  target: 'Target',
  reform: 'Reform',
};

export interface PledgeDraft {
  id: string;
  text: string;
  category: string;
  target: PledgeTarget;
  /** % of GDP a year once in force; positive costs money, negative raises it */
  cost_pct: number;
  /** a tax rise that yields much less than the headline arithmetic suggests */
  yieldGap?: boolean;
}

export interface PledgeOption {
  id: string;
  group: 'tax' | 'spending' | 'targets';
  label: string;
  draft: PledgeDraft;
}

const TAX_NAME: Record<TaxKey, string> = { income_tax: 'top income tax', corporate_tax: 'corporate tax', vat: 'VAT' };

export function taxCostPct(s: GameState, key: TaxKey, delta: number): number {
  const b: Budget = structuredClone(s.budget);
  b.taxes[key] += delta;
  return round(-(revenueFor(s.country, b) - revenueFor(s.country, s.budget)), 3);
}

function taxDraft(s: GameState, key: TaxKey, delta: number, hold = false): PledgeDraft {
  const from = round(s.budget.taxes[key], 1);
  const to = round(from + delta, 1);
  const label = TAX_NAME[key];
  const naive = NAIVE_YIELD[key] * Math.abs(delta);
  const cost = hold ? 0 : taxCostPct(s, key, delta);
  const text = hold ? `No increase in the ${label} rate this term` : `${delta > 0 ? 'Raise' : 'Cut'} the ${label} rate from ${from}% to ${to}%`;
  return {
    id: `tax-${key}-${hold ? 'hold' : delta > 0 ? 'up' : 'down'}`,
    text,
    category: 'tax',
    target: { kind: 'tax', key, dir: hold ? 'hold' : delta > 0 ? 'up' : 'down', from, to: hold ? from : to },
    cost_pct: cost,
    yieldGap: delta > 0 && -cost < naive * 0.6,
  };
}

function spendDraft(s: GameState, key: SpendKey, delta: number): PledgeDraft {
  const from = round(s.budget.spending[key], 2);
  const to = round(from + delta, 2);
  const bn = pctToBn(s.country, Math.abs(delta));
  return {
    id: `spend-${key}-${delta > 0 ? 'up' : 'down'}`,
    text: `${delta > 0 ? 'Raise' : 'Cut'} ${SPEND_LABELS[key].toLowerCase()} spending by ${Math.abs(delta)}% of GDP (${fmtMoney(s, bn)} a year)`,
    category: key,
    target: { kind: 'spend', key, dir: delta > 0 ? 'up' : 'down', from, to },
    cost_pct: delta,
  };
}

function indicatorDraft(s: GameState, key: IndicatorKey, dir: 'below' | 'above', to: number, text: string): PledgeDraft {
  return { id: `target-${key}`, text, category: 'target', target: { kind: 'indicator', key, dir, from: round(s.indicators[key], 1), to }, cost_pct: 0 };
}

/** Ready-made pledges priced against the current budget. */
export function pledgeMenu(s: GameState): PledgeOption[] {
  const out: PledgeOption[] = [];
  for (const k of TAX_KEYS) {
    for (const d of [-STEP[k], STEP[k]]) {
      const draft = taxDraft(s, k, d);
      out.push({ id: draft.id, group: 'tax', label: draft.text, draft });
    }
    const hold = taxDraft(s, k, 0, true);
    out.push({ id: hold.id, group: 'tax', label: hold.text, draft: hold });
  }
  for (const k of SPEND_KEYS) {
    for (const d of [SPEND_STEP, -SPEND_STEP]) {
      const draft = spendDraft(s, k, d);
      out.push({ id: draft.id, group: 'spending', label: draft.text, draft });
    }
  }
  const i = s.indicators;
  const targets: PledgeDraft[] = [
    indicatorDraft(s, 'deficit', 'below', 3, i.deficit > 3 ? 'Bring the deficit below 3% of GDP' : 'Keep the deficit below 3% of GDP'),
    indicatorDraft(s, 'unemployment', 'below', round(Math.max(s.country.naturalUnemployment - 0.3, i.unemployment - 1), 1), `Get unemployment below ${round(Math.max(s.country.naturalUnemployment - 0.3, i.unemployment - 1), 1)}%`),
    indicatorDraft(s, 'debt_to_gdp', 'below', Math.round(i.debt_to_gdp - 6), `Cut debt below ${Math.round(i.debt_to_gdp - 6)}% of GDP`),
    indicatorDraft(s, 'house_prices', 'below', 3, 'Slow house price growth to under 3% a year'),
    indicatorDraft(s, 'gdp_growth', 'above', round(Math.max(i.gdp_growth + 0.8, s.country.trendGrowth + 0.5), 1), `Deliver growth of ${round(Math.max(i.gdp_growth + 0.8, s.country.trendGrowth + 0.5), 1)}% or better`),
  ];
  for (const d of targets) out.push({ id: d.id, group: 'targets', label: d.text, draft: d });
  return out;
}

const SIZE_PCT = { small: 0.15, medium: 0.4, large: 0.8 } as const;
export type PledgeSize = keyof typeof SIZE_PCT;

const STOP = new Set(['the', 'and', 'for', 'with', 'will', 'our', 'all', 'new', 'that', 'from', 'this', 'more', 'every', 'year', 'years', 'term']);
const words = (t: string) => [...new Set(t.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !STOP.has(w)))].slice(0, 8);

/** Word fragments that tie a free-text promise to a tax or department. */
const TAX_WORDS: [TaxKey, RegExp][] = [
  ['income_tax', /income tax|top rate|higher rate|pay-?as-?you-?earn|\bpaye\b/i],
  ['corporate_tax', /corporat|business tax|company tax/i],
  ['vat', /\bvat\b|sales tax|value added|goods and services/i],
];
const SPEND_WORDS: [SpendKey, RegExp][] = [
  ['health', /health|hospital|nurse|doctor|waiting list|gp\b|medical/i],
  ['education', /education|school|teacher|university|college|student/i],
  ['housing', /housing|homes?\b|rent|tenant|mortgage|social homes/i],
  ['defence', /defen[cs]e|military|army|armed forces|navy/i],
  ['welfare', /pension|welfare|benefit|child ?care|child benefit|social protection|carer/i],
  ['infrastructure', /infrastructure|road|rail|transport|broadband|metro|bridge|energy grid/i],
  ['climate', /climate|emission|renewable|carbon|green|net zero/i],
];
const CUT = /\b(cut|lower|reduce|abolish|scrap|slash|trim|end the)\b/i;
const RAISE = /\b(raise|increase|boost|invest|expand|build|more|extra|hire|fund|double|restore)\b/i;
const CUT_BAD = /\bcut (the )?(waiting|crime|emission|queue|homeless|poverty|child poverty|energy bills|costs?|bills|red tape|unemployment|deficit|debt|emigration)/i;
const HOLD = /\b(freeze|no (new|increase|rise)|not (raise|increase)|keep|protect|hold|guarantee)\b/i;

/** Works out what a text pledge commits to so the tracker can check it. Used for pledges written before this feature existed and for free text. */
export function interpretPledge(s: GameState, text: string, size: PledgeSize = 'medium', category?: string): Omit<PledgeDraft, 'id' | 'text'> {
  const by = s.gov.nextElectionYear;
  const bad = CUT_BAD.test(text);
  const cutting = CUT.test(text) && !bad;
  const raising = (RAISE.test(text) || bad) && !cutting;
  const holding = HOLD.test(text) && !cutting;
  if (!category || category === 'tax') {
    const taxHit = TAX_WORDS.find(([, re]) => re.test(text));
    if (taxHit && /tax|vat/i.test(text)) {
      const [key] = taxHit;
      const dir = holding ? 0 : cutting ? -1 : raising ? 1 : 0;
      const d = taxDraft(s, key, dir * STEP[key], dir === 0);
      return { category: 'tax', target: { ...d.target, by }, cost_pct: d.cost_pct, yieldGap: d.yieldGap };
    }
  }
  const spendKey = category ? ((SPEND_KEYS as string[]).includes(category) ? (category as SpendKey) : undefined) : SPEND_WORDS.find(([, re]) => re.test(text))?.[0];
  if (spendKey && (category || cutting || raising || holding)) {
    const size$ = SIZE_PCT[size];
    const dir = holding ? 'hold' : cutting ? 'down' : 'up';
    const from = round(s.budget.spending[spendKey], 2);
    const to = round(dir === 'hold' ? from : dir === 'down' ? from - size$ : from + size$, 2);
    return { category: spendKey, target: { kind: 'spend', key: spendKey, dir, from, to, by }, cost_pct: dir === 'hold' ? 0 : dir === 'down' ? -size$ : size$ };
  }
  if (/deficit|balance the (budget|books)|balanced budget/i.test(text)) return { category: 'target', target: { kind: 'indicator', key: 'deficit', dir: 'below', from: round(s.indicators.deficit, 1), to: 3, by }, cost_pct: 0 };
  if (/unemployment|jobless|more jobs|full employment/i.test(text)) return { category: 'target', target: { kind: 'indicator', key: 'unemployment', dir: 'below', from: round(s.indicators.unemployment, 1), to: round(Math.max(s.country.naturalUnemployment - 0.3, s.indicators.unemployment - 0.8), 1), by }, cost_pct: 0.1 };
  return { category: 'reform', target: { kind: 'reform', dir: 'up', keywords: words(text), by }, cost_pct: SIZE_PCT[size] * 0.4 };
}

/** Turns a draft into a stored pledge. */
export function pledgeFromDraft(s: GameState, d: PledgeDraft, flags: string[] = [], costBn?: number, costing?: string): Pledge {
  const by = d.target.by ?? s.gov.nextElectionYear + (s.country.termYears || 4);
  const pct = d.cost_pct;
  return {
    id: `${d.id}-${Math.random().toString(36).slice(2, 6)}`,
    text: d.text,
    status: 'open',
    electionYear: s.gov.nextElectionYear,
    madeYear: s.year,
    category: d.category,
    cost_pct: round(pct, 2),
    cost_bn: round(costBn ?? pctToBn(s.country, pct), 1),
    costing: costing,
    flagged: flags.length > 0,
    flags,
    target: { ...d.target, by },
    progress: 0,
  };
}

/** Gives older text-only pledges a target so they can be tracked. Idempotent. */
export function ensureTargets(s: GameState) {
  for (const p of s.gov.pledges) {
    if (p.target || p.status === 'kept' || p.status === 'broken') continue;
    const i = interpretPledge(s, p.text);
    p.category ??= i.category;
    p.target = i.target;
    p.cost_pct ??= round(i.cost_pct, 2);
    p.cost_bn ??= round(pctToBn(s.country, i.cost_pct), 1);
    p.madeYear ??= s.year;
    p.electionYear ??= s.gov.nextElectionYear;
  }
}

// ------------------------------------------------------------------ tracker

function current(s: GameState, t: PledgeTarget): number | undefined {
  if (t.kind === 'tax') return s.budget.taxes[t.key as TaxKey];
  if (t.kind === 'spend') return s.budget.spending[t.key as SpendKey];
  if (t.kind === 'indicator') return s.indicators[t.key as IndicatorKey];
  return undefined;
}

export interface PledgeCheck {
  status: Pledge['status'];
  progress: number;
  note: string;
}

const fmtVal = (t: PledgeTarget, v: number) => (t.kind === 'tax' ? `${round(v, 1)}%` : t.kind === 'spend' ? `${round(v, 2)}% of GDP` : `${round(v, 1)}${INDICATOR_META[t.key as IndicatorKey]?.unit === '%' ? '%' : ''}`);

/** Checks a pledge against the budget, indicators and decisions as of `year`. */
export function checkPledge(s: GameState, p: Pledge, year: number): PledgeCheck {
  const t = p.target;
  if (!t) return { status: p.status, progress: p.progress ?? 0, note: 'Not measurable' };
  const by = t.by ?? s.gov.nextElectionYear;
  const made = p.madeYear ?? year;
  const late = year >= by - 1;
  if (t.kind === 'reform') {
    const kw = t.keywords ?? [];
    const hit = s.decisions.find((d) => d.year >= made && kw.length > 0 && kw.filter((w) => `${d.summary} ${d.review}`.toLowerCase().includes(w)).length >= Math.min(2, kw.length));
    if (hit) return { status: 'kept', progress: 1, note: `Delivered: ${hit.summary} (${hit.year})` };
    return { status: late ? 'broken' : 'open', progress: 0, note: late ? 'No decision delivered it' : 'No decision on it yet' };
  }
  const cur = current(s, t);
  if (cur === undefined) return { status: p.status, progress: 0, note: 'Not measurable' };
  const from = t.from ?? cur;
  const to = t.to ?? from;
  const tol = t.kind === 'indicator' ? 0.05 : 0.01;
  const term = Math.max(1, by - made);
  const elapsed = clamp01((year - made + 1) / (term + 1));
  switch (t.dir) {
    case 'down': {
      const prog = clamp01((from - cur) / Math.max(0.05, from - to));
      if (cur <= to + tol) return { status: 'kept', progress: 1, note: `Now ${fmtVal(t, cur)}, promised ${fmtVal(t, to)}` };
      if (cur > from + (t.kind === 'tax' ? 0.25 : 0.1)) return { status: 'broken', progress: 0, note: `Went the other way: ${fmtVal(t, from)} to ${fmtVal(t, cur)}` };
      if (late) return { status: 'broken', progress: prog, note: `Reached ${fmtVal(t, cur)}, short of ${fmtVal(t, to)}` };
      return { status: prog > 0.05 ? 'in_progress' : 'open', progress: prog, note: `${fmtVal(t, from)} to ${fmtVal(t, cur)}, target ${fmtVal(t, to)}` };
    }
    case 'up': {
      const prog = clamp01((cur - from) / Math.max(0.05, to - from));
      if (cur >= to - tol) return { status: 'kept', progress: 1, note: `Now ${fmtVal(t, cur)}, promised ${fmtVal(t, to)}` };
      if (cur < from - (t.kind === 'tax' ? 0.25 : 0.1)) return { status: 'broken', progress: 0, note: `Went the other way: ${fmtVal(t, from)} to ${fmtVal(t, cur)}` };
      if (late) return { status: 'broken', progress: prog, note: `Reached ${fmtVal(t, cur)}, short of ${fmtVal(t, to)}` };
      return { status: prog > 0.05 ? 'in_progress' : 'open', progress: prog, note: `${fmtVal(t, from)} to ${fmtVal(t, cur)}, target ${fmtVal(t, to)}` };
    }
    case 'hold': {
      const breach = t.kind === 'spend' ? cur < from - 0.1 : cur > from + (t.kind === 'tax' ? 0.25 : 0.1);
      if (breach) return { status: 'broken', progress: 0, note: `Moved from ${fmtVal(t, from)} to ${fmtVal(t, cur)}` };
      if (late) return { status: 'kept', progress: 1, note: `Held at ${fmtVal(t, cur)} to the end of the term` };
      return { status: 'in_progress', progress: elapsed, note: `Held at ${fmtVal(t, cur)} so far` };
    }
    case 'below': {
      if (cur <= to + tol) return { status: 'kept', progress: 1, note: `Now ${fmtVal(t, cur)}, promised under ${fmtVal(t, to)}` };
      const prog = clamp01((from - cur) / Math.max(0.05, from - to));
      if (late) return { status: 'broken', progress: prog, note: `${fmtVal(t, cur)}, promised under ${fmtVal(t, to)}` };
      return { status: prog > 0.05 ? 'in_progress' : 'open', progress: prog, note: `${fmtVal(t, cur)}, target under ${fmtVal(t, to)}` };
    }
    case 'above': {
      if (cur >= to - tol) return { status: 'kept', progress: 1, note: `Now ${fmtVal(t, cur)}, promised over ${fmtVal(t, to)}` };
      const prog = clamp01((cur - from) / Math.max(0.05, to - from));
      if (late) return { status: 'broken', progress: prog, note: `${fmtVal(t, cur)}, promised over ${fmtVal(t, to)}` };
      return { status: prog > 0.05 ? 'in_progress' : 'open', progress: prog, note: `${fmtVal(t, cur)}, target over ${fmtVal(t, to)}` };
    }
  }
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export const isSettled = (p: Pledge) => p.status === 'kept' || p.status === 'broken';
export const bnLabel = (s: GameState, pct: number) => fmtMoney(s, Math.abs(pctToBn(s.country, pct)));
export { bnToPct, gdpLocalBn };

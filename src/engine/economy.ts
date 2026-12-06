import type { Budget, Country, IndicatorKey, Indicators, PipelineItem, SpendKey } from '../../shared/types';
import { INDICATOR_KEYS, SPEND_KEYS } from '../../shared/types';
import { clamp, makeRng, round } from './rng';

/** Plausible bounds for each indicator. AI effects and shocks can never push past these. */
export const BOUNDS: Record<IndicatorKey, [number, number]> = {
  gdp_growth: [-12, 14],
  unemployment: [1.5, 35],
  inflation: [-3, 400],
  debt_to_gdp: [0, 260],
  deficit: [-10, 20],
  house_prices: [-25, 30],
  emigration: [-25, 40],
  gini: [20, 65],
};

/** Largest single-decision effect the engine will accept from the AI, per indicator. */
export const EFFECT_CAPS: Record<IndicatorKey, number> = {
  gdp_growth: 1.5,
  unemployment: 1.5,
  inflation: 2,
  debt_to_gdp: 6,
  deficit: 2.5,
  house_prices: 5,
  emigration: 3,
  gini: 1.5,
};

/** Local-currency units per USD, close enough to size budget figures. */
const FX: Record<string, number> = { EUR: 0.92, GBP: 0.79, USD: 1, JPY: 150, PLN: 4, SEK: 10.5, AUD: 1.5, CAD: 1.37, ARS: 1000, DKK: 6.9, NOK: 10.7, CHF: 0.88 };

export function gdpLocalBn(country: Country): number {
  return country.gdpBn * (FX[country.currencyCode] ?? 1);
}

export const bnToPct = (country: Country, bn: number) => (bn / gdpLocalBn(country)) * 100;
export const pctToBn = (country: Country, pct: number) => (pct / 100) * gdpLocalBn(country);

export function programmeSpending(b: Budget): number {
  return SPEND_KEYS.reduce((s, k) => s + b.spending[k], 0);
}

/** Revenue as % of GDP for a set of tax rates, with diminishing returns at high rates. */
export function revenueFor(country: Country, b: Budget): number {
  const base = country.budget.taxes;
  const haven = country.tags.includes('tax haven') || country.economy === 'tech';
  const yieldIncome = (from: number, to: number) => {
    let r = 0;
    const step = from < to ? 1 : -1;
    for (let x = from; step > 0 ? x < to : x > to; x += step * 0.5) {
      const level = step > 0 ? x : x - 0.5;
      r += step * 0.5 * (level >= 55 ? 0.02 : level >= 45 ? 0.07 : 0.12);
    }
    return r;
  };
  const dCorp = b.taxes.corporate_tax - base.corporate_tax;
  const corpYield = dCorp > 0 ? (haven ? 0.03 : 0.08) : haven ? 0.15 : 0.1;
  const dVat = b.taxes.vat - base.vat;
  return country.revenue + yieldIncome(base.income_tax, b.taxes.income_tax) + dCorp * corpYield + dVat * 0.32;
}

/** Fixed costs (pensions admin, public pay outside the panel, etc.) chosen so the baseline deficit matches real data. */
export function otherSpending(country: Country): number {
  const interest = (country.baseline.debt_to_gdp * country.interestRate) / 100;
  return country.revenue + country.baseline.deficit - programmeSpending(country.budget) - interest;
}

/** Markets charge a premium as debt and deficits climb past where the country started (and past 90%). */
export function effectiveRate(country: Country, debt: number, deficit: number): number {
  const debtFloor = Math.max(90, country.baseline.debt_to_gdp + 5);
  const defFloor = Math.max(6, country.baseline.deficit + 1);
  // the average rate on a whole stock of debt moves slowly, so the premium is modest and capped
  return country.interestRate + Math.min(5, Math.max(0, debt - debtFloor) * 0.014 + Math.max(0, deficit - defFloor) * 0.09);
}

export interface FiscalPicture {
  revenue: number;
  programmes: number;
  other: number;
  recurring: number;
  interest: number;
  deficit: number;
}

export function fiscalPicture(country: Country, b: Budget, ind: Indicators, recurringPct: number): FiscalPicture {
  const revenue = revenueFor(country, b);
  const programmes = programmeSpending(b);
  const other = otherSpending(country);
  const interest = (ind.debt_to_gdp * effectiveRate(country, ind.debt_to_gdp, ind.deficit)) / 100;
  return { revenue, programmes, other, recurring: recurringPct, interest, deficit: programmes + other + recurringPct + interest - revenue };
}

export interface StepInput {
  country: Country;
  prev: Indicators;
  prevBudget: Budget;
  budget: Budget;
  prevRecurringPct: number;
  recurringPct: number;
  /** summed realised AI effects landing this year */
  effects: Partial<Indicators>;
  shocks: Partial<Indicators>;
  seed: number;
  year: number;
}

const spendDelta = (a: Budget, b: Budget, k: SpendKey) => b.spending[k] - a.spending[k];

/**
 * One year of the deterministic macro model. Simple, transparent rules of thumb
 * (Okun's law, fiscal multipliers, adaptive inflation, debt dynamics) so that the
 * AI's effect sizes sit on top of a consistent baseline.
 */
export function stepYear(inp: StepInput): Indicators {
  const { country, prev, prevBudget, budget, effects, shocks } = inp;
  const rng = makeRng(inp.seed, `macro-${inp.year}`);
  const base = country.baseline;
  const gStar = country.trendGrowth;
  const uStar = country.naturalUnemployment;
  const e = (k: IndicatorKey) => (effects[k] ?? 0) + (shocks[k] ?? 0);

  const prevFiscal = fiscalPicture(country, prevBudget, prev, inp.prevRecurringPct);
  const newFiscal = fiscalPicture(country, budget, prev, inp.recurringPct);
  // Positive impulse = looser policy. Multiplier is smaller when debt is already high.
  const multiplier = prev.debt_to_gdp > 100 ? 0.3 : 0.5;
  const impulse = clamp(newFiscal.deficit - newFiscal.interest - (prevFiscal.deficit - prevFiscal.interest), -4, 4);

  const growth = gStar + 0.45 * (prev.gdp_growth - gStar) + multiplier * impulse + e('gdp_growth') + rng.normal(0.3);
  const gap = growth - gStar;

  const unemployment = prev.unemployment - 0.35 * gap + 0.15 * (uStar - prev.unemployment) + e('unemployment') + rng.normal(0.12);

  const dVat = budget.taxes.vat - prevBudget.taxes.vat;
  const anchor = prev.inflation > 10 ? prev.inflation * 0.6 : 2;
  // a tight labour market and strong demand push prices up, so overspending at full employment shows up as inflation
  const overheating = 0.4 * Math.max(0, uStar - unemployment - 0.8);
  const inflation = 0.55 * prev.inflation + 0.45 * anchor + 0.3 * gap + overheating + 0.3 * dVat + e('inflation') + rng.normal(0.25);

  const housingPush = spendDelta(country.budget, budget, 'housing');
  const houseTarget = 3 - 2.5 * housingPush;
  const house_prices = 0.55 * prev.house_prices + 0.45 * houseTarget + 1.1 * gap - 0.4 * Math.max(0, inflation - 4) + e('house_prices') + rng.normal(0.8);

  const emigration =
    0.7 * prev.emigration + 0.3 * base.emigration + 0.35 * (unemployment - base.unemployment) + 0.08 * Math.max(0, house_prices - 5) + e('emigration') + rng.normal(0.3);

  const giniTarget =
    base.gini -
    0.45 * (budget.spending.welfare - country.budget.spending.welfare) -
    0.05 * (budget.taxes.income_tax - country.budget.taxes.income_tax) +
    0.12 * (unemployment - base.unemployment);
  const gini = prev.gini + 0.35 * (giniTarget - prev.gini) + e('gini') + rng.normal(0.1);

  // Automatic stabilisers: revenue falls and welfare rises in a downturn.
  const cyclical = -0.45 * gap;
  const deficit = newFiscal.deficit + cyclical + e('deficit');
  const nominal = growth + clamp(inflation, -2, 40);
  // surpluses partly go into reserve funds rather than retiring gross debt
  const debt = prev.debt_to_gdp / (1 + nominal / 100) + (deficit < 0 ? deficit * 0.5 : deficit) + e('debt_to_gdp');

  const out: Indicators = {
    gdp_growth: growth,
    unemployment,
    inflation,
    debt_to_gdp: debt,
    deficit,
    house_prices,
    emigration,
    gini,
  };
  for (const k of INDICATOR_KEYS) out[k] = round(clamp(out[k], BOUNDS[k][0], BOUNDS[k][1]), 2);
  return out;
}

/** Draw a realised value for an AI effect inside its stated range, centred on the central estimate. */
export function realiseEffect(item: PipelineItem, seed: number): number {
  const rng = makeRng(seed, `fx-${item.id}`);
  const [lo, hi] = item.range;
  const cap = EFFECT_CAPS[item.indicator];
  // triangular distribution peaking at the central estimate
  const u = rng.next();
  const c = clamp((item.delta - lo) / Math.max(1e-6, hi - lo), 0, 1);
  const v = u < c ? lo + Math.sqrt(u * (hi - lo) * (item.delta - lo)) : hi - Math.sqrt((1 - u) * (hi - lo) * (hi - item.delta));
  return round(clamp(Number.isFinite(v) ? v : item.delta, -cap, cap), 2);
}

/** Make an AI-supplied effect safe: cap magnitude, order the range, keep the delta inside it. */
export function sanitiseEffect<T extends { indicator: IndicatorKey; delta: number; range: [number, number]; lag_years: number }>(fx: T): T {
  const cap = EFFECT_CAPS[fx.indicator];
  const delta = clamp(Number(fx.delta) || 0, -cap, cap);
  let lo = clamp(Number(fx.range?.[0] ?? delta), -cap * 1.5, cap * 1.5);
  let hi = clamp(Number(fx.range?.[1] ?? delta), -cap * 1.5, cap * 1.5);
  if (lo > hi) [lo, hi] = [hi, lo];
  lo = Math.min(lo, delta);
  hi = Math.max(hi, delta);
  return { ...fx, delta: round(delta, 2), range: [round(lo, 2), round(hi, 2)], lag_years: clamp(Math.round(Number(fx.lag_years) || 0), 0, 4) };
}

/** Project indicators forward with no new decisions, for the dashboard's shaded projection bands. */
export function project(
  country: Country,
  start: Indicators,
  budget: Budget,
  recurringPct: number,
  pipeline: PipelineItem[],
  fromYear: number,
  years: number,
  seed: number,
): { year: number; mid: Indicators; lo: Indicators; hi: Indicators }[] {
  const out: { year: number; mid: Indicators; lo: Indicators; hi: Indicators }[] = [];
  let prev = start;
  for (let i = 1; i <= years; i++) {
    const year = fromYear + i;
    const effects: Partial<Indicators> = {};
    let spread: Partial<Indicators> = {};
    for (const p of pipeline) {
      if (p.landsYear === year && p.realised === undefined) {
        effects[p.indicator] = (effects[p.indicator] ?? 0) + p.delta;
        spread[p.indicator] = (spread[p.indicator] ?? 0) + (p.range[1] - p.range[0]) / 2;
      }
    }
    const mid = stepYear({ country, prev, prevBudget: budget, budget, prevRecurringPct: recurringPct, recurringPct, effects, shocks: {}, seed: seed + 7, year: year + 1000 });
    const widen = (k: IndicatorKey) => {
      const baseSpread: Record<IndicatorKey, number> = { gdp_growth: 0.8, unemployment: 0.5, inflation: 0.7, debt_to_gdp: 2, deficit: 0.7, house_prices: 2.5, emigration: 0.8, gini: 0.3 };
      return baseSpread[k] * Math.sqrt(i) + (spread[k] ?? 0);
    };
    const lo = { ...mid };
    const hi = { ...mid };
    for (const k of INDICATOR_KEYS) {
      lo[k] = round(mid[k] - widen(k), 2);
      hi[k] = round(mid[k] + widen(k), 2);
    }
    out.push({ year, mid, lo, hi });
    prev = mid;
  }
  return out;
}

export function describeBudgetChanges(country: Country, from: Budget, to: Budget): { summary: string; key: string; pctDelta: number }[] {
  const out: { summary: string; key: string; pctDelta: number }[] = [];
  for (const k of Object.keys(to.taxes) as (keyof Budget['taxes'])[]) {
    const a = from.taxes[k];
    const b = to.taxes[k];
    if (Math.abs(a - b) >= 0.25) {
      const label = k === 'income_tax' ? 'top income tax rate' : k === 'corporate_tax' ? 'corporate tax rate' : 'VAT';
      out.push({ summary: `${b > a ? 'Raise' : 'Cut'} ${label} ${round(a, 1)}% → ${round(b, 1)}%`, key: k, pctDelta: b - a });
    }
  }
  for (const k of SPEND_KEYS) {
    const a = from.spending[k];
    const b = to.spending[k];
    if (Math.abs(a - b) >= 0.05) {
      const bn = pctToBn(country, Math.abs(b - a));
      out.push({
        summary: `${b > a ? 'Increase' : 'Cut'} ${k} spending by ${country.currency}${bn >= 10 ? Math.round(bn) : round(bn, 1)}bn (${round(a, 1)}% → ${round(b, 1)}% of GDP)`,
        key: k,
        pctDelta: b - a,
      });
    }
  }
  return out;
}

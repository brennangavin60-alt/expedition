import type { Budget, Country, IndicatorKey, Indicators, PipelineItem, SpendKey, TaxKey } from '../../../shared/types';
import { SPEND_KEYS, SPEND_LABELS, TAX_KEYS } from '../../../shared/types';
import { stepYear } from '../../engine/economy';
import { clamp, makeRng, round } from '../../engine/rng';
import type { GameState } from '../../game/state';
import { ageingLevel, dependency, healthAgeingCost, pensionCost } from './ageing';
import { climateFor, demographyFor } from './params';
import { recurringOf } from './state';

export interface Pt {
  year: number;
  mid: number;
  lo: number;
  hi: number;
}

export interface Flag {
  id: string;
  tone: 'bad' | 'warn' | 'good';
  title: string;
  detail: string;
  /** the settings in force that drive it, with their estimated effect */
  drivers: string[];
}

export interface Outlook {
  startYear: number;
  horizon: number;
  debt: Pt[];
  deficit: Pt[];
  growth: Pt[];
  /** extra pension and health spending against the start of the game, % of GDP */
  ageing: Pt[];
  dependency: { year: number; value: number }[];
  /** cumulative housing shortfall, % of the housing stock (negative = surplus) */
  housing: Pt[];
  /** homes short, thousands */
  homesShort: Pt[];
  emissions: Pt[];
  emissionsTarget: { year: number; value: number }[];
  climateApplies: boolean;
  climateNote: string;
  targets: { year: number; below: number }[];
  flags: Flag[];
  /** now, +3 years and the horizon, for the summary table */
  now: { debt: number; deficit: number; growth: number };
  runs: number;
}

interface RunInput {
  country: Country;
  start: Indicators;
  budget: Budget;
  recurring: number;
  pipeline: PipelineItem[];
  fromYear: number;
  horizon: number;
  seed: number;
}

interface RunOut {
  debt: number[];
  deficit: number[];
  growth: number[];
  ageing: number[];
  housing: number[];
  homes: number[];
  emissions: number[];
}

const climateBase = (c: Country) => c.budget.spending.climate;

function targetAt(c: Country, year: number): number {
  const cp = climateFor(c);
  const pts: [number, number][] = [[c.startYear, 100], ...cp.targets.map(([y, below]) => [y, 100 - below] as [number, number])];
  if (year <= pts[0][0]) return 100;
  for (let i = 1; i < pts.length; i++) {
    if (year <= pts[i][0]) {
      const [y0, v0] = pts[i - 1];
      const [y1, v1] = pts[i];
      return v0 + ((v1 - v0) * (year - y0)) / (y1 - y0);
    }
  }
  return pts[pts.length - 1][1];
}

/** One simulated future. Persistent random draws (trend growth, rates, ageing cost, delivery) make the spread widen with time. */
function simulate(inp: RunInput, r: number): RunOut {
  const { country, budget, recurring, fromYear, horizon } = inp;
  const rng = makeRng(inp.seed, `outlook-${r}`);
  const tgShift = clamp(rng.normal(0.35), -0.8, 0.8);
  const rateShift = clamp(rng.normal(0.5), -1, 1.5);
  const ageMult = clamp(1 + rng.normal(0.15), 0.7, 1.4);
  const climateMult = clamp(1 + rng.normal(0.2), 0.6, 1.5);
  const supplyMult = clamp(1 + rng.normal(0.12), 0.75, 1.3);
  const fxDraw = rng.next();
  const c: Country = { ...country, trendGrowth: country.trendGrowth + tgShift, interestRate: Math.max(0.2, country.interestRate + rateShift) };
  const dem = demographyFor(country);
  const cp = climateFor(country);

  let prev = inp.start;
  const out: RunOut = { debt: [], deficit: [], growth: [], ageing: [], housing: [], homes: [], emissions: [] };
  let shortfall = country.tags.includes('housing crisis') ? 3 : 0.5;
  const gapStart = country.tags.includes('housing crisis') ? 0.35 : country.tags.includes('low growth') || country.tags.includes('ageing population') ? 0 : 0.1;
  const natural = (dep: number) => clamp(0.35 - 0.012 * (dep - 20), -0.6, 0.5);
  const demandStart = natural(dependency(country, country.startYear)) + -country.baseline.emigration / 10 + 0.2;
  let pop = country.population;
  let emissions = 100 * (1 + cp.drift / 100) ** Math.max(0, fromYear - country.startYear);
  const dHousing = budget.spending.housing - country.budget.spending.housing;
  const dClimate = budget.spending.climate - climateBase(country);

  for (let i = 1; i <= horizon; i++) {
    const year = fromYear + i;
    const effects: Partial<Record<IndicatorKey, number>> = {};
    for (const p of inp.pipeline) {
      if (p.landsYear === year && p.realised === undefined) effects[p.indicator] = (effects[p.indicator] ?? 0) + p.delta + (fxDraw - 0.5) * (p.range[1] - p.range[0]);
    }
    const age = ageingLevel(country, budget, year) * ageMult;
    // missing a climate target later costs money (permits, fines, emergency measures)
    const gap = cp.applies ? Math.max(0, emissions - targetAt(country, year)) : 0;
    const firstTarget = cp.targets[0]?.[0] ?? 9999;
    const climateCost = cp.applies && year >= firstTarget ? Math.min(1.2, 0.02 * gap) : 0;
    effects.deficit = (effects.deficit ?? 0) + age + climateCost;

    const next = stepYear({ country: c, prev, prevBudget: budget, budget, prevRecurringPct: recurring, recurringPct: recurring, effects, shocks: {}, seed: inp.seed + r * 7919, year: year + 1000 * (r + 1) });

    // housing: demand from people, supply from spending and prices
    const dep = dependency(country, year);
    const demand = natural(dep) + -next.emigration / 10 + 0.2;
    const ramp = Math.min(1, i / 3);
    const supply = clamp((demandStart - gapStart + 1.4 * ramp * dHousing + 0.04 * (next.house_prices - country.baseline.house_prices)) * supplyMult, 0.1, 2.4);
    shortfall += demand - supply;
    pop *= 1 + (natural(dep) + -next.emigration / 10) / 100;
    // emissions: drift, growth rebound, and what climate spending buys
    emissions *= 1 + (cp.drift + 0.35 * (next.gdp_growth - c.trendGrowth) - 4 * cp.responsiveness * climateMult * ramp * dClimate) / 100;

    out.debt.push(next.debt_to_gdp);
    out.deficit.push(next.deficit);
    out.growth.push(next.gdp_growth);
    out.ageing.push(age);
    out.housing.push(shortfall);
    out.homes.push((shortfall / 100) * pop * 1000 * 0.43);
    out.emissions.push(emissions);
    prev = next;
  }
  return out;
}

const quant = (xs: number[], q: number) => {
  const a = [...xs].sort((x, y) => x - y);
  const i = (a.length - 1) * q;
  const lo = Math.floor(i);
  return a[lo] + (a[Math.min(a.length - 1, lo + 1)] - a[lo]) * (i - lo);
};

function bands(runs: RunOut[], key: keyof RunOut, fromYear: number, horizon: number, d = 2): Pt[] {
  return Array.from({ length: horizon }, (_, i) => {
    const xs = runs.map((r) => r[key][i]);
    return { year: fromYear + i + 1, mid: round(quant(xs, 0.5), d), lo: round(quant(xs, 0.1), d), hi: round(quant(xs, 0.9), d) };
  });
}

const median = (runs: RunOut[], key: keyof RunOut, i: number) => quant(runs.map((r) => r[key][i]), 0.5);

export function fromYearOf(s: GameState) {
  return s.history.length ? s.history[s.history.length - 1].year : s.year - 1;
}

function inputFor(s: GameState, budget: Budget, horizon: number, recurring: number): RunInput {
  return { country: s.country, start: s.indicators, budget, recurring, pipeline: s.pipeline, fromYear: fromYearOf(s), horizon, seed: s.seed + 31 };
}

const N_MAIN = 40;
const N_ALT = 10;

/** Deterministic long-run projection of the current policies. Same inputs always give the same answer. */
export function longOutlook(s: GameState, horizon: 10 | 20 = 20, budget: Budget = s.budget): Outlook {
  const c = s.country;
  const recurring = recurringOf(s);
  const inp = inputFor(s, budget, 20, recurring);
  const runs = Array.from({ length: N_MAIN }, (_, r) => simulate(inp, r));
  const from = inp.fromYear;
  const cp = climateFor(c);
  const H = 20;
  const outlook: Outlook = {
    startYear: c.startYear,
    horizon: H,
    debt: bands(runs, 'debt', from, H, 1),
    deficit: bands(runs, 'deficit', from, H, 2),
    growth: bands(runs, 'growth', from, H, 2),
    ageing: bands(runs, 'ageing', from, H, 2),
    dependency: Array.from({ length: H }, (_, i) => ({ year: from + i + 1, value: round(dependency(c, from + i + 1), 1) })),
    housing: bands(runs, 'housing', from, H, 2),
    homesShort: bands(runs, 'homes', from, H, 0),
    emissions: bands(runs, 'emissions', from, H, 1),
    emissionsTarget: Array.from({ length: H }, (_, i) => ({ year: from + i + 1, value: round(targetAt(c, from + i + 1), 1) })),
    climateApplies: cp.applies,
    climateNote: cp.note,
    targets: cp.targets.map(([year, below]) => ({ year, below })),
    flags: [],
    now: { debt: s.indicators.debt_to_gdp, deficit: s.indicators.deficit, growth: s.indicators.gdp_growth },
    runs: N_MAIN,
  };
  outlook.flags = buildFlags(s, outlook, runs, budget, recurring, Math.min(horizon, H));
  return outlook;
}

// ------------------------------------------------------------------ what drives the long-run problems

function revert(c: Country, b: Budget, kind: 'tax' | 'spend', key: TaxKey | SpendKey): Budget {
  const out = structuredClone(b);
  if (kind === 'tax') out.taxes[key as TaxKey] = c.budget.taxes[key as TaxKey];
  else out.spending[key as SpendKey] = c.budget.spending[key as SpendKey];
  return out;
}

interface Driver {
  label: string;
  /** estimated change in the metric at the horizon caused by this setting */
  effect: number;
}

function debtDrivers(s: GameState, budget: Budget, recurring: number, idx: number): Driver[] {
  const c = s.country;
  const base = Array.from({ length: N_ALT }, (_, r) => simulate(inputFor(s, budget, idx + 1, recurring), r)).map((r) => r.debt[idx]);
  const mine = quant(base, 0.5);
  const out: Driver[] = [];
  const check = (label: string, alt: Budget, rec = recurring) => {
    const v = quant(Array.from({ length: N_ALT }, (_, r) => simulate(inputFor(s, alt, idx + 1, rec), r).debt[idx]), 0.5);
    out.push({ label, effect: mine - v });
  };
  for (const k of TAX_KEYS) {
    const d = budget.taxes[k] - c.budget.taxes[k];
    if (Math.abs(d) >= 0.4) check(`${k === 'income_tax' ? 'Income tax' : k === 'corporate_tax' ? 'Corporate tax' : 'VAT'} at ${round(budget.taxes[k], 1)}% (${d > 0 ? '+' : ''}${round(d, 1)} on the start)`, revert(c, budget, 'tax', k));
  }
  for (const k of SPEND_KEYS) {
    const d = budget.spending[k] - c.budget.spending[k];
    if (Math.abs(d) >= 0.08) check(`${SPEND_LABELS[k]} spending at ${round(budget.spending[k], 1)}% of GDP (${d > 0 ? '+' : ''}${round(d, 1)} on the start)`, revert(c, budget, 'spend', k));
  }
  if (recurring > 0.05) check(`New recurring commitments of ${round(recurring, 1)}% of GDP`, budget, 0);
  return out;
}

function buildFlags(s: GameState, o: Outlook, runs: RunOut[], budget: Budget, recurring: number, horizon: number): Flag[] {
  const c = s.country;
  const flags: Flag[] = [];
  const hIdx = horizon - 1;
  const hYear = o.debt[hIdx].year;
  const debtNow = s.indicators.debt_to_gdp;
  const debtH = o.debt[hIdx];
  const debt3 = o.debt[2].mid;
  const topDrivers = (list: Driver[], sign: 1 | -1, unit: string, min: number) =>
    list
      .filter((d) => d.effect * sign > min)
      .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect))
      .slice(0, 3)
      .map((d) => `${d.label}: ${d.effect > 0 ? 'adds' : 'takes off'} about ${Math.abs(d.effect).toFixed(1)} ${unit} by ${hYear}`);

  // debt
  const drivers = debtDrivers(s, budget, recurring, hIdx);
  if (debtH.mid > debtNow + 8) {
    const fade = debt3 <= debtNow + 2;
    flags.push({
      id: 'debt',
      tone: debtH.mid > Math.max(100, debtNow + 25) ? 'bad' : 'warn',
      title: `Debt reaches ${debtH.mid.toFixed(0)}% of GDP by ${hYear}${fade ? ', after a quiet first three years' : ''}`,
      detail: `${fade ? `It is ${debt3.toFixed(0)}% in three years, so it looks fine for now. ` : ''}The range runs from ${debtH.lo.toFixed(0)}% to ${debtH.hi.toFixed(0)}%. Today it is ${debtNow.toFixed(0)}%.`,
      drivers: topDrivers(drivers, 1, 'points of debt', 1.5),
    });
  } else if (debtH.mid < debtNow - 8) {
    flags.push({ id: 'debt', tone: 'good', title: `Debt falls to ${debtH.mid.toFixed(0)}% of GDP by ${hYear}`, detail: `From ${debtNow.toFixed(0)}% today, within a range of ${debtH.lo.toFixed(0)}% to ${debtH.hi.toFixed(0)}%. That depends on holding today's settings and on growth staying close to trend.`, drivers: topDrivers(drivers, -1, 'points of debt', 1.5) });
  } else {
    flags.push({ id: 'debt', tone: 'good', title: `Debt is roughly stable at ${debtH.mid.toFixed(0)}% of GDP`, detail: `Range ${debtH.lo.toFixed(0)}% to ${debtH.hi.toFixed(0)}% by ${hYear}.`, drivers: [] });
  }

  // ageing
  const ageH = o.ageing[hIdx];
  const dem = demographyFor(c);
  const pensionNow = pensionCost(c, budget, fromYearOf(s) + 1);
  const pensionH = pensionCost(c, budget, hYear);
  const healthH = healthAgeingCost(c, budget, hYear);
  const deficitH = o.deficit[hIdx].mid;
  const depNow = dependency(c, fromYearOf(s) + 1);
  const depH = dependency(c, hYear);
  if (ageH.mid >= 0.4) {
    const covered = deficitH <= 3 && o.deficit[hIdx].mid <= o.deficit[0].mid + 0.3;
    flags.push({
      id: 'ageing',
      tone: covered ? 'warn' : 'bad',
      title: `Pension and health costs rise ${ageH.mid.toFixed(1)}% of GDP by ${hYear}`,
      detail: `There are ${depNow.toFixed(0)} people over 65 for every 100 of working age now and ${depH.toFixed(0)} by ${hYear}. Pensions go from ${dem.pension0.toFixed(1)}% to about ${pensionH.toFixed(1)}% of GDP${healthH > 0.05 ? `, and ageing adds ${healthH.toFixed(1)}% on health` : ''}. ${covered ? 'The current tax take covers it, with little room left.' : 'The current tax take does not cover it.'}`,
      drivers: [
        ...(budget.spending.welfare > c.budget.spending.welfare + 0.1 ? [`Welfare spending is ${round(budget.spending.welfare - c.budget.spending.welfare, 1)} points of GDP above the start, which makes every future rise in pension costs bigger`] : []),
        ...(pensionNow > 0 && budget.taxes.income_tax < c.budget.taxes.income_tax - 0.4 ? [`Income tax is ${round(c.budget.taxes.income_tax - budget.taxes.income_tax, 1)} points below the start, so there is less to pay for it`] : []),
      ],
    });
  }

  // housing
  const hs = o.housing[hIdx];
  const homesNow = o.homesShort[hIdx];
  if (hs.mid >= 4) {
    flags.push({
      id: 'housing',
      tone: hs.mid >= 8 ? 'bad' : 'warn',
      title: `Housing shortfall reaches ${hs.mid.toFixed(0)}% of the stock by ${hYear}`,
      detail: `About ${Math.round(homesNow.mid / 10) * 10}k homes short (range ${Math.round(homesNow.lo / 10) * 10}k to ${Math.round(homesNow.hi / 10) * 10}k). Demand comes from population growth and smaller households; supply from housing spending and prices.`,
      drivers: budget.spending.housing <= c.budget.spending.housing + 0.05 ? [`Housing spending is at ${round(budget.spending.housing, 1)}% of GDP, no higher than at the start`] : [`Housing spending of ${round(budget.spending.housing, 1)}% of GDP is not enough to close the gap`],
    });
  } else if (hs.mid <= 0) {
    flags.push({ id: 'housing', tone: 'good', title: 'Housing supply keeps up with demand', detail: `By ${hYear} the stock is ${Math.abs(hs.mid).toFixed(1)}% ahead of need.`, drivers: [] });
  }

  // climate
  if (o.climateApplies) {
    const first = o.targets[0];
    const idx = Math.min(H_IDX(o, first.year), hIdx);
    const gap = o.emissions[idx].mid - o.emissionsTarget[idx].value;
    if (gap > 4) {
      flags.push({
        id: 'climate',
        tone: gap > 15 ? 'bad' : 'warn',
        title: `Misses the ${first.year} climate target by ${gap.toFixed(0)} points`,
        detail: `Emissions are on course for ${o.emissions[idx].mid.toFixed(0)} against a target of ${o.emissionsTarget[idx].value.toFixed(0)} (start year = 100). After the target date the shortfall costs money: permits, fines and emergency measures.`,
        drivers: budget.spending.climate <= c.budget.spending.climate + 0.05 ? [`Climate spending is at ${round(budget.spending.climate, 1)}% of GDP, no higher than at the start`] : [`Climate spending of ${round(budget.spending.climate, 1)}% of GDP is not enough on its own`],
      });
    } else {
      flags.push({ id: 'climate', tone: 'good', title: `On course for the ${first.year} climate target`, detail: `Emissions reach ${o.emissions[idx].mid.toFixed(0)} against a target of ${o.emissionsTarget[idx].value.toFixed(0)}.`, drivers: [] });
    }
  }

  // deficit
  if (deficitH > 3.5) flags.push({ id: 'deficit', tone: 'bad', title: `Still running a ${deficitH.toFixed(1)}% deficit in ${hYear}`, detail: `At today's settings the books do not balance in the long run, even allowing for growth.`, drivers: [] });
  const order = { bad: 0, warn: 1, good: 2 } as const;
  return flags.sort((a, b) => order[a.tone] - order[b.tone]);
}

const H_IDX = (o: Outlook, year: number) => Math.max(0, o.debt.findIndex((p) => p.year >= year) < 0 ? o.debt.length - 1 : o.debt.findIndex((p) => p.year >= year));

/** Headline numbers at 10 and 20 years, for the summary table. */
export function summaryRows(o: Outlook, years: number[]) {
  return years.map((n) => {
    const i = Math.min(n, o.debt.length) - 1;
    return { years: n, year: o.debt[i].year, debt: o.debt[i], deficit: o.deficit[i], ageing: o.ageing[i], housing: o.housing[i], homes: o.homesShort[i], emissions: o.emissions[i], target: o.emissionsTarget[i].value };
  });
}

void median;

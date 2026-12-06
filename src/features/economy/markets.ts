import type { Country, Indicators, MarketState } from '../../../shared/types';
import { effectiveRate, fiscalPicture } from '../../engine/economy';
import { clamp, makeRng, round } from '../../engine/rng';
import type { GameState } from '../../game/state';
import { addEffect, adjustApproval, addGroupDeltas, bump, diff, extraEventKinds, registerSystem, type YearCtx } from '../../game/systems';
import { ECB_PATH, EDP_AT_START, bankFor, type BankInfo } from './params';
import { econ, recurringOf } from './state';


// ------------------------------------------------------------------ ratings

export const RATINGS = ['AAA', 'AA+', 'AA', 'AA-', 'A+', 'A', 'A-', 'BBB+', 'BBB', 'BBB-', 'BB+', 'BB', 'BB-', 'B+', 'B', 'B-', 'CCC+', 'CCC', 'CCC-', 'CC', 'C', 'D'];
/** extra yield over the safe long rate for each notch, points */
const SPREAD = [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.8, 1.0, 1.3, 1.6, 2.1, 2.7, 3.4, 4.3, 5.3, 6.5, 8, 10, 12, 15, 18, 22];

export const ratingOf = (n: number) => RATINGS[clamp(Math.round(n), 0, RATINGS.length - 1)];
export const notchOf = (r: string) => Math.max(0, RATINGS.indexOf(r));
export const spreadFor = (n: number) => SPREAD[clamp(Math.round(n), 0, SPREAD.length - 1)];
export const isInvestmentGrade = (n: number) => n <= 9;

export interface FundamentalParts {
  debt: number;
  deficit: number;
  growth: number;
  inflation: number;
  jobs: number;
}

/** How weak the public finances look, in notches. Only changes matter: a per-country bias pins the starting rating. */
export function fundamentalParts(ind: Indicators, reserve: boolean): FundamentalParts {
  return {
    debt: (0.07 * Math.max(0, ind.debt_to_gdp - 40) + 0.05 * Math.max(0, ind.debt_to_gdp - 100)) * (reserve ? 0.7 : 1),
    deficit: 0.45 * Math.max(0, ind.deficit - 3) - Math.min(0.5, 0.15 * Math.max(0, -ind.deficit)),
    growth: 0.35 * Math.max(0, 1 - ind.gdp_growth) - 0.08 * Math.max(0, ind.gdp_growth - 3),
    inflation: 0.2 * Math.max(0, ind.inflation - 5),
    jobs: 0.08 * Math.max(0, ind.unemployment - 12),
  };
}
export const fundamentals = (ind: Indicators, reserve: boolean) => Object.values(fundamentalParts(ind, reserve)).reduce((a, b) => a + b, 0);

/** Moves at most two notches down and one up a year, and only once the gap is clear. */
export function stepNotch(current: number, target: number): number {
  const gap = target - current;
  if (gap >= 0.75) return Math.min(RATINGS.length - 1, current + Math.min(2, Math.round(gap)));
  if (gap <= -1) return Math.max(0, current - 1);
  return current;
}

// ------------------------------------------------------------------ central bank and yields

/** Taylor-style rule with smoothing. The ECB mostly looks past one member's numbers. */
export function nextPolicyRate(country: Country, bank: BankInfo, ind: Indicators, prev: number, year: number): number {
  if (bank.eurozone && country.startYear < 2016 && ECB_PATH[year] !== undefined) return ECB_PATH[year];
  const pi = clamp(ind.inflation, -2, 60);
  const gap = clamp(1.5 * (country.naturalUnemployment - ind.unemployment), -6, 6);
  let target = bank.rStar + pi + 0.5 * (pi - 2) + 0.5 * gap;
  if (bank.eurozone) {
    const w = Math.min(0.25, country.gdpBn / 16500);
    target = w * target + (1 - w) * (bank.rStar + 2.3);
  }
  target = clamp(target, 0, 150);
  const limit = Math.max(1.5, 0.15 * prev);
  const next = prev + clamp(0.5 * (target - prev), -limit, limit);
  return clamp(Math.round(next * 4) / 4, 0, 150);
}

export function bondYield(ind: Indicators, bank: BankInfo, policyRate: number, notch: number, panic: boolean, edp: boolean): number {
  const safe = 0.5 * policyRate + 0.5 * (bank.rStar + clamp(ind.inflation, 0, 12)) + 0.6;
  const stress = (0.035 * Math.max(0, ind.debt_to_gdp - 80) + 0.18 * Math.max(0, ind.deficit - 4) + 0.12 * Math.max(0, -ind.gdp_growth)) * (bank.reserve ? 0.6 : 1);
  return round(Math.max(0.1, safe + spreadFor(notch) + stress + (panic ? 1.5 : 0) + (edp ? 0.2 : 0)), 2);
}

/** 0 = calm. Markets forgive what they have already lived with at the start. */
export function panicStress(s: GameState, ind: Indicators): number {
  const c = s.country;
  const bank = bankFor(c);
  const debt = Math.max(0, (ind.debt_to_gdp - Math.max(90, c.baseline.debt_to_gdp + 10)) / 50);
  const def = Math.max(0, (ind.deficit - Math.max(5, c.baseline.deficit + 1.5)) / 5);
  const rating = (s.markets.notch ?? 0) >= 10 ? 0.4 : 0;
  const out = s.markets.outlook === 'negative' ? 0.15 : 0;
  return (debt + def + rating + out) * (bank.reserve ? 0.5 : 1);
}

// ------------------------------------------------------------------ state

function freshBase(s: GameState, bank: BankInfo) {
  const c = s.country;
  const startNotch = bank.startRating ? notchOf(bank.startRating) : clamp(Math.round(2 + fundamentals(c.baseline, bank.reserve)), 0, 21);
  return { policyRate: bank.startRate, notch: startNotch, bias: startNotch - fundamentals(c.baseline, bank.reserve), yield: 0 };
}

export function initMarkets(s: GameState) {
  const m: MarketState = s.markets;
  const bank = bankFor(s.country);
  m.bankName = bank.name;
  m.eurozone = bank.eurozone;
  m.fiscalRules = bank.fiscalRules;
  if (m.base && m.notch !== undefined) return;
  const base = freshBase(s, bank);
  const fresh = s.history.length === 0 || s.indicators.debt_to_gdp === s.country.baseline.debt_to_gdp;
  m.base = base;
  m.notch = fresh ? base.notch : clamp(Math.round(base.bias + fundamentals(s.indicators, bank.reserve)), 0, 21);
  m.rating = ratingOf(m.notch);
  m.policyRate = base.policyRate;
  m.outlook = 'stable';
  m.spread = spreadFor(m.notch);
  m.edp = false;
  m.ruleBreachYears = 0;
  if (bank.fiscalRules) {
    const d = s.country.baseline.deficit;
    m.ruleBreachYears = EDP_AT_START.has(s.country.id) ? 2 : d > 3 ? 1 : 0;
    m.edp = m.ruleBreachYears >= 2;
  }
  m.bondYield = bondYield(s.indicators, bank, m.policyRate, m.notch, false, !!m.edp);
  base.yield = m.bondYield;
  m.history = m.history?.length ? m.history : [{ year: s.country.startYear - 1, policyRate: m.policyRate, bondYield: m.bondYield, rating: m.rating, spread: m.spread }];
}

// ------------------------------------------------------------------ the year

interface Charges {
  policy: number;
  rating: number;
  panic: number;
}
const REPRICE = 0.22;

/** Extra annual borrowing cost, % of GDP, on top of what the macro model's own debt premium already captures. */
export function marketCharges(s: GameState, ind: Indicators, panic: boolean): Charges {
  const c = s.country;
  const m = s.markets;
  const base = m.base!;
  const mult = diff(s).market;
  const debtShare = (ind.debt_to_gdp / 100) * REPRICE * mult;
  const policy = 0.5 * c.interestRate * ((m.policyRate - base.policyRate) / Math.max(base.policyRate, 2)) * debtShare;
  const rating = 0.5 * (spreadFor(m.notch ?? 0) - spreadFor(base.notch)) * debtShare;
  const panicCost = panic ? 1.5 * debtShare : 0;
  const cap = (v: number) => clamp(v, -0.4, 1.5);
  return { policy: cap(policy), rating: cap(rating), panic: cap(panicCost) };
}

function preStep(s: GameState, ctx: YearCtx) {
  if (ctx.kind !== 'player') return;
  const m = s.markets;
  if (!m.base) initMarkets(s);
  const mult = diff(s).market;
  // a default announced last year lands now: creditors take a loss, the economy takes a hit, the rating restarts low
  if (m.defaultDue) {
    m.defaultDue = false;
    m.defaultYear = ctx.year;
    addEffect(ctx, 'debt_to_gdp', -round(0.35 * ctx.before.debt_to_gdp, 1), 'Debt restructuring: creditors take a 35% loss', 'event');
    addEffect(ctx, 'gdp_growth', -2.5, 'Default and banking crisis', 'event');
    m.notch = 17;
    m.rating = ratingOf(17);
    m.outlook = 'stable';
    bump(s, 'defaults');
    ctx.notes.push(`${s.country.name} has restructured its debt. Creditors took a 35% loss and banks are shut for days.`);
  }
  const rng = makeRng(s.seed, `panic-${ctx.year}`);
  const stress = panicStress(s, ctx.before);
  const panic = stress > 0 && rng.chance(clamp(0.45 * stress * mult, 0, 0.65));
  if (panic) {
    m.panicYear = ctx.year;
    bump(s, 'market_panics');
  }
  const ch = marketCharges(s, ctx.before, panic);
  const rating = m.rating;
  const dRate = m.policyRate - m.base!.policyRate;
  if (Math.abs(ch.policy) >= 0.01) addEffect(ctx, 'deficit', round(ch.policy, 2), ch.policy > 0 ? `${m.bankName[0].toUpperCase()}${m.bankName.slice(1)} rate at ${m.policyRate}% raises borrowing costs` : `Lower central bank rate (${m.policyRate}%) cuts borrowing costs`, 'system');
  if (Math.abs(ch.rating) >= 0.01) addEffect(ctx, 'deficit', round(ch.rating, 2), ch.rating > 0 ? `Higher borrowing costs: rating cut from ${RATINGS[m.base!.notch]} to ${rating}` : `Cheaper borrowing: rating raised from ${RATINGS[m.base!.notch]} to ${rating}`, 'system');
  if (panic) {
    addEffect(ctx, 'deficit', round(ch.panic, 2), 'Bond market panic: emergency borrowing costs', 'event');
    addEffect(ctx, 'gdp_growth', round(-0.5 * Math.min(1.4, mult), 2), 'Bond market sell-off hits investment', 'event');
    ctx.notes.push(`Bond market panic. Investors demanded about 1.5 points more to hold ${s.country.name}'s debt.`);
  }
  // below investment grade, credit tightens and growth suffers; a weak currency also lifts prices
  const junk = Math.max(0, (m.notch ?? 0) - 9);
  const bank = bankFor(s.country);
  // shut out of the markets, a country borrows from official lenders at below-market rates, on conditions
  const programme = (m.notch ?? 0) >= (bank.eurozone ? 12 : 13) && !bank.reserve;
  if (programme && !m.programme) ctx.notes.push(`Markets will no longer lend at a price the country can pay. ${bank.eurozone ? 'The EU and IMF' : 'The IMF'} step in with a programme, on conditions.`);
  m.programme = programme;
  if (programme) {
    const pic = fiscalPicture(s.country, ctx.budget, ctx.before, recurringOf(s));
    const excess = Math.max(0, pic.interest - (ctx.before.debt_to_gdp * s.country.interestRate * 0.7) / 100);
    const relief = Math.min(12, excess * (bank.eurozone ? 0.8 : 0.5));
    if (relief >= 0.05) addEffect(ctx, 'deficit', -round(relief, 2), `${bank.eurozone ? 'EU-IMF' : 'IMF'} programme: loans below market rates`, 'system');
  }
  if (junk > 0) {
    const k = (bank.reserve ? 0.5 : 1) * (programme ? 0.6 : 1) * Math.min(1.4, mult);
    addEffect(ctx, 'gdp_growth', round(-Math.min(3, 0.3 * junk) * k, 2), `Lost market confidence at a ${rating} rating: credit is tight`, 'system');
    if (junk >= 4 && !bank.reserve && !bank.eurozone) addEffect(ctx, 'inflation', round(Math.min(3, 0.35 * junk) * k, 2), 'Weak currency pushes up import prices', 'system');
  }
  // rate rises and falls pass through to mortgages and investment
  const hist = m.history;
  const last = hist[hist.length - 1];
  const dYear = last ? m.policyRate - last.policyRate : 0;
  if (Math.abs(dYear) >= 0.5 && dRate !== undefined) {
    const k = clamp(dYear / Math.max(1, Math.abs(last?.policyRate ?? 2) / 2), -2, 2);
    addEffect(ctx, 'gdp_growth', round(clamp(-0.15 * k, -0.35, 0.35), 2), dYear > 0 ? 'Central bank raised interest rates' : 'Central bank cut interest rates', 'system');
    addGroupDeltas(ctx, dYear > 0 ? 'Higher mortgage and loan payments' : 'Lower mortgage and loan payments', { homeowners: clamp(-1.2 * k, -2.5, 2.5), young: clamp(-0.5 * k, -1, 1), business: clamp(-0.5 * k, -1, 1) });
  }
  if (m.fiscalRules && m.edp) {
    addEffect(ctx, 'gdp_growth', -0.1, 'EU excessive deficit procedure weighs on investment', 'system');
    if (m.ruleBreachYears >= 4) addEffect(ctx, 'deficit', 0.1, 'EU fine for missing its deficit deadlines', 'system');
  }
}

function postStep(s: GameState, ctx: YearCtx) {
  if (ctx.kind !== 'player') return;
  const m = s.markets;
  if (!m.base) initMarkets(s);
  const bank = bankFor(s.country);
  const ind = s.indicators;
  const mult = diff(s).market;
  const panic = m.panicYear === ctx.year;
  const prevNotch = m.notch ?? m.base!.notch;

  // central bank
  const prevRate = m.policyRate;
  m.policyRate = nextPolicyRate(s.country, bank, ind, prevRate, ctx.year);
  if (Math.abs(m.policyRate - prevRate) >= 0.5) ctx.notes.push(`${cap1(bank.name)} ${m.policyRate > prevRate ? 'raised' : 'cut'} its rate from ${prevRate}% to ${m.policyRate}%. You have no say in that.`);

  // rating
  const parts = fundamentalParts(ind, bank.reserve);
  const target = m.base!.bias + Object.values(parts).reduce((a, b) => a + b, 0);
  m.notch = stepNotch(prevNotch, target);
  m.rating = ratingOf(m.notch);
  m.outlook = target - m.notch >= 0.5 ? 'negative' : target - m.notch <= -0.6 ? 'positive' : 'stable';
  if (m.notch >= 19 && ind.debt_to_gdp > 90 && !m.defaultDue && !(m.defaultYear && ctx.year - m.defaultYear < 6)) {
    m.defaultDue = true;
    ctx.notes.push('The government cannot meet its debt payments. Creditors have been told to expect a restructuring next year.');
  }
  if (m.defaultYear === ctx.year) adjustApproval(s, ctx, -4, 'Sovereign default');
  if (m.notch !== prevNotch) {
    const was = RATINGS[prevNotch];
    const prevParts = fundamentalParts(ctx.before, bank.reserve);
    const reasons: string[] = [];
    if (parts.debt - prevParts.debt > 0.1 || ind.debt_to_gdp > ctx.before.debt_to_gdp + 1) reasons.push(`debt ${ind.debt_to_gdp > ctx.before.debt_to_gdp ? 'rose' : 'fell'} to ${ind.debt_to_gdp.toFixed(0)}% of GDP`);
    if (ind.deficit > 3) reasons.push(`deficit of ${ind.deficit.toFixed(1)}% of GDP`);
    if (ind.gdp_growth < 1) reasons.push(`growth of ${ind.gdp_growth.toFixed(1)}%`);
    if (ind.inflation > 6) reasons.push(`inflation at ${ind.inflation.toFixed(1)}%`);
    if (!reasons.length) reasons.push('stronger public finances');
    m.lastChange = { year: ctx.year, from: was, to: m.rating, reasons };
    const worse = m.notch > prevNotch;
    ctx.notes.push(`Credit rating ${worse ? 'cut' : 'raised'} from ${was} to ${m.rating}: ${reasons.join(', ')}.`);
    const hit = clamp(0.7 * Math.abs(m.notch - prevNotch) * Math.min(1.4, mult), 0.4, 2.5);
    adjustApproval(s, ctx, worse ? -hit : hit * 0.4, worse ? `Credit rating cut to ${m.rating}` : `Credit rating raised to ${m.rating}`);
    if (!worse && m.lastChange.reasons.length === 0) m.lastChange.reasons = ['stronger public finances'];
  }
  if (panic) adjustApproval(s, ctx, -Math.min(2, 1 * mult), 'Bond market panic');
  if (m.programme) adjustApproval(s, ctx, -1, 'Bailout programme conditions');

  // EU rules
  if (m.fiscalRules) {
    const excused = ind.gdp_growth < -1;
    const breach = !excused && (ind.deficit > 3 || (ind.debt_to_gdp > 60 && ind.debt_to_gdp - ctx.before.debt_to_gdp > 1.5));
    const wasEdp = !!m.edp;
    m.ruleBreachYears = breach ? m.ruleBreachYears + 1 : Math.max(0, m.ruleBreachYears - 1);
    m.edp = m.ruleBreachYears >= 2 || (wasEdp && m.ruleBreachYears >= 1);
    if (m.edp && !wasEdp) {
      ctx.notes.push('The European Commission has opened an excessive deficit procedure. Brussels now sets deadlines for bringing the deficit under 3% of GDP.');
      adjustApproval(s, ctx, -1.5 * Math.min(1.3, mult), 'EU excessive deficit procedure opened');
    } else if (m.edp) {
      adjustApproval(s, ctx, -0.6 * Math.min(1.3, mult), 'Under EU excessive deficit procedure');
    } else if (!m.edp && wasEdp) ctx.notes.push('The EU closed its excessive deficit procedure against you.');
  }

  // yield and history
  m.spread = spreadFor(m.notch);
  m.bondYield = bondYield(ind, bank, m.policyRate, m.notch, panic, !!m.edp);
  m.history = [...m.history.filter((h) => h.year !== ctx.year), { year: ctx.year, policyRate: m.policyRate, bondYield: m.bondYield, rating: m.rating, spread: m.spread }].slice(-40);

  // budget record for the budget screen
  const e = econ(s);
  const rec = recurringOf(s);
  e.budgets = [...e.budgets.filter((b) => b.year !== ctx.year), { year: ctx.year, budget: structuredClone(ctx.budget), recurringPct: rec, picture: fiscalPicture(s.country, ctx.budget, ctx.before, rec), deficit: ind.deficit }].slice(-30);
}

const cap1 = (t: string) => t[0].toUpperCase() + t.slice(1);

// ------------------------------------------------------------------ warnings for the briefing

export interface MarketWarning {
  tone: 'neg' | 'neutral';
  text: string;
}

export function marketWarnings(s: GameState): MarketWarning[] {
  const m = s.markets;
  const out: MarketWarning[] = [];
  const ind = s.indicators;
  if (m.fiscalRules) {
    const draftPic = fiscalPicture(s.country, s.draft?.budget ?? s.budget, ind, recurringOf(s));
    if (m.edp) out.push({ tone: 'neg', text: `Excessive deficit procedure open (${m.ruleBreachYears} years in breach). Each year in it costs approval and growth; ${m.ruleBreachYears >= 4 ? 'fines are now being imposed.' : 'fines follow after four.'}` });
    else if (ind.deficit > 3 && ind.gdp_growth >= -1) out.push({ tone: 'neg', text: `Deficit of ${ind.deficit.toFixed(1)}% is over the EU limit of 3%. A second year in breach opens an excessive deficit procedure.` });
    else if (draftPic.deficit > 3 && s.gov.step !== 'results') out.push({ tone: 'neutral', text: `At the settings in your draft the deficit is ${draftPic.deficit.toFixed(1)}% of GDP, over the EU limit of 3%.` });
    if (ind.debt_to_gdp > 60) out.push({ tone: 'neutral', text: `Debt of ${ind.debt_to_gdp.toFixed(0)}% is over the EU reference value of 60%. It must fall, or the rules count it as a breach.` });
  }
  if (m.outlook === 'negative') out.push({ tone: 'neg', text: `Rating agencies have ${m.rating} on negative outlook. Another year like this one means a downgrade.` });
  if (m.panicYear && m.panicYear >= s.year - 1) out.push({ tone: 'neg', text: 'Investors are still jumpy after the last sell-off.' });
  return out;
}

export function modelPremium(s: GameState): number {
  return effectiveRate(s.country, s.indicators.debt_to_gdp, s.indicators.deficit) - s.country.interestRate;
}

// ------------------------------------------------------------------ registration

registerSystem({
  id: 'markets',
  init: initMarkets,
  preStep,
  postStep,
  context: (s) => ({
    markets: {
      central_bank: s.markets.bankName,
      policy_rate: s.markets.policyRate,
      credit_rating: s.markets.rating,
      outlook: s.markets.outlook,
      ten_year_yield: s.markets.bondYield,
      eu_excessive_deficit_procedure: !!s.markets.edp,
    },
  }),
});

extraEventKinds.push({
  kind: 'sovereign_downgrade',
  label: 'Rating downgrade',
  weight: (g) => (g.markets.lastChange && g.markets.lastChange.year === g.year - 1 && notchOf(g.markets.lastChange.to) > notchOf(g.markets.lastChange.from) ? 3 : 0.02),
  shock: { gdp_growth: -0.2 },
  severity: 'major',
  fallback: {
    title: 'Agency cuts the credit rating',
    description: 'A major agency has cut the sovereign rating and warned it could go further unless the deficit comes down. Ten-year yields rose within the hour.',
    choices: [
      ['Publish a repair plan', 'Set out deficit targets and say how you will hit them.'],
      ['Challenge the agency', 'Say the downgrade ignores the real strength of the economy.'],
      ['Say nothing', 'Let it pass and hope markets move on.'],
    ],
  },
});

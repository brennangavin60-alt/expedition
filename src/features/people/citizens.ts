import type { Country, GroupKey, Indicators } from '../../../shared/types';
import { gdpLocalBn } from '../../engine/economy';
import { clamp, makeRng, round, type Rng } from '../../engine/rng';
import { makeNames } from '../../engine/names';
import type { GameState } from '../../game/state';
import { placeFor } from './data';
import type { Archetype, Citizen, CitizenLog, CitizensState, JobStatus, LifeEvent, Snap } from './types';

export const ARCHETYPES: Archetype[] = ['nurse', 'student', 'farmer', 'retired', 'business'];

const GROUP: Record<Archetype, GroupKey> = { nurse: 'public_sector', student: 'students', farmer: 'farmers', retired: 'pensioners', business: 'business' };
/** income relative to a median earner */
const INCOME_MULT: Record<Archetype, number> = { nurse: 1.15, student: 0.55, farmer: 0.9, retired: 0.85, business: 1.5 };
/** share of income left after housing and living costs at the start (negative: drawing down savings) */
const MARGIN: Record<Archetype, number> = { nurse: 0.08, student: -0.02, farmer: 0.05, retired: 0.03, business: 0.12 };
/** how likely this person is to leave the country when things go badly */
const MOVER: Record<Archetype, number> = { nurse: 0.8, student: 1.1, farmer: 0.1, retired: 0, business: 0.45 };

export function cashFormatter(country: Country) {
  const sym = country.currency;
  return (v: number) => {
    const a = Math.abs(v);
    const n = a >= 1e6 ? `${round(a / 1e6, 1)}m` : a >= 1e4 ? `${Math.round(a / 1000)}k` : a >= 1000 ? `${round(a / 1000, 1)}k` : `${Math.round(a)}`;
    return `${v < 0 ? '-' : ''}${sym}${n}`;
  };
}

/** Typical net income of a median earner, in local currency per year. */
function medianIncome(country: Country): number {
  const fx = country.id === 'argentina-2001' ? 1 : undefined;
  const gdpLocal = fx ? country.gdpBn * fx : gdpLocalBn(country);
  const perCapita = (gdpLocal * 1e9) / (country.population * 1e6);
  const haven = country.tags.includes('tax haven') ? (country.startYear >= 2015 ? 0.65 : 0.95) : 1;
  return perCapita * 0.6 * haven;
}

// ------------------------------------------------------------------ creation

export function initialCitizens(s: GameState): CitizensState {
  const country = s.country;
  const rng = makeRng(s.seed, 'citizens');
  const pool = makeNames(country.id, rng, 16);
  const usedGiven = new Set<string>();
  const names = pool.filter((n) => !usedGiven.has(n.split(" ")[0]) && !!usedGiven.add(n.split(" ")[0])).slice(0, 7);
  for (const n of pool) if (names.length < 7 && !names.includes(n)) names.push(n);
  const median = medianIncome(country);
  const crisis = country.tags.includes('housing crisis');
  const list: Citizen[] = ARCHETYPES.map((a, i) => {
    const place = placeFor(country, a);
    const plural = a === 'retired';
    const [first, second] = [names[i], names[5 + (i % 2)]];
    const surname = first.split(' ').slice(1).join(' ');
    const given = first.split(' ')[0];
    const name = plural ? `${given} and ${second.split(' ')[0]} ${surname}` : first;
    const income = Math.round((median * INCOME_MULT[a] * (0.92 + rng.next() * 0.16)) / 100) * 100;
    const tenure: Snap['tenure'] = a === 'farmer' || a === 'retired' ? 'owns' : a === 'business' ? 'mortgage' : 'renting';
    const share = a === 'student' ? (crisis ? 0.46 : 0.38) : a === 'nurse' ? (crisis ? 0.33 : 0.26) : a === 'business' ? 0.2 : a === 'farmer' ? 0.04 : 0.06;
    const housing = Math.round((income * share) / 12);
    const start: Snap = {
      income,
      housing,
      job: a === 'nurse' ? 'employed' : a === 'student' ? 'student' : a === 'farmer' || a === 'business' ? 'self_employed' : 'retired',
      tenure,
      savings: Math.round(income * (a === 'retired' ? 1.4 : a === 'student' ? 0.15 : a === 'business' ? 0.5 : 0.35)),
      wait: a === 'retired' ? 14 : 8,
      mood: 0,
      strain: 0,
    };
    const lean = clamp(round(country.publicLean / 100 + (rng.next() - 0.5) * 1.1 + (a === 'farmer' ? 0.25 : a === 'student' ? -0.25 : 0), 2), -1, 1);
    const c: Citizen = {
      id: `cit-${a}`,
      archetype: a,
      name,
      short: plural ? `${given} and ${second.split(' ')[0]}` : given,
      plural,
      age: a === 'retired' ? 68 + rng.int(0, 7) : a === 'student' ? 19 + rng.int(0, 3) : a === 'nurse' ? 31 + rng.int(0, 8) : a === 'farmer' ? 44 + rng.int(0, 10) : 38 + rng.int(0, 12),
      occupation: place.occupation,
      place: place.place,
      regionId: place.regionId,
      group: GROUP[a],
      lean,
      now: { ...start },
      start,
      studyLeft: a === 'student' ? 2 + rng.int(0, 1) : 0,
      hostile: false,
      hostileYears: 0,
      happyYears: 0,
      log: [],
    };
    c.now.strain = strainOf(c.now, livingCost(c, 1));
    c.start = { ...c.now };
    return c;
  });
  return { v: 1, list, priceIndex: 1, houseIndex: 1, lastRate: s.markets?.policyRate ?? 3, processed: s.year - 1 };
}

/** Annual non-housing cost of living, set so each person starts with their archetype's margin. */
function livingCost(c: Citizen, priceIndex: number, income = c.start.income): number {
  const base = c.start.income * (1 - MARGIN[c.archetype]) - c.start.housing * 12;
  const rel = income / Math.max(1, c.start.income * priceIndex);
  // spending follows income only partly: a graduate earning twice as much does not spend twice as much
  return Math.max(c.start.income * 0.2, base) * priceIndex * clamp(1 + 0.7 * (rel - 1), 0.6, 1.8);
}

function strainOf(n: Snap, living: number): number {
  const squeeze = (n.housing * 12 + living) / Math.max(1, n.income);
  let v = (squeeze - 0.75) * 150;
  if (n.job === 'unemployed' || n.job === 'closed') v += 20;
  if (n.savings < 0) v += 15;
  return Math.round(clamp(v, 0, 100));
}

// ------------------------------------------------------------------ the yearly model

export interface YearEnv {
  year: number;
  ind: Indicators;
  prev: Indicators;
  /** health, education, welfare spending now and a year ago, % of GDP */
  spend: { health: number; prevHealth: number; education: number; prevEducation: number; welfare: number; prevWelfare: number };
  corpTaxDelta: number;
  policyRate: number;
  /** event kinds that hit this year, with the label of the player's response if any */
  events: { kind: string; title: string; response: string }[];
  /** groups' approval of the player, 0..100 */
  groups: Record<GroupKey, number>;
  playerLean: number;
  naturalUnemployment: number;
  baselineHealth: number;
  brief: boolean;
}

const hasEvent = (env: YearEnv, ...kinds: string[]) => env.events.some((e) => kinds.includes(e.kind));

/** Moves one citizen forward a year. Pure apart from mutating `c` and `shared`; returns the log entry. */
export function stepCitizen(c: Citizen, shared: { priceIndex: number; houseIndex: number; lastRateSeen: number }, env: YearEnv, rng: Rng, fmt: (n: number) => string): CitizenLog {
  const prev: Snap = { ...c.now };
  const n = c.now;
  const life: LifeEvent[] = [];
  const drivers: string[] = [];
  const inf = env.ind.inflation / 100;
  const out = c.archetype;
  const unemp = env.ind.unemployment;
  const slack = Math.max(0, unemp - env.naturalUnemployment);

  if (n.job === 'abroad') return stepAbroad(c, env, rng, prev);

  // ---- income
  let growth = 0;
  if (out === 'nurse') {
    growth = 0.8 + 0.7 * env.ind.inflation + 0.15 * env.ind.gdp_growth + 8 * (env.spend.health - env.spend.prevHealth);
    const strike = env.events.find((e) => e.kind === 'major_strike');
    if (strike) {
      const r = strike.response.toLowerCase();
      const extra = /meet|agree|match|full/.test(r) ? 3 : /compromise|smaller|tied|partial/.test(r) ? 1.5 : 0;
      growth += extra;
      if (extra) drivers.push(`public pay deal after the strike (${strike.response})`);
    }
  } else if (out === 'student') {
    growth = 0.5 * env.ind.inflation + 1 + 10 * (env.spend.education - env.spend.prevEducation);
  } else if (out === 'farmer') {
    growth = 0.8 * env.ind.inflation + (rng.next() - 0.5) * 12 + (hasEvent(env, 'energy_shock') ? -6 : 0) + (hasEvent(env, 'tariffs') ? -5 : 0) + (hasEvent(env, 'flood') ? -7 : 0);
    if (hasEvent(env, 'energy_shock')) drivers.push('fuel and fertiliser costs jumped');
    if (hasEvent(env, 'tariffs')) drivers.push('export tariffs hit prices');
    if (hasEvent(env, 'flood')) drivers.push('flooding damaged land');
  } else if (out === 'retired') {
    growth = env.ind.inflation + 10 * (env.spend.welfare - env.spend.prevWelfare);
  } else {
    growth = 2 * env.ind.gdp_growth - 0.5 * slack * 2 + 0.4 * env.ind.inflation - 3 * env.corpTaxDelta + (rng.next() - 0.5) * 12 + (hasEvent(env, 'recession') ? -8 : 0);
    if (hasEvent(env, 'recession')) drivers.push('the recession cut customer spending');
    if (env.corpTaxDelta > 0.4) drivers.push(`corporate tax up ${round(env.corpTaxDelta, 1)} points`);
  }
  growth = clamp(growth, -25, 25);
  if (n.job === 'unemployed' || n.job === 'closed') n.income = Math.round(n.income * (1 + inf));
  else n.income = Math.round(n.income * (1 + growth / 100));

  // ---- prices and housing
  if (n.tenure === 'renting') {
    const rentGrowth = clamp(0.55 * env.ind.house_prices + 0.25 * env.ind.inflation, -3, 14);
    n.housing = Math.round(n.housing * (1 + rentGrowth / 100));
  } else if (n.tenure === 'mortgage') {
    n.housing = Math.round(n.housing * (1 + 0.08 * (env.policyRate - shared.lastRateSeen)));
  } else n.housing = Math.round(n.housing * (1 + inf));
  const housingChange = prev.housing ? (n.housing - prev.housing) / prev.housing : 0;
  if (n.tenure === 'renting' && housingChange > 0.04) drivers.push(`rent up ${round(housingChange * 100, 0)}% while house prices rose ${round(env.ind.house_prices, 1)}% a year`);
  if (n.tenure === 'mortgage' && Math.abs(housingChange) > 0.04) drivers.push(`mortgage payment ${housingChange > 0 ? 'up' : 'down'} ${Math.abs(round(housingChange * 100, 0))}% as rates moved`);

  // ---- health wait
  const shortfall = (env.baselineHealth - env.spend.health) / Math.max(1, env.baselineHealth);
  const wait0 = out === 'retired' ? 14 : 8;
  const target = wait0 * (1 + 6 * shortfall) * (hasEvent(env, 'pandemic') ? 1.8 : 1);
  n.wait = Math.round(clamp(n.wait + (target - n.wait) * 0.45, 2, 90));
  if (n.wait - prev.wait >= 3) drivers.push(`hospital wait up to ${n.wait} weeks as health funding fell short`);
  else if (prev.wait - n.wait >= 3) drivers.push(`hospital wait down to ${n.wait} weeks after more health money`);

  // ---- jobs
  if (n.job === 'employed' || n.job === 'self_employed') {
    const protect = out === 'nurse' ? 0.3 : 1;
    const pLoss = out === 'business' ? 0 : clamp((unemp / 100) * 0.6 * protect + (env.ind.unemployment - env.prev.unemployment > 0.5 ? 0.06 * protect : 0), 0, 0.4);
    if (out !== 'farmer' && out !== 'business' && rng.chance(pLoss)) {
      n.job = 'unemployed';
      n.income = Math.round(n.income * 0.55);
      life.push({ kind: 'lost_job', label: out === 'nurse' ? 'Lost their hospital post in a round of cuts' : 'Lost their job' });
      drivers.push(`unemployment at ${round(unemp, 1)}%`);
    }
  } else if (n.job === 'unemployed' || n.job === 'closed') {
    const pFind = clamp(0.6 - 0.03 * unemp, 0.15, 0.6);
    if (rng.chance(pFind)) {
      if (out === 'business') {
        n.job = 'self_employed';
        n.income = Math.round(c.start.income * 0.7 * shared.priceIndex);
        n.savings = Math.max(0, n.savings);
        life.push({ kind: 'new_business', label: 'Opened a smaller business' });
      } else {
        n.job = out === 'student' ? 'employed' : out === 'nurse' ? 'employed' : 'employed';
        n.income = Math.round(c.start.income * 0.85 * shared.priceIndex);
        life.push({ kind: 'found_job', label: 'Found work again' });
      }
    }
  }

  // ---- student graduation
  if (out === 'student' && n.job === 'student') {
    c.studyLeft -= 1;
    if (c.studyLeft <= 0) {
      const pJob = clamp(0.92 - (unemp - 4) * 0.06, 0.35, 0.95);
      if (rng.chance(pJob)) {
        n.job = 'employed';
        n.income = Math.round(c.start.income * 2.3 * shared.priceIndex);
        c.occupation = 'graduate in a first job';
        life.push({ kind: 'graduated', label: 'Graduated and got a job' });
      } else {
        n.job = 'unemployed';
        n.income = Math.round(c.start.income * 0.5);
        c.occupation = 'recent graduate, out of work';
        life.push({ kind: 'graduated', label: `Graduated into ${round(unemp, 1)}% unemployment` });
      }
    }
  }

  // ---- business failures
  if (out === 'business' && n.job === 'self_employed') {
    const p = clamp(0.03 + Math.max(0, -env.ind.gdp_growth) * 0.06 + Math.max(0, env.corpTaxDelta) * 0.01 + Math.max(0, env.ind.inflation - 4) * 0.015 + (hasEvent(env, 'recession') ? 0.12 : 0) + (hasEvent(env, 'employer_leaving') ? 0.03 : 0), 0, 0.5);
    if (rng.chance(p)) {
      n.job = 'closed';
      n.income = Math.round(c.start.income * 0.35 * shared.priceIndex);
      n.savings = Math.round(n.savings * 0.4);
      c.occupation = 'former shop owner';
      life.push({ kind: 'lost_business', label: 'Closed the business' });
      drivers.push(env.ind.gdp_growth < 0 ? 'the economy shrank' : 'costs outran takings');
    } else if (env.ind.gdp_growth < 0) drivers.push('slow trade');
  }

  // ---- money
  const living = livingCost(c, shared.priceIndex, n.income);
  const net = n.income - n.housing * 12 - living;
  n.savings = Math.round(n.savings + (net > 0 ? net * 0.6 : net));
  n.savings = Math.max(n.savings, -Math.round(n.income * 0.8));
  n.strain = strainOf(n, living);
  const realIncome = n.income / Math.max(1, prev.income) - 1 - inf;
  const raisedLast = c.log[c.log.length - 1]?.life.some((l) => l.kind === 'raise');
  if (!life.length && !raisedLast && out !== 'retired' && out !== 'student' && growth - env.ind.inflation > 1.5 && n.job === 'employed') life.push({ kind: 'raise', label: 'Got a pay rise ahead of prices' });
  if (Math.abs(realIncome) > 0.025) drivers.push(`real income ${realIncome > 0 ? 'up' : 'down'} ${Math.abs(round(realIncome * 100, 1))}% after inflation of ${round(env.ind.inflation, 1)}%`);

  // ---- buying a home
  if (n.tenure === 'renting' && (n.job === 'employed' || n.job === 'self_employed')) {
    const price = 5.5 * (c.start.income / INCOME_MULT[out]) * shared.houseIndex;
    const deposit = price * 0.1;
    const affordable = (price * 0.9) / (4 * n.income) <= 1.15;
    if (n.savings >= deposit && affordable && rng.chance(0.45)) {
      const mrate = (env.policyRate + 2.5) / 100 / 12;
      const months = 360;
      const loan = price * 0.9;
      n.housing = Math.round((loan * mrate) / (1 - Math.pow(1 + mrate, -months)));
      n.savings = Math.round(n.savings - deposit);
      n.tenure = 'mortgage';
      life.push({ kind: 'bought_home', label: `Bought a home for about ${fmt(price)}` });
    }
  }

  // ---- moving abroad
  const settled = life.some((l) => ['found_job', 'new_business', 'bought_home'].includes(l.kind));
  if (MOVER[out] > 0 && n.job !== 'student' && !settled) {
    const p = MOVER[out] * clamp(0.012 + n.strain / 100 * 0.1 + slack * 0.012 + Math.max(0, env.ind.house_prices - 5) * 0.004 + (n.tenure === 'renting' && n.housing * 12 / n.income > 0.4 ? 0.05 : 0) + Math.max(0, env.ind.emigration) * 0.004 + (n.job === 'unemployed' ? 0.12 : 0), 0, 0.4);
    if (rng.chance(p)) {
      n.job = 'abroad';
      c.abroadSince = env.year;
      life.push({ kind: 'emigrated', label: 'Emigrated to find work' });
    }
  }

  // ---- how they feel about the player
  moodStep(c, env, life);
  return { year: env.year, snap: { ...n }, prev, life, drivers: drivers.slice(0, 4), brief: env.brief };
}

function stepAbroad(c: Citizen, env: YearEnv, rng: Rng, prev: Snap): CitizenLog {
  const n = c.now;
  const life: LifeEvent[] = [];
  const homeGood = env.ind.gdp_growth > 1.5 && env.ind.unemployment < env.naturalUnemployment + 1;
  if (env.year - (c.abroadSince ?? env.year) >= 2 && rng.chance(homeGood ? 0.2 : 0.04)) {
    n.job = c.archetype === 'business' ? 'unemployed' : 'employed';
    n.income = Math.round(c.start.income);
    life.push({ kind: 'returned', label: 'Came home' });
  }
  n.mood = Math.round(n.mood * 0.85);
  return { year: env.year, snap: { ...n }, prev, life, drivers: c.now.job === 'abroad' ? ['living abroad'] : [], brief: env.brief };
}

function moodStep(c: Citizen, env: YearEnv, life: LifeEvent[]) {
  const n = c.now;
  const groupMirror = (env.groups[c.group] - 45) * 0.6;
  const fit = (1 - Math.min(2, Math.abs(c.lean - env.playerLean))) * 12 - 6;
  let target = groupMirror * 1.2 + fit - n.strain * 0.5;
  if (n.job === 'unemployed') target -= 20;
  if (n.job === 'closed') target -= 24;
  if (n.wait > 20) target -= Math.min(15, (n.wait - 20) * 0.5);
  if (n.job === 'abroad') target -= 8;
  n.mood = Math.round(clamp(n.mood * 0.4 + target * 0.6, -100, 100));
  if (n.mood < -35) {
    c.hostileYears += 1;
    c.happyYears = 0;
  } else if (n.mood > 40) {
    c.happyYears += 1;
    c.hostileYears = 0;
  } else {
    c.hostileYears = 0;
    c.happyYears = 0;
  }
  if (!c.hostile && c.hostileYears >= 2) {
    c.hostile = true;
    life.push({ kind: 'turned_on_you', label: 'Turned against you' });
  } else if (c.hostile && n.mood > -10) {
    c.hostile = false;
    c.hostileYears = 0;
  }
  if (!c.hostile && c.happyYears === 2) life.push({ kind: 'backs_you', label: 'Now backs you' });
}

// ------------------------------------------------------------------ whole-game update

export function moodLabel(m: number): string {
  return m <= -45 ? 'Hostile' : m <= -15 ? 'Unhappy' : m < 20 ? 'Mixed' : m < 50 ? 'Content' : 'Supportive';
}

/** Applies one year to all five citizens. Idempotent per year. */
export function advanceCitizens(s: GameState, year: number, after: Indicators, before: Indicators, brief: boolean) {
  const st = s.sys.citizens as CitizensState | undefined;
  if (!st || st.processed >= year) return;
  const base = s.country.budget.spending;
  const prevB = s.lastBudget;
  const env: YearEnv = {
    year,
    ind: after,
    prev: before,
    spend: {
      health: s.budget.spending.health,
      prevHealth: prevB.spending.health,
      education: s.budget.spending.education,
      prevEducation: prevB.spending.education,
      welfare: s.budget.spending.welfare,
      prevWelfare: prevB.spending.welfare,
    },
    corpTaxDelta: s.budget.taxes.corporate_tax - prevB.taxes.corporate_tax,
    policyRate: s.markets?.policyRate ?? 3,
    events: s.events.filter((e) => e.year === year).map((e) => ({ kind: e.kind, title: e.title, response: e.resolved?.text ?? '' })),
    groups: s.groups,
    playerLean: (s.parties.find((p) => p.id === s.playerPartyId)?.econ ?? 0) / 100,
    naturalUnemployment: s.country.naturalUnemployment,
    baselineHealth: base.health,
    brief,
  };
  const fmt = cashFormatter(s.country);
  // shared price levels move once a year, before anyone is updated
  const shared = { priceIndex: st.priceIndex * (1 + after.inflation / 100), houseIndex: st.houseIndex * (1 + after.house_prices / 100), lastRateSeen: st.lastRate };
  for (const c of st.list) {
    const rng = makeRng(s.seed, `cit-${c.id}-${year}`);
    const log = stepCitizen(c, shared, env, rng, fmt);
    c.log.push(log);
    c.log = c.log.slice(-30);
  }
  st.priceIndex = shared.priceIndex;
  st.houseIndex = shared.houseIndex;
  st.lastRate = env.policyRate;
  st.processed = year;
}

// ------------------------------------------------------------------ text

/** Plain fallback when the AI is unavailable: states what changed, in an ordinary voice. */
export function fallbackText(c: Citizen, log: CitizenLog, fmt: (n: number) => string): string {
  const we = c.plural;
  const I = we ? 'We' : 'I';
  const my = we ? 'our' : 'my';
  const n = log.snap;
  const p = log.prev;
  const parts: string[] = [];
  const life = log.life[0];
  if (n.job === 'abroad' && !log.life.some((l) => l.kind === 'returned')) return log.life.some((l) => l.kind === 'emigrated') ? `${I} have left. There was no future for ${we ? 'us' : 'me'} here, and the flat abroad is already cheaper than the rent was.` : `Still abroad. ${I} follow the news from home and have not decided whether to come back.`;
  if (life?.kind === 'lost_business') parts.push(`The business is closed. ${I} put in ${we ? 'ten' : 'ten'} years and ${we ? 'we' : 'I'} have ${fmt(Math.max(0, n.savings))} left.`);
  else if (life?.kind === 'bought_home') parts.push(`${I} got the keys. After all the saving it still feels tight, with ${fmt(n.housing)} a month going out.`);
  else if (life?.kind === 'lost_job') parts.push(`${I} lost ${my} job this year. ${n.housing ? `${fmt(n.housing)} a month in housing costs does not stop.` : ''}`);
  else if (life?.kind === 'graduated') parts.push(life.label.includes('unemployment') ? `${I} graduated into a bad market. Applications go unanswered.` : `${I} start work now. The first pay cheque went almost entirely on rent.`);
  else if (life?.kind === 'raise') parts.push(`${I} got a pay rise and it actually beat prices for once.`);
  else if (life?.kind === 'turned_on_you') parts.push(`${I} have stopped believing the government will fix anything.`);
  const rent = p.housing ? Math.round(((n.housing - p.housing) / p.housing) * 100) : 0;
  if (!parts.length || parts.length === 1) {
    if (n.tenure === 'renting' && Math.abs(rent) >= 3) parts.push(`Rent is ${fmt(n.housing)} a month, ${rent > 0 ? 'up' : 'down'} ${Math.abs(rent)}% on last year.`);
    else if (n.wait - p.wait >= 3) parts.push(`The hospital wait is ${n.wait} weeks now, ${n.wait - p.wait} longer than before.`);
    else if (p.wait - n.wait >= 3) parts.push(`The hospital wait has dropped to ${n.wait} weeks.`);
  }
  const real = n.income / Math.max(1, p.income) - 1;
  if (parts.length < 2) parts.push(real > 0.03 ? `Money is a little better than last year.` : real < -0.01 ? `Money is tighter than last year.` : `Not much has changed for ${we ? 'us' : 'me'} this year.`);
  return parts.slice(0, 3).join(' ');
}

// Headless balance check: plays ten government years with several fixed strategies in several countries
// (every AI call failing over to its offline fallback) and prints the outcome of each.
// Run: npx tsx scripts/economy-balance.ts [years] [countryId ...]
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import { SPEND_KEYS, type Budget, type SpendKey } from '../shared/types';
import '../src/features/economy';
import { beginNextYear, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';
import { fiscalPicture } from '../src/engine/economy';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;
const quiet = console.warn;
console.warn = () => {};

const years = Number(process.argv[2] ?? 10);
const ids = process.argv.slice(3);
const countries = (ids.length ? ids : ['ireland', 'uk', 'italy', 'usa']).map((id) => [...COUNTRIES, ...HISTORICAL].find((c) => c.id === id)!);
const SEEDS = [11, 22, 33];

type Strategy = { name: string; step: (b: Budget, base: Budget, ctx: { deficit: number; debt: number; year: number; n: number }) => void };
const clampSpend = (b: Budget, base: Budget, k: SpendKey, d: number, lo = 0.4, hi = 3) => {
  b.spending[k] = Math.min(base.spending[k] * hi + 1, Math.max(base.spending[k] * lo, b.spending[k] + d));
};
const STRATEGIES: Strategy[] = [
  { name: 'do nothing', step: () => {} },
  {
    name: 'max spending',
    step: (b, base) => {
      for (const k of SPEND_KEYS) clampSpend(b, base, k, 0.35, 0.4, 3);
    },
  },
  {
    name: 'cut every tax',
    step: (b) => {
      b.taxes.income_tax = Math.max(10, b.taxes.income_tax - 2);
      b.taxes.corporate_tax = Math.max(0, b.taxes.corporate_tax - 2);
      b.taxes.vat = Math.max(0, b.taxes.vat - 1);
    },
  },
  {
    name: 'harsh austerity',
    step: (b, base) => {
      for (const k of SPEND_KEYS) clampSpend(b, base, k, -0.4, 0.4, 3);
      b.taxes.vat = Math.min(base.taxes.vat + 5, b.taxes.vat + 1);
    },
  },
  {
    name: 'populist giveaways',
    step: (b, base) => {
      clampSpend(b, base, 'welfare', 0.5);
      clampSpend(b, base, 'health', 0.3);
      b.taxes.vat = Math.max(0, b.taxes.vat - 1);
      b.taxes.income_tax = Math.max(10, b.taxes.income_tax - 1);
    },
  },
  {
    name: 'balanced and sensible',
    step: (b, base, c) => {
      // steer the deficit towards about 2% of GDP, protect services, invest a little in housing and climate
      if (c.deficit > 2.5) {
        b.taxes.income_tax = Math.min(base.taxes.income_tax + 10, b.taxes.income_tax + (c.deficit > 5 ? 1.5 : 0.8));
        b.taxes.vat = Math.min(base.taxes.vat + 4, b.taxes.vat + 0.5);
        clampSpend(b, base, 'defence', -0.05, 0.8);
        clampSpend(b, base, 'infrastructure', -0.05, 0.8);
      } else if (c.deficit < 0.5 && c.debt > 60) {
        b.taxes.income_tax = Math.max(base.taxes.income_tax - 3, b.taxes.income_tax - 0.25);
      } else if (c.deficit < 1.5) {
        clampSpend(b, base, 'health', 0.1, 0.8, 1.5);
        clampSpend(b, base, 'education', 0.05, 0.8, 1.5);
      }
      if (c.n < 5) {
        clampSpend(b, base, 'housing', 0.1, 0.8, 1.6);
        clampSpend(b, base, 'climate', 0.05, 0.8, 2);
      }
    },
  },
];

interface Result {
  approval: number;
  minApproval: number;
  growth: number;
  unemployment: number;
  debt: number;
  deficit: number;
  inflation: number;
  rating: string;
  panics: number;
  edp: boolean;
  score: number;
}

async function play(c: (typeof countries)[number], st: Strategy, seed: number): Promise<Result> {
  useStore.getState().start(
    newGame({
      country: c,
      mode: c.historical ? 'historical' : 'quick',
      path: 'join',
      seed,
      player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } },
    }),
  );
  const start = getGame();
  const base = structuredClone(start.budget);
  let minApproval = start.approval;
  let growthSum = 0;
  let unempSum = 0;
  for (let n = 0; n < years; n++) {
    const g = getGame();
    const pic = fiscalPicture(g.country, g.budget, g.indicators, g.gov.recurring.reduce((t, r) => t + r.pct, 0));
    update((s) => {
      st.step(s.draft.budget, base, { deficit: pic.deficit, debt: g.indicators.debt_to_gdp, year: g.year, n });
    });
    await signIntoLaw();
    const a = getGame();
    minApproval = Math.min(minApproval, a.approval);
    growthSum += a.indicators.gdp_growth;
    unempSum += a.indicators.unemployment;
    update((s) => {
      s.gov.confidenceDue = false;
      s.gov.challengeDue = false;
    });
    if (n < years - 1) beginNextYear();
  }
  const g = getGame();
  const avgGrowth = growthSum / years;
  const avgUnemp = unempSum / years;
  const notchesLost = (g.markets.notch ?? 0) - (g.markets.base?.notch ?? 0);
  // crude score: keep the voters, grow the economy, keep jobs, do not wreck the public finances
  const score =
    0.5 * g.approval +
    0.2 * minApproval +
    5 * avgGrowth -
    3 * Math.max(0, avgUnemp - start.indicators.unemployment) -
    0.2 * Math.max(0, g.indicators.debt_to_gdp - start.indicators.debt_to_gdp) -
    1.5 * Math.max(0, notchesLost);
  return {
    approval: g.approval,
    minApproval,
    growth: avgGrowth,
    unemployment: g.indicators.unemployment,
    debt: g.indicators.debt_to_gdp,
    deficit: g.indicators.deficit,
    inflation: g.indicators.inflation,
    rating: g.markets.rating,
    panics: g.counters.market_panics ?? 0,
    edp: !!g.markets.edp,
    score,
  };
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const rows: { country: string; strategy: string; score: number }[] = [];
console.log(`${years} years, ${SEEDS.length} seeds each. Columns: approval end/min, avg growth, unemployment end, inflation end, debt end, deficit end, rating, panic seen, score\n`);
for (const c of countries) {
  const g0 = newGame({ country: c, mode: 'quick', path: 'join', seed: 1, player: { name: 'T', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } });
  console.log(`${c.id}: start approval ${g0.approval.toFixed(0)}, growth ${c.baseline.gdp_growth}, unemployment ${c.baseline.unemployment}, debt ${c.baseline.debt_to_gdp}, deficit ${c.baseline.deficit}`);
  for (const st of STRATEGIES) {
    const rs: Result[] = [];
    for (const seed of SEEDS) rs.push(await play(c, st, seed));
    const m = (k: keyof Result) => avg(rs.map((r) => Number(r[k])));
    const score = m('score');
    rows.push({ country: c.id, strategy: st.name, score });
    console.log(
      `  ${st.name.padEnd(22)} appr ${m('approval').toFixed(0).padStart(3)}/${m('minApproval').toFixed(0).padStart(3)}  growth ${m('growth').toFixed(1).padStart(4)}  unemp ${m('unemployment').toFixed(1).padStart(4)}  infl ${m('inflation').toFixed(1).padStart(4)}  debt ${m('debt').toFixed(0).padStart(3)}  deficit ${m('deficit').toFixed(1).padStart(5)}  ${rs.map((r) => r.rating).join('/').padEnd(14)} panic ${rs.filter((r) => r.panics).length}/${rs.length}  score ${score.toFixed(1)}`,
    );
  }
  console.log('');
}
console.log('Best strategy per country:');
for (const c of countries) {
  const best = rows.filter((r) => r.country === c.id).sort((a, b) => b.score - a.score)[0];
  console.log(`  ${c.id.padEnd(14)} ${best.strategy} (${best.score.toFixed(1)})`);
}
console.warn = quiet;
process.exit(0);

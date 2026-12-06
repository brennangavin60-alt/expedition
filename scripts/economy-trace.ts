// Prints a year-by-year trace for one strategy. Run: npx tsx scripts/economy-trace.ts <countryId> <tax|spend|none> [years]
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import '../src/features/economy';
import { fiscalPicture } from '../src/engine/economy';
import { beginNextYear, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;
console.warn = () => {};

const [id, mode = 'none', yearsArg = '10'] = process.argv.slice(2);
const c = [...COUNTRIES, ...HISTORICAL].find((x) => x.id === id)!;
useStore.getState().start(
  newGame({ country: c, mode: c.historical ? 'historical' : 'quick', path: 'join', seed: 11, player: { name: 'T', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
);
for (let n = 0; n < Number(yearsArg); n++) {
  update((s) => {
    if (mode === 'tax') {
      s.draft.budget.taxes.income_tax = Math.max(10, s.draft.budget.taxes.income_tax - 2);
      s.draft.budget.taxes.corporate_tax = Math.max(0, s.draft.budget.taxes.corporate_tax - 2);
      s.draft.budget.taxes.vat = Math.max(0, s.draft.budget.taxes.vat - 1);
    }
    if (mode === 'spend') for (const k of Object.keys(s.draft.budget.spending) as (keyof typeof s.draft.budget.spending)[]) s.draft.budget.spending[k] += 0.35;
    if (mode === 'cut') for (const k of Object.keys(s.draft.budget.spending) as (keyof typeof s.draft.budget.spending)[]) s.draft.budget.spending[k] = Math.max(s.draft.budget.spending[k] * 0.4, s.draft.budget.spending[k] - 0.4);
  });
  await signIntoLaw();
  const g = getGame();
  const pic = fiscalPicture(g.country, g.budget, g.indicators, 0);
  const i = g.indicators;
  console.log(
    `${g.year} appr ${g.approval.toFixed(0)} g ${i.gdp_growth.toFixed(1)} u ${i.unemployment.toFixed(1)} pi ${i.inflation.toFixed(1)} debt ${i.debt_to_gdp.toFixed(0)} def ${i.deficit.toFixed(1)} | rev ${pic.revenue.toFixed(1)} prog ${pic.programmes.toFixed(1)} int ${pic.interest.toFixed(1)} | rate ${g.markets.policyRate} yield ${g.markets.bondYield} ${g.markets.rating} panic ${g.markets.panicYear === g.year ? 'Y' : '-'}`,
  );
  update((s) => {
    s.gov.confidenceDue = false;
    s.gov.challengeDue = false;
  });
  if (n < Number(yearsArg) - 1) beginNextYear();
}
process.exit(0);

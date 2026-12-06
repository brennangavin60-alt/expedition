// Writes browser-loadable saves after a few offline government years, for UI checks.
// Run: npx tsx scripts/economy-save.ts <countryId> <years> <outFile> [screen]
import { writeFileSync } from 'node:fs';
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import '../src/features/economy';
import { beginNextYear, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;

const [id, yearsArg, out, screen] = process.argv.slice(2);
const c = [...COUNTRIES, ...HISTORICAL].find((x) => x.id === id)!;
const historical = !!c.historical;
useStore.getState().start(
  newGame({
    country: c,
    mode: historical ? 'historical' : 'quick',
    path: 'join',
    seed: 7,
    player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } },
  }),
);
for (let y = 0; y < Number(yearsArg); y++) {
  update((s) => {
    s.draft.budget.spending.health += 0.5;
    s.draft.budget.spending.welfare += 0.4;
    s.draft.budget.taxes.income_tax -= 1;
  });
  await signIntoLaw();
  update((s) => {
    s.gov.confidenceDue = false;
    s.gov.challengeDue = false;
  });
  if (y < Number(yearsArg) - 1) beginNextYear();
}
update((s) => {
  s.screen = screen ?? 'budget';
  s.draft.budget.spending.housing += 0.3;
});
const g = getGame();
writeFileSync(out, JSON.stringify({ state: { game: g, theme: 'dark' }, version: 2 }));
console.log(`${g.country.id} ${g.year} phase=${g.phase} step=${g.gov.step} approval=${g.approval} rating=${g.markets.rating} yield=${g.markets.bondYield} rate=${g.markets.policyRate}`);
process.exit(0);

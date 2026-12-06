// Writes a ready-to-load save (government, review step reached) for browser checks.
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/parliament-seed.ts [countryId] [step] > /tmp/save.json
import { writeFileSync } from 'node:fs';
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import '../src/features';
import { runPreflight } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;
console.warn = () => {};

const id = process.argv[2] ?? 'ireland';
const step = process.argv[3] ?? 'review';
const c = [...COUNTRIES, ...HISTORICAL].find((x) => x.id === id)!;
useStore.getState().start(
  newGame({ country: c, mode: 'quick', path: 'join', seed: 11, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
);
update((s) => {
  s.screen = step === 'cabinet' ? 'cabinet' : 'decisions';
  s.tutorial.done = true;
  s.draft.budget.taxes.income_tax -= 4;
  s.draft.budget.taxes.corporate_tax -= 3;
  s.draft.budget.spending.welfare -= 1;
  s.draft.budget.spending.health -= 0.6;
  s.draft.text = 'Sell the state stake in the national airline.';
  s.gov.partyUnity = 52;
});
if (step === 'review') await runPreflight();
writeFileSync('/tmp/save.json', JSON.stringify({ state: { game: getGame(), theme: 'dark' }, version: 2 }));
process.exit(0);

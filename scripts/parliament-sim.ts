// Plays several years with preflight each year (offline AI) and prints capital, votes and cabinet events.
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/parliament-sim.ts [years] [countryId]
import { COUNTRIES } from '../src/data/countries';
import '../src/features';
import { rebelRoster } from '../src/features/parliament/engine';
import { beginNextYear, runPreflight, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;
const log = console.log;
console.warn = () => {};

const years = Number(process.argv[2] ?? 8);
const c = COUNTRIES.find((x) => x.id === (process.argv[3] ?? 'ireland'))!;
useStore.getState().start(
  newGame({ country: c, mode: 'quick', path: 'join', seed: 3, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
);
for (let y = 0; y < years; y++) {
  update((s) => {
    s.draft.budget.spending.health += 0.4;
    s.draft.budget.taxes.income_tax += y % 2 ? 2 : -1;
    s.draft.budget.spending.welfare += y % 3 === 0 ? -0.5 : 0.3;
  });
  await runPreflight();
  const pre = getGame();
  const v = pre.gov.preflight!.vote;
  const wav = rebelRoster(pre).filter((r) => r.status !== 'loyal').length;
  await signIntoLaw();
  const g = getGame();
  const r = g.gov.lastResults!;
  log(`${r.year}: vote ${v.yes}-${v.no}-${v.abstain} wavering ${wav} | approval ${r.approvalBefore} -> ${r.approvalAfter} | capital ${g.capital} unity ${Math.round(g.gov.partyUnity)} stab ${Math.round(g.gov.coalitionStability)} cabinet ${g.cabinet.length}${g.gov.confidenceDue ? ' CONFIDENCE' : ''}${g.gov.challengeDue ? ' CHALLENGE' : ''}`);
  for (const n of r.notes.filter((x) => /minister|leak|Minister|resign|sounding/i.test(x))) log(`   - ${n}`);
  update((s) => {
    s.gov.confidenceDue = false;
    s.gov.challengeDue = false;
  });
  beginNextYear();
}
process.exit(0);

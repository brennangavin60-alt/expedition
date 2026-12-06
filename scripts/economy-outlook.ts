// Prints the 10 and 20 year outlook for several starts, to sanity-check the long-run model.
// Run: npx tsx scripts/economy-outlook.ts [countryId ...]
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import '../src/features/economy';
import { longOutlook, summaryRows } from '../src/features/economy/outlook';
import { newGame } from '../src/game/world';

const ids = process.argv.slice(2);
const defaults = ['ireland', 'germany', 'italy', 'japan', 'usa', 'ireland-2008', 'uk-1979'];
const list = [...COUNTRIES, ...HISTORICAL].filter((c) => (ids.length ? ids.includes(c.id) : defaults.includes(c.id)));
for (const c of list) {
  const g = newGame({
    country: c,
    mode: 'quick',
    path: 'join',
    seed: 5,
    player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } },
  });
  const t0 = Date.now();
  const o = longOutlook(g, 20);
  const ms = Date.now() - t0;
  console.log(`\n${c.id} (${ms}ms) debt now ${g.indicators.debt_to_gdp}`);
  for (const r of summaryRows(o, [3, 10, 20])) {
    console.log(
      `  +${String(r.years).padStart(2)}y ${r.year}: debt ${r.debt.mid.toFixed(0)} [${r.debt.lo.toFixed(0)}-${r.debt.hi.toFixed(0)}] deficit ${r.deficit.mid.toFixed(1)} ageing +${r.ageing.mid.toFixed(1)} housing ${r.housing.mid.toFixed(1)}% (${r.homes.mid}k) emissions ${r.emissions.mid.toFixed(0)} vs ${r.target}`,
    );
  }
  for (const f of o.flags) console.log(`  [${f.tone}] ${f.title}\n        ${f.detail}${f.drivers.length ? '\n        - ' + f.drivers.join('\n        - ') : ''}`);
}

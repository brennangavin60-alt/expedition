// Headless government turns with every AI call failing over to its offline fallback.
// Checks that a year resolves, systems run, and the "Why?" breakdown adds up to the real change.
// Run: npx tsx scripts/turn-check.ts [years]
import { HISTORICAL } from '../src/data/countries';
import { INDICATOR_KEYS } from '../shared/types';
import '../src/features';
import { beginNextYear, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

// no server in this script: make every AI call fail fast so fallbacks are exercised
globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;

const years = Number(process.argv[2] ?? 3);
const c = HISTORICAL.find((x) => x.id === 'ireland-2008')!;
useStore.getState().start(
  newGame({ country: c, mode: 'historical', path: 'join', seed: 42, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
);

let failures = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failures++;
    console.log(`  FAIL ${msg}`);
  }
};

for (let y = 0; y < years; y++) {
  update((s) => {
    s.draft.budget.spending.health += 0.4;
    s.draft.budget.taxes.income_tax += 1;
  });
  const t0 = Date.now();
  await signIntoLaw();
  const g = getGame();
  const r = g.gov.lastResults!;
  console.log(`${r.year}: approval ${r.approvalBefore} -> ${r.approvalAfter}, growth ${r.before.gdp_growth} -> ${r.after.gdp_growth} (${Date.now() - t0}ms)`);
  check(!!r.causes, 'causes recorded');
  for (const k of [...INDICATOR_KEYS, 'approval'] as const) {
    const list = r.causes?.[k] ?? [];
    const sum = list.reduce((t, c) => t + c.value, 0);
    const actual = k === 'approval' ? r.approvalAfter - r.approvalBefore : r.after[k] - r.before[k];
    // causes under the display threshold are dropped, so allow a little slack
    check(Math.abs(sum - actual) < 0.25, `${k}: causes sum ${sum.toFixed(2)} vs actual ${actual.toFixed(2)}`);
  }
  if (y === 0) for (const c of r.causes?.gdp_growth ?? []) console.log(`    gdp: ${c.kind.padEnd(9)} ${c.value.toFixed(2).padStart(6)}  ${c.label}`);
  if (y === 0) for (const c of r.causes?.approval ?? []) console.log(`    approval: ${c.kind.padEnd(9)} ${c.value.toFixed(2).padStart(6)}  ${c.label}`);
  update((s) => {
    s.gov.confidenceDue = false;
    s.gov.challengeDue = false;
  });
  beginNextYear();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

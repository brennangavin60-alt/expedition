// Prints the vote for mild, heavy-right and heavy-left packages across countries, to tune rebel odds.
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/parliament-tune.ts
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import '../src/features';
import { rebelRoster, votePasses } from '../src/features/parliament/engine';
import { runPreflight } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;
const origLog = console.log;
console.warn = () => {};

const pkgs: Record<string, (s: ReturnType<typeof getGame>) => void> = {
  mild: (s) => void (s.draft.budget.spending.health += 0.2),
  right: (s) => {
    s.draft.budget.taxes.income_tax -= 4;
    s.draft.budget.taxes.corporate_tax -= 3;
    s.draft.budget.spending.welfare -= 1;
    s.draft.budget.spending.health -= 0.6;
  },
  left: (s) => {
    s.draft.budget.taxes.income_tax += 5;
    s.draft.budget.taxes.corporate_tax += 4;
    s.draft.budget.spending.welfare += 1.2;
    s.draft.budget.spending.health += 1;
  },
};

for (const c of [...COUNTRIES.slice(0, 8), HISTORICAL[0]]) {
  for (const [name, fn] of Object.entries(pkgs)) {
    useStore.getState().start(
      newGame({ country: c, mode: 'quick', path: 'join', seed: 7, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
    );
    update(fn);
    await runPreflight();
    const g = getGame();
    const v = g.gov.preflight!.vote;
    const r = rebelRoster(g);
    origLog(`${c.id.padEnd(14)} ${name.padEnd(6)} gov seats ${v.blocs?.gov.seats} yes ${v.yes} no ${v.no} abs ${v.abstain} ${votePasses(v) ? 'PASS' : 'FAIL'} | against ${r.filter((x) => x.status === 'against').length} waver ${r.filter((x) => x.status === 'wavering').length} of ${r.length} | unity ${Math.round(g.gov.partyUnity)} appr ${Math.round(g.approval)}`);
  }
}
process.exit(0);

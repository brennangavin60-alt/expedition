// Writes browser-loadable saves for manual checks of the world screens into .hoplite/artifacts/world/.
// Load one with: agent-browser --session world eval "$(cat .hoplite/artifacts/world/save-open.js)"
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/world-save.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { COUNTRIES } from '../src/data/countries';
import '../src/features';
import { prepareWorldYear } from '../src/features/world/system';
import { activeReferendum, callReferendum, setCampaign } from '../src/features/world/referendum';
import { answerDonation } from '../src/features/world/groups';
import { resolveIssue, issuesOf } from '../src/features/world/diplomacy';
import { beginNextYear, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;

const dir = '.hoplite/artifacts/world';
mkdirSync(dir, { recursive: true });
const ie = COUNTRIES.find((c) => c.id === 'ireland')!;
const beliefs = { economy: 20, social: -20, immigration: 0, climate: 0, foreign: 0 };
useStore.getState().start(newGame({ country: ie, mode: 'quick', path: 'join', seed: 7, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: ie.regions[0].id, beliefs } }));

function save(name: string, screen: string) {
  update((s) => {
    s.screen = screen;
  });
  const g = getGame();
  const body = JSON.stringify({ state: { game: g, theme: 'dark' }, version: 2 });
  writeFileSync(`${dir}/save-${name}.js`, `localStorage.setItem('mandate.save.v1', ${JSON.stringify(body)}); 'ok'`);
  console.log(name, g.year, g.screen, 'issues', issuesOf(g).length, 'donations', g.donations.length, 'protests', g.protests.length);
}

update((s) => prepareWorldYear(s));
// make sure there is something to show in the first year
update((s) => {
  s.capital = 60;
});
save('open', 'diplomacy');

// run four stressed years, so groups are angry and protests exist
for (let y = 0; y < 5; y++) {
  update((s) => {
    prepareWorldYear(s);
    for (const d of s.donations.filter((x) => x.status === 'offered')) answerDonation(s, d.id, y % 2 === 0);
    const i = issuesOf(s)[0];
    if (i) resolveIssue(s, i.id, i.options[0].id);
    s.draft.budget.spending.health = Math.max(2, s.draft.budget.spending.health - 0.7);
    s.draft.budget.spending.education = Math.max(2, s.draft.budget.spending.education - 0.5);
    s.draft.budget.spending.housing = Math.max(0.3, s.draft.budget.spending.housing - 0.4);
    s.draft.budget.taxes.corporate_tax += 1.5;
    s.gov.nextElectionYear = s.year + 6;
    if (y === 3) callReferendum(s, 'Should the State lower the voting age to 16?', 'yes');
    if (y === 3) setCampaign(s, { intensity: 1 });
  });
  await signIntoLaw();
  update((s) => {
    s.gov.confidenceDue = false;
    s.gov.challengeDue = false;
  });
  if (y < 4) beginNextYear();
}
save('after', 'society');
update((s) => {
  s.screen = 'referendum';
});
save('night', 'referendum');

// a fresh year with a live referendum campaign
beginNextYear();
update((s) => {
  prepareWorldYear(s);
  s.gov.nextElectionYear = s.year + 6;
  s.capital = 70;
  callReferendum(s, 'Should the Constitution be amended to protect the right to a home?', 'yes', undefined, 'required', 'constitution');
});
save('campaign', 'referendum');
console.log('active ref', !!activeReferendum(getGame()));
process.exit(0);

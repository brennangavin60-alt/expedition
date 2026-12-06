// Writes a save file for browser testing: a game that has played N offline years and sits at the next briefing.
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/people-save.ts [years] [country] > save.json
// Load it in the browser with localStorage.setItem('mandate.save.v1', <file contents>) and reload.
import { writeFileSync } from 'node:fs';
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import '../src/features';
import { beginNextYear, loadEvents, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;

const years = Number(process.argv[2] ?? 1);
const id = process.argv[3] ?? 'ireland-2008';
const out = process.argv[4] ?? '/tmp/people-save.json';
const c = [...HISTORICAL, ...COUNTRIES].find((x) => x.id === id)!;
useStore.getState().start(newGame({ country: c, mode: 'historical', path: 'join', seed: 21, player: { name: 'Test Leader', gender: 'unspecified', age: 50, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }));
for (let y = 0; y < years; y++) {
  await loadEvents();
  update((s) => {
    s.draft.budget.spending.housing += 0.3;
    s.draft.text = 'Launch a national digital health records system';
    for (const ev of s.events.filter((e) => e.year === s.year)) s.draft.responses[ev.id] = { choiceId: 'c0' };
  });
  await signIntoLaw();
  update((s) => {
    s.gov.confidenceDue = false;
    s.gov.challengeDue = false;
  });
  beginNextYear();
}
update((s) => {
  s.screen = 'briefing';
});
writeFileSync(out, JSON.stringify({ state: { game: getGame(), theme: 'dark' }, version: 2 }));
console.log(`wrote ${out}`);
process.exit(0);

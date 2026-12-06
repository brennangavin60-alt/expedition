// Writes a ready-to-load save for browser checks of speeches, press room and outlets.
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/media-seed.ts [countryId] [screen] [out]
import { writeFileSync } from 'node:fs';
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import '../src/features';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;
console.warn = () => {};

const id = process.argv[2] ?? 'ireland';
const screen = process.argv[3] ?? 'briefing';
const out = process.argv[4] ?? '/tmp/media-save.json';
const c = [...COUNTRIES, ...HISTORICAL].find((x) => x.id === id)!;
useStore.getState().start(
  newGame({ country: c, mode: 'quick', path: 'join', seed: 11, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
);
update((s) => {
  s.screen = screen;
  s.tutorial.done = true;
});
writeFileSync(out, JSON.stringify({ state: { game: getGame(), theme: 'dark' }, version: 2 }));
process.exit(0);

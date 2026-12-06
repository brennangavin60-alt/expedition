// Calls the two people routes on the running API (default :8787) with payloads built from a headless game.
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/people-ai-check.ts
import { HISTORICAL } from '../src/data/countries';
import '../src/features';
import { citizenPayload } from '../src/features/people/ai';
import { directorOf, pastChoices, pickEvents } from '../src/features/people/director';
import type { CitizensState } from '../src/features/people/types';
import { EVENT_KINDS, beginNextYear, loadEvents, signIntoLaw } from '../src/game/gov';
import { aiContext } from '../src/game/selectors';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

const real = globalThis.fetch;
// game calls fail (offline fallbacks); only our own two requests go to the server
globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;
const API = process.env.API ?? 'http://localhost:8787';
const post = async (path: string, body: unknown) => {
  const t0 = Date.now();
  const res = await real(`${API}/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const json = await res.json();
  console.log(`${path} -> ${res.status} in ${Date.now() - t0}ms`);
  return json;
};

const c = HISTORICAL.find((x) => x.id === 'ireland-2008')!;
useStore.getState().start(newGame({ country: c, mode: 'historical', path: 'join', seed: 11, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }));

for (let y = 0; y < 4; y++) {
  await loadEvents();
  update((s) => {
    s.draft.budget.spending.housing += 0.4;
    s.draft.text = 'Scrap the carbon tax on home heating and launch a national digital health records system';
    for (const ev of s.events.filter((e) => e.year === s.year)) s.draft.responses[ev.id] = { choiceId: 'c1' };
  });
  await signIntoLaw();
  if (y < 3) {
    update((s) => {
      s.gov.confidenceDue = false;
      s.gov.challengeDue = false;
    });
    beginNextYear();
  }
}
const g = getGame();
const r = g.gov.lastResults!;
const cs = g.sys.citizens as CitizensState;
const payload = {
  country: g.country.name,
  year: r.year,
  currency: g.country.currency,
  decisions_this_year: r.reviews.map((d) => d.summary),
  events_this_year: g.events.filter((e) => e.year === r.year).map((e) => `${e.title} (response: ${e.resolved?.text})`),
  economy: { growth: r.after.gdp_growth, unemployment: r.after.unemployment, inflation: r.after.inflation, house_prices: r.after.house_prices },
  citizens: cs.list.map((x) => citizenPayload(x, x.log.find((l) => l.year === r.year)!, g, r)),
};
const out = await post('/ext/people/citizens', payload);
for (const u of out.updates ?? []) console.log(`  ${u.id}: ${u.text}`);

// next year's events, with whatever beats the director queued
beginNextYear();
const g2 = getGame();
const kinds = pickEvents(g2, EVENT_KINDS);
console.log('kinds:', kinds.map((k) => k.kind).join(', '), '| beats:', directorOf(g2).beats.map((b) => b.eventKind).join(', '));
const ev = await post('/ext/people/events', {
  context: aiContext(g2),
  events: kinds.map((k) => ({ kind: k.kind, label: k.label, severity: k.severity, beat: k.beat ? { story: k.beat.kind, facts: k.beat.facts } : undefined })),
  recent_events: g2.events.slice(-6).map((e) => e.title),
  avoid_repeating: g2.events.slice(-8).map((e) => e.title),
  past_choices: pastChoices(g2),
  developing_stories: [],
});
for (const e of ev.events ?? []) console.log(`  [${e.kind}] ${e.title}\n    ${e.description}\n    ${e.choices.map((c: { label: string }) => c.label).join(' / ')}`);
process.exit(0);

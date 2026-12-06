// Headless check of citizens, delivery risk and the story director over several government years.
// Every AI call fails over to its offline fallback. Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/people-check.ts [years] [country] [seed]
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import '../src/features';
import { citizenPayload } from '../src/features/people/ai';
import { cashFormatter } from '../src/features/people/citizens';
import { deliveryOf } from '../src/features/people/delivery';
import { directorOf, prepareYear } from '../src/features/people/director';
import type { CitizensState } from '../src/features/people/types';
import { beginNextYear, loadEvents, signIntoLaw } from '../src/game/gov';
import { aiContext } from '../src/game/selectors';
import { ensureDefaults } from '../src/game/systems';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;

const years = Number(process.argv[2] ?? 8);
const id = process.argv[3] ?? 'ireland-2008';
const seed = Number(process.argv[4] ?? 42);
const c = [...HISTORICAL, ...COUNTRIES].find((x) => x.id === id)!;
useStore.getState().start(
  newGame({ country: c, mode: 'historical', path: 'join', seed, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
);

let failures = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failures++;
    console.log(`  FAIL ${msg}`);
  }
};

const g0 = getGame();
const st0 = g0.sys.citizens as CitizensState;
console.log(`${c.name}: citizens`);
for (const x of st0.list) console.log(`  ${x.name} (${x.occupation}, ${x.place}, ${x.regionId}) income ${cashFormatter(c)(x.now.income)} housing ${cashFormatter(c)(x.now.housing)}/mo strain ${x.now.strain}`);
check(st0.list.length === 5, 'five citizens');
check(st0.list.every((x) => c.regions.some((r) => r.id === x.regionId)), 'regions come from the country');
check(new Set(st0.list.map((x) => x.name)).size === 5, 'distinct names');

const kindsSeen: string[] = [];
for (let y = 0; y < years; y++) {
  await loadEvents();
  const evs = getGame().events.filter((e) => e.year === getGame().year);
  kindsSeen.push(...evs.map((e) => e.kind));
  console.log(`${getGame().year}: events ${evs.map((e) => e.kind).join(', ')}`);
  // an ambitious package every year: more health and housing money plus a reform in free text
  update((s) => {
    if (process.argv[5] === 'stress') {
      s.draft.budget.spending.health = Math.max(2, s.draft.budget.spending.health - 0.5);
      s.draft.budget.spending.welfare = Math.max(4, s.draft.budget.spending.welfare - 0.5);
      s.draft.budget.taxes.corporate_tax += 2;
      s.draft.budget.taxes.vat += 1;
    }
    s.draft.budget.spending.housing += 0.3;
    s.draft.budget.spending.health += 0.2;
    s.draft.text = y % 2 === 0 ? 'Launch a national digital health records system and a programme to build 20,000 social homes' : '';
    for (const ev of s.events.filter((e) => e.year === s.year)) s.draft.responses[ev.id] = { choiceId: 'c0' };
  });
  await signIntoLaw();
  const g = getGame();
  const r = g.gov.lastResults!;
  const cs = g.sys.citizens as CitizensState;
  check(cs.list.every((x) => x.log.some((l) => l.year === r.year)), `${r.year}: every citizen has a log`);
  check(cs.list.every((x) => x.log.find((l) => l.year === r.year)?.snap.mood !== undefined), 'mood present');
  console.log(`  approval ${r.approvalBefore} -> ${r.approvalAfter}; notes: ${r.notes.slice(0, 3).join(' | ')}`);
  for (const x of cs.list) {
    const l = x.log.find((e) => e.year === r.year)!;
    const p = citizenPayload(x, l, g, r);
    check(!!p.id && Array.isArray(p.life_events), 'payload shape');
    if (l.life.length) console.log(`  ${x.short}: ${l.life.map((e) => e.label).join(', ')}`);
  }
  if (process.env.VERBOSE) console.log(`  budget health ${g.budget.spending.health} (last ${g.lastBudget.spending.health}, baseline ${g.country.budget.spending.health}) infl ${g.indicators.inflation} gdp ${g.indicators.gdp_growth} unemp ${g.indicators.unemployment}`);
  if (process.env.VERBOSE) console.log("  " + cs.list.map((x) => `${x.short.split(" ")[0]}: ${x.now.job} inc ${x.now.income} hous ${x.now.housing} wait ${x.now.wait} mood ${x.now.mood} str ${x.now.strain}`).join(" | "));
  const d = deliveryOf(g);
  console.log(`  programmes: ${d.programmes.map((p) => `${p.summary.slice(0, 28)}[${p.status} ${Math.round(p.risk * 100)}%]`).join('; ')}`);
  update((s) => {
    s.gov.confidenceDue = false;
    s.gov.challengeDue = false;
  });
  beginNextYear();
}

const g = getGame();
const dir = directorOf(g);
console.log('\nStorylines:', dir.storylines.map((s) => `${s.kind}/${s.title.slice(0, 40)}/stage ${s.stage}`).join('; ') || 'none');
console.log('Beats queued:', dir.beats.map((b) => `${b.year}:${b.eventKind}`).join(', '));
const cs = g.sys.citizens as CitizensState;
for (const x of cs.list) console.log(`${x.short}: ${x.now.job}, mood ${x.now.mood}, savings ${cashFormatter(c)(x.now.savings)}, hostile ${x.hostile}, log ${x.log.length}`);

// no event kind more than three times in a row of years, and no exact repeats back to back
const consecutive = kindsSeen.some((k, i) => i > 0 && k === kindsSeen[i - 1]);
check(!consecutive, 'no event kind repeated back to back');
const progs = deliveryOf(g).programmes;
const bad = progs.filter((p) => p.history.some((h) => h.status === "delayed" || h.status === "over_budget" || h.status === "failed")).length;
const by = (st: string) => progs.filter((p) => p.status === st).length;
console.log(`Mean risk ${Math.round((progs.reduce((t, p) => t + p.risk, 0) / Math.max(1, progs.length)) * 100)}%. Programmes: ${progs.length}, with problems: ${bad}; on track ${by("on_track")}, delayed ${by("delayed")}, over budget ${by("over_budget")}, failed ${by("failed")}, delivered ${by("delivered")}`);
// problems are exposed to the AI context so the opposition can use them
const ctxKeys = Object.keys(aiContext(g));
if (bad) check(ctxKeys.includes('delivery_failures') || progs.every((p) => p.status === 'delivered' || p.status === 'on_track'), 'delivery failures reach the AI context');

// an old decision comes back: offline reviews have no score, so give two decisions one and step the years on
update((s) => {
  const old = s.decisions.filter((d) => d.year <= s.year - 3);
  if (old[0]) Object.assign(old[0], { score: -0.8, summary: 'Scrap the carbon tax on home heating' });
  if (old[1]) Object.assign(old[1], { score: 0.7 });
});
let callback: string | undefined;
const oldId = getGame().decisions.filter((d) => d.year <= getGame().year - 3)[0]?.id;
for (let k = 0; k < 25 && !callback; k++) {
  update((s) => {
    s.year += 1;
    directorOf(s).preparedYear = s.year - 1;
    const dec = s.decisions.find((d) => d.id === oldId);
    if (dec) dec.year = s.year - 3;
    prepareYear(s);
    callback = directorOf(s).beats.find((b) => b.kind === 'callback' && b.year === s.year)?.hint.title;
  });
}
console.log('Callback beat:', callback ?? 'none');
check(!!callback, 'an old decision comes back as a callback beat');

// an old save (no people state) loads and gains defaults
update((s) => {
  delete s.sys.citizens;
  delete s.sys.delivery;
  delete s.sys.director;
});
useStore.setState({ game: ensureDefaults(structuredClone(getGame())) });
check(!!getGame().sys.citizens && !!getGame().sys.delivery && !!getGame().sys.director, 'old save gains citizens, delivery and director state');

// career years: a short update arrives when the year turns, with no AI call
useStore.getState().start(
  newGame({ country: c, mode: 'career', path: 'join', seed: 5, player: { name: 'Career Person', gender: 'unspecified', age: 30, background: 'teacher', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
);
const before = (getGame().sys.citizens as CitizensState).list[0].log.length;
update((s) => {
  s.year += 1;
});
await new Promise((r) => setTimeout(r, 20));
const after = (getGame().sys.citizens as CitizensState).list;
check(after[0].log.length === before + 1 && !!after[0].log[before].brief && !!after[0].log[before].text, 'career year adds a brief citizen update');

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

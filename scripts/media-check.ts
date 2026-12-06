/**
 * Headless checks for the media feature with every AI call failing over to its offline fallback:
 * scrubCliches, outlets (new game and old save), speeches, press conference, negotiation,
 * delayed speech effects. Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/media-check.ts
 */
import { HISTORICAL } from '../src/data/countries';
import { scrubCliches } from '../server/style';
import '../src/features/media';
import { applyConversationResult, finishConversation, playerSays, aiOpens, startNegotiation, startPressConference } from '../src/game/conv';
import { signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { ensureDefaults } from '../src/game/systems';
import { newGame } from '../src/game/world';
import { ensureOutlets } from '../src/features/media/outlets';
import { canGive, finishSpeech, setSpeechText, startSpeech, submitSpeech } from '../src/features/media/speech';
import { lastNegotiation, mediaOf } from '../src/features/media/state';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;
(globalThis as { window?: unknown }).window = { scrollTo() {}, matchMedia: () => ({ matches: false }) };

let failed = 0;
const ok = (cond: boolean, label: string) => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${label}`);
  if (!cond) failed++;
};

// ---- scrubCliches
ok(scrubCliches("It's important to note that costs rose. At the end of the day, we delve into the numbers.") === 'Costs rose. We look at the numbers.', 'scrubCliches removes fillers and capitalises');
ok(!/tapestry|robust|pivotal/i.test(scrubCliches('A rich tapestry of robust, pivotal plans')), 'scrubCliches swaps stock words');
ok(scrubCliches('The budget — all of it — fails.') === 'The budget, all of it, fails.', 'scrubCliches tidies dashes');
ok(scrubCliches('rent is mad lol') === 'rent is mad lol', 'scrubCliches leaves casual lowercase alone');

// ---- new game
const c = HISTORICAL.find((x) => x.id === 'ireland-2008')!;
useStore.getState().start(
  newGame({ country: c, mode: 'historical', path: 'join', seed: 7, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
);
let g = getGame();
const kinds = new Set(g.newspapers.map((n) => n.kind));
ok(['broadsheet', 'tabloid', 'broadcaster', 'online'].every((k) => kinds.has(k as 'tabloid')), `four outlet kinds present (${[...kinds].join(', ')})`);
ok(g.newspapers.every((n) => typeof n.relationship === 'number'), 'every outlet has a relationship');
ok(!g.characters.some((x) => x.outlet === 'National Broadcaster'), 'journalist outlet names follow the broadcaster rename');
ok(g.characters.filter((x) => x.role === 'journalist').every((x) => g.newspapers.some((n) => n.name === x.outlet)), 'every journalist works for a known outlet');

// ---- old save: strip the new fields and re-run init
update((s) => {
  s.newspapers = s.newspapers.filter((n) => n.id !== 'paper-4' && n.id !== 'paper-5').map((n) => ({ id: n.id, name: n.name, slant: n.slant, style: n.style }));
  delete s.sys.media;
});
update((s) => {
  ensureDefaults(s);
});
g = getGame();
ok(g.newspapers.length === 5 && g.newspapers.every((n) => n.kind && n.relationship !== undefined), 'old save gains kinds, relationships and a broadcaster');
const n1 = JSON.stringify(g.newspapers);
update((s) => {
  ensureOutlets(s);
  ensureDefaults(s);
});
ok(JSON.stringify(getGame().newspapers) === n1, 'outlet init is idempotent');

// ---- speeches
const startRep = getGame().capital;
startSpeech('budget', { returnTo: 'decisions' });
ok(!!mediaOf(getGame()).speech && getGame().screen === 'speech', 'startSpeech opens the speech screen');
setSpeechText('Let me be clear, at the end of the day we will build a better future for hard-working families going forward.');
await submitSpeech();
ok(mediaOf(getGame()).speech!.result!.overall <= 45, 'a slogan-only speech scores low');
update((s) => {
  mediaOf(s).speech!.result = undefined;
});
const good =
  'This budget does one thing: it puts 1.2 billion into housing and pays for it. We raise the top income tax rate by one point, which brings in 400 million, and we cut waste in three departments, saving 300 million. It will cost most households about four euro a week. That is a real cost and I will not pretend otherwise. Renters get the first homes built under this plan by 2010. Nurses and teachers get a pay review in the spring. The deficit falls to 3.1 per cent of GDP. If the money runs short, I will cut capital projects before I cut the health service.';
setSpeechText(good);
await submitSpeech();
const sp = mediaOf(getGame()).speech!;
ok(!!sp.result && sp.result.overall > 50, `a specific, costed speech scores well (${sp.result?.overall})`);
ok(sp.result!.press.length >= 2 && sp.result!.press.every((p) => !!getGame().newspapers.find((n) => n.id === p.outletId)), 'press quotes come from known outlets');
ok(sp.result!.groups.length > 0 && !!sp.result!.opposition, 'reaction has groups and an opposition line');
const before = JSON.stringify(getGame().newspapers.map((n) => n.relationship));
const approvalBefore = getGame().approval;
finishSpeech();
g = getGame();
ok(!mediaOf(g).speech && getGame().screen === 'decisions', 'finishing returns to the calling screen');
ok(g.capital >= startRep, `capital did not fall after a good speech (${startRep} -> ${g.capital})`);
ok(JSON.stringify(g.newspapers.map((n) => n.relationship)) !== before, 'outlet relationships moved');
ok(mediaOf(g).pending.length === 1 && g.approval === approvalBefore, 'budget speech approval is held for the year step');
ok(!canGive(g, 'budget') && canGive(g, 'conference'), 'budget speech once a year');

// ---- the year consumes the pending effect, labelled
await signIntoLaw();
g = getGame();
ok(mediaOf(g).pending.length === 0, 'pending speech effect consumed by the year');
const labelled = [...(g.gov.lastResults?.causes?.approval ?? []), ...Object.values(g.gov.lastResults?.causes ?? {}).flat()].some((x) => /Budget statement/.test(x.label));
ok(labelled, 'the speech shows up in the Why? breakdown');

// ---- press conference
update((s) => {
  s.career.ap = 4;
});
startPressConference({ returnTo: 'briefing' });
g = getGame();
const press = g.activeConv!;
ok(press.mode === 'press_conference' && press.participants.length === 4 && new Set(press.participants.map((p) => p.role.split(', ').pop())).size === 4, 'press conference has four reporters from four outlets');
await aiOpens();
ok(getGame().activeConv!.lines.length === 1, 'first reporter opens');
const answers = ['We will build 2,000 homes this year at a cost of 400 million, because renters cannot wait.', 'No. I will not raise VAT, and the budget shows why: the deficit falls by 0.5 points.', 'Short answer.', 'Yes, we will publish the costings today, 1.2 billion over three years.', 'The hospital in Cork will open in 2010 because the money is in the budget.'];
for (const a of answers) {
  if (getGame().activeConv!.done) break;
  await playerSays(a);
}
ok(getGame().activeConv!.done, 'press conference ends within its turn cap');
await finishConversation();
const rel0 = JSON.stringify(getGame().newspapers.map((n) => n.relationship));
const sc = getGame().activeConv!.score!;
ok(!!sc && Array.isArray((sc as { outlets?: unknown[] }).outlets) && (sc as { outlets: unknown[] }).outlets.length > 0, 'press conference score carries per-outlet reactions');
applyConversationResult();
ok(JSON.stringify(getGame().newspapers.map((n) => n.relationship)) !== rel0, 'press conference moved outlet relationships');
ok(getGame().conversations.at(-1)?.mode === 'press_conference' && getGame().screen === 'briefing', 'press conference recorded and screen restored');

// ---- negotiation
startNegotiation({ returnTo: 'briefing', partnerName: 'Anselm Voigt', partnerRole: 'Chancellor of a neighbouring state', topic: 'A joint energy interconnector', terms: 'a shared cable, costs split 60/40' });
await aiOpens();
for (const a of ['We will fund 60 per cent, which is 900 million, because the cable carries your power too.', 'I can offer a ten year supply contract at a fixed price of 80 per unit, because your industry needs certainty and our budget needs the revenue, with a review every three years.', 'We accept your timetable of 2012, because delay costs us 50 million a year, and I will agree a joint review in 2010 to check the costs against the plan.', 'Agreed on the split.']) {
  if (getGame().activeConv!.done) break;
  await playerSays(a);
}
ok(getGame().activeConv!.done && getGame().activeConv!.lines.filter((l) => l.isPlayer).length <= 4, 'negotiation ends within four turns');
await finishConversation();
applyConversationResult();
const neg = lastNegotiation(getGame());
ok(!!neg && neg.partner === 'Anselm Voigt', 'negotiation result is recorded for other features');
console.log(`  negotiation outcome: ${neg?.deal ?? 'no deal'}`);

console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);

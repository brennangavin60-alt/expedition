// Headless checks for the meta feature: quick-starts, demo answers (validated against the server's
// schemas), save migration and import validation, achievements, difficulty patience and the daily seed.
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/meta-check.ts
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import * as S from '../server/schemas';
import '../src/features';
import { ACHIEVEMENTS, checkAchievements } from '../src/features/meta/achievements';
import { dailyScenario } from '../src/features/meta/daily';
import { resolveDemo } from '../src/features/meta/demo';
import { BY_KIND, BY_YEAR } from '../src/features/meta/demo/events';
import { fallbackMemoir, memoirFacts } from '../src/features/meta/memoir';
import { QUICK_STARTS, launchQuickStart } from '../src/features/meta/quickstarts';
import { parseSave } from '../src/features/meta/savefile';
import { beginNextYear, loadEvents, runPreflight, signIntoLaw } from '../src/game/gov';
import { useSettings } from '../src/game/settings';
import { SAVE_VERSION, getGame, update, useStore } from '../src/game/store';
import { aiContext } from '../src/game/selectors';
import { newGame } from '../src/game/world';

// no browser here
const g0 = globalThis as unknown as Record<string, unknown>;
g0.window = { scrollTo() {} };
g0.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
g0.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;

let failures = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failures++;
    console.log(`  FAIL ${msg}`);
  } else console.log(`  ok   ${msg}`);
};

const ire08 = HISTORICAL.find((c) => c.id === 'ireland-2008')!;
const make = (country = ire08, mode: 'historical' | 'quick' = 'historical', seed = 7) => newGame({ country, mode, path: 'join', seed, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: country.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } });

// ---------------------------------------------------------------- quick-starts
console.log('quick-starts');
for (const q of QUICK_STARTS) {
  useStore.setState({ game: null });
  launchQuickStart(q.id);
  const g = getGame();
  const screen = g.screen;
  const expect = q.id === 'election' ? 'election' : q.id === 'debate' ? 'conversation' : 'briefing';
  check(screen === expect, `${q.id}: lands on ${expect} (got ${screen})`);
  if (q.id === 'election') check(!!g.pendingElection, 'election: pendingElection prepared');
  if (q.id === 'debate') check(g.activeConv?.mode === 'debate' && g.activeConv.lines.length === 1 && g.activeConv.participants.length >= 2, 'debate: active debate with opening line');
  if (q.id === 'confidence') check(!!g.gov.confidenceDue && g.approval < 25, 'confidence: motion due, approval low');
  if (q.id === 'crash') check(g.events.filter((e) => e.year === g.year).length === 2 && g.country.id === 'ireland-2008', 'crash: two events loaded for 2008');
}

// ---------------------------------------------------------------- demo answers match the server schemas
console.log('demo answers');
useStore.setState({ game: null });
useStore.getState().start(make());
const g = getGame();
const ctx = aiContext(g);
const events = resolveDemo('/ext/people/events', { context: ctx, events: [{ kind: 'recession' }, { kind: 'bond_market_panic' }] }) as { events: unknown[] } | undefined;
check(!!events && S.eventsSchema.safeParse(events).success, 'events validate');
const decisions = [
  { summary: 'Raise VAT 21% → 23%', source: 'budget' },
  { summary: 'Cut health spending by €1bn (6.5% → 6.0% of GDP)', source: 'budget' },
  { summary: 'Guarantee all bank liabilities', source: 'event' },
  { summary: 'Build 8,000 social homes a year', source: 'text' },
  { summary: 'Something nobody has a precedent for', source: 'text' },
];
const analyse = resolveDemo('/gov/analyse', { context: ctx, gdp_local_bn: 250, decisions, opposition_leader: { id: 'lead-fine-gael', name: 'X' }, pledges: ['Keep corporation tax at 12.5%'] }) as { decisions: unknown[] } | undefined;
const parsed = analyse && S.analysisSchema.safeParse(analyse);
check(!!parsed && parsed.success && parsed.data.decisions.length === decisions.length, `analyse validates, ${decisions.length} reviews`);
if (parsed?.success) {
  const names = parsed.data.decisions.map((d) => `${d.summary.slice(0, 28)}: ${d.confidence}, ${d.precedents.length} precedents, ${d.effects.length} effects`);
  for (const n of names) console.log(`       ${n}`);
  check(parsed.data.decisions[2].precedents.some((p) => p.country === 'Sweden'), 'bank guarantee cites Sweden 1992');
  check(!parsed.data.decisions[0].effects.some((e) => e.indicator === 'deficit'), 'budget decisions carry no deficit effect (engine counts it)');
}
const pre = resolveDemo('/gov/preflight', { context: ctx, gdp_local_bn: 250, current_budget: g.draft.budget, prewritten_decisions: [{ summary: 'Raise VAT 21% → 23%', source: 'budget' }], free_text: 'Cut corporation tax to 10%. Increase health spending by €2bn.', coalition_partners: [{ party_id: 'greens', name: 'Green Party' }, { party_id: 'pd', name: 'PD' }], parliament: g.parties.map((p) => ({ id: p.id, governing: g.gov.governing.includes(p.id), econ: p.econ })) });
check(S.preflightSchema.safeParse(pre).success, 'preflight validates');
const fp = resolveDemo('/flavour/frontpages', { year: 2009, decisions: ['Raise VAT 21% → 23%'], indicators_before: g.indicators, indicators_after: g.indicators, approval: { before: 50, after: 42 }, papers: g.newspapers.map((p) => ({ paper_id: p.id, slant: p.slant })), country: 'Ireland', context: ctx });
check(S.frontPagesSchema.safeParse(fp).success, 'front pages validate');
check(S.socialSchema.safeParse(resolveDemo('/flavour/social', { country: 'Ireland', count: 10, approval: { before: 50, after: 42 } })).success, 'social posts validate');
const night = resolveDemo('/flavour/election', { seats: { a: 70, b: 60 }, shares: { a: 31, b: 25 }, total_seats: 166, majority: 84, player_party: 'a', constituencies: [{ name: 'Dublin Outer', winners: ['a'], top: [{ party: 'a', share: 30 }, { party: 'b', share: 22 }] }] });
check(S.electionFlavourSchema.safeParse(night).success, 'election night validates');
const parts = [{ id: 'moderator', name: 'Moderator' }, { id: 'rival-a', name: 'A B' }, { id: 'rival-b', name: 'C D' }];
for (const mode of ['interview', 'debate', 'questions', 'focus_group', 'meeting']) {
  const open = resolveDemo('/conversation/turn', { mode, context: ctx, participants: parts, transcript: [], player_role: 'answerer' }) as { lines: { speaker_id: string }[] };
  check(S.convTurnSchema.safeParse(open).success && open.lines.every((l) => parts.some((p) => p.id === l.speaker_id)), `${mode}: opening turn valid, speakers known`);
  const turn = resolveDemo('/conversation/turn', { mode, context: ctx, participants: parts, transcript: [{ speaker: 'A', is_player: true, text: 'We will cut 1.5 billion from the capital programme because the borrowing costs more than the benefit.' }], player_role: 'answerer' });
  check(S.convTurnSchema.safeParse(turn).success, `${mode}: reply valid`);
}
check(S.convScoreSchema.safeParse(resolveDemo('/conversation/score', { mode: 'debate', context: ctx, transcript: [{ is_player: true, text: 'Maybe, I think, we will see.' }] })).success, 'score validates');
const lg = resolveDemo('/legacy', { country: 'Ireland', start_year: 2008, end_year: 2012, player: { name: 'T' }, decisions: [{ year: 2009, summary: 'Cut x', score: 0.3, review: 'Good. More.' }], indicators: [{ indicator: 'unemployment', start: 6, end: 9 }], approval_history: [{ approval: 40 }], elections: [], historical_scenario: { real_leader: 'Someone', fate: 'Did not contest the election.' } });
check(S.legacySchema.safeParse(lg).success, 'legacy validates');
check(S.aiGovSchema.safeParse(resolveDemo('/gov/ai-year', { government: { party: 'P', econ: 30 } })).success, 'ai-year validates');
check(S.issueSchema.safeParse(resolveDemo('/career/issue', { context: ctx, recent_issues: [] })).success, 'career issue validates');
check(S.issueOutcomeSchema.safeParse(resolveDemo('/career/issue-outcome', { issue: { title: 'x' }, position: { label: 'Fight it' } })).success, 'issue outcome validates');
check(S.postSchema.safeParse(resolveDemo('/career/post', { text: 'Rents are up 11% and nobody is building.' })).success, 'post validates');
check(S.careerEventSchema.safeParse(resolveDemo('/career/event', { context: ctx })).success, 'career event validates');
check(resolveDemo('/world/enrich', { country: { name: 'Ireland' }, mode: 'historical', characters: [{ id: 'lead-x', role: 'other_leader', econ: 50 }], personas: [], newspapers: [], factions: [] }) !== undefined, 'world enrich answers for Ireland');
check(resolveDemo('/world/enrich', { country: { name: 'Spain' }, characters: [] }) === undefined, 'world enrich leaves other countries to the offline text');

// ---------------------------------------------------------------- a full government year in demo mode, no network
console.log('a year in demo mode');
useSettings.getState().set({ demo: true });
useStore.setState({ game: null });
useStore.getState().start(make());
await loadEvents();
const evs = getGame().events.filter((e) => e.year === 2008);
const demoTitles = new Set([...Object.values(BY_KIND).map((e) => e.title), ...Object.values(BY_YEAR).flat().map((x) => x.event.title)]);
check(evs.length > 0 && evs.some((e) => demoTitles.has(e.title)), `events come from the demo script (${evs.map((e) => e.title).join(' | ')})`);
update((s) => {
  s.draft.text = 'Cut corporation tax to 10%. Build 6,000 social homes a year.';
  s.draft.budget.taxes.vat = 23;
});
await runPreflight();
check(getGame().gov.step === 'review' && getGame().gov.preflight!.decisions.length >= 3, 'preflight lands on review');
await signIntoLaw();
await new Promise((r) => setTimeout(r, 3000));
const res = getGame().gov.lastResults!;
check(res.reviews.length >= 3 && res.reviews.every((r) => r.review.length > 40), 'reviews written');
check(res.reviews.some((r) => r.precedents.length > 0), 'reviews carry precedents');
check(res.frontPages.length > 0 && !!res.oppositionAttack, 'front pages and opposition line present');
check(getGame().feed.length > 0, 'social feed filled');
useSettings.getState().set({ demo: false });

// ---------------------------------------------------------------- saves
console.log('saves');
const old = JSON.parse(JSON.stringify(make())) as Record<string, unknown>;
for (const k of ['difficulty', 'capital', 'capitalLog', 'cabinet', 'markets', 'partners', 'pressure', 'protests', 'donations', 'referendums', 'achievements', 'counters', 'tutorial', 'sys', 'whatIfUsed']) delete old[k];
const v1 = parseSave(JSON.stringify({ game: old, saveVersion: 1 }));
check(!!v1.game && v1.game.difficulty === 'realistic' && Array.isArray(v1.game.achievements) && !!v1.game.markets, 'a version 1 save loads with defaults filled in');
check(!!parseSave(JSON.stringify(old)).game, 'a bare game state loads');
check(!!parseSave('{not json').error, 'bad JSON is rejected with a message');
check(!!parseSave(JSON.stringify({ app: 'mandate', saveVersion: SAVE_VERSION + 1, game: old })).error, 'a newer save version is rejected');
check(!!parseSave(JSON.stringify({ app: 'mandate', saveVersion: 3, game: { year: 2000 } })).error, 'a file missing game data is rejected');

// ---------------------------------------------------------------- achievements
console.log('achievements');
const ag = make();
ag.gov.yearsInPower = 10; // Ireland's term is five years
ag.gov.inPower = true;
ag.gov.governing = ['fianna-fail', 'greens'];
ag.gov.coalitionStability = 70;
ag.timeline.push(...[1, 2, 3].map((n) => ({ t: n, label: String(n), title: 'Survived a motion of no confidence', detail: '', kind: 'contest' as const, won: true })));
ag.indicators.deficit = -1;
const earned = checkAchievements(ag, { kind: 'player', year: 2010, before: { ...ag.indicators, gdp_growth: -2 } } as never);
const ids = new Set(earned.map((a) => a.id));
check(ids.has('three_confidence') && ids.has('two_terms') && ids.has('balanced_in_recession') && ids.has('held_coalition'), `earned: ${[...ids].join(', ')}`);
check(checkAchievements(ag).length === earned.filter(() => false).length, 'achievements are not awarded twice');
check(ACHIEVEMENTS.length >= 15, `${ACHIEVEMENTS.length} achievements defined`);

// ---------------------------------------------------------------- difficulty patience
console.log('difficulty');
const approvalAfter = async (d: 'easy' | 'realistic' | 'hardcore') => {
  useStore.setState({ game: null });
  const gg = make(ire08, 'historical', 11);
  gg.difficulty = d;
  useStore.getState().start(gg);
  update((s) => void (s.draft.budget.spending.health += 0.3));
  await signIntoLaw();
  return getGame().approval;
};
const [easy, real, hard] = [await approvalAfter('easy'), await approvalAfter('realistic'), await approvalAfter('hardcore')];
console.log(`       approval after one bad-economy year: easy ${easy}, realistic ${real}, hardcore ${hard}`);
check(easy > real && real > hard, 'patience scales the economy’s pull on approval (easy > realistic > hardcore)');

// ---------------------------------------------------------------- daily, memoir
console.log('daily and memoir');
const d1 = dailyScenario('2027-03-14');
const d2 = dailyScenario('2027-03-14');
check(d1.seed === d2.seed && d1.country.id === d2.country.id && d1.background === d2.background, 'the same date gives the same scenario');
const days = new Set(Array.from({ length: 30 }, (_, i) => dailyScenario(`2027-04-${String(i + 1).padStart(2, '0')}`).country.id));
check(days.size >= 5, `${days.size} different countries across 30 days`);
beginNextYear();
const memo = fallbackMemoir(getGame());
check(memo.split(/\s+/).length > 120 && memo.includes('\n\n'), `fallback memoir assembled (${memo.split(/\s+/).length} words)`);
check(JSON.stringify(memoirFacts(getGame())).length < 12000, 'memoir facts payload stays small');
void COUNTRIES;

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

// Headless check of diplomacy, pressure groups, protests, donations and referendums over several government years.
// Every AI call fails over to its offline fallback.
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/world-check.ts [years] [country] [seed] [stress]
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import '../src/features';
import { closingLine, leaderReply } from '../src/features/world/ai';
import { applyOffer, addLeaderLine, openIssues, resolveIssue, settleNegotiation, startNegotiation, issuesOf, effectChips } from '../src/features/world/diplomacy';
import { answerDonation, groupById, meetGroup } from '../src/features/world/groups';
import { prepareWorldYear } from '../src/features/world/system';
import { activeReferendum, callReferendum, referendumBlock, setCampaign, pollEstimate } from '../src/features/world/referendum';
import { campaignBonusOf, world } from '../src/features/world/types';
import { beginNextYear, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { ensureDefaults } from '../src/game/systems';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;

const years = Number(process.argv[2] ?? 8);
const id = process.argv[3] ?? 'ireland';
const seed = Number(process.argv[4] ?? 42);
const stress = (process.argv[5] ?? '').startsWith('stress');
const heavy = process.argv[5] === 'stress2';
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
console.log(`${c.name} (${g0.year}): partners`);
for (const p of g0.partners) console.log(`  ${p.name.padEnd(28)} rel ${String(p.relationship).padStart(4)} share ${p.tradeShare}% exposure ${p.exposure}% of GDP${p.member ? ' [member]' : ''} leader ${g0.characters.find((x) => x.id === p.leaderId)?.name}`);
check(g0.partners.length >= 3, 'at least three partners');
check(g0.partners.every((p) => g0.characters.some((x) => x.id === p.leaderId && x.role === 'foreign_leader')), 'every partner has a fictional leader');
if (id === 'usa') check(!g0.partners.some((p) => p.id === 'us'), 'no US partner when playing the USA');
if (id === 'uk-1979') check(g0.partners.some((p) => p.id === 'eu' && p.member && /Economic/.test(p.name)), 'UK 1979 is in the EEC');
if (id === 'uk') check(g0.partners.some((p) => p.id === 'eu' && !p.member), 'modern UK is outside the EU');
console.log('Pressure groups:');
for (const p of g0.pressure) console.log(`  ${p.name.padEnd(42)} ${p.kind.padEnd(9)} infl ${p.influence} mood ${p.mood}`);
check(g0.pressure.length >= 5, 'at least five pressure groups');

let strikes = 0;
let protests = 0;
let donationsExposed = 0;
let issuesSeen = 0;
let negotiated = 0;
let refCalled = false;
for (let y = 0; y < years; y++) {
  update((s) => prepareWorldYear(s));
  let g = getGame();
  const issues = issuesOf(g);
  issuesSeen += issues.length;
  console.log(`${g.year}: ${issues.map((i) => `${i.kind}/${g.partners.find((p) => p.id === i.partnerId)?.name}`).join(', ') || 'no diplomacy'}`);
  for (const i of issues) {
    check(i.options.length >= 2 && i.options.length <= 3, `${i.title}: 2-3 options`);
    for (const o of i.options) check(effectChips(o.effects, 'X').length >= 2, `${i.title}/${o.id}: has labelled effects`);
  }
  // first issue each year: negotiate when possible, otherwise pick the first option; second: leave it to lapse sometimes
  const open = openIssues(g);
  if (open[0]) {
    if (open[0].negotiable && y % 2 === 0) {
      update((s) => void startNegotiation(s, open[0].id));
      for (let r = 0; r < 4; r++) {
        const neg = world(getGame()).diplomacy.neg!;
        const iss = world(getGame()).diplomacy.issues.find((x) => x.id === neg.issueId)!;
        const offer = iss.offers![r];
        let res: ReturnType<typeof applyOffer>;
        update((s) => void (res = applyOffer(s, { id: offer.id })));
        const line = await leaderReply(getGame(), { text: offer.label, tag: offer.label, type: offer.type }, res!);
        update((s) => addLeaderLine(s, line));
        check(line.length > 20, 'leader replies');
      }
      const deal = world(getGame()).diplomacy.neg!.score >= world(getGame()).diplomacy.neg!.threshold;
      const line = await closingLine(getGame(), deal);
      update((s) => void settleNegotiation(s, line));
      const done = world(getGame()).diplomacy.neg!.done!;
      check(done.deal === deal, 'negotiation outcome matches score');
      negotiated++;
      console.log(`  negotiated ${open[0].title}: ${done.deal ? `deal (${done.quality})` : 'no deal'}`);
    } else update((s) => resolveIssue(s, open[0].id, open[0].options[y % open[0].options.length].id));
  }
  // donations
  g = getGame();
  for (const d of g.donations.filter((x) => x.status === 'offered')) update((s) => answerDonation(s, d.id, true));
  if (y === 1) update((s) => void meetGroup(s, 'union'));
  // referendum in year 2 if allowed
  if (y === 2 && !refCalled && !activeReferendum(getGame())) {
    const blocked = referendumBlock(getGame());
    console.log(`  referendum block: ${blocked ?? 'none'}`);
    if (!blocked) {
      update((s) => void callReferendum(s, 'Should the State lower the voting age to 16?', 'yes'));
      update((s) => void setCampaign(s, { intensity: 1 }));
      refCalled = true;
      console.log(`  referendum called, poll yes ${pollEstimate(getGame(), activeReferendum(getGame())!)}`);
    }
  }
  update((s) => {
    if (stress) {
      s.draft.budget.spending.health = Math.max(2, s.draft.budget.spending.health - 0.7);
      s.draft.budget.spending.education = Math.max(2, s.draft.budget.spending.education - 0.5);
      s.draft.budget.spending.housing = Math.max(0.3, s.draft.budget.spending.housing - 0.4);
      s.draft.budget.taxes.corporate_tax += 2;
      s.draft.budget.taxes.vat += 1;
      if (heavy) {
        s.draft.budget.spending.housing = Math.max(0, s.draft.budget.spending.housing - 0.6);
        s.draft.budget.spending.welfare = Math.max(2, s.draft.budget.spending.welfare - 0.8);
        s.draft.budget.spending.climate = Math.max(0, s.draft.budget.spending.climate - 0.2);
      }
    } else {
      s.draft.budget.taxes.corporate_tax = Math.max(0, s.draft.budget.taxes.corporate_tax - 0.8);
      s.draft.budget.spending.infrastructure += 0.2;
    }
    s.draft.text = y % 2 === 0 ? 'Fast-track planning for large housing schemes' : '';
  });
  await signIntoLaw();
  g = getGame();
  const r = g.gov.lastResults!;
  const mine = (k: string) => (r.causes?.[k] ?? []).filter((x) => /Strike|Investment freeze|Trade relations|Donor|Referendum|Protests|treaty|Trade talks|tariffs|Migration|Sanctions|investment|budget round|defence/i.test(x.label) || /agreement|talks|deal|vote:/i.test(x.label));
  for (const k of ['gdp_growth', 'inflation', 'emigration', 'deficit', 'approval']) for (const x of mine(k)) console.log(`  why ${k}: ${x.value.toFixed(2).padStart(6)} ${x.label}`);
  const np = g.protests.filter((p) => p.year === r.year);
  for (const p of np) {
    console.log(`  ${p.kind}: ${p.title} (${p.size}k) ${p.detail}`);
    if (p.kind === 'strike') strikes++;
    else protests++;
  }
  donationsExposed = g.donations.filter((d) => d.exposed).length;
  for (const gp of g.pressure) if (gp.mood < -50) console.log(`  ${gp.name}: mood ${gp.mood}`);
  console.log(`  approval ${r.approvalBefore} -> ${r.approvalAfter}, growth ${r.after.gdp_growth}; moods ${g.pressure.map((p) => p.mood).join('/')}; partners ${g.partners.map((p) => Math.round(p.relationship)).join('/')}; bonus ${JSON.stringify(campaignBonusOf(g))}`);
  const done = g.referendums.find((x) => x.year === r.year && x.phase === 'done');
  if (done) console.log(`  referendum result: yes ${done.result!.yes}% turnout ${done.result!.turnout}% passed ${done.result!.passed}; regions ${Object.entries(done.byRegion!).map(([k, v]) => `${k.slice(0, 6)}=${v}`).join(' ')}`);
  update((s) => {
    s.gov.confidenceDue = false;
    s.gov.challengeDue = false;
  });
  beginNextYear();
}

const g = getGame();
console.log(`\nIssues seen ${issuesSeen} over ${years} years; negotiated ${negotiated}; strikes ${strikes}, protests ${protests}; donations accepted ${g.donations.filter((d) => d.status === 'accepted').length}, exposed ${donationsExposed}`);
check(issuesSeen >= Math.floor(years * 0.5), 'diplomacy cadence: at least one issue every other year');
check(issuesSeen <= years * 2, 'diplomacy cadence: not more than two a year');
check(g.partners.every((p) => Math.abs(p.relationship) <= 100), 'relationships bounded');
check(g.pressure.every((p) => p.mood >= -100 && p.mood <= 100), 'moods bounded');
check(!!groupById(g, 'union'), 'union exists');
check(g.referendums.every((r) => r.phase === 'done' || r.year === g.year), 'referendums resolve at year end');
// old saves and the career phase: defaults fill in, nothing throws
{
  const cc = COUNTRIES.find((x) => x.id === 'ireland')!;
  const career = newGame({ country: cc, mode: 'career', path: 'join', seed: 3, player: { name: 'Career Person', gender: 'unspecified', age: 30, background: 'teacher', regionId: cc.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } });
  ensureDefaults(career);
  check(career.phase === 'career' && career.partners.length >= 3 && career.pressure.length >= 5, 'career-phase game gets partners and groups');
  const before = career.partners.length;
  delete career.sys.world;
  (career as unknown as { partners: unknown[] }).partners = [];
  (career as unknown as { pressure: unknown[] }).pressure = [];
  ensureDefaults(career);
  ensureDefaults(career);
  check(career.partners.length === before && !!career.sys.world, 'a save without world state is rebuilt, and init is idempotent');
}
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

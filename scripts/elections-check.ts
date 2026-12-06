// Headless checks for the elections feature: manifesto costing, promise tracker, compass, campaign, STV election and slate.
// AI calls fail fast so every fallback runs. Run: npx tsx scripts/elections-check.ts
import { COUNTRIES } from '../src/data/countries';
import '../src/features/elections/system';
import { allocOf, buildSlate, candidatePool, defaultAlloc, regionShift, saveAlloc } from '../src/features/elections/campaign';
import { recordVsRhetoric } from '../src/features/elections/compass-model';
import { costOffline } from '../src/features/elections/costing';
import { costManifesto, publishManifesto } from '../src/features/elections/manifesto';
import { interpretPledge, pledgeMenu } from '../src/features/elections/pledges';
import { elSys } from '../src/features/elections/state';
import { concludeGeneralElection, prepareGeneralElection, startElectionNight } from '../src/game/flow';
import { beginNextYear, signIntoLaw } from '../src/game/gov';
import { systemContext } from '../src/game/systems';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;

let failures = 0;
const check = (ok: boolean, msg: string) => {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${msg}`);
  if (!ok) failures++;
};

const ie = COUNTRIES.find((x) => x.id === 'ireland')!;
const beliefs = { economy: 60, social: -40, immigration: 0, climate: 0, foreign: 0 };

console.log('A. government path, manifesto, tracker, election');
useStore.getState().start(newGame({ country: ie, mode: 'quick', path: 'join', seed: 11, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: ie.regions[0].id, beliefs } }));
update((s) => {
  s.gov.pledges = [{ id: 'old1', text: 'Cut waiting lists and hire more nurses', status: 'open' }, { id: 'old2', text: 'Keep income tax from rising', status: 'open' }];
});
useStore.setState({ game: (await import('../src/game/systems')).ensureDefaults(structuredClone(getGame())) });
let g = getGame();
check(g.gov.pledges.length === 2 && g.gov.pledges.every((p) => p.target), `old text pledges got targets (${g.gov.pledges.map((p) => p.target?.kind + ':' + p.target?.key + ':' + p.target?.dir).join(', ')})`);
const menu = pledgeMenu(g);
check(menu.length > 25, `pledge menu has ${menu.length} options`);
const pick = ['tax-income_tax-down', 'spend-health-up', 'tax-vat-hold', 'target-deficit', 'spend-housing-up'];
const drafts = pick.map((id) => menu.find((m) => m.id === id)!.draft);
const rep = costOffline(g, drafts);
console.log(`     net ${rep.net_cost_pct}% GDP (${rep.net_cost_bn}bn), implied deficit ${rep.implied_deficit}, verdict ${rep.verdict}: ${rep.summary}`);
check(rep.lines.length === 5 && rep.lines.find((l) => l.id === 'tax-income_tax-down')!.cost_pct > 0, 'income tax cut costs money');
update((s) => {
  s.indicators.deficit = 4;
});
const big = costOffline(getGame(), ['spend-health-up', 'spend-education-up', 'spend-housing-up', 'spend-welfare-up', 'tax-income_tax-down'].map((id) => menu.find((m) => m.id === id)!.draft));
check(big.verdict !== 'adds_up' && big.lines.some((l) => l.flags.includes('Unfunded')), `big spend package is flagged (${big.verdict})`);
const dup = costOffline(g, [menu.find((m) => m.id === 'spend-health-up')!.draft, menu.find((m) => m.id === 'spend-health-down')!.draft]);
check(dup.lines.every((l) => l.flags.includes('Contradiction')), 'contradictory pledges flagged');
const own = interpretPledge(g, 'Introduce a rent freeze for existing tenants', 'medium', 'reform');
check(own.target.kind === 'reform' && (own.target.keywords?.length ?? 0) > 0, 'free text reform gets keywords');
const inferred = interpretPledge(g, 'Cut corporation tax to attract investment');
check(inferred.target.kind === 'tax' && inferred.target.key === 'corporate_tax' && inferred.target.dir === 'down', 'free text tax cut interpreted');
const costed = await costManifesto(g, drafts);
check(costed.offline && costed.lines.length === 5, 'costManifesto falls back offline');
update((s) => publishManifesto(s, drafts, costed));
g = getGame();
check(g.gov.pledges.length === 5 && g.manifestoYear === g.gov.nextElectionYear && elSys(structuredClone(g)).archive.length === 1, 'manifesto saved, old record archived');

update((s) => {
  s.indicators.deficit = -3;
});
const startRate = g.budget.taxes.income_tax;
for (let y = 0; y < 3; y++) {
  update((s) => {
    s.draft.budget.taxes.income_tax = startRate - 1 - y * 1.5;
    s.draft.budget.spending.health += 0.4;
    s.draft.budget.taxes.vat += y === 1 ? 1 : 0;
  });
  await signIntoLaw();
  const r = getGame().gov.lastResults!;
  const st = getGame().gov.pledges.map((p) => `${p.target?.key}:${p.status}`).join(' ');
  console.log(`     ${r.year}: ${st}`);
  console.log(`     notes: ${r.notes.filter((n) => /Promise/.test(n)).join(' | ')}`);
  console.log(`     approval causes: ${(r.causes?.approval ?? []).filter((c) => /promise|record/i.test(c.label)).map((c) => `${c.label} ${c.value}`).join(' | ')}`);
  update((s) => {
    s.gov.confidenceDue = false;
    s.gov.challengeDue = false;
  });
  beginNextYear();
}
g = getGame();
const byKey = (k: string) => g.gov.pledges.find((p) => p.target?.key === k);
check(byKey('income_tax')?.status === 'kept', `income tax cut pledge kept (${byKey('income_tax')?.status}: ${byKey('income_tax')?.note})`);
check(byKey('health')?.status === 'kept', `health pledge kept (${byKey('health')?.status})`);
check(byKey('vat')?.status === 'broken', `VAT freeze broken after a rise (${byKey('vat')?.status})`);
const ctx = systemContext(g);
check(Array.isArray(ctx.broken_promises) && (ctx.broken_promises as string[]).length >= 1, `context exposes broken promises: ${JSON.stringify(ctx.broken_promises)}`);
const rec = recordVsRhetoric(g);
console.log(`     compass: said ${JSON.stringify(rec.stated)} did ${JSON.stringify(rec.actual)} gap ${rec.gap} n ${rec.n}`);
check(rec.n >= 3 && !!rec.actual, 'compass has decision positions');
check(g.decisions.some((d) => d.position), 'decisions positioned after sign');

update((s) => {
  s.gov.nextElectionYear = s.year;
});
prepareGeneralElection();
check(getGame().screen === 'campaign', 'election due opens the campaign hub');
update((s) => saveAlloc(s, { days: Object.fromEntries(s.country.regions.map((r, i) => [r.id, i === 0 ? 24 : 0])), money: Object.fromEntries(s.country.regions.map((r) => [r.id, 0])) }));
g = getGame();
const concentrated = regionShift(g, g.country.regions[0].id, allocOf(g));
const spread = regionShift(g, g.country.regions[0].id, defaultAlloc(g.country));
check(concentrated > spread && concentrated < 6, `campaign effort has diminishing returns (concentrated ${concentrated}, spread ${spread})`);
startElectionNight();
g = getGame();
const r = g.pendingElection as import('../src/engine/elections').ElectionResultX;
check(g.screen === 'election' && !!r?.stv, 'election night opened with STV counts');
check(Object.values(r.seats).reduce((a, b) => a + b, 0) === ie.seats, 'seat total matches');
prepareGeneralElection();
concludeGeneralElection();
g = getGame();
check(g.screen !== 'election' && !g.pendingElection, `conclude leaves election screen (${g.screen})`);

console.log('B. founded party, candidates and slate');
useStore.getState().start(newGame({ country: ie, mode: 'career', path: 'found', seed: 5, newParty: { name: 'Civic Union', short: 'CU', color: '#d9545f', logo: { shape: 'bars', fg: '#fff', bg: '#d9545f', initials: 'CU' }, manifesto: 'Fix housing and health first, then the rest.' }, player: { name: 'Test Founder', gender: 'unspecified', age: 40, background: 'teacher', regionId: ie.regions[0].id, beliefs } }));
update((s) => {
  s.career.candidates = 6;
  s.career.parliamentSeat = false;
  s.rung = 'leader';
  s.gov.nextElectionYear = s.year;
});
g = getGame();
const pool = candidatePool(g);
check(pool.length === 6 && pool.every((c) => c.name && c.strengths.length), `candidate pool of ${pool.length} generated`);
const slate = buildSlate(g)!;
const contested = Object.values(slate.run).filter((n) => n > 0).length;
console.log(`     contested ${contested} of ${Object.keys(slate.run).length}, concentration ${slate.concentration?.toFixed(2)}`);
check(contested > 0 && contested < Object.keys(slate.run).length, 'new party does not stand everywhere');
prepareGeneralElection();
check(getGame().screen === 'campaign', 'founded party sees the hub');
startElectionNight();
g = getGame();
const rb = g.pendingElection as import('../src/engine/elections').ElectionResultX;
const mine = rb.seats['player-party'] ?? 0;
console.log(`     player party: ${mine} seats, ${rb.shares['player-party']}%`);
check(Object.values(rb.seats).reduce((a, b) => a + b, 0) === ie.seats, 'seat total matches (found path)');

console.log('C. FPTP country still works');
const uk = COUNTRIES.find((x) => x.id === 'uk')!;
useStore.getState().start(newGame({ country: uk, mode: 'quick', path: 'join', seed: 3, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: uk.regions[0].id, beliefs } }));
update((s) => {
  s.gov.nextElectionYear = s.year;
});
prepareGeneralElection();
startElectionNight();
g = getGame();
const ru = g.pendingElection as import('../src/engine/elections').ElectionResultX;
check(!ru.stv && Object.values(ru.seats).reduce((a, b) => a + b, 0) === uk.seats, 'FPTP election has no STV counts and full seat total');

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

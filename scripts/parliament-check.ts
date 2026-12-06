// Headless check of votes, rebels, persuasion, cabinet and defeat, with every AI call failing.
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/parliament-check.ts
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import '../src/features';
import { persuade, rebelRoster, ministerFor, reshuffle, forceThrough, callFavour, overrulePartner, tally, refreshVote, votePasses, independentSeats, PORTFOLIOS } from '../src/features/parliament/engine';
import { parliament } from '../src/features/parliament/state';
import { whatIfStatus, engineWhatIf, requestWhatIf } from '../src/features/parliament/whatif';
import { beginNextYear, runPreflight, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { runElection } from '../src/game/systems';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;

let failures = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failures++;
    console.log(`  FAIL ${msg}`);
  } else console.log(`  ok   ${msg}`);
};

const c = HISTORICAL.find((x) => x.id === 'ireland-2008')!;
useStore.getState().start(
  newGame({ country: c, mode: 'historical', path: 'join', seed: 42, player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
);

let g = getGame();
console.log('Setup');
check(g.cabinet.length === 6, `cabinet has ${g.cabinet.length} ministers`);
check(PORTFOLIOS.every((p) => ministerFor(g, p.key)), 'every portfolio filled');
check(new Set(g.cabinet.map((m) => m.characterId)).size === 6, 'no one holds two posts');
console.log('  ', g.cabinet.map((m) => `${m.portfolio}: ${g.characters.find((x) => x.id === m.characterId)?.name} (c${m.competence})`).join('; '));
check(g.characters.filter((x) => x.partyId === g.playerPartyId).length >= 14, 'party has named backbenchers');
check(g.capital === 50, 'starts with 50 capital');

console.log('Preflight and the count');
update((s) => {
  s.draft.budget.spending.health += 1.2;
  s.draft.budget.taxes.income_tax += 3;
  s.draft.budget.taxes.corporate_tax += 2;
});
await runPreflight();
g = getGame();
const v = g.gov.preflight!.vote;
const total = g.country.seats;
check(v.yes + v.no + v.abstain === total, `seat counts add up (${v.yes}+${v.no}+${v.abstain} = ${total})`);
check(!!v.blocs && v.blocs.gov.seats + v.blocs.opp.seats + v.blocs.ind.seats === total, 'blocs add up to the house');
console.log(`  yes ${v.yes} no ${v.no} abstain ${v.abstain}, rebels ${v.rebels}, independents ${independentSeats(g)}`);
const roster = rebelRoster(g);
console.log('  ', roster.map((r) => `${r.char.name} ${r.status} risk ${r.risk} w${r.weight}`).join('\n   '));
check(roster.length > 0, 'rebels exist');

console.log('Persuasion');
const target = roster.find((r) => r.status === 'against' || r.status === 'wavering') ?? roster[0];
const before = getGame().gov.preflight!.vote.yes;
let res: ReturnType<typeof persuade> = { ok: false };
update((s) => {
  res = persuade(s, target.char.id, 'capital');
});
g = getGame();
check(res.ok, 'capital persuasion ok');
check(g.capital < 50, `capital spent (${g.capital})`);
check(g.gov.preflight!.vote.yes >= before, 'yes did not fall');
update((s) => {
  res = persuade(s, target.char.id, 'capital');
});
check(!res.ok, 'cannot repeat the same approach');
const other = rebelRoster(getGame()).find((r) => r.status === 'against' || r.status === 'wavering');
if (other) {
  update((s) => void (res = persuade(s, other.char.id, 'deal', 'say')));
  check(res.ok, `deal tried with ${other.char.name}: ${res.result?.outcome}`);
  update((s) => void (res = persuade(s, other.char.id, 'whip')));
  g = getGame();
  console.log(`  whip on ${other.char.name}: ${res.result?.outcome}, removed=${parliament(g).removed.length}`);
}
const countBefore = getGame().gov.preflight!.vote;
update((s) => void forceThrough(s));
g = getGame();
check(g.gov.preflight!.forced === true, 'forced');
check(g.gov.preflight!.vote.yes >= countBefore.yes, `forcing never lowers yes (${countBefore.yes} -> ${g.gov.preflight!.vote.yes})`);
update((s) => void (s.capital = 0));
let r2 = { ok: true } as { ok: boolean };
update((s) => void (r2 = callFavour(s, 'independents')));
check(!r2.ok, 'cannot call favours without capital');
update((s) => void (r2 = overrulePartner(s, 'nobody')));
check(!r2.ok, 'cannot overrule without capital');

console.log('What if');
update((s) => void (s.capital = 50));
const wi = engineWhatIf(getGame());
check(wi.indicators.length === 8, 'engine preview covers every indicator');
check(whatIfStatus(getGame()).left === 3, '3 free previews');
await requestWhatIf();
g = getGame();
check(g.whatIfUsed === 1 && !!parliament(g).whatIf, 'preview used and cached');
await requestWhatIf();
check(getGame().whatIfUsed === 1, 'same package is not charged twice');
for (let i = 0; i < 3; i++) {
  update((s) => void (s.draft.budget.spending.defence += 0.1));
  await runPreflight();
  await requestWhatIf();
}
g = getGame();
console.log(`  used ${g.whatIfUsed}, capital ${g.capital}`);
check(g.whatIfUsed === 3 && g.capital < 50, 'fourth preview costs capital');

console.log('Signing, capital and defeat');
const cap0 = getGame().capital;
await signIntoLaw();
g = getGame();
const passed = g.gov.lastResults!;
console.log(`  approval ${passed.approvalBefore} -> ${passed.approvalAfter}; notes: ${passed.notes.join(' | ')}`);
check(g.gov.step === 'results', 'year resolved');
check(parliament(g).history.length === 1, 'vote recorded');
check(g.capital !== cap0, `capital moved after the year (${cap0} -> ${g.capital})`);
update((s) => void (s.gov.confidenceDue = false));
beginNextYear();

// force a defeat: every party votes no and the player's party is a minority
update((s) => {
  s.draft.budget.taxes.income_tax += 4;
  s.gov.partyUnity = 30;
});
await runPreflight();
update((s) => {
  const pf = s.gov.preflight!;
  pf.stances = Object.fromEntries(s.parties.map((p) => [p.id, 'no' as const]));
  pf.coalition = [];
  s.gov.seats[s.playerPartyId] = Math.round(s.country.seats * 0.32);
  for (const id of s.gov.governing) if (id !== s.playerPartyId) s.gov.seats[id] = 0;
  pf.vote = tally(s, pf);
  refreshVote(s);
});
g = getGame();
console.log(`  vote ${g.gov.preflight!.vote.yes}-${g.gov.preflight!.vote.no}, passes=${votePasses(g.gov.preflight!.vote)}`);
check(!votePasses(g.gov.preflight!.vote), 'a hostile house defeats the package');
const rivalAmb = g.characters.filter((x) => x.role === 'rival').map((x) => x.ambition);
const mp0 = g.career.mpSupport;
await signIntoLaw();
g = getGame();
const lost = g.gov.lastResults!;
console.log(`  defeat notes: ${lost.notes.join(' | ')}`);
check(lost.reviews.length === 0, 'nothing enacted after defeat');
check(g.career.mpSupport < mp0, 'mpSupport fell');
check(g.characters.filter((x) => x.role === 'rival').some((x, i) => x.ambition > rivalAmb[i]), 'rival ambition rose');
check(g.gov.confidenceDue === true, 'minority defeat triggers a confidence vote');
check((lost.causes?.approval ?? []).some((x) => /Lost the vote/.test(x.label)), 'approval hit is labelled in the Why? breakdown');
const sum = (lost.causes?.approval ?? []).reduce((t, x) => t + x.value, 0);
check(Math.abs(sum - (lost.approvalAfter - lost.approvalBefore)) < 0.25, `approval causes add up (${sum.toFixed(2)} vs ${(lost.approvalAfter - lost.approvalBefore).toFixed(2)})`);

console.log('Cabinet');
update((s) => {
  s.gov.confidenceDue = false;
  s.capital = 40;
});
beginNextYear();
g = getGame();
// resignations leave vacancies until the player fills them
update((s) => {
  for (const p of PORTFOLIOS) {
    if (ministerFor(s, p.key)) continue;
    const free = s.characters.find((x) => x.partyId === s.playerPartyId && (x.role === 'colleague' || x.role === 'rival') && !s.cabinet.some((m) => m.characterId === x.id))!;
    reshuffle(s, p.key, free.id);
  }
  s.capital = 40;
});
g = getGame();
check(g.cabinet.length === 6, 'vacancies filled for free');
const fin = ministerFor(g, 'finance')!;
const candidate = g.characters.find((x) => x.partyId === g.playerPartyId && x.role === 'colleague' && !g.cabinet.some((m) => m.characterId === x.id))!;
let rr: ReturnType<typeof reshuffle> = { ok: false };
update((s) => void (rr = reshuffle(s, 'finance', candidate.id)));
g = getGame();
check(rr.ok && ministerFor(g, 'finance')!.characterId === candidate.id, 'reshuffle puts the new minister in post');
check(g.capital === 32, `reshuffle cost 8 capital (${g.capital})`);
const dropped = g.characters.find((x) => x.id === fin.characterId)!;
check(!dropped.title.startsWith('Minister') && !/Finance/.test(dropped.title), `dropped minister returns to the backbench (${dropped.title})`);
check(g.cabinet.length === 6, 'cabinet still six');
update((s) => void (rr = reshuffle(s, 'health', null)));
g = getGame();
check(!ministerFor(g, 'health') && g.capital === 27, 'sacking leaves a vacancy and costs 5');
update((s) => void (rr = reshuffle(s, 'health', dropped.id)));
check(getGame().cabinet.length === 6, 'vacancy filled for free');

console.log('Years in a row, no preflight (turn-check path)');
for (let y = 0; y < 3; y++) {
  update((s) => {
    s.draft.budget.spending.health += 0.3;
    s.gov.confidenceDue = false;
    s.gov.challengeDue = false;
  });
  await signIntoLaw();
  const gg = getGame();
  const rs = gg.gov.lastResults!;
  const s1 = (rs.causes?.approval ?? []).reduce((t, x) => t + x.value, 0);
  check(Math.abs(s1 - (rs.approvalAfter - rs.approvalBefore)) < 0.25, `${rs.year}: approval causes add up`);
  update((s) => void (s.gov.confidenceDue = false));
  beginNextYear();
}
console.log('Career path: cabinet appears only when the player governs');
const fc = COUNTRIES.find((x) => x.id === 'ireland')!;
useStore.getState().start(
  newGame({ country: fc, mode: 'career', path: 'found', seed: 5, player: { name: 'Founder', gender: 'unspecified', age: 40, background: 'economist', regionId: fc.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
);
check(getGame().cabinet.length === 0, 'no cabinet in the career phase');
update((s) => {
  s.rung = 'head';
  s.gov.inPower = true;
  s.gov.governing = [s.playerPartyId];
  s.gov.seats[s.playerPartyId] = 70;
  s.whatIfUsed = 2;
  runElection(s, { id: 'e', kind: 'general', label: 'General election', t: s.t, shares: {}, seats: {}, totalSeats: s.country.seats, constituencies: [], outcome: 'won' });
});
g = getGame();
check(g.cabinet.length === 6, 'cabinet appointed on taking office');
check(g.whatIfUsed === 0, 'what-if allowance resets with a new term');
check(g.capitalLog.some((l) => l.reason === 'Won the election'), 'election win earns capital');
update((s) => {
  s.rung = 'member';
  s.gov.inPower = false;
  runElection(s, { id: 'e2', kind: 'general', label: 'General election', t: s.t, shares: {}, seats: {}, totalSeats: s.country.seats, constituencies: [], outcome: 'lost' });
});
check(getGame().cabinet.length === 0, 'cabinet cleared after losing power');

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

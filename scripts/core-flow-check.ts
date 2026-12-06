// Headless check of the core flows with every AI call failing over to its fallback:
// AI-run years in opposition (with Why? causes), a confidence vote, a leadership contest, the return to power,
// and a custom country and historical start each playing a year.
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/core-flow-check.ts
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import { INDICATOR_KEYS } from '../shared/types';
import '../src/features';
import { core } from '../src/game/coreState';
import { generateCustomCountry } from '../src/game/custom';
import { defaultSettings } from '../src/screens/setup/CustomCountry';
import { advanceOppositionYear, concludeGeneralElection, runConfidenceVote, runLeadershipContest, startElectionNight } from '../src/game/flow';
import { beginNextYear, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;
console.warn = () => {};

let failures = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failures++;
    console.log(`  FAIL ${msg}`);
  }
};
const player = (regionId: string) => ({ name: 'Aoife Brennan', gender: 'unspecified' as const, age: 40, background: 'teacher' as const, regionId, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } });

// ---- opposition years, confidence vote, contest, return to power
{
  const c = COUNTRIES.find((x) => x.id === 'ireland')!;
  useStore.getState().start(newGame({ country: c, mode: 'career', path: 'join', seed: 7, partyId: c.parties.find((p) => p.id !== c.governingPartyId)!.id, player: player(c.regions[0].id) } as never));
  update((s) => {
    s.rung = 'leader';
    s.phase = 'opposition';
    s.career.parliamentSeat = true;
    s.gov.nextElectionYear = s.year + 3;
    s.gov.seats[s.playerPartyId] = 60;
  });
  console.log('opposition years');
  for (let y = 0; y < 2; y++) {
    await advanceOppositionYear();
    const h = getGame().history.at(-1)!;
    check(!!h.causes, 'AI year records causes');
    for (const k of [...INDICATOR_KEYS, 'approval'] as const) {
      const sum = (h.causes?.[k] ?? []).reduce((t, x) => t + x.value, 0);
      const prev = getGame().history.at(-2);
      const before = k === 'approval' ? prev?.approval : prev?.indicators[k];
      const now = k === 'approval' ? h.approval : h.indicators[k];
      if (before !== undefined && Math.abs(sum - (now - before)) > 0.3) check(false, `${k}: causes ${sum.toFixed(2)} vs ${(now - before).toFixed(2)}`);
    }
    console.log(`  ${h.year}: approval ${h.approval}, causes for approval: ${(h.causes?.approval ?? []).map((x) => `${x.label.slice(0, 28)} ${x.value}`).join('; ')}`);
  }

  console.log('confidence vote (as head of a minority government)');
  update((s) => {
    s.gov.confidenceDue = true;
    s.gov.governing = [s.playerPartyId];
  });
  const cv = runConfidenceVote();
  const kept = core(getGame()).confidence;
  check(!!kept && kept.yes === cv.yes, 'confidence result persisted until acknowledged');
  check(cv.consequences.length >= 2, 'confidence result lists consequences');
  console.log(`  ${cv.detail} ${cv.consequences.join(' | ')}`);

  console.log('leadership contest (defence)');
  const r = runLeadershipContest('defence');
  check(core(getGame()).contest?.winnerId === r.winnerId, 'contest result persisted');
  check((r.consequences?.length ?? 0) > 0, 'contest lists consequences');
  console.log(`  winner ${r.winnerId}, player won ${r.playerWon}: ${r.consequences?.join(' | ')}`);
  update((s) => {
    delete core(s).contest;
    // make sure the player leads again for the election
    s.rung = 'leader';
    s.phase = 'opposition';
    s.gov.inPower = false;
    s.gov.challengeDue = false;
    s.career.parliamentSeat = true;
    s.gov.nextElectionYear = s.year;
  });

  console.log('return to power');
  startElectionNight();
  update((s) => {
    const r = s.pendingElection!;
    const total = s.country.seats;
    r.seats = Object.fromEntries(s.parties.map((p) => [p.id, 0]));
    r.seats[s.playerPartyId] = Math.floor(total * 0.55);
    r.seats[s.parties.find((p) => p.id !== s.playerPartyId)!.id] = total - r.seats[s.playerPartyId];
    r.playerWonSeat = true;
  });
  concludeGeneralElection({ partners: [] });
  const g2 = getGame();
  check(g2.phase === 'government' && g2.rung === 'head', 'player returns to government as head');
  check(g2.screen === 'briefing', 'lands on the briefing');
  update((s) => {
    s.draft.budget.spending.health += 0.3;
  });
  await signIntoLaw();
  const g3 = getGame();
  check(!!g3.gov.lastResults, 'a year plays after the return to power');
  beginNextYear();
  console.log(`  government again: year ${getGame().year}, approval ${g3.approval}`);
}

// ---- historical and custom starts
for (const label of ['historical', 'custom'] as const) {
  console.log(`${label} start`);
  if (label === 'historical') {
    const c = HISTORICAL[0];
    useStore.getState().start(newGame({ country: c, mode: 'historical', path: 'join', seed: 5, player: player(c.regions[0].id) } as never));
  } else {
    const c = (await generateCustomCountry({ ...defaultSettings(), name: 'Veldmark' })).country;
    useStore.getState().start(newGame({ country: c, mode: 'quick', path: 'join', seed: 5, player: player(c.regions[0].id) } as never));
  }
  update((s) => {
    s.draft.budget.spending.health += 0.3;
  });
  await signIntoLaw();
  const g = getGame();
  check(!!g.gov.lastResults, `${label}: a year resolves`);
  check(!!g.gov.lastResults?.causes, `${label}: causes recorded`);
  beginNextYear();
  console.log(`  ${g.country.name}: ${g.gov.lastResults?.year} approval ${g.gov.lastResults?.approvalBefore} -> ${g.gov.lastResults?.approvalAfter}`);
}

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

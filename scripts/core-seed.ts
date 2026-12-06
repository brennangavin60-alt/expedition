// Writes a ready-to-load save for browser checks of the core flows.
// Run: npx tsx --import ./scripts/parliament-css-hook.mjs scripts/core-seed.ts <stage> [countryId] [path]
// Stages: local (local election night pending), mp (sitting backbencher), found (new founded party), opposition (leader out of power),
//         gov (head of government, briefing), gov-results (a year signed, results screen), custom, hist
// Load: agent-browser --session <name> --state /tmp/core-state.json open http://localhost:5173 (new session)
import { writeFileSync } from 'node:fs';
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import '../src/features';
import { ACTIONS, blockedReason, endSeason, runAction, type ActionId } from '../src/game/career';
import { concludeGeneralElection, startElectionNight } from '../src/game/flow';
import { beginNextYear, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;
console.warn = () => {};

const stage = process.argv[2] ?? 'local';
const id = process.argv[3] ?? 'ireland';
const path = (process.argv[4] ?? 'join') as 'join' | 'found';
const seed = Number(process.argv[5] ?? 23);
const background = (process.argv[6] ?? 'teacher') as 'teacher' | 'business' | 'activist';
const c = [...COUNTRIES, ...HISTORICAL].find((x) => x.id === id)!;
const player = { name: 'Aoife Brennan', gender: 'unspecified' as const, age: 40, background, regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } };
const newParty = { name: 'Fresh Start', short: 'FS', color: '#d9545f', logo: { shape: 'bars', fg: '#ffffff', bg: '#d9545f', initials: 'FS' } as never, manifesto: 'Homes, fair taxes, working hospitals.' };
const join = (c.parties.find((p) => p.id !== c.governingPartyId) ?? c.parties[0]).id;

const mode = stage === 'gov' || stage === 'gov-results' || stage === 'gov-conf' || stage === 'gov-wait' ? 'quick' : stage === 'hist' ? 'historical' : 'career';
useStore.getState().start(newGame({ country: c, mode, path, seed, partyId: path === 'join' ? join : undefined, newParty: path === 'found' ? newParty : undefined, player } as never));

const spend = async () => {
  const plan: ActionId[] = path === 'found' ? ['recruit', 'localmedia', 'doorknock', 'fundraise'] : ['doorknock', 'endorse', 'fundraise', 'localmedia'];
  let i = 0;
  while (getGame().career.ap > 0 && i < 12) {
    const a = plan[i++ % plan.length];
    if (!blockedReason(getGame(), a) && ACTIONS[a].kind === 'instant') runAction(a);
  }
};

if (stage === 'local' || stage === 'mp' || stage === 'opposition') {
  for (let k = 0; k < 8 && !getGame().pendingElection && getGame().phase === 'career'; k++) {
    await spend();
    await endSeason();
    if (getGame().pendingElection?.kind === 'local' && stage !== 'local') {
      const { concludeLocalElection } = await import('../src/game/career');
      concludeLocalElection();
    }
    if (getGame().screen === 'campaign') startElectionNight();
    if (getGame().pendingElection?.kind === 'general' && stage !== 'local') concludeGeneralElection();
    if (stage === 'mp' && getGame().career.parliamentSeat) break;
  }
}
if (stage === 'by') {
  const { concludeLocalElection } = await import('../src/game/career');
  const { core } = await import('../src/game/coreState');
  for (let k = 0; k < 40 && core(getGame()).byElectionAt === undefined; k++) {
    await spend();
    await endSeason();
    if (getGame().pendingElection?.kind === 'local') concludeLocalElection();
    if (getGame().screen === 'campaign') startElectionNight();
    if (getGame().pendingElection?.kind === 'general') concludeGeneralElection();
  }
  update((s) => {
    s.screen = s.phase === 'opposition' ? 'opposition' : 'career';
  });
}
if (stage === 'opposition') {
  update((s) => {
    s.rung = 'leader';
    s.phase = 'opposition';
    s.career.parliamentSeat = true;
    s.screen = 'opposition';
  });
  const { advanceOppositionYear } = await import('../src/game/flow');
  await advanceOppositionYear();
  await advanceOppositionYear();
}
if (stage === 'gov-results') {
  update((s) => {
    s.tutorial.done = true;
    s.draft.budget.spending.health += 0.4;
    s.draft.budget.taxes.income_tax += 1;
  });
  await signIntoLaw();
}
if (stage === 'gov-conf') {
  update((s) => {
    s.gov.confidenceDue = true;
    s.gov.coalitionStability = 25;
    s.gov.partyUnity = 30;
    s.approval = 22;
  });
}
if (stage === 'gov-wait') {
  update((s) => {
    s.draft.budget.spending.health += 0.4;
  });
  await signIntoLaw();
  update((s) => {
    s.gov.lastResults!.frontPages = [];
    s.feed = [];
  });
}
update((s) => {
  s.tutorial.done = true;
});
const value = JSON.stringify({ state: { game: getGame(), theme: 'dark' }, version: 2 });
writeFileSync('/tmp/core-state.json', JSON.stringify({ cookies: [], origins: [{ origin: 'http://localhost:5173', localStorage: [{ name: 'mandate.save.v1', value }] }] }));
const g = getGame();
console.log(`${stage}: phase ${g.phase} rung ${g.rung} screen ${g.screen} t ${g.t} year ${g.year} pending ${g.pendingElection?.kind ?? '-'}`);
process.exit(0);

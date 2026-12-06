// Headless career pacing check: plays a sensible action mix from a new career until the player first sits in parliament.
// Reports seasons, actions and an estimated play time. Every AI call fails over to its fallback.
// Run: npx tsx scripts/core-career-sim.ts [seedCount]
import { COUNTRIES } from '../src/data/countries';
import '../src/features';
import { ACTIONS, acknowledgeByElection, blockedReason, concludeLocalElection, endSeason, pendingCareerEvent, resolveCareerEvent, runAction, type ActionId } from '../src/game/career';
import { core } from '../src/game/coreState';
import { concludeGeneralElection, startElectionNight } from '../src/game/flow';
import { getGame, useStore } from '../src/game/store';
import { newGame } from '../src/game/world';

globalThis.fetch = (async () => {
  throw new Error('offline');
}) as typeof fetch;

const PLAN: Record<'join' | 'found', ActionId[]> = {
  join: ['doorknock', 'endorse', 'fundraise', 'localmedia', 'rally', 'doorknock'],
  found: ['recruit', 'localmedia', 'doorknock', 'stunt', 'fundraise', 'launch', 'rally', 'endorse'],
};

async function play(path: 'join' | 'found', seed: number, bg: 'teacher' | 'business' | 'activist') {
  const c = COUNTRIES.find((x) => x.id === 'ireland') ?? COUNTRIES[0];
  const newParty = path === 'found' ? { name: 'Test Party', short: 'TP', color: '#aa7733', logo: {} as never, manifesto: 'x' } : undefined;
  useStore.getState().start(
    newGame({
      country: c,
      mode: 'career',
      path,
      seed,
      newParty,
      partyId: path === 'join' ? (c.parties.find((p) => p.id !== c.governingPartyId) ?? c.parties[0]).id : undefined,
      player: { name: 'Test Person', gender: 'unspecified', age: 40, background: bg, regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } },
    } as never),
  );
  let actions = 0;
  let seasons = 0;
  const log: string[] = [];
  for (let guard = 0; guard < 80; guard++) {
    let g = getGame();
    if (g.phase !== 'career' || g.career.parliamentSeat) break;
    let i = 0;
    while (getGame().career.ap > 0 && i < 30) {
      const plan = PLAN[path];
      const id = plan[(i + seasons) % plan.length];
      i++;
      if (blockedReason(getGame(), id) || ACTIONS[id].kind !== 'instant') continue;
      if (runAction(id)) actions++;
    }
    await endSeason();
    seasons++;
    g = getGame();
    if (pendingCareerEvent(g)) resolveCareerEvent(1);
    const by = core(g).byElection;
    if (by) {
      log.push(`s${seasons} by-election ${by.selected ? (by.won ? 'won' : 'lost') : 'not selected'}`);
      acknowledgeByElection();
    }
    if (g.pendingElection?.kind === 'local') {
      concludeLocalElection();
      log.push(`s${seasons} local ${getGame().career.councilSeat ? 'won' : 'lost'}`);
    }
    if (getGame().screen === 'campaign') startElectionNight();
    if (getGame().pendingElection && getGame().pendingElection!.kind !== 'local') {
      const before = getGame().rung;
      concludeGeneralElection();
      log.push(`s${seasons} general ${before} -> ${getGame().rung}`);
    }
  }
  const g = getGame();
  return { path, seed, bg, seasons, actions, seat: g.career.parliamentSeat, rung: g.rung, year: g.year, log };
}

const n = Number(process.argv[2] ?? 4);
for (const path of ['join', 'found'] as const) {
  const rows = [];
  for (let seed = 1; seed <= n; seed++) rows.push(await play(path, seed * 17, (['teacher', 'business', 'activist'] as const)[seed % 3]));
  for (const r of rows) console.log(`${r.path} seed ${r.seed} ${r.bg}: seasons ${r.seasons}, actions ${r.actions}, seat ${r.seat} (${r.rung}) year ${r.year} :: ${r.log.join(' | ')}`);
  console.log(`${path}: ${rows.filter((r) => r.seat).length}/${rows.length} reached parliament; avg seasons ${(rows.reduce((t, r) => t + r.seasons, 0) / rows.length).toFixed(1)}\n`);
}
process.exit(0);

// Engine sanity check: baseline drift with no decisions, and a simulated general election per country.
// Run: npx tsx scripts/sim-check.ts
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import { stepYear } from '../src/engine/economy';
import { runGeneralElection } from '../src/engine/elections';
import { newGame } from '../src/game/world';
import { pollContext, currentShares } from '../src/game/selectors';

for (const c of [...COUNTRIES, ...HISTORICAL]) {
  const g = newGame({
    country: c,
    mode: 'quick',
    path: 'join',
    player: { name: 'Test Person', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } },
  });
  let ind = g.indicators;
  const rows: string[] = [];
  for (let y = 0; y < 5; y++) {
    ind = stepYear({ country: c, prev: ind, prevBudget: c.budget, budget: c.budget, prevRecurringPct: 0, recurringPct: 0, effects: {}, shocks: {}, seed: 1, year: c.startYear + y });
    rows.push(`g${ind.gdp_growth.toFixed(1)} u${ind.unemployment.toFixed(1)} i${ind.inflation.toFixed(1)} d${ind.debt_to_gdp.toFixed(0)} def${ind.deficit.toFixed(1)}`);
  }
  const shares = currentShares(g);
  const res = runGeneralElection({ country: c, parties: g.parties, ctx: pollContext(g), national: shares, seed: 3, label: 'x', t: 0, playerPartyId: g.playerPartyId, playerRegionId: g.player.regionId, playerBoost: 3, playerStanding: true });
  const seatStr = g.parties.map((p) => `${p.short}:${p.share.toFixed(0)}%→${shares[p.id]?.toFixed(0)}%/${res.seats[p.id]}`).join(' ');
  console.log(`\n${c.id} appr=${g.approval} gov=${g.gov.governing.join('+')} chars=${g.characters.length}`);
  console.log('  ' + rows.join(' | '));
  console.log('  ' + seatStr);
}

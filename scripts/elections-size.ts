// Prints how big an STV election result is when saved. Run: npx tsx scripts/elections-size.ts
import { COUNTRIES } from '../src/data/countries';
import { runGeneralElection } from '../src/engine/elections';
import { normaliseShares, rawShares, type PollContext } from '../src/engine/politics';

const c = COUNTRIES.find((x) => x.id === 'ireland')!;
const ctx: PollContext = { parties: c.parties, publicLean: c.publicLean, governing: [c.governingPartyId], govApproval: 40, playerPartyId: c.parties[0].id, playerApproval: 40, playerIsLeader: false, calib: {}, momentum: {} };
const r = runGeneralElection({ country: c, parties: c.parties, ctx, national: normaliseShares(rawShares(ctx)), seed: 7, label: 'x', t: 8, playerPartyId: c.parties[0].id, playerRegionId: c.regions[0].id, playerBoost: 2, playerStanding: true });
const total = JSON.stringify(r).length;
const stv = JSON.stringify(r.stv).length;
console.log(`whole result ${(total / 1024).toFixed(0)} KB, stv part ${(stv / 1024).toFixed(0)} KB`);

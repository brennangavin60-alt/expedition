// Checks the PR-STV count: quota, seat totals, transfers, determinism. Run: npx tsx scripts/elections-stv.ts
import { COUNTRIES } from '../src/data/countries';
import { runGeneralElection } from '../src/engine/elections';
import { normaliseShares, rawShares, type PollContext } from '../src/engine/politics';
import { isStv } from '../src/engine/stv';

let failures = 0;
const check = (ok: boolean, msg: string) => {
  if (!ok) {
    failures++;
    console.log(`  FAIL ${msg}`);
  }
};

const c = COUNTRIES.find((x) => x.id === 'ireland')!;
check(isStv(c), 'ireland uses STV');
check(!isStv(COUNTRIES.find((x) => x.id === 'germany')!), 'germany does not');
const ctx: PollContext = { parties: c.parties, publicLean: c.publicLean, governing: [c.governingPartyId], govApproval: 40, playerPartyId: c.parties[0].id, playerApproval: 40, playerIsLeader: false, calib: {}, momentum: {} };
const national = normaliseShares(rawShares(ctx));
const inp = { country: c, parties: c.parties, ctx, national, seed: 7, label: 'test', t: 8, playerPartyId: c.parties[0].id, playerRegionId: c.regions[0].id, playerBoost: 2, playerStanding: true, playerName: 'Test Person' };
const r = runGeneralElection(inp);
const again = runGeneralElection(inp);
check(JSON.stringify(r) === JSON.stringify(again), 'deterministic');
const total = Object.values(r.seats).reduce((a, b) => a + b, 0);
check(total === c.seats, `seat total ${total} equals ${c.seats}`);
check(!!r.stv, 'stv counts present');
let maxStages = 0;
let sumStages = 0;
for (const con of r.constituencies) {
  const s = r.stv![con.id];
  check(!!s, `count for ${con.id}`);
  check(s.elected.length === con.seats, `${con.id}: ${s.elected.length} elected of ${con.seats}`);
  check(new Set(s.elected).size === s.elected.length, `${con.id}: duplicate winner`);
  for (const st of s.stages) {
    const sum = Object.values(st.votes).reduce((a, b) => a + b, 0);
    check(sum <= s.valid + s.candidates.length, `${con.id} count ${st.n}: votes ${sum} exceed valid ${s.valid}`);
  }
  maxStages = Math.max(maxStages, s.stages.length);
  sumStages += s.stages.length;
}
console.log(`seats: ${c.parties.map((p) => `${p.short} ${r.seats[p.id]}`).join(', ')}`);
console.log(`shares: ${c.parties.map((p) => `${p.short} ${r.shares[p.id]}`).join(', ')}`);
console.log(`constituencies ${r.constituencies.length}, avg counts ${(sumStages / r.constituencies.length).toFixed(1)}, max ${maxStages}`);
const ex = r.stv![r.constituencies[0].id];
console.log(ex.candidates.length, 'candidates', 'quota', ex.quota);
for (const st of ex.stages) console.log(`  count ${st.n} ${st.kind}: ${st.note}`);
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

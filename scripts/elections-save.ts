// Writes browser-loadable saves for manual election checks into .hoplite/artifacts/elections/.
// Load one with: agent-browser --session elections eval "$(cat .hoplite/artifacts/elections/save-ie-quick.js)"
import { mkdirSync, writeFileSync } from 'node:fs';
import { COUNTRIES } from '../src/data/countries';
import '../src/features/elections/system';
import { ensureDefaults } from '../src/game/systems';
import { newGame } from '../src/game/world';

const dir = '.hoplite/artifacts/elections';
mkdirSync(dir, { recursive: true });
const beliefs = { economy: 60, social: -40, immigration: 0, climate: 0, foreign: 0 };
const player = (c: (typeof COUNTRIES)[number]) => ({ name: 'Test Person', gender: 'unspecified' as const, age: 45, background: 'economist' as const, regionId: c.regions[0].id, beliefs });

function save(name: string, g: ReturnType<typeof newGame>) {
  ensureDefaults(g);
  const body = JSON.stringify({ state: { game: g, theme: 'dark' }, version: 2 });
  writeFileSync(`${dir}/save-${name}.js`, `localStorage.setItem('mandate.save.v1', ${JSON.stringify(body)}); 'ok'`);
  console.log(name, g.phase, g.screen, g.year, g.gov.nextElectionYear);
}

const ie = COUNTRIES.find((c) => c.id === 'ireland')!;
const uk = COUNTRIES.find((c) => c.id === 'uk')!;

const q = newGame({ country: ie, mode: 'quick', path: 'join', seed: 11, player: player(ie) });
q.gov.nextElectionYear = q.year;
q.decisions = [
  { id: 'd1', year: q.year - 2, summary: 'Cut top income tax rate 40% → 37%', source: 'budget', precedents: [], effects: [], group_approval: [], confidence: 'medium', review: '', winners: [], losers: [], fiscal_cost_bn: 0, score: 0 },
  { id: 'd2', year: q.year - 1, summary: 'Increase health spending by €2.1bn (6.1% → 6.5% of GDP)', source: 'budget', precedents: [], effects: [], group_approval: [], confidence: 'medium', review: '', winners: [], losers: [], fiscal_cost_bn: 0, score: 0 },
  { id: 'd3', year: q.year - 1, summary: 'Raise VAT 23% → 24%', source: 'budget', precedents: [], effects: [], group_approval: [], confidence: 'medium', review: '', winners: [], losers: [], fiscal_cost_bn: 0, score: 0 },
  { id: 'd4', year: q.year - 1, summary: 'Introduce rent controls on existing tenancies', source: 'text', precedents: [], effects: [], group_approval: [], confidence: 'medium', review: '', winners: [], losers: [], fiscal_cost_bn: 0, score: 0 },
  { id: 'd5', year: q.year - 1, summary: 'Increase housing spending by €1.5bn', source: 'budget', precedents: [], effects: [], group_approval: [], confidence: 'medium', review: '', winners: [], losers: [], fiscal_cost_bn: 0, score: 0 },
];
q.gov.pledges = [
  { id: 'p1', text: 'Cut the top income tax rate', status: 'in_progress', madeYear: q.year - 3, progress: 0.5 },
  { id: 'p2', text: 'No increase in VAT this term', status: 'broken', madeYear: q.year - 3, note: 'Moved from 23% to 24%' },
  { id: 'p3', text: 'Raise health spending', status: 'kept', madeYear: q.year - 3, progress: 1 },
];
q.screen = 'briefing';
save('ie-quick', q);

const f = newGame({
  country: ie,
  mode: 'career',
  path: 'found',
  seed: 5,
  newParty: { name: 'Civic Union', short: 'CU', color: '#d9545f', logo: { shape: 'bars', fg: '#fff', bg: '#d9545f', initials: 'CU' }, manifesto: 'Fix housing and health first, then the rest.' },
  player: { ...player(ie), background: 'teacher' },
});
f.career.candidates = 6;
f.career.funds = 40;
f.rung = 'leader';
f.gov.nextElectionYear = f.year;
f.screen = 'career';
save('ie-found', f);

const u = newGame({ country: uk, mode: 'quick', path: 'join', seed: 3, player: player(uk) });
u.gov.nextElectionYear = u.year;
u.screen = 'briefing';
save('uk-quick', u);

const o = newGame({ country: ie, mode: 'career', path: 'join', seed: 8, partyId: 'labour', player: player(ie) });
o.rung = 'backbencher';
o.career.parliamentSeat = true;
o.gov.nextElectionYear = o.year;
o.screen = 'career';
save('ie-member', o);

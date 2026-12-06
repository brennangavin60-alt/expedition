// Checks for the economy feature: causes still add up with every market effect labelled, the long outlook is
// deterministic, old saves get market defaults, and the budget and league views have what they need.
// Run: npx tsx scripts/economy-check.ts
import { COUNTRIES, HISTORICAL } from '../src/data/countries';
import { INDICATOR_KEYS } from '../shared/types';
import '../src/features/economy';
import { budgetView } from '../src/features/economy/budget';
import { leagueRows, overall, realPath } from '../src/features/economy/compare';
import { RATINGS, bondYield, nextPolicyRate, spreadFor } from '../src/features/economy/markets';
import { bankFor } from '../src/features/economy/params';
import { longOutlook } from '../src/features/economy/outlook';
import { beginNextYear, signIntoLaw } from '../src/game/gov';
import { getGame, update, useStore } from '../src/game/store';
import { ensureDefaults } from '../src/game/systems';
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

for (const id of ['ireland', 'uk', 'greece-2010', 'uk-1979', 'argentina-2001']) {
  const c = [...COUNTRIES, ...HISTORICAL].find((x) => x.id === id)!;
  console.log(id);
  useStore.getState().start(
    newGame({ country: c, mode: c.historical ? 'historical' : 'quick', path: 'join', seed: 9, player: { name: 'T', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } }),
  );
  const labels = new Set<string>();
  for (let y = 0; y < 8; y++) {
    update((s) => {
      s.draft.budget.spending.health += 0.4;
      s.draft.budget.spending.welfare += 0.3;
      s.draft.budget.taxes.income_tax -= 1;
    });
    await signIntoLaw();
    const g = getGame();
    const r = g.gov.lastResults!;
    for (const k of [...INDICATOR_KEYS, 'approval'] as const) {
      const sum = (r.causes?.[k] ?? []).reduce((t, c2) => t + c2.value, 0);
      const actual = k === 'approval' ? r.approvalAfter - r.approvalBefore : r.after[k] - r.before[k];
      check(Math.abs(sum - actual) < 0.3, `${id} ${r.year} ${k}: causes ${sum.toFixed(2)} vs actual ${actual.toFixed(2)}`);
    }
    for (const list of Object.values(r.causes ?? {})) for (const cause of list) labels.add(cause.label);
    const m = g.markets;
    check(m.notch! >= 0 && m.notch! < RATINGS.length && m.rating === RATINGS[m.notch!], `${id} rating consistent`);
    check(m.bondYield > 0 && m.bondYield < 80, `${id} yield sane: ${m.bondYield}`);
    check(m.policyRate >= 0 && m.policyRate <= 150, `${id} policy rate sane: ${m.policyRate}`);
    update((s) => {
      s.gov.confidenceDue = false;
      s.gov.challengeDue = false;
    });
    if (y < 7) beginNextYear();
  }
  const g = getGame();
  const v = budgetView(g, 'year');
  check(Math.abs(v.now.lines.filter((l) => l.side === 'revenue').reduce((t, l) => t + l.pct, 0) - v.now.revenue) < 0.01, `${id} revenue lines sum to revenue`);
  check(Math.abs(v.now.lines.filter((l) => l.side === 'spend').reduce((t, l) => t + l.pct, 0) - v.now.spending) < 0.01, `${id} spending lines sum to spending`);
  check(v.then.lines.length === v.now.lines.length, `${id} comparison has the same lines`);
  const draft = budgetView(g, 'draft');
  check(Math.abs(draft.now.gap - (draft.now.spending - draft.now.revenue)) < 0.01, `${id} gap = spending - revenue`);
  const a = longOutlook(g, 20);
  const b = longOutlook(g, 20);
  check(JSON.stringify(a) === JSON.stringify(b), `${id} outlook deterministic`);
  check(a.debt[19].mid >= 250 || a.debt[19].hi - a.debt[19].lo >= a.debt[1].hi - a.debt[1].lo, `${id} outlook bands widen`);
  const rows = leagueRows(g, c.historical ? 'then' : 'now');
  check(overall(rows).length === rows.length, `${id} league ranks everyone`);
  if (c.historical) check(realPath(g).some((p) => p.you), `${id} real path lines up with played years`);
  const own = [...labels].filter((l) => /rating|borrowing|central bank|Ageing|bailout|programme|EU |Bond market|historical|Lost market|Deep cuts|Debt restructuring|Default/i.test(l));
  console.log(`  labels from this feature: ${own.slice(0, 7).join(' | ')}`);
  console.log(`  rating ${g.markets.rating}, rate ${g.markets.policyRate}, yield ${g.markets.bondYield}, edp ${!!g.markets.edp}, breach ${g.markets.ruleBreachYears}`);
}

// views work before the player governs (opposition, career): no records, no draft
{
  const c = COUNTRIES[1];
  const career = newGame({ country: c, mode: 'career', path: 'join', seed: 3, player: { name: 'T', gender: 'unspecified', age: 45, background: 'economist', regionId: c.regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } });
  ensureDefaults(career);
  const v = budgetView(career, 'draft');
  check(v.mode === 'year' && Number.isFinite(v.now.gap), 'budget view works outside government');
  check(longOutlook(career, 10).debt.length === 20, 'outlook works outside government');
  check(leagueRows(career, 'now').length === COUNTRIES.length, 'league works outside government');
}

// an old save with no market fields gets defaults and keeps loading
const old = newGame({ country: COUNTRIES[0], mode: 'quick', path: 'join', seed: 1, player: { name: 'T', gender: 'unspecified', age: 45, background: 'economist', regionId: COUNTRIES[0].regions[0].id, beliefs: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 } } });
delete (old as { markets?: unknown }).markets;
old.sys = {};
ensureDefaults(old);
check(old.markets.rating === 'AA' && old.markets.eurozone && old.markets.fiscalRules && old.markets.bankName === 'the ECB', 'old save gets euro market defaults');
ensureDefaults(old);
check(old.markets.history.length === 1, 'init is idempotent');

// the Taylor rule leans against inflation and a euro member barely moves the ECB
const uk = COUNTRIES.find((c) => c.id === 'uk')!;
const hot = { ...uk.baseline, inflation: 8, unemployment: 3 };
check(nextPolicyRate(uk, bankFor(uk), hot, 4, 2027) > 4, 'rate rises when inflation is high');
const ie = COUNTRIES.find((c) => c.id === 'ireland')!;
check(Math.abs(nextPolicyRate(ie, bankFor(ie), { ...ie.baseline, inflation: 8, unemployment: 2 }, 2, 2027) - 2) <= 0.5, 'ECB barely reacts to one small member');
check(bondYield(uk.baseline, bankFor(uk), 4, 12, false, false) > bondYield(uk.baseline, bankFor(uk), 4, 2, false, false) + 2 && spreadFor(21) > spreadFor(0), 'junk ratings cost more to borrow');

console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);

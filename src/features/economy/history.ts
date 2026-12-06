import type { Country, IndicatorKey, Indicators } from '../../../shared/types';
import { stepYear } from '../../engine/economy';
import { clamp, round } from '../../engine/rng';
import { addEffect, registerSystem } from '../../game/systems';

/** How much of the gap between the model and the real path is outside any government's control. */
const SHARE: [IndicatorKey, number][] = [
  ['gdp_growth', 0.85],
  ['unemployment', 0.8],
  ['inflation', 0.8],
  ['house_prices', 0.85],
];

/**
 * Historical starts follow the real world's shocks (the 2008 crash, 1980s stagflation, the Argentine collapse) so the
 * scenario is as hard as it was. Each year's shock is the gap between the real figure and what the model gives under
 * the starting budget, so it does not depend on what the player does. The player's own budget and decisions then move
 * the economy away from that real path.
 */
export function historicalShocks(c: Country, seed: number): Partial<Indicators>[] {
  const h = c.historical;
  if (!h) return [];
  const n = Math.max(0, ...Object.values(h.series).map((a) => a?.length ?? 0));
  const out: Partial<Indicators>[] = [];
  let prev = c.baseline;
  const step = (year: number, effects: Partial<Indicators>) => stepYear({ country: c, prev, prevBudget: c.budget, budget: c.budget, prevRecurringPct: 0, recurringPct: 0, effects, shocks: {}, seed, year });
  const real = (k: IndicatorKey, i: number) => h.series[k]?.[i];
  for (let i = 0; i < n; i++) {
    const year = c.startYear + i;
    // the real government's own tightening or loosening already sits inside the real growth figure; take it out
    const d = real('deficit', i);
    const dPrev = i === 0 ? c.baseline.deficit : real('deficit', i - 1);
    const debtPrev = i === 0 ? c.baseline.debt_to_gdp : (real('debt_to_gdp', i - 1) ?? prev.debt_to_gdp);
    // one-off bank bailouts show up as huge swings in the deficit and are not fiscal stimulus
    const oneOff = d === undefined || dPrev === undefined || Math.abs(d - dPrev) > 6;
    const stance = oneOff ? 0 : (debtPrev > 100 ? 0.3 : 0.5) * clamp(d - dPrev, -4, 4);
    const shock: Partial<Indicators> = {};
    const g = real('gdp_growth', i);
    if (g !== undefined) shock.gdp_growth = clamp(round((g - step(year, { gdp_growth: stance }).gdp_growth) * 0.9, 2), -9, 9);
    const mid = step(year, { gdp_growth: stance + (shock.gdp_growth ?? 0) });
    for (const [k, share] of SHARE.slice(1)) {
      const r = real(k, i);
      if (r !== undefined) shock[k] = clamp(round((r - mid[k]) * share, 2), -8, 8);
    }
    out.push(shock);
    prev = step(year, { ...shock, gdp_growth: stance + (shock.gdp_growth ?? 0) });
  }
  return out;
}

registerSystem({
  id: 'historical-shocks',
  preStep(s, ctx) {
    if (ctx.kind !== 'player' || !s.country.historical) return;
    const shock = historicalShocks(s.country, s.seed)[ctx.year - s.country.startYear];
    if (!shock) return;
    for (const [k] of SHARE) {
      const v = shock[k];
      if (v && Math.abs(v) >= 0.05) addEffect(ctx, k, v, `The real shocks of ${ctx.year} (historical scenario)`, 'event');
    }
  },
});

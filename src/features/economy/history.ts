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
  for (let i = 0; i < n; i++) {
    const year = c.startYear + i;
    const shock: Partial<Indicators> = {};
    const g = h.series.gdp_growth?.[i];
    if (g !== undefined) shock.gdp_growth = clamp(round((g - step(year, {}).gdp_growth) * 0.85, 2), -6, 6);
    const mid = step(year, shock);
    for (const [k, share] of SHARE.slice(1)) {
      const real = h.series[k]?.[i];
      if (real !== undefined) shock[k] = clamp(round((real - mid[k]) * share, 2), -8, 8);
    }
    out.push(shock);
    prev = step(year, shock);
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

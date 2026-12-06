import type { Budget, Country } from '../../../shared/types';
import { clamp } from '../../engine/rng';
import { addEffect, registerSystem } from '../../game/systems';
import { demographyFor } from './params';

/** Old-age dependency ratio (65+ per 100 aged 15-64) in a calendar year. */
export function dependency(c: Country, year: number): number {
  const d = demographyFor(c);
  return d.dep0 + d.depRise * (year - c.startYear);
}

/** Public pension spending in a year, % of GDP, with benefits indexed to prices so their value drifts down against wages. */
export function pensionCost(c: Country, b: Budget, year: number): number {
  const d = demographyFor(c);
  const ratio = dependency(c, year) / d.dep0;
  const benefit = 1 - 0.006 * (year - c.startYear);
  const generosity = clamp(b.spending.welfare / Math.max(0.1, c.budget.spending.welfare), 0.8, 1.5);
  return d.pension0 * (1 + 0.65 * (ratio * benefit - 1) * (1 + 0.5 * (generosity - 1)));
}

/** Health and long-term care grow with the share of old people. */
export function healthAgeingCost(c: Country, b: Budget, year: number): number {
  const d = demographyFor(c);
  const base = c.budget.spending.health;
  return 0.35 * base * (dependency(c, year) / d.dep0 - 1) * clamp(b.spending.health / Math.max(0.1, base), 0.8, 1.4);
}

/** Extra yearly cost of an older population compared with the start of the game, % of GDP. */
export function ageingLevel(c: Country, b: Budget, year: number): number {
  const d = demographyFor(c);
  return pensionCost(c, b, year) - d.pension0 + healthAgeingCost(c, b, year);
}

registerSystem({
  id: 'ageing',
  preStep(s, ctx) {
    if (ctx.kind !== 'player') return;
    const level = ageingLevel(s.country, ctx.budget, ctx.year);
    if (level >= 0.03) addEffect(ctx, 'deficit', Math.round(level * 100) / 100, 'Ageing population: pension and health costs', 'system');
  },
});

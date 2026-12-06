import type { Country, IndicatorKey, Indicators } from '../../../shared/types';
import { COUNTRIES, HISTORICAL } from '../../data/countries';
import type { GameState } from '../../game/state';

export type LeagueKey = 'gdp_growth' | 'unemployment' | 'inflation' | 'debt_to_gdp' | 'deficit' | 'gini';
export const LEAGUE_KEYS: LeagueKey[] = ['gdp_growth', 'unemployment', 'inflation', 'debt_to_gdp', 'deficit', 'gini'];

interface Rule {
  label: string;
  unit: string;
  decimals: number;
  /** what "better" means for ranking */
  better: 'higher' | 'lower' | 'near2';
  note: string;
}

export const LEAGUE_RULES: Record<LeagueKey, Rule> = {
  gdp_growth: { label: 'GDP growth', unit: '%', decimals: 1, better: 'higher', note: 'higher is better' },
  unemployment: { label: 'Unemployment', unit: '%', decimals: 1, better: 'lower', note: 'lower is better' },
  inflation: { label: 'Inflation', unit: '%', decimals: 1, better: 'near2', note: 'closer to 2% is better' },
  debt_to_gdp: { label: 'Public debt', unit: '% of GDP', decimals: 0, better: 'lower', note: 'lower is better' },
  deficit: { label: 'Deficit', unit: '% of GDP', decimals: 1, better: 'lower', note: 'lower is better' },
  gini: { label: 'Inequality (Gini)', unit: 'points', decimals: 1, better: 'lower', note: 'lower is better' },
};

const score = (k: LeagueKey, v: number) => (LEAGUE_RULES[k].better === 'higher' ? -v : LEAGUE_RULES[k].better === 'near2' ? Math.abs(v - 2) : v);

export type LeagueSet = 'now' | 'then';

export interface LeagueRow {
  id: string;
  name: string;
  /** data year for real countries */
  year: number;
  value: Record<LeagueKey, number>;
  you?: boolean;
}

export const isHistorical = (c: Country) => !!c.historical;

/** Real countries to compare with: today's starting data, or the other historical starts when the game is a historical one. */
export function realSet(s: GameState, which: LeagueSet): Country[] {
  const pool = which === 'then' ? HISTORICAL : COUNTRIES;
  return pool.filter((c) => c.id !== s.country.id);
}

const pick = (ind: Indicators): Record<LeagueKey, number> => ({ gdp_growth: ind.gdp_growth, unemployment: ind.unemployment, inflation: ind.inflation, debt_to_gdp: ind.debt_to_gdp, deficit: ind.deficit, gini: ind.gini });

export function leagueRows(s: GameState, which: LeagueSet): LeagueRow[] {
  const real: LeagueRow[] = realSet(s, which).map((c) => ({ id: c.id, name: c.name, year: c.startYear, value: pick(c.baseline) }));
  const you: LeagueRow = { id: 'you', name: s.country.name, year: s.year, value: pick(s.indicators), you: true };
  return [...real, you];
}

export function sortedFor(rows: LeagueRow[], k: LeagueKey): LeagueRow[] {
  return [...rows].sort((a, b) => score(k, a.value[k]) - score(k, b.value[k]));
}

export const rankOf = (rows: LeagueRow[], k: LeagueKey) => sortedFor(rows, k).findIndex((r) => r.you) + 1;

/** Average rank across the six measures, lower is better. */
export function overall(rows: LeagueRow[]): { id: string; name: string; avg: number; you?: boolean }[] {
  const ranks = new Map<string, number>();
  for (const k of LEAGUE_KEYS) sortedFor(rows, k).forEach((r, i) => ranks.set(r.id, (ranks.get(r.id) ?? 0) + i + 1));
  return rows.map((r) => ({ id: r.id, name: r.name, avg: (ranks.get(r.id) ?? 0) / LEAGUE_KEYS.length, you: r.you })).sort((a, b) => a.avg - b.avg);
}

export const ordinal = (n: number) => {
  const v = n % 100;
  return `${n}${v >= 11 && v <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10 > 3 ? 0 : n % 10]}`;
};

export const fmtLeague = (k: LeagueKey, v: number) => `${v.toFixed(LEAGUE_RULES[k].decimals)}${LEAGUE_RULES[k].unit === '%' ? '%' : ''}`;

// ------------------------------------------------------------------ your version against the real one

export const REAL_KEYS: IndicatorKey[] = ['gdp_growth', 'unemployment', 'inflation', 'debt_to_gdp', 'deficit', 'house_prices'];

export interface Pair {
  year: number;
  real: Partial<Record<IndicatorKey, number>>;
  you?: Partial<Record<IndicatorKey, number>>;
}

/** Year-by-year real figures against the player's, for the historical starts. Real series index i is year start + i. */
export function realPath(s: GameState): Pair[] {
  const h = s.country.historical;
  if (!h) return [];
  const start = s.country.startYear;
  const n = Math.max(...Object.values(h.series).map((a) => a?.length ?? 0));
  const out: Pair[] = [];
  for (let i = 0; i < n; i++) {
    const real: Partial<Record<IndicatorKey, number>> = {};
    for (const k of REAL_KEYS) {
      const v = h.series[k]?.[i];
      if (v !== undefined) real[k] = v;
    }
    const rec = s.history.find((r) => r.year === start + i);
    out.push({ year: start + i, real, you: rec ? Object.fromEntries(REAL_KEYS.map((k) => [k, rec.indicators[k]])) : undefined });
  }
  return out;
}

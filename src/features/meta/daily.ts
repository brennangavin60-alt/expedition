import type { Background, Beliefs, Country } from '../../../shared/types';
import { COUNTRIES, HISTORICAL } from '../../data/countries';
import { makeNames } from '../../engine/names';
import { makeRng } from '../../engine/rng';
import { enrichWorld } from '../../game/enrich';
import type { GameState, StartMode } from '../../game/state';
import { useStore } from '../../game/store';
import { newGame } from '../../game/world';
import { useSettings } from '../../game/settings';

/** UTC date as YYYY-MM-DD. */
export const todayUtc = (d = new Date()) => d.toISOString().slice(0, 10);

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface DailyScenario {
  date: string;
  seed: number;
  mode: StartMode;
  country: Country;
  background: Background;
  blurb: string;
}

const BACKGROUNDS: Background[] = ['teacher', 'lawyer', 'doctor', 'economist', 'business', 'union', 'journalist', 'farmer'];
/** Quick-start countries kept in the daily pool: varied systems and problems, all with full data. */
const QUICK_POOL = ['ireland', 'germany', 'spain', 'portugal', 'canada', 'poland', 'sweden', 'italy'];

/** Same country, mode, seed and background for every player on a given UTC date. */
export function dailyScenario(date = todayUtc()): DailyScenario {
  const h = hash(`mandate-daily-${date}`);
  const pool: { mode: StartMode; country: Country }[] = [
    ...HISTORICAL.map((country) => ({ mode: 'historical' as const, country })),
    ...QUICK_POOL.map((id) => COUNTRIES.find((c) => c.id === id))
      .filter((c): c is Country => !!c)
      .map((country) => ({ mode: 'quick' as const, country })),
  ];
  const pick = pool[h % pool.length];
  const background = BACKGROUNDS[(h >>> 8) % BACKGROUNDS.length];
  const blurb = pick.mode === 'historical' ? `${pick.country.name} ${pick.country.startYear}: ${pick.country.summary}` : `${pick.country.name} now: ${pick.country.summary}`;
  return { date, seed: h % 1_000_000_000, mode: pick.mode, country: pick.country, background, blurb };
}

export function startDaily(name: string, date = todayUtc()): GameState {
  const d = dailyScenario(date);
  const party = d.country.parties.find((p) => p.id === d.country.governingPartyId) ?? d.country.parties[0];
  const beliefs: Beliefs = { economy: party.econ, social: party.social, immigration: 0, climate: 0, foreign: 0 };
  const fallbackName = makeNames(d.country.id, makeRng(d.seed, 'daily-name'), 1)[0];
  const g = newGame({
    country: d.country,
    mode: d.mode,
    player: { name: name.trim() || fallbackName, gender: 'unspecified', age: 52, background: d.background, regionId: d.country.regions[0].id, beliefs },
    path: 'join',
    seed: d.seed,
  });
  g.daily = date;
  g.difficulty = useSettings.getState().difficulty;
  useStore.getState().start(g);
  void enrichWorld();
  return g;
}

import type { Country } from '../../../shared/types';

/**
 * Per-country parameters the base data does not carry. Keyed by country id, with defaults for
 * custom countries. Figures are rounded and approximate (EU Ageing Report, OECD, national
 * central banks); they size the model, they are not forecasts.
 */

export interface Demography {
  /** population aged 65+ per 100 aged 15-64 at the start year */
  dep0: number;
  /** percentage points added per year to that ratio */
  depRise: number;
  /** public pension spending, % of GDP at the start year */
  pension0: number;
  /** a short label for the notes */
  note?: string;
}

const DEMOGRAPHY: Record<string, Demography> = {
  ireland: { dep0: 23, depRise: 0.6, pension0: 5 },
  uk: { dep0: 30, depRise: 0.5, pension0: 6.5 },
  usa: { dep0: 28, depRise: 0.4, pension0: 5.2 },
  germany: { dep0: 38, depRise: 0.65, pension0: 10.3 },
  france: { dep0: 37, depRise: 0.5, pension0: 13.8 },
  italy: { dep0: 40, depRise: 0.8, pension0: 15.5 },
  spain: { dep0: 31, depRise: 1.0, pension0: 12 },
  greece: { dep0: 36, depRise: 0.85, pension0: 14 },
  portugal: { dep0: 38, depRise: 0.9, pension0: 12 },
  netherlands: { dep0: 33, depRise: 0.55, pension0: 7 },
  sweden: { dep0: 34, depRise: 0.3, pension0: 7 },
  poland: { dep0: 28, depRise: 0.9, pension0: 9 },
  japan: { dep0: 50, depRise: 0.45, pension0: 9.5 },
  canada: { dep0: 28, depRise: 0.5, pension0: 5 },
  australia: { dep0: 26, depRise: 0.4, pension0: 4 },
  argentina: { dep0: 16, depRise: 0.3, pension0: 8 },
  'ireland-2008': { dep0: 16, depRise: 0.45, pension0: 4 },
  'uk-1979': { dep0: 23, depRise: 0.15, pension0: 5 },
  'greece-2010': { dep0: 28, depRise: 0.6, pension0: 12 },
  'usa-2008': { dep0: 19, depRise: 0.4, pension0: 4.2 },
  'argentina-2001': { dep0: 16, depRise: 0.2, pension0: 6 },
};

export function demographyFor(c: Country): Demography {
  const known = DEMOGRAPHY[c.id];
  if (known) return known;
  const old = c.tags.includes('ageing population');
  return { dep0: old ? 33 : 22, depRise: old ? 0.7 : 0.45, pension0: old ? 9 : 5.5 };
}

export interface ClimateParams {
  /** emissions change per year at baseline policy, % (negative = falling) */
  drift: number;
  /** how much of the climate target is in play: [year, % below the start-year level] */
  targets: [number, number][];
  /** false when the scenario predates climate policy */
  applies: boolean;
  /** how easy cuts are to buy with spending (1 = typical, <1 industrial or resource economies) */
  responsiveness: number;
  note: string;
}

const CLIMATE_DRIFT: Record<string, number> = {
  ireland: -1.5, uk: -2.5, usa: -1.2, germany: -2.2, france: -1.8, italy: -1.8, spain: -2.0, greece: -2.2, portugal: -2.0,
  netherlands: -2.0, sweden: -1.8, poland: -1.5, japan: -1.5, canada: -0.6, australia: -1.0, argentina: 0.4,
  'ireland-2008': -0.8, 'usa-2008': -1.0, 'greece-2010': -1.2, 'argentina-2001': 0.8,
};

export function climateFor(c: Country): ClimateParams {
  if (c.id === 'uk-1979') return { drift: 0, targets: [], applies: false, responsiveness: 1, note: 'There were no national climate targets in 1979, so no emissions pathway is shown.' };
  const drift = CLIMATE_DRIFT[c.id] ?? (c.economy === 'resource' || c.economy === 'industrial' ? -0.8 : -1.4);
  const historical = c.startYear < 2015;
  const targets: [number, number][] = historical
    ? [[2020, 20], [2050, 80]]
    : [[2030, 30], [2050, 95]];
  const responsiveness = c.economy === 'resource' ? 0.6 : c.economy === 'industrial' || c.economy === 'agricultural' ? 0.8 : 1;
  const note = historical
    ? 'Illustrative pathway modelled on 2020 and 2050 national pledges of the period, measured from the start-year level.'
    : 'Illustrative pathway modelled on 2030 and net-zero 2050 pledges, measured from the start-year level.';
  return { drift, targets, applies: true, responsiveness, note };
}

export interface BankInfo {
  name: string;
  eurozone: boolean;
  fiscalRules: boolean;
  /** neutral real policy rate in the Taylor rule */
  rStar: number;
  /** policy rate at the start of the game, % (approx.) */
  startRate: number;
  /** starting credit rating, from the major agencies' typical rating (approx.) */
  startRating: string;
  /** borrows in its own reserve currency, so debt worries markets less */
  reserve: boolean;
}

const EURO = new Set(['ireland', 'germany', 'france', 'italy', 'spain', 'greece', 'portugal', 'netherlands', 'ireland-2008', 'greece-2010']);
const EU_OTHER = new Set(['sweden', 'poland']);

const BANKS: Record<string, Partial<BankInfo>> = {
  uk: { name: 'the Bank of England', rStar: 1, startRate: 4, startRating: 'AA', reserve: true },
  usa: { name: 'the Federal Reserve', rStar: 1, startRate: 4, startRating: 'AA+', reserve: true },
  japan: { name: 'the Bank of Japan', rStar: -0.5, startRate: 0.75, startRating: 'A+', reserve: true },
  sweden: { name: 'the Riksbank', rStar: 0.5, startRate: 1.75, startRating: 'AAA', reserve: true },
  poland: { name: 'the National Bank of Poland', rStar: 1.5, startRate: 4.5, startRating: 'A-', reserve: false },
  canada: { name: 'the Bank of Canada', rStar: 0.5, startRate: 2.25, startRating: 'AAA', reserve: true },
  australia: { name: 'the Reserve Bank', rStar: 1, startRate: 3.6, startRating: 'AAA', reserve: true },
  argentina: { name: 'the central bank', rStar: 0, startRate: 30, startRating: 'CCC+', reserve: false },
  ireland: { startRate: 2, startRating: 'AA' },
  germany: { startRate: 2, startRating: 'AAA' },
  france: { startRate: 2, startRating: 'A+' },
  italy: { startRate: 2, startRating: 'BBB+' },
  spain: { startRate: 2, startRating: 'A+' },
  greece: { startRate: 2, startRating: 'BBB' },
  portugal: { startRate: 2, startRating: 'A' },
  netherlands: { startRate: 2, startRating: 'AAA' },
  'ireland-2008': { startRate: 4, startRating: 'AAA' },
  'greece-2010': { startRate: 1, startRating: 'BBB+' },
  'uk-1979': { name: 'the Bank of England', rStar: 1, startRate: 14, startRating: 'AA', reserve: true },
  'usa-2008': { name: 'the Federal Reserve', rStar: 1, startRate: 0.25, startRating: 'AAA', reserve: true },
  'argentina-2001': { name: 'the central bank', rStar: 0, startRate: 20, startRating: 'B', reserve: false },
};

export function bankFor(c: Country): BankInfo {
  const euro = EURO.has(c.id) || (!BANKS[c.id] && c.currencyCode === 'EUR');
  const b = BANKS[c.id] ?? {};
  const startRate = b.startRate ?? Math.max(0.5, Math.round((c.baseline.inflation + 1) * 4) / 4);
  return {
    name: euro ? 'the ECB' : b.name ?? 'the central bank',
    eurozone: euro,
    fiscalRules: euro || EU_OTHER.has(c.id),
    rStar: euro ? 0 : b.rStar ?? 1,
    startRate,
    startRating: b.startRating ?? '',
    reserve: b.reserve ?? false,
  };
}

/** Real euro-area policy rate at each year end (main refinancing rate), approx. Used for the euro historical starts. */
export const ECB_PATH: Record<number, number> = { 2008: 2.5, 2009: 1, 2010: 1, 2011: 1, 2012: 0.75, 2013: 0.25, 2014: 0.05, 2015: 0.05, 2016: 0, 2017: 0 };

/** Countries opened an EU excessive deficit procedure before the start of play. */
export const EDP_AT_START = new Set(['france', 'greece-2010']);

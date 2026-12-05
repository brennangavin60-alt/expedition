import type { CareerEntry, DecisionReview, IndicatorKey } from '../../shared/types';
import { INDICATOR_KEYS, INDICATOR_META, RUNG_LABELS } from '../../shared/types';
import { api, withFallback } from './api';
import { playerParty } from './selectors';
import type { GameState } from './state';
import { getGame, go, update } from './store';

export interface LegacyReport {
  grade: string;
  title: string;
  verdict: string;
  best: { summary: string; why: string }[];
  worst: { summary: string; why: string }[];
  comparisons: { leader: string; country: string; years: string; comparison: string }[];
  versus_history: string;
  epitaph: string;
  /** true when written from the numbers because the historian was unreachable */
  offline?: boolean;
  /** cache key; a report is rewritten when the game has moved on since */
  stamp?: string;
}

const stampOf = (g: GameState) => `${g.year}:${g.decisions.length}:${g.elections.length}:${g.timeline.length}:${g.ended?.year ?? ''}`;

export function getLegacy(g: GameState): LegacyReport | undefined {
  const r = g.legacy as LegacyReport | undefined;
  return r && typeof r === 'object' && 'grade' in r ? r : undefined;
}

export function legacyIsFresh(g: GameState): boolean {
  return getLegacy(g)?.stamp === stampOf(g);
}

export function endGame(reason: string) {
  update((s) => {
    s.phase = 'ended';
    s.ended = { reason, year: s.year };
    s.screen = 'legacy';
  });
  go('legacy');
}

// ------------------------------------------------------------------ the numbers

export interface IndicatorRow {
  key: IndicatorKey;
  start: number;
  end: number;
  delta: number;
}

export function indicatorRows(g: GameState): IndicatorRow[] {
  const first = g.history[0]?.indicators ?? g.country.baseline;
  const last = g.indicators;
  return INDICATOR_KEYS.map((key) => ({ key, start: first[key], end: last[key], delta: last[key] - first[key] }));
}

export function officesHeld(g: GameState): CareerEntry[] {
  return g.timeline.filter((e) => e.kind === 'office');
}

export function yearRange(g: GameState): [number, number] {
  return [g.country.startYear, g.ended?.year ?? g.year];
}

const RUNG_ORDER = ['member', 'councillor', 'candidate', 'backbencher', 'frontbench', 'minister', 'leader', 'head'] as const;

function highestRung(g: GameState): number {
  const fromTitles = g.timeline
    .filter((e) => e.kind === 'office')
    .map((e) => Object.entries(RUNG_LABELS).findIndex(([, label]) => e.title.toLowerCase().includes(label.toLowerCase())));
  return Math.max(RUNG_ORDER.indexOf(g.rung), ...fromTitles, 0);
}

export interface LegacyScore {
  total: number;
  decisions: number;
  approval: number;
  economy: number;
  career: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** 0..100 composite used for the offline grade and the ring on the legacy screen. */
export function legacyScore(g: GameState): LegacyScore {
  const scores = g.decisions.map((d) => d.score);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 0;
  const decisions = clamp(50 + 40 * avg, 5, 98);

  const apps = g.history.filter((h) => h.inPower).map((h) => h.approval);
  const meanApproval = apps.length ? apps.reduce((a, b) => a + b, 0) / apps.length : g.approval;
  const approval = clamp(15 + meanApproval * 1.25, 5, 98);

  const rows = indicatorRows(g);
  const scale: Partial<Record<IndicatorKey, number>> = { gdp_growth: 3, unemployment: 3, debt_to_gdp: 40, deficit: 4, emigration: 5, gini: 3 };
  const parts = rows
    .filter((r) => INDICATOR_META[r.key].good !== 0)
    .map((r) => clamp((r.delta * INDICATOR_META[r.key].good) / (scale[r.key] ?? 3), -1, 1));
  const economy = clamp(50 + 28 * (parts.reduce((a, b) => a + b, 0) / Math.max(1, parts.length)), 5, 98);

  const won = g.elections.filter((e) => e.kind === 'general' && e.playerWonSeat).length;
  const career = clamp(12 + highestRung(g) * 9 + won * 5, 5, 98);

  const hasGov = g.history.some((h) => h.inPower);
  const total = hasGov ? decisions * 0.3 + approval * 0.25 + economy * 0.25 + career * 0.2 : decisions * 0.15 + approval * 0.2 + economy * 0.1 + career * 0.55;
  return { total, decisions, approval, economy, career };
}

export function gradeFor(score: number): string {
  const table: [number, string][] = [[90, 'A+'], [83, 'A'], [77, 'A-'], [71, 'B+'], [64, 'B'], [58, 'B-'], [52, 'C+'], [46, 'C'], [40, 'C-'], [32, 'D']];
  return table.find(([min]) => score >= min)?.[1] ?? 'F';
}

// ------------------------------------------------------------------ AI payload

function summarise(g: GameState) {
  const [from, to] = yearRange(g);
  const party = playerParty(g);
  const ranked = [...g.decisions].sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 12);
  const apps = g.history.map((h) => ({ year: h.year, approval: Math.round(h.approval), in_power: h.inPower }));
  const hist = g.country.historical;
  return {
    country: g.country.name,
    custom_country: !!g.country.custom,
    start_year: from,
    end_year: to,
    end_reason: g.ended?.reason ?? 'The player chose to retire',
    player: { name: g.player.name, background: g.player.background, party: party.name, final_role: g.office, highest_rung: RUNG_ORDER[highestRung(g)] },
    offices: officesHeld(g).map((e) => `${e.label}: ${e.title}`),
    timeline: g.timeline.map((e) => `${e.label}: ${e.title}${e.won === undefined ? '' : e.won ? ' (won)' : ' (lost)'} - ${e.detail}`).slice(-40),
    elections: g.elections.map((e) => ({ label: e.label, kind: e.kind, outcome: e.outcome, player_party_seats: e.seats[g.playerPartyId] ?? 0, total_seats: e.totalSeats, player_won_seat: e.playerWonSeat })),
    decisions: ranked.map((d) => ({ year: d.year, summary: d.summary, score: Number(d.score.toFixed(2)), review: d.review.slice(0, 220) })),
    decisions_total: g.decisions.length,
    indicators: indicatorRows(g).map((r) => ({ indicator: r.key, start: Number(r.start.toFixed(1)), end: Number(r.end.toFixed(1)) })),
    approval_history: apps.slice(-14),
    scandals: g.scandals.map((s) => `${s.year}: ${s.title}`),
    historical_scenario: hist ? { real_leader: hist.realLeader, headline: hist.headline, summary: hist.summary, fate: hist.fate, real_timeline: hist.timeline.slice(0, 8) } : null,
  };
}

// ------------------------------------------------------------------ offline report

function firstSentence(text: string): string {
  const m = text.match(/^.*?[.!?](\s|$)/);
  return (m ? m[0] : text).trim();
}

function decisionPoint(d: DecisionReview) {
  return { summary: d.summary, why: firstSentence(d.review) || 'The review did not record a reason.' };
}

export function fallbackLegacy(g: GameState): LegacyReport {
  const sc = legacyScore(g);
  const grade = gradeFor(sc.total);
  const rows = indicatorRows(g);
  const reached = highestRung(g);
  const governed = g.history.some((h) => h.inPower);
  const sorted = [...g.decisions].sort((a, b) => b.score - a.score);
  const best = sorted.filter((d) => d.score > 0.05).slice(0, 3).map(decisionPoint);
  const worst = [...sorted].reverse().filter((d) => d.score < -0.05).slice(0, 3).map(decisionPoint);
  const gdp = rows.find((r) => r.key === 'gdp_growth')!;
  const jobs = rows.find((r) => r.key === 'unemployment')!;
  const debt = rows.find((r) => r.key === 'debt_to_gdp')!;
  const [from, to] = yearRange(g);
  const won = g.elections.filter((e) => e.kind === 'general' && e.playerWonSeat).length;
  const contested = g.elections.filter((e) => e.kind === 'general').length;

  let title = 'The Brief Candidate';
  if (reached >= 7) title = sc.total >= 64 ? 'The Steady Hand' : sc.total >= 46 ? 'The Caretaker Premier' : 'The Unlucky Premier';
  else if (reached >= 6) title = 'The Leader in Waiting';
  else if (reached >= 3) title = 'The Parliamentarian';
  else if (reached >= 1) title = 'The Local Organiser';

  const verdict = governed
    ? `${g.player.name} led ${g.country.name} between ${from} and ${to}. Over that time growth moved from ${gdp.start.toFixed(1)}% to ${gdp.end.toFixed(1)}%, unemployment from ${jobs.start.toFixed(1)}% to ${jobs.end.toFixed(1)}%, and debt from ${debt.start.toFixed(0)}% to ${debt.end.toFixed(0)}% of GDP. ${g.decisions.length ? `Across ${g.decisions.length} decisions the average reviewed fit was ${(g.decisions.reduce((a, d) => a + d.score, 0) / g.decisions.length).toFixed(2)} on a scale of minus one to one. ` : ''}${contested ? `They won ${won} of ${contested} general elections contested. ` : ''}History will weigh the outcome more by what the numbers did than by what was promised.`
    : `${g.player.name} reached the rank of ${RUNG_LABELS[RUNG_ORDER[highestRung(g)]].toLowerCase()} in ${g.country.name}. ${contested ? `They contested ${contested} general ${contested === 1 ? 'election' : 'elections'} and won a seat in ${won}. ` : ''}The career was short on government record, so the verdict rests on the climb itself rather than on what was done with power.`;

  const comparisons: LegacyReport['comparisons'] = [];
  if (sc.total >= 64) {
    comparisons.push({ leader: 'Angela Merkel', country: 'Germany', years: '2005-2021', comparison: 'A long run built on caution and incremental decisions that kept the economy steady.' });
    comparisons.push({ leader: 'Seán Lemass', country: 'Ireland', years: '1959-1966', comparison: 'A pragmatic opener of the economy whose choices paid off over many years.' });
  } else if (sc.total >= 46) {
    comparisons.push({ leader: 'James Callaghan', country: 'United Kingdom', years: '1976-1979', comparison: 'Governed through difficult conditions with mixed results and an uncertain verdict.' });
    comparisons.push({ leader: 'Göran Persson', country: 'Sweden', years: '1996-2006', comparison: 'Balanced the books and lived with the political cost of doing so.' });
  } else {
    comparisons.push({ leader: 'Fernando de la Rúa', country: 'Argentina', years: '1999-2001', comparison: 'Presided over a deteriorating economy without finding a response that restored confidence.' });
    comparisons.push({ leader: 'Brian Cowen', country: 'Ireland', years: '2008-2011', comparison: 'Held office through a crisis and paid for it at the ballot box.' });
  }

  const hist = g.country.historical;
  const versus = hist
    ? `In reality ${hist.realLeader} saw ${hist.headline.toLowerCase().replace(/\.$/, '')}. ${gdp.end >= (hist.series.gdp_growth?.[hist.series.gdp_growth.length - 1] ?? gdp.end) ? 'Your growth figure finished ahead of the real one.' : 'Your growth figure finished behind the real one.'}`
    : '';

  return {
    grade,
    title,
    verdict,
    best,
    worst,
    comparisons,
    versus_history: versus,
    epitaph: governed ? 'They had the chance to shape the country and left a record that can now be argued over.' : 'They climbed as far as the votes would carry them.',
    offline: true,
  };
}

function normalise(raw: Partial<LegacyReport>, g: GameState): LegacyReport {
  const fb = fallbackLegacy(g);
  return {
    grade: raw.grade || fb.grade,
    title: raw.title || fb.title,
    verdict: raw.verdict || fb.verdict,
    best: Array.isArray(raw.best) ? raw.best : fb.best,
    worst: Array.isArray(raw.worst) ? raw.worst : fb.worst,
    comparisons: Array.isArray(raw.comparisons) && raw.comparisons.length ? raw.comparisons : fb.comparisons,
    versus_history: raw.versus_history || fb.versus_history,
    epitaph: raw.epitaph || fb.epitaph,
  };
}

let inflight: Promise<void> | null = null;

/** Writes the legacy report into the save. Safe to call repeatedly: concurrent calls share one request. */
export function generateLegacy(): Promise<void> {
  if (inflight) return inflight;
  inflight = (async () => {
    const g = getGame();
    if (!g) return;
    const stamp = stampOf(g);
    const { data, offline } = await withFallback(
      async () => normalise(await api<Partial<LegacyReport>>('/legacy', summarise(g)), g),
      () => fallbackLegacy(g),
    );
    update((s) => {
      s.legacy = { ...data, offline, stamp } satisfies LegacyReport;
    });
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

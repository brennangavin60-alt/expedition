import type { Budget, CauseKind, DecisionReview, Difficulty, ElectionResult, GameEvent, GroupKey, IndicatorKey, Indicators, MarketState } from '../../shared/types';
import { clamp, round } from '../engine/rng';
import type { Labelled } from './causes';
import type { GameState, YearResults } from './state';

/** Shared state for one simulated year, passed to every system's hooks. */
export interface YearCtx {
  /** 'player' when the player governs, 'ai' for years run by an AI government */
  kind: 'player' | 'ai';
  year: number;
  before: Indicators;
  prevBudget: Budget;
  budget: Budget;
  reviews: DecisionReview[];
  defeated: boolean;
  /** add to these in preStep; they feed the macro model */
  effects: Partial<Indicators>;
  shocks: Partial<Indicators>;
  /** extra approval swings per group, applied with the decision deltas */
  groupDeltas: Partial<Record<GroupKey, number>>;
  /** extra scandal pressure on approval */
  scandalHit: number;
  /** lines shown on the results screen */
  notes: string[];
  /** filled before postStep */
  after?: Indicators;
  /** labelled pieces behind effects/shocks/groupDeltas/scandalHit, for the "Why?" breakdown; use the helpers below */
  sources: Labelled[];
  approvalSources: { label: string; deltas: Partial<Record<GroupKey, number>> }[];
  scandalSources: { label: string; value: number }[];
  /** approval adjustments made in postStep, labelled */
  postApproval: { label: string; value: number }[];
}

/** Add an indicator effect that lands this year, labelled for the "Why?" breakdown. */
export function addEffect(ctx: YearCtx, indicator: IndicatorKey, value: number, label: string, kind: CauseKind = 'system') {
  ctx.effects[indicator] = (ctx.effects[indicator] ?? 0) + value;
  ctx.sources.push({ label, indicator, value, kind });
}
/** Add per-group approval swings, labelled. */
export function addGroupDeltas(ctx: YearCtx, label: string, deltas: Partial<Record<GroupKey, number>>) {
  for (const [k, v] of Object.entries(deltas)) ctx.groupDeltas[k as GroupKey] = (ctx.groupDeltas[k as GroupKey] ?? 0) + (v as number);
  ctx.approvalSources.push({ label, deltas });
}
/** A hit to every group's approval (positive value = worse), labelled. */
export function addScandal(ctx: YearCtx, value: number, label: string) {
  ctx.scandalHit += value;
  ctx.scandalSources.push({ label, value });
}
/** In postStep: move overall approval directly, labelled. */
export function adjustApproval(s: GameState, ctx: YearCtx, value: number, label: string) {
  s.approval = round(clamp(s.approval + value, 3, 92), 1);
  ctx.postApproval.push({ label, value });
}

export interface GameSystem {
  id: string;
  /** fill this system's state on new games and old saves; must be idempotent */
  init?(s: GameState): void;
  /** inside the year update, before the macro model runs */
  preStep?(s: GameState, ctx: YearCtx): void;
  /** after indicators and approval are updated, before polls are taken */
  postStep?(s: GameState, ctx: YearCtx): void;
  /** async work after a year is signed (AI flavour, citizen updates…); runs in parallel with front pages and the social feed */
  afterSign?(results: YearResults): Promise<void>;
  /** before preflight is sent; may add context for the advisers */
  preflightContext?(s: GameState): Record<string, unknown>;
  /** at the start of each new government year */
  onNewYear?(s: GameState): void;
  /** after a general election result is applied */
  onElection?(s: GameState, r: ElectionResult): void;
  /** extra facts added to the AI context */
  context?(s: GameState): Record<string, unknown>;
}

export interface EventKindDef {
  kind: string;
  label: string;
  weight: (g: GameState) => number;
  shock: Partial<Indicators>;
  severity: GameEvent['severity'];
  fallback: { title: string; description: string; choices: [string, string][] };
}

const systems: GameSystem[] = [];
/** Event kinds contributed by systems (e.g. bond-market panics), merged into the yearly event pool. */
export const extraEventKinds: EventKindDef[] = [];

export function registerSystem(sys: GameSystem) {
  const i = systems.findIndex((x) => x.id === sys.id);
  if (i >= 0) systems[i] = sys;
  else systems.push(sys);
}
export const allSystems = () => systems;

export function runPre(s: GameState, ctx: YearCtx) {
  for (const x of systems) safe(x.id, () => x.preStep?.(s, ctx));
}
export function runPost(s: GameState, ctx: YearCtx) {
  for (const x of systems) safe(x.id, () => x.postStep?.(s, ctx));
}
export function runNewYear(s: GameState) {
  for (const x of systems) safe(x.id, () => x.onNewYear?.(s));
}
export function runElection(s: GameState, r: ElectionResult) {
  for (const x of systems) safe(x.id, () => x.onElection?.(s, r));
}
export function runAfterSign(r: YearResults): Promise<unknown>[] {
  return systems.filter((x) => x.afterSign).map((x) => Promise.resolve().then(() => x.afterSign!(r)).catch((e) => console.warn(`[system ${x.id}]`, e)));
}
export function systemContext(s: GameState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const x of systems) safe(x.id, () => Object.assign(out, x.context?.(s)));
  return out;
}

/** A broken system must never break a turn. */
function safe(id: string, fn: () => void) {
  try {
    fn();
  } catch (e) {
    console.warn(`[system ${id}]`, e);
  }
}

export function newYearCtx(kind: YearCtx['kind'], s: GameState, partial: Partial<YearCtx> = {}): YearCtx {
  return { kind, year: s.year, before: { ...s.indicators }, prevBudget: s.lastBudget, budget: s.budget, reviews: [], defeated: false, effects: {}, shocks: {}, groupDeltas: {}, scandalHit: 0, notes: [], sources: [], approvalSources: [], scandalSources: [], postApproval: [], ...partial };
}

// ------------------------------------------------------------------ difficulty

export interface DifficultyParams {
  label: string;
  blurb: string;
  /** multiplier on the chance of a second event each year */
  events: number;
  /** multiplier on how hard the economy moves approval */
  patience: number;
  /** passed to the AI reviewer */
  judging: 'lenient' | 'fair' | 'strict';
  /** multiplier on market reactions to debt and deficits */
  market: number;
  /** multiplier on political capital earned */
  capitalGain: number;
}

export const DIFFICULTY: Record<Difficulty, DifficultyParams> = {
  easy: { label: 'Easy', blurb: 'Fewer crises, patient voters, forgiving markets.', events: 0.6, patience: 0.7, judging: 'lenient', market: 0.6, capitalGain: 1.3 },
  realistic: { label: 'Realistic', blurb: 'Calibrated to how governments actually fare.', events: 1, patience: 1, judging: 'fair', market: 1, capitalGain: 1 },
  hardcore: { label: 'Hardcore', blurb: 'More shocks, impatient voters, unforgiving markets and reviewers.', events: 1.5, patience: 1.35, judging: 'strict', market: 1.6, capitalGain: 0.8 },
};
export const diff = (g: Pick<GameState, 'difficulty'>) => DIFFICULTY[g.difficulty ?? 'realistic'];

// ------------------------------------------------------------------ political capital and counters

export function addCapital(s: GameState, delta: number, reason: string) {
  const d = delta > 0 ? delta * diff(s).capitalGain : delta;
  const next = clamp(round(s.capital + d, 1), 0, 100);
  const real = round(next - s.capital, 1);
  if (!real) return;
  s.capital = next;
  s.capitalLog.unshift({ t: s.t, label: s.phase === 'career' ? `${s.t % 2 === 0 ? 'Spring' : 'Autumn'} ${s.year}` : String(s.year), delta: real, reason });
  s.capitalLog = s.capitalLog.slice(0, 40);
}
export const canSpend = (s: GameState, n: number) => s.capital >= n;
export function spendCapital(s: GameState, n: number, reason: string): boolean {
  if (!canSpend(s, n)) return false;
  addCapital(s, -n, reason);
  return true;
}

export function bump(s: GameState, key: string, by = 1) {
  s.counters[key] = (s.counters[key] ?? 0) + by;
}

// ------------------------------------------------------------------ defaults for new games and old saves

const defaultMarkets = (): MarketState => ({ policyRate: 3, bankName: 'the central bank', eurozone: false, rating: 'A', outlook: 'stable', bondYield: 4, fiscalRules: false, ruleBreachYears: 0, history: [] });

export function ensureDefaults(s: GameState): GameState {
  s.difficulty ??= 'realistic';
  s.capital ??= s.gov?.inPower ? 50 : 30;
  s.capitalLog ??= [];
  s.cabinet ??= [];
  s.markets ??= defaultMarkets();
  s.partners ??= [];
  s.pressure ??= [];
  s.protests ??= [];
  s.donations ??= [];
  s.referendums ??= [];
  s.whatIfUsed ??= 0;
  s.achievements ??= [];
  s.counters ??= {};
  s.tutorial ??= { done: false, step: 0 };
  s.sys ??= {};
  for (const x of systems) safe(x.id, () => x.init?.(s));
  return s;
}

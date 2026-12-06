import type { GameState } from '../../game/state';

export type RebelAction = 'deal' | 'concession' | 'capital' | 'whip';
export type DealKind = 'post' | 'say' | 'project';

export interface RebelResult {
  action: RebelAction;
  outcome: 'won' | 'softened' | 'refused' | 'removed';
  /** what the rebel said back; the engine writes a line, the AI may replace it */
  text: string;
}

/** A promise made to win a vote. Open deals must be honoured before they fall due or the MP turns on you. */
export interface Deal {
  id: string;
  charId: string;
  kind: DealKind;
  text: string;
  madeYear: number;
  dueYear: number;
  status: 'open' | 'kept' | 'broken';
}

export interface VoteRecord {
  year: number;
  yes: number;
  no: number;
  abstain: number;
  passed: boolean;
  forced: boolean;
  rebels: number;
}

export interface WhatIfEntry {
  indicator: string;
  direction: 'up' | 'down' | 'flat';
  size: 'small' | 'moderate' | 'large';
  note: string;
  /** engine projection: current value and value in three years */
  now?: number;
  in3?: number;
}
export interface WhatIfGroup {
  group: string;
  direction: 'up' | 'down' | 'flat';
  size: 'small' | 'moderate' | 'large';
  note: string;
}
export interface WhatIfResult {
  source: 'ai' | 'engine';
  summary: string;
  confidence: 'low' | 'medium' | 'high';
  indicators: WhatIfEntry[];
  groups: WhatIfGroup[];
  risks: string[];
}

/** Everything about the current year's vote that the player has done. Reset each new year. */
export interface VoteRound {
  year: number;
  handled: Record<string, RebelResult[]>;
  /** rebels won over outright */
  won: string[];
  /** risk reduction from concessions and capital, per rebel */
  adj: Record<string, number>;
  forced: boolean;
  overruled: string[];
  /** blocs whose votes were secured by calling in favours: 'independents' or a party id */
  favours: string[];
  /** concessions that cost approval with a group this year */
  concessions: { charId: string; label: string; group: string }[];
}

export interface ParliamentState {
  v: 1;
  round: VoteRound;
  /** characters who lost the whip; their seats leave the government count until an election or restoration */
  removed: string[];
  deals: Deal[];
  /** faction id to anger 0..30, built up by whip threats, forced votes and broken deals */
  anger: Record<string, number>;
  /** character id to lingering resentment 0..60 */
  grievance: Record<string, number>;
  history: VoteRecord[];
  /** conversation ids already counted towards political capital */
  seenConvs: string[];
  whatIf: { year: number; key: string; result: WhatIfResult } | null;
  /** titles characters held before joining the cabinet, restored when they leave it */
  oldTitles: Record<string, string>;
  /** cabinet and backbench have been set up for this term */
  govReady: boolean;
}

export const emptyRound = (year: number): VoteRound => ({ year, handled: {}, won: [], adj: {}, forced: false, overruled: [], favours: [], concessions: [] });

export const parliament = (s: GameState): ParliamentState => {
  const p = (s.sys.parliament ??= {
    v: 1,
    round: emptyRound(s.year),
    removed: [],
    deals: [],
    anger: {},
    grievance: {},
    history: [],
    seenConvs: s.conversations.map((c) => c.id),
    whatIf: null,
    oldTitles: {},
    govReady: false,
  }) as ParliamentState;
  return p;
};

/** The round for the current year, starting a fresh one when the year has moved on. */
export function currentRound(s: GameState): VoteRound {
  const p = parliament(s);
  if (p.round.year !== s.year) p.round = emptyRound(s.year);
  return p.round;
}

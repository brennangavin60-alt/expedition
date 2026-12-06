import type { GameState } from './state';

/** A confidence vote, kept in the save until the player has seen the result. */
export interface ConfidenceResult {
  yes: number;
  no: number;
  survived: boolean;
  detail: string;
  /** where the government's votes came from */
  blocs: { label: string; seats: number; yes: number; note?: string }[];
  /** what the result did, in plain words */
  consequences: string[];
}

export interface ContestCandidate {
  id: string;
  name: string;
  isPlayer: boolean;
  mps: number;
  members: number;
  total: number;
}

export interface ContestResult {
  kind: 'challenge' | 'defence' | 'vacancy';
  candidates: ContestCandidate[];
  winnerId: string;
  playerWon: boolean;
  /** what the result did, in plain words */
  consequences?: string[];
}

/** A by-election the player contested, shown on the career screen until acknowledged. */
export interface ByElectionResult {
  region: string;
  seat: string;
  selected: boolean;
  won: boolean;
  /** vote shares, largest first */
  shares: { partyId: string; share: number }[];
  detail: string;
}

/** The core engineer's own state, in s.sys.core. Results wait here until the player has seen them, so a screen change never loses one. */
export interface CoreState {
  contest?: ContestResult;
  confidence?: ConfidenceResult;
  byElection?: ByElectionResult;
  /** tick the next by-election is held, for a player who missed out at the general election */
  byElectionAt?: number;
  /** election year the by-election chance was last offered for */
  byElectionFor?: number;
}

export const core = (s: GameState) => (s.sys.core ??= {}) as CoreState;

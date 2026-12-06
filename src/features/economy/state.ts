import type { Budget } from '../../../shared/types';
import type { FiscalPicture } from '../../engine/economy';
import type { GameState } from '../../game/state';

/** One government year's budget as it was in force, kept so the budget screen can show changes on last year. */
export interface BudgetRecord {
  year: number;
  budget: Budget;
  recurringPct: number;
  picture: FiscalPicture;
  /** deficit the model actually booked, after stabilisers and one-off effects */
  deficit: number;
}

export interface EconomyState {
  budgets: BudgetRecord[];
  /** which draft or scenario the outlook last used, so it opens the same way */
  outlookHorizon?: 10 | 20;
}

export const econ = (s: GameState) => (s.sys.economy ??= { budgets: [] }) as EconomyState;

export const recurringOf = (s: GameState) => s.gov.recurring.reduce((t, r) => t + r.pct, 0);

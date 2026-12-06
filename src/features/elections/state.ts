import type { GameState } from '../../game/state';

export interface CandidateProfile {
  id: string;
  name: string;
  age: number;
  background: string;
  regionId: string;
  /** relative pull on first preferences, around 1 */
  strength: number;
  strengths: string[];
  weakness: string;
  /** short AI-written line, filled when the server answers */
  blurb?: string;
  /** constituency the player has sent them to; unset means the default for their region */
  assigned?: string;
}

export interface CouncilLine {
  id: string;
  cost_bn: number;
  cost_pct: number;
  flags: string[];
  comment: string;
  source: 'council' | 'model';
}

export interface CouncilReport {
  year: number;
  lines: CouncilLine[];
  verdict: 'adds_up' | 'tight' | 'does_not_add_up';
  net_cost_bn: number;
  net_cost_pct: number;
  gap_bn: number;
  implied_deficit: number;
  summary: string;
  offline: boolean;
}

export interface ElectionsSys {
  v: 1;
  /** one campaign per election year */
  campaign: {
    year: number;
    days: Record<string, number>;
    money: Record<string, number>;
    /** touched by the player; untouched campaigns use the default spread */
    touched: boolean;
    /** election night has been run for this year */
    run: boolean;
  };
  slate: { year: number; run: Record<string, number>; assign: Record<string, string> };
  /** blurbs written by the AI for pool candidates, by candidate id */
  blurbs: Record<string, string>;
  council?: CouncilReport;
  /** manifesto pledges being written, so a refresh does not lose them */
  draft?: { year: number; drafts: import('./pledges').PledgeDraft[] };
  /** manifestos from earlier elections with how the promises ended */
  archive: { year: number; pledges: import('../../../shared/types').Pledge[] }[];
  /** decision ids already scored against the compass, to avoid double counting */
  compass: { penalisedYears: number[]; lastGap: number };
}

const blank = (): ElectionsSys => ({
  v: 1,
  campaign: { year: 0, days: {}, money: {}, touched: false, run: false },
  slate: { year: 0, run: {}, assign: {} },
  blurbs: {},
  archive: [],
  compass: { penalisedYears: [], lastGap: 0 },
});

/** Typed access to this feature's slice of the save. Safe to call on any save. */
export function elSys(s: GameState): ElectionsSys {
  const cur = s.sys.elections as Partial<ElectionsSys> | undefined;
  if (!cur || cur.v !== 1) {
    s.sys.elections = blank();
  } else {
    const b = blank();
    for (const k of Object.keys(b) as (keyof ElectionsSys)[]) if (cur[k] === undefined) (cur as Record<string, unknown>)[k] = b[k];
  }
  return s.sys.elections as ElectionsSys;
}

/** Read-only view for render code: never writes to the save. */
export function readEl(s: GameState): ElectionsSys {
  const cur = s.sys.elections as ElectionsSys | undefined;
  return cur?.v === 1 ? { ...blank(), ...cur } : blank();
}

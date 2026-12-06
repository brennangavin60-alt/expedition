import type { GroupKey, IndicatorKey } from '../../../shared/types';
import type { GameState } from '../../game/state';

export type IssueKind = 'trade_deal' | 'tariff_dispute' | 'migration' | 'sanctions' | 'investment' | 'security' | 'budget_row';

/** What one choice does, shown as labelled chips before the player commits. */
export interface IssueEffects {
  /** indicator effects landing this year */
  indicators: Partial<Record<IndicatorKey, number>>;
  /** approval swings per voter group */
  groups: Partial<Record<GroupKey, number>>;
  /** change in the relationship with the partner */
  rel: number;
  /** relationship change with every other partner, for choices with wider fallout */
  relOthers?: number;
}

export interface IssueOption {
  id: string;
  label: string;
  detail: string;
  effects: IssueEffects;
}

export interface IssueResolution {
  optionId: string;
  label: string;
  /** how the choice was made */
  how: 'chosen' | 'negotiated' | 'no_deal' | 'lapsed';
  effects: IssueEffects;
  /** 0..1, how good a negotiated deal was */
  quality?: number;
  applied?: boolean;
  year: number;
}

export interface DiplomacyIssue {
  id: string;
  year: number;
  kind: IssueKind;
  partnerId: string;
  title: string;
  brief: string;
  options: IssueOption[];
  /** the leader will talk it through in the negotiation panel */
  negotiable: boolean;
  /** what a negotiated deal delivers at full quality, and what a failed negotiation leaves behind */
  dealEffects?: IssueEffects;
  noDealEffects?: IssueEffects;
  /** concessions the player can offer, with what each costs */
  offers?: OfferDef[];
  resolved?: IssueResolution;
}

export type OfferType = 'concede' | 'sweeten' | 'trade' | 'hold' | 'threaten';

export interface OfferDef {
  id: string;
  type: OfferType;
  label: string;
  detail: string;
  /** generosity points the other side credits, before relationship scaling */
  gen: number;
  /** what making the concession costs at home */
  cost?: Partial<IssueEffects>;
}

export interface NegotiationLine {
  who: 'player' | 'leader';
  text: string;
  /** short label on the player's offer, e.g. "Open farm access" */
  tag?: string;
}

export interface Negotiation {
  issueId: string;
  partnerId: string;
  /** exchanges used so far */
  round: number;
  maxRounds: number;
  /** running score of what the player has offered, in generosity points */
  score: number;
  /** points needed for a deal, kept from the player until the end */
  threshold: number;
  lines: NegotiationLine[];
  /** groups and indicators the concessions made cost, applied if there is a deal */
  costs: IssueEffects;
  /** offer ids already used */
  used: string[];
  /** how the leader reads the talks after the last offer: far, moving, close or cold */
  signal?: string;
  done?: { deal: boolean; quality: number; line: string };
}

export interface DemandSpec {
  text: string;
  key: string;
  dir: 'up' | 'down' | 'hold';
}

export interface CampaignBonus {
  /** thousands of local currency from accepted donations not yet spent */
  funds: number;
  /** percentage points of vote share the elections engine can add for the player's party */
  boost: number;
}

export interface WorldSys {
  v: 1;
  diplomacy: {
    issues: DiplomacyIssue[];
    preparedYear: number;
    neg?: Negotiation;
  };
  society: { preparedYear: number; aiYear?: number };
  /** donations accepted and not yet used at an election */
  campaignBonus: CampaignBonus;
  /** year the last referendum was held, for the cooldown */
  lastReferendumYear?: number;
  /** year a forced referendum last came up */
  lastForcedYear?: number;
  /** last year's reactions, kept to show the change */
  prevMoods: Record<string, number>;
}

export const defaultWorld = (s: GameState): WorldSys => ({
  v: 1,
  diplomacy: { issues: [], preparedYear: s.year - 1 },
  society: { preparedYear: s.year - 1 },
  campaignBonus: { funds: 0, boost: 0 },
  prevMoods: {},
});

export const world = (s: GameState): WorldSys => {
  const w = (s.sys.world ??= defaultWorld(s)) as WorldSys;
  w.diplomacy ??= { issues: [], preparedYear: s.year - 1 };
  w.society ??= { preparedYear: s.year - 1 };
  w.campaignBonus ??= { funds: 0, boost: 0 };
  w.prevMoods ??= {};
  return w;
};

/** The elections engine reads this: money from accepted donations and the vote-share boost it buys. */
export const campaignBonusOf = (s: GameState): CampaignBonus => (s.sys.world as WorldSys | undefined)?.campaignBonus ?? { funds: 0, boost: 0 };

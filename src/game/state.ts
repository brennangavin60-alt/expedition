import type {
  Budget,
  CareerEntry,
  Causes,
  Character,
  Difficulty,
  Donation,
  MarketState,
  Minister,
  PressureGroup,
  Protest,
  Referendum,
  TradePartner,
  ConversationLine,
  ConversationMode,
  ConversationRecord,
  ConversationScore,
  Country,
  DecisionReview,
  ElectionResult,
  Faction,
  FocusPersona,
  FrontPage,
  GameEvent,
  GroupKey,
  Indicators,
  Newspaper,
  NewsItem,
  Party,
  Phase,
  PipelineItem,
  Pledge,
  Politician,
  PollPoint,
  Rung,
  Scandal,
  SocialPost,
  YearRecord,
} from '../../shared/types';

export type StartMode = 'career' | 'quick' | 'historical';

export interface ConvParticipant {
  /** speaker id used in prompts and transcript */
  id: string;
  name: string;
  /** shown under the name, e.g. "Political editor, The Daily Herald" */
  role: string;
  characterId?: string;
  personaId?: string;
  bio?: string;
}

/** A live interview, debate, questions session, focus group or private meeting. Persisted so a refresh resumes it. */
export interface ActiveConversation {
  id: string;
  mode: ConversationMode;
  title: string;
  topic: string;
  participants: ConvParticipant[];
  playerRole: 'answerer' | 'asker' | 'proposer';
  lines: ConversationLine[];
  /** -100..100 running audience / panel / relationship meter */
  meter: number;
  done: boolean;
  score?: ConversationScore & { favour_delta?: number; deal?: string | null };
  /** screen to return to when finished */
  returnTo: string;
  /** extra situation text for the prompt */
  situation?: string;
  applied?: boolean;
}

export interface LocalIssue {
  id: string;
  title: string;
  description: string;
  options: { id: string; label: string; detail: string }[];
  resolved?: { label: string; outcome: string };
}

export interface CareerState {
  path: 'join' | 'found';
  ap: number;
  maxAp: number;
  /** 0..100 standing with the party leadership */
  partyFavour: number;
  /** thousands of local currency */
  funds: number;
  /** 0..100 support in home area */
  localSupport: number;
  /** 0..100 */
  mediaAttention: number;
  endorsements: string[];
  factionId?: string;
  /** % support among party members / elected members */
  memberSupport: number;
  mpSupport: number;
  /** found path: candidates recruited */
  candidates: number;
  councilSeat: boolean;
  parliamentSeat: boolean;
  selected: boolean;
  /** tick of next local election */
  nextLocal: number;
  /** tick of next general election */
  nextGeneral: number;
  localIssues: LocalIssue[];
  log: { t: number; text: string; tone: 'good' | 'bad' | 'neutral' }[];
  /** one-off flags, e.g. 'debate_done_7' */
  flags: Record<string, boolean>;
  /** ministry title when holding office */
  portfolio?: string;
}

export type GovStep = 'briefing' | 'decide' | 'review' | 'results';

export interface DraftDecisions {
  text: string;
  budget: Budget;
  responses: Record<string, { choiceId?: string; text?: string }>;
}

export interface Preflight {
  /** political capital spent to whip the vote through regardless of the count */
  forced?: boolean;
  /** coalition partners overruled with political capital (their red-line breach is waived) */
  overruled?: string[];
  decisions: { summary: string; direction: number; cost_bn: number }[];
  advisors: { finance: string; social: string; party_whip: string };
  coalition: { partyId: string; demand: string; redLineBreached: boolean }[];
  vote: {
    yes: number;
    no: number;
    abstain: number;
    byParty: Record<string, 'yes' | 'no' | 'abstain'>;
    /** MPs of the player's party who vote no or abstain */
    rebels: number;
    /** seat counts per bloc: government, opposition, independents and small parties */
    blocs?: Record<'gov' | 'opp' | 'ind', { seats: number; yes: number; no: number; abstain: number }>;
    /** government MPs not firmly voting yes (named rebels who are wavering or against) */
    wavering?: number;
  };
  /** parties' stances as the advisers read them, before whipping and persuasion */
  stances?: Record<string, 'yes' | 'no' | 'abstain'>;
}

export interface YearResults {
  year: number;
  before: Indicators;
  after: Indicators;
  approvalBefore: number;
  approvalAfter: number;
  groupsBefore: Record<GroupKey, number>;
  reviews: DecisionReview[];
  headlines: string[];
  oppositionAttack: string;
  oppositionAlternative: string;
  frontPages: FrontPage[];
  pollsBefore: Record<string, number>;
  pollsAfter: Record<string, number>;
  scandal?: Scandal;
  brokenPledges: string[];
  notes: string[];
  /** what moved each indicator and approval, for the "Why?" breakdown */
  causes?: Causes;
}

export interface GovState {
  inPower: boolean;
  /** parties in government */
  governing: string[];
  /** name of whoever runs the country, player or AI */
  headName: string;
  seats: Record<string, number>;
  nextElectionYear: number;
  lastElectionYear: number;
  pledges: Pledge[];
  /** 0..100 */
  coalitionStability: number;
  /** 0..100 discipline inside the player's party */
  partyUnity: number;
  yearsInPower: number;
  step: GovStep;
  /** ongoing programmes from free-text decisions, % of GDP per year */
  recurring: { id: string; summary: string; pct: number }[];
  questionsDoneYear?: number;
  confidenceDue?: boolean;
  challengeDue?: boolean;
  lastResults?: YearResults;
  preflight?: Preflight;
}

export interface GameState {
  v: 1;
  id: string;
  seed: number;
  createdAt: number;
  mode: StartMode;
  country: Country;
  parties: Party[];
  playerPartyId: string;
  phase: Phase;
  /** half-year ticks since the start */
  t: number;
  year: number;
  player: Politician;
  rung: Rung;
  office: string;
  career: CareerState;
  indicators: Indicators;
  budget: Budget;
  /** budget in force last year, for diffing */
  lastBudget: Budget;
  pipeline: PipelineItem[];
  history: YearRecord[];
  polls: PollPoint[];
  approval: number;
  groups: Record<GroupKey, number>;
  regions: Record<string, number>;
  gov: GovState;
  characters: Character[];
  factions: Faction[];
  newspapers: Newspaper[];
  personas: FocusPersona[];
  feed: SocialPost[];
  news: NewsItem[];
  frontPages: FrontPage[];
  events: GameEvent[];
  decisions: DecisionReview[];
  scandals: Scandal[];
  timeline: CareerEntry[];
  elections: ElectionResult[];
  conversations: ConversationRecord[];
  draft: DraftDecisions;
  /** persisted UI route so a refresh lands in the same place */
  screen: string;
  /** results of the last election for the election night screen */
  pendingElection?: ElectionResult;
  /** per-party poll calibration so the model reproduces real starting polls */
  calib: Record<string, number>;
  /** temporary poll momentum per party, decays each turn */
  momentum: Record<string, number>;
  memberSupportHistory: { t: number; members: number; mps: number }[];
  ended?: { reason: string; year: number };
  activeConv?: ActiveConversation;
  /** cached legacy report once generated */
  legacy?: unknown;

  // ---- extensions; filled by ensureDefaults() so older saves load
  difficulty: Difficulty;
  /** political capital, 0..100 */
  capital: number;
  capitalLog: { t: number; label: string; delta: number; reason: string }[];
  cabinet: Minister[];
  markets: MarketState;
  partners: TradePartner[];
  pressure: PressureGroup[];
  protests: Protest[];
  donations: Donation[];
  referendums: Referendum[];
  /** "what if" previews used this term */
  whatIfUsed: number;
  /** election year the current manifesto was written for */
  manifestoYear?: number;
  achievements: { id: string; t: number; label: string }[];
  /** event counters for achievements and the legacy report */
  counters: Record<string, number>;
  /** YYYY-MM-DD when this run is the daily challenge */
  daily?: string;
  tutorial: { done: boolean; step: number };
  memoir?: string;
  /** free-form per-system scratch space, keyed by system id */
  sys: Record<string, unknown>;
}

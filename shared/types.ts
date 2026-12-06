// Core contract shared by the client, the simulation engine and the AI server.

export type IndicatorKey =
  | 'gdp_growth'
  | 'unemployment'
  | 'inflation'
  | 'debt_to_gdp'
  | 'deficit'
  | 'house_prices'
  | 'emigration'
  | 'gini';

export const INDICATOR_KEYS: IndicatorKey[] = [
  'gdp_growth',
  'unemployment',
  'inflation',
  'debt_to_gdp',
  'deficit',
  'house_prices',
  'emigration',
  'gini',
];

export type Indicators = Record<IndicatorKey, number>;

export interface IndicatorMeta {
  key: IndicatorKey;
  label: string;
  short: string;
  unit: string;
  /** 1 when higher is better, -1 when lower is better, 0 when neither */
  good: 1 | -1 | 0;
  decimals: number;
  description: string;
}

export const INDICATOR_META: Record<IndicatorKey, IndicatorMeta> = {
  gdp_growth: { key: 'gdp_growth', label: 'GDP growth', short: 'GDP', unit: '%', good: 1, decimals: 1, description: 'Real annual growth of national output' },
  unemployment: { key: 'unemployment', label: 'Unemployment', short: 'Jobless', unit: '%', good: -1, decimals: 1, description: 'Share of the labour force out of work' },
  inflation: { key: 'inflation', label: 'Inflation', short: 'CPI', unit: '%', good: 0, decimals: 1, description: 'Annual change in consumer prices; about 2% is the comfort zone' },
  debt_to_gdp: { key: 'debt_to_gdp', label: 'Debt to GDP', short: 'Debt', unit: '%', good: -1, decimals: 0, description: 'Gross government debt as a share of GDP' },
  deficit: { key: 'deficit', label: 'Budget deficit', short: 'Deficit', unit: '% GDP', good: -1, decimals: 1, description: 'Annual borrowing as a share of GDP; negative means surplus' },
  house_prices: { key: 'house_prices', label: 'House prices', short: 'Homes', unit: '% y/y', good: 0, decimals: 1, description: 'Annual change in average house prices' },
  emigration: { key: 'emigration', label: 'Net emigration', short: 'Emig.', unit: '/1k', good: -1, decimals: 1, description: 'Net people leaving per 1,000 residents; negative means net arrivals' },
  gini: { key: 'gini', label: 'Inequality (Gini)', short: 'Gini', unit: '', good: -1, decimals: 1, description: 'Income inequality, 0 is perfect equality, 100 is maximal' },
};

export type GroupKey =
  | 'young'
  | 'pensioners'
  | 'farmers'
  | 'business'
  | 'public_sector'
  | 'renters'
  | 'homeowners'
  | 'students';

export const GROUP_KEYS: GroupKey[] = ['young', 'pensioners', 'farmers', 'business', 'public_sector', 'renters', 'homeowners', 'students'];

export const GROUP_LABELS: Record<GroupKey, string> = {
  young: 'Young people',
  pensioners: 'Pensioners',
  farmers: 'Farmers',
  business: 'Business',
  public_sector: 'Public sector',
  renters: 'Renters',
  homeowners: 'Homeowners',
  students: 'Students',
};

/** Rough share of the electorate each group speaks for; groups overlap so these are weights, not a partition. */
export const GROUP_WEIGHTS: Record<GroupKey, number> = {
  young: 0.16,
  pensioners: 0.2,
  farmers: 0.04,
  business: 0.08,
  public_sector: 0.12,
  renters: 0.14,
  homeowners: 0.2,
  students: 0.06,
};

export type SpendKey = 'health' | 'education' | 'housing' | 'defence' | 'welfare' | 'infrastructure' | 'climate';
export const SPEND_KEYS: SpendKey[] = ['health', 'education', 'housing', 'defence', 'welfare', 'infrastructure', 'climate'];
export const SPEND_LABELS: Record<SpendKey, string> = {
  health: 'Health',
  education: 'Education',
  housing: 'Housing',
  defence: 'Defence',
  welfare: 'Welfare',
  infrastructure: 'Infrastructure',
  climate: 'Climate',
};

export type TaxKey = 'income_tax' | 'corporate_tax' | 'vat';
export const TAX_KEYS: TaxKey[] = ['income_tax', 'corporate_tax', 'vat'];
export const TAX_LABELS: Record<TaxKey, string> = {
  income_tax: 'Top income tax',
  corporate_tax: 'Corporate tax',
  vat: 'VAT / sales tax',
};

export interface Budget {
  /** headline rates, % */
  taxes: Record<TaxKey, number>;
  /** programme spending, % of GDP */
  spending: Record<SpendKey, number>;
}

export type BeliefKey = 'economy' | 'social' | 'immigration' | 'climate' | 'foreign';
export const BELIEF_KEYS: BeliefKey[] = ['economy', 'social', 'immigration', 'climate', 'foreign'];
export const BELIEF_LABELS: Record<BeliefKey, [string, string, string]> = {
  economy: ['Economy', 'State-led', 'Free market'],
  social: ['Social issues', 'Progressive', 'Traditional'],
  immigration: ['Immigration', 'Open', 'Restrictive'],
  climate: ['Climate', 'Act fast', 'Growth first'],
  foreign: ['International', 'Integrationist', 'Sovereigntist'],
};
/** -100 (first pole) to +100 (second pole) */
export type Beliefs = Record<BeliefKey, number>;

export type GovSystem = 'parliamentary' | 'presidential';
export type ElectoralSystem = 'pr' | 'fptp';
export type EconomyType = 'industrial' | 'services' | 'agricultural' | 'resource' | 'tech';

export interface Titles {
  legislature: string; // Dáil Éireann
  legislatureShort: string; // the Dáil
  member: string; // TD
  memberLong: string; // Teachta Dála
  headOfGov: string; // Taoiseach
  financeMinister: string; // Minister for Finance
  questions: string; // Leaders' Questions
  council: string; // county council
  councillor: string; // councillor
  oppositionLeader: string; // Leader of the Opposition
  cabinet: string; // Cabinet
  minister: string; // Minister
  constituency: string; // constituency
}

export interface Region {
  id: string;
  name: string;
  /** share of population, sums to ~1 */
  pop: number;
  /** -1 left to +1 right, relative lean */
  lean: number;
  /** 0..1 urbanisation, drives which groups dominate */
  urban: number;
}

export type FlagLayout = 'v3' | 'h3' | 'h2' | 'nordic' | 'cross' | 'disc' | 'canton' | 'diagonal' | 'union' | 'stars' | 'chevron' | 'plain';

export interface FlagSpec {
  layout: FlagLayout;
  colors: string[];
  /** optional emblem */
  emblem?: 'none' | 'star' | 'disc' | 'ring' | 'bar' | 'sun';
  emblemColor?: string;
}

export interface LogoSpec {
  shape: 'circle' | 'square' | 'rose' | 'tree' | 'star' | 'bars' | 'wave' | 'arrow' | 'leaf' | 'torch';
  fg: string;
  bg: string;
  initials?: string;
}

export interface Party {
  id: string;
  name: string;
  short: string;
  color: string;
  /** -100 left to +100 right */
  econ: number;
  /** -100 progressive to +100 conservative */
  social: number;
  /** vote share at start, % */
  share: number;
  /** seats held at start */
  seats: number;
  blurb: string;
  isPlayer?: boolean;
  founded?: boolean;
  logo?: LogoSpec;
  manifesto?: string;
}

export interface HistoricalOutcome {
  headline: string;
  summary: string;
  /** what the real government did in the following years */
  timeline: { year: number; text: string }[];
  /** real values for the next years, aligned to start year + i */
  series: Partial<Record<IndicatorKey, number[]>>;
  realLeader: string;
  fate: string;
}

export interface Country {
  id: string;
  name: string;
  demonym: string;
  flag: FlagSpec;
  /** millions */
  population: number;
  /** nominal, USD billions */
  gdpBn: number;
  currency: string; // symbol
  currencyCode: string;
  system: GovSystem;
  electoral: ElectoralSystem;
  seats: number;
  economy: EconomyType;
  /** -100 left, +100 right */
  publicLean: number;
  tags: string[];
  summary: string;
  backstory?: string;
  startYear: number;
  baseline: Indicators;
  budget: Budget;
  /** total revenue at baseline, % GDP */
  revenue: number;
  /** long-run sustainable growth */
  trendGrowth: number;
  naturalUnemployment: number;
  /** average effective interest on debt, % */
  interestRate: number;
  regions: Region[];
  parties: Party[];
  /** id of the party currently running the country */
  governingPartyId: string;
  titles: Titles;
  /** years between general elections */
  termYears: number;
  source: string;
  custom?: boolean;
  historical?: HistoricalOutcome;
}

export type Phase = 'setup' | 'career' | 'government' | 'opposition' | 'ended';

export type Background = 'teacher' | 'lawyer' | 'farmer' | 'business' | 'activist' | 'doctor' | 'journalist' | 'union' | 'soldier' | 'economist';

export interface Ratings {
  trust: number;
  competence: number;
  likeability: number;
  recognition: number;
}

export interface Politician {
  name: string;
  gender: 'woman' | 'man' | 'unspecified';
  age: number;
  background: Background;
  regionId: string;
  beliefs: Beliefs;
  partyId: string;
  ratings: Ratings;
}

export type Rung = 'member' | 'councillor' | 'candidate' | 'backbencher' | 'frontbench' | 'minister' | 'leader' | 'head';

export const RUNG_LABELS: Record<Rung, string> = {
  member: 'Party member',
  councillor: 'Councillor',
  candidate: 'Selected candidate',
  backbencher: 'Backbencher',
  frontbench: 'Front bench',
  minister: 'Minister',
  leader: 'Party leader',
  head: 'Head of government',
};

export type CharacterRole =
  | 'opposition_leader'
  | 'party_leader'
  | 'rival'
  | 'coalition_partner'
  | 'journalist'
  | 'other_leader'
  | 'colleague'
  | 'foreign_leader';

export interface Character {
  id: string;
  name: string;
  role: CharacterRole;
  title: string;
  partyId?: string;
  outlet?: string;
  /** -100 left, +100 right */
  econ: number;
  social: number;
  personality: string;
  /** how they speak, for prompts */
  voice: string;
  ambition: number;
  /** -100 hostile, +100 close ally */
  relationship: number;
  /** short facts this character remembers about the player, newest last */
  memory: string[];
  redLines?: string[];
  factionId?: string;
  /** support among MPs, used for leadership contests */
  mpBase?: number;
  active: boolean;
}

export interface Faction {
  id: string;
  name: string;
  stance: string;
  /** share of parliamentary party */
  strength: number;
  leaderId?: string;
}

export interface Newspaper {
  id: string;
  name: string;
  slant: 'left' | 'right' | 'centre' | 'business' | 'tabloid';
  style: string;
  kind?: 'broadsheet' | 'tabloid' | 'broadcaster' | 'online';
  /** -100 hostile .. 100 friendly, the player's standing with the outlet */
  relationship?: number;
}

export interface Precedent {
  country: string;
  year: string;
  what_happened: string;
}

export interface Effect {
  indicator: IndicatorKey;
  delta: number;
  range: [number, number];
  lag_years: number;
}

export interface DecisionReview {
  id: string;
  year: number;
  summary: string;
  source: 'text' | 'budget' | 'event';
  precedents: Precedent[];
  effects: Effect[];
  group_approval: { group: GroupKey; delta: number }[];
  confidence: 'low' | 'medium' | 'high';
  review: string;
  winners: string[];
  losers: string[];
  fiscal_cost_bn: number;
  /** -1..1, the AI's estimate of how well the decision fits the country's situation */
  score: number;
  /** where the decision sits, -100..100 per axis (econ: state-led..free market, social: progressive..traditional) */
  position?: { econ: number; social: number };
  /** pushed through with political capital despite opposition */
  forced?: boolean;
}

export interface PipelineItem {
  id: string;
  decisionId: string;
  summary: string;
  indicator: IndicatorKey;
  delta: number;
  range: [number, number];
  /** calendar year in which the effect lands */
  landsYear: number;
  /** filled once applied */
  realised?: number;
}

export interface YearRecord {
  year: number;
  indicators: Indicators;
  approval: number;
  groups: Record<GroupKey, number>;
  polls: Record<string, number>;
  ratings: Ratings;
  /** whether the player was running the country this year */
  inPower: boolean;
  /** what moved each indicator (and 'approval') this year, for the "Why?" breakdown */
  causes?: Causes;
}

export type CauseKind = 'trend' | 'budget' | 'decision' | 'delayed' | 'event' | 'knock-on' | 'system' | 'politics' | 'other';
export interface Cause {
  label: string;
  /** contribution in the indicator's own units (approval: points) */
  value: number;
  kind: CauseKind;
  /** for delayed effects: the year the decision was taken */
  fromYear?: number;
}
/** keyed by IndicatorKey or 'approval' */
export type Causes = Record<string, Cause[]>;

export interface PollPoint {
  label: string;
  t: number;
  shares: Record<string, number>;
  approval: number;
}

export interface SocialPost {
  id: string;
  name: string;
  handle: string;
  persona: string;
  text: string;
  stance: 'for' | 'against' | 'mixed';
  likes: number;
  t: number;
}

export interface FrontPage {
  paperId: string;
  paper: string;
  slant: string;
  headline: string;
  standfirst: string;
  body: string;
  secondary: string[];
}

export interface EventChoice {
  id: string;
  label: string;
  detail: string;
}

export interface GameEvent {
  id: string;
  kind: string;
  title: string;
  description: string;
  severity: 'minor' | 'major' | 'crisis';
  choices: EventChoice[];
  year: number;
  /** immediate, deterministic shock already applied by the engine */
  shock?: Partial<Indicators>;
  resolved?: { choice: string; text: string };
}

export interface CareerEntry {
  t: number;
  label: string;
  title: string;
  detail: string;
  kind: 'election' | 'office' | 'contest' | 'event' | 'scandal' | 'loss';
  won?: boolean;
}

export interface ElectionSeatResult {
  id: string;
  name: string;
  regionId: string;
  seats: number;
  winners: string[];
  shares: Record<string, number>;
  /** for the player's own seat */
  isPlayer?: boolean;
}

export interface ElectionResult {
  id: string;
  kind: 'local' | 'general' | 'leadership' | 'confidence';
  label: string;
  t: number;
  shares: Record<string, number>;
  seats: Record<string, number>;
  totalSeats: number;
  constituencies: ElectionSeatResult[];
  playerWonSeat?: boolean;
  outcome: string;
}

export interface Scandal {
  id: string;
  year: number;
  title: string;
  story: string;
  severity: number;
  fromDecision?: string;
}

export interface ConversationLine {
  speaker: string;
  role: string;
  text: string;
  isPlayer?: boolean;
  /** e.g. audience reaction change, or assessment note */
  note?: string;
  meter?: number;
}

export interface ConversationRecord {
  id: string;
  mode: ConversationMode;
  t: number;
  title: string;
  lines: ConversationLine[];
  score?: ConversationScore;
}

export type ConversationMode = 'interview' | 'debate' | 'questions' | 'focus_group' | 'meeting' | 'negotiation' | 'press_conference';

export interface ConversationScore {
  overall: number; // 0..100
  verdict: string;
  headline: string;
  deltas: Partial<Ratings>;
  approval: number;
  best_moment: string;
  worst_moment: string;
}

/** A promise the tracker can check against the budget, indicators or decisions. */
export interface PledgeTarget {
  kind: 'tax' | 'spend' | 'indicator' | 'reform';
  /** tax key, spending key or indicator key; absent for reforms */
  key?: string;
  /** up/down: move the rate or spend; hold: do not raise it; below/above: reach a level */
  dir: 'up' | 'down' | 'hold' | 'below' | 'above';
  /** value when the promise was made */
  from?: number;
  /** level promised (rate %, % of GDP, or indicator value) */
  to?: number;
  /** year the promise must be met by */
  by?: number;
  /** reforms: words that show up in a decision that delivers it */
  keywords?: string[];
}

export interface Pledge {
  id: string;
  text: string;
  /** open = not yet acted on */
  status: 'open' | 'in_progress' | 'kept' | 'broken';
  /** election year the pledge was made for */
  electionYear?: number;
  category?: string;
  /** fiscal council costing, local currency bn a year (negative raises money) */
  cost_bn?: number;
  /** same cost as % of GDP */
  cost_pct?: number;
  costing?: string;
  /** the fiscal council says it does not add up */
  flagged?: boolean;
  /** short flag labels from the fiscal council, e.g. "Unfunded" */
  flags?: string[];
  note?: string;
  /** year the pledge was made */
  madeYear?: number;
  /** what the tracker checks */
  target?: PledgeTarget;
  /** 0..1 progress towards the target, from the yearly check */
  progress?: number;
  /** year the status last changed */
  settledYear?: number;
}

export interface FocusPersona {
  id: string;
  name: string;
  age: number;
  occupation: string;
  regionId: string;
  vote: string;
  bio: string;
}

export interface NewsItem {
  id: string;
  t: number;
  label: string;
  source: string;
  text: string;
  tone: 'good' | 'bad' | 'neutral';
}

// ------------------------------------------------------------------ extensions (capital, cabinet, markets, world, society, media, meta)

export type Difficulty = 'easy' | 'realistic' | 'hardcore';

export interface Minister {
  id: string;
  characterId: string;
  portfolio: string;
  /** 0..100 */
  competence: number;
  loyalty: number;
  ambition: number;
  factionId?: string;
  /** running score of how the department is going, -100..100 */
  performance: number;
  appointedYear: number;
  /** portfolio key (finance, health, housing, education, justice, foreign); `portfolio` is the country's title for it */
  key?: string;
  /** one-line strength and weakness shown on the cabinet screen */
  strength?: string;
  weakness?: string;
  /** resentment from past slights, 0..100 */
  grievance?: number;
}

export interface MarketState {
  /** central bank policy rate, % */
  policyRate: number;
  /** "the ECB" or the national central bank's name */
  bankName: string;
  eurozone: boolean;
  /** e.g. AAA, AA+, ... D */
  rating: string;
  outlook: 'positive' | 'stable' | 'negative';
  /** 10-year government bond yield, % */
  bondYield: number;
  /** EU-style fiscal rules apply */
  fiscalRules: boolean;
  /** consecutive years in breach of the rules */
  ruleBreachYears: number;
  history: { year: number; policyRate: number; bondYield: number; rating: string; spread?: number }[];
  /** rating as a notch index, 0 = AAA ... 21 = D (economy feature) */
  notch?: number;
  /** market risk premium over the safe long rate, points */
  spread?: number;
  /** the start-of-game reference the markets system measures changes from */
  base?: { policyRate: number; notch: number; bias: number; yield: number };
  /** an EU excessive deficit procedure is open */
  edp?: boolean;
  /** a sovereign default is announced and lands next year; the year of the last one */
  defaultDue?: boolean;
  defaultYear?: number;
  /** an official-sector bailout programme has replaced market borrowing */
  programme?: boolean;
  /** year of the last bond market panic */
  panicYear?: number;
  /** last rating move and what drove it */
  lastChange?: { year: number; from: string; to: string; reasons: string[] };
}

export interface TradePartner {
  id: string;
  name: string;
  kind: 'bloc' | 'country';
  /** -100..100 */
  relationship: number;
  /** share of trade, % */
  tradeShare: number;
  /** character id of their (fictional) leader */
  leaderId?: string;
  /** the player's country is a member of this bloc (EU, EEC) */
  member?: boolean;
  /** exports to this partner as % of the player's GDP */
  exposure?: number;
  /** relationship at the start, the reference for trade effects */
  baseline?: number;
  /** one line on what is live with this partner right now */
  issue?: string;
  history?: { year: number; relationship: number }[];
}

export type PressureKind = 'union' | 'business' | 'farmers' | 'ngo' | 'church' | 'community';

export interface PressureGroup {
  id: string;
  name: string;
  kind: PressureKind;
  /** 0..100 */
  influence: number;
  /** -100 hostile .. 100 supportive */
  mood: number;
  demands: string[];
  /** voter groups the organisation speaks for */
  speaksFor?: GroupKey[];
  /** home region, where it is strongest */
  regionId?: string;
  /** machine-readable form of `demands`, checked against the budget each year */
  asks?: { text: string; key: string; dir: 'up' | 'down' | 'hold'; met?: boolean }[];
  /** what moved the mood this year, labelled */
  reasons?: { label: string; value: number }[];
  /** the organisation saying its demands in its own words (AI, optional) */
  voice?: string;
  /** year the demands were last refreshed */
  demandsYear?: number;
  /** the player met them this year */
  metYear?: number;
}

export interface Protest {
  id: string;
  year: number;
  groupId?: string;
  regionId: string;
  title: string;
  kind: 'strike' | 'protest';
  /** thousands of people */
  size: number;
  active: boolean;
  /** why it happened and what it cost, one line */
  detail?: string;
}

export interface Donation {
  id: string;
  year: number;
  donor: string;
  /** thousands of local currency */
  amount: number;
  /** what the donor wants */
  interest: string;
  exposed?: boolean;
  status?: 'offered' | 'accepted' | 'declined';
  /** machine-readable favour: a budget line moved a given way, or words in a decision */
  favour?: { kind: 'tax' | 'spend' | 'words'; key: string; dir: 'up' | 'down'; words?: string };
  /** year of the exposure, if any */
  exposedYear?: number;
}

export interface Referendum {
  id: string;
  question: string;
  year: number;
  calledBy: 'player' | 'required' | 'opposition';
  /** the side the player campaigns for */
  playerSide: 'yes' | 'no' | 'neutral';
  phase: 'campaign' | 'done';
  /** latest yes share among decided voters, % */
  yesPoll: number;
  result?: { yes: number; turnout: number; passed: boolean };
  /** campaign settings chosen by the player */
  intensity?: 0 | 1 | 2;
  message?: string;
  /** neutral restatement of the question and the case each side makes */
  framing?: string;
  arguments?: { yes: string[]; no: string[] };
  /** yes share by region, filled with the result */
  byRegion?: Record<string, number>;
  /** labelled pieces behind the result, yes-share points */
  drivers?: { label: string; value: number }[];
  /** constitutional amendment or treaty ratification that had to go to the people */
  topic?: 'constitution' | 'treaty' | 'player';
  /** how the question reads on each belief axis (what a yes vote moves towards) and the lines the player can campaign on */
  model?: {
    stance: Partial<Record<BeliefKey, number>>;
    salience: Partial<Record<BeliefKey, number>>;
    messages: { id: string; label: string; line: string; appeals: GroupKey[] }[];
  };
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
}

export interface PastRun {
  id: string;
  endedAt: number;
  playerName: string;
  country: string;
  years: [number, number];
  grade: string;
  title: string;
  highestOffice: string;
  epitaph: string;
  achievements: string[];
  daily?: string;
}

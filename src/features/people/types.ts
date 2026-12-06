import type { GroupKey, IndicatorKey } from '../../../shared/types';

// ------------------------------------------------------------------ citizens

export type Archetype = 'nurse' | 'student' | 'farmer' | 'retired' | 'business';
export type JobStatus = 'employed' | 'unemployed' | 'self_employed' | 'retired' | 'student' | 'closed' | 'abroad';
export type Tenure = 'renting' | 'owns' | 'mortgage';

/** The numbers that describe one person's situation at a point in time. */
export interface Snap {
  /** annual net income, local currency */
  income: number;
  /** rent, mortgage or upkeep, per month */
  housing: number;
  job: JobStatus;
  tenure: Tenure;
  savings: number;
  /** weeks for the hospital appointment they are waiting on */
  wait: number;
  /** -100 hostile .. 100 devoted, attitude to the player */
  mood: number;
  /** 0..100 how squeezed the household is */
  strain: number;
}

export type LifeKind =
  | 'emigrated'
  | 'returned'
  | 'lost_business'
  | 'new_business'
  | 'bought_home'
  | 'raise'
  | 'lost_job'
  | 'found_job'
  | 'graduated'
  | 'turned_on_you'
  | 'backs_you'
  | 'bad_year';

export interface LifeEvent {
  kind: LifeKind;
  label: string;
}

export interface CitizenLog {
  year: number;
  /** situation at the end of this year, and at the end of the year before */
  snap: Snap;
  prev: Snap;
  life: LifeEvent[];
  /** plain statements of what moved, used by the writer and the fallback text */
  drivers: string[];
  text?: string;
  /** text came from the AI (otherwise from the template) */
  ai?: boolean;
  /** career or opposition year: shorter, no AI */
  brief?: boolean;
}

export interface Citizen {
  id: string;
  archetype: Archetype;
  name: string;
  /** how the text refers to them: "Aoife", or "Pádraig and Maeve" */
  short: string;
  plural: boolean;
  age: number;
  /** what they do, e.g. "nurse at the regional hospital" */
  occupation: string;
  place: string;
  regionId: string;
  group: GroupKey;
  /** -1 left .. +1 right, how they lean before any policy */
  lean: number;
  now: Snap;
  start: Snap;
  /** years of study left (students) */
  studyLeft: number;
  hostile: boolean;
  hostileYears: number;
  happyYears: number;
  abroadSince?: number;
  log: CitizenLog[];
}

export interface CitizensState {
  v: 1;
  list: Citizen[];
  /** cumulative price level since the start, 1 = start */
  priceIndex: number;
  /** cumulative house price level since the start */
  houseIndex: number;
  lastRate: number;
  /** last year whose update was applied */
  processed: number;
}

// ------------------------------------------------------------------ delivery

export type DeliveryStatus = 'on_track' | 'delayed' | 'over_budget' | 'failed' | 'delivered';
export type ProgrammeKind = 'housing' | 'health' | 'it' | 'infrastructure' | 'climate' | 'education' | 'welfare' | 'defence' | 'reform' | 'other';

export interface RiskFactors {
  /** 0..1, higher is riskier */
  capacity: number;
  ambition: number;
  overload: number;
  precedent: number;
  inherent: number;
  record: number;
}

export interface Programme {
  id: string;
  decisionId: string;
  summary: string;
  kind: ProgrammeKind;
  year: number;
  /** annual cost, % of GDP (0 when unknown) */
  costPct: number;
  /** probability that something goes wrong */
  risk: number;
  factors: RiskFactors;
  /** short plain reasons for the risk */
  reasons: string[];
  status: DeliveryStatus;
  statusYear: number;
  history: { year: number; status: DeliveryStatus; note: string }[];
  /** hidden: the statuses it will pass through, one per year from `onset` */
  fate: { onset: number; steps: DeliveryStatus[] };
  /** recurring overrun, % of GDP, while over budget */
  overrunPct: number;
  /** one-off labelled effects to apply when the next year is simulated */
  pending: { indicator: IndicatorKey; value: number; label: string }[];
  /** the year this programme stops being tracked */
  endsYear: number;
}

export interface DeliveryState {
  v: 1;
  programmes: Programme[];
  /** last year whose transitions were applied */
  preparedYear: number;
}

// ------------------------------------------------------------------ director

export type StoryKind = 'rival' | 'scandal' | 'callback' | 'coalition' | 'delivery';

export interface Storyline {
  id: string;
  kind: StoryKind;
  title: string;
  /** one line for the "Developing stories" panel */
  summary: string;
  stage: number;
  startedYear: number;
  lastBeatYear: number;
  active: boolean;
  /** what it hangs on: character id, scandal id, decision id */
  ref?: string;
}

/** One event the director wants in a given year. */
export interface Beat {
  id: string;
  year: number;
  storyId: string;
  kind: StoryKind;
  /** event kind used in s.events */
  eventKind: string;
  label: string;
  severity: 'minor' | 'major' | 'crisis';
  /** plain facts for the writer, including past choices by name */
  facts: string[];
  /** headline stem used when the AI is unavailable */
  hint: { title: string; description: string; choices: [string, string][] };
  shock: Partial<Record<IndicatorKey, number>>;
  /** approval hit applied when the year resolves, positive = worse */
  scandal?: number;
  unity?: number;
  coalition?: number;
  trust?: number;
  /** approval swings per group, applied when the year resolves */
  groups?: Partial<Record<GroupKey, number>>;
  /** priority when more than one beat is due */
  weight: number;
  /** an event for this beat was created this year */
  shown?: boolean;
  /** the player's response, once the year resolves */
  response?: string;
}

export interface DirectorState {
  v: 1;
  storylines: Storyline[];
  /** beats queued for a year */
  beats: Beat[];
  /** every event shown, newest last, for repeat avoidance */
  history: { year: number; kind: string; title: string }[];
  usedCallbacks: string[];
  /** last year the director ran */
  preparedYear: number;
  /** coalition stability by year, for the patience trend */
  coalition: { year: number; value: number }[];
}

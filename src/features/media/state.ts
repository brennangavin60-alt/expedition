import type { FrontPage, GroupKey } from '../../../shared/types';
import type { GameState } from '../../game/state';

export type SpeechOccasion = 'budget' | 'conference' | 'election_launch' | 'concession' | 'victory';

export interface SpeechPress {
  outletId: string;
  outlet: string;
  quote: string;
  tone: 'warm' | 'neutral' | 'hostile';
}

export interface SpeechResult {
  clarity: number;
  credibility: number;
  overall: number;
  verdict: string;
  bestLine: string;
  weakestLine: string;
  /** -5..5 per group that was watching or named */
  groups: { group: GroupKey; delta: number; why: string }[];
  press: SpeechPress[];
  opposition: string;
  social: { name: string; handle: string; text: string; stance: 'for' | 'against' | 'mixed' }[];
  citizen: { name: string; place: string; text: string } | null;
  /** labelled effects that were applied, shown on screen */
  effects: { label: string; value: number; unit: string; group?: 'press' }[];
}

export interface ActiveSpeech {
  id: string;
  occasion: SpeechOccasion;
  title: string;
  returnTo: string;
  /** what this occasion calls for */
  expected: string[];
  watching: GroupKey[];
  stakes: string;
  text: string;
  result?: SpeechResult;
  offline?: boolean;
  applied?: boolean;
}

export interface SpeechRecord {
  id: string;
  occasion: SpeechOccasion;
  year: number;
  title: string;
  overall: number;
  /** press quotes and the opposition line, so later reactions do not repeat them */
  quotes: string[];
}

export interface OutletLogEntry {
  year: number;
  outletId: string;
  delta: number;
  reason: string;
}

/** Approval and group swings from speeches, applied (labelled) in the next government year. */
export interface PendingEffect {
  label: string;
  approval: number;
  groups: Partial<Record<GroupKey, number>>;
}

export interface NegotiationResult {
  id: string;
  year: number;
  partner: string;
  topic: string;
  /** null means talks failed */
  deal: string | null;
  overall: number;
}

export interface MediaState {
  v: 1;
  speech?: ActiveSpeech;
  speeches: SpeechRecord[];
  /** occasion -> last year it was delivered */
  done: Partial<Record<SpeechOccasion, number>>;
  /** year of the last press conference */
  pressConferenceYear?: number;
  pending: PendingEffect[];
  log: OutletLogEntry[];
  negotiations: NegotiationResult[];
  /** front pages of earlier years, by results year (the latest set lives in g.frontPages) */
  frontArchive?: Record<number, FrontPage[]>;
}

export const mediaOf = (s: GameState): MediaState => {
  const m = ((s.sys.media ??= { v: 1, speeches: [], done: {}, pending: [], log: [], negotiations: [] }) as unknown) as MediaState;
  m.speeches ??= [];
  m.done ??= {};
  m.pending ??= [];
  m.log ??= [];
  m.negotiations ??= [];
  return m;
};

/** Most recent negotiation, for the world feature to read after a conversation of mode 'negotiation'. */
export const lastNegotiation = (s: GameState) => mediaOf(s).negotiations[0];

/** Every year's front pages, oldest first, with the current set included under its results year. */
export function frontPageYears(s: GameState): { year: number; pages: FrontPage[] }[] {
  const all: Record<number, FrontPage[]> = { ...(mediaOf(s).frontArchive ?? {}) };
  if (s.frontPages?.length) all[s.gov.lastResults?.year ?? s.year] = s.frontPages;
  return Object.keys(all)
    .map(Number)
    .sort((a, b) => a - b)
    .map((year) => ({ year, pages: all[year] }));
}

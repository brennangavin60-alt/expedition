// The five places in the sidebar and the screens inside each. Every screen belongs to one place; screens that are
// not listed (conversations, speeches) open in context and highlight the place they were opened from.
import { activeReferendum } from '../features/world/referendum';
import { openIssues } from '../features/world/diplomacy';
import type { GameState } from '../game/state';
import { getScreen } from '../ui/slots';
import type { IconName } from '../ui/Icon';

export type SectionId = 'country' | 'year' | 'politics' | 'world' | 'history';

export interface SubTab {
  id: string;
  label: string;
}

export interface Section {
  id: SectionId;
  label: string;
  icon: IconName;
  /** the screen the sidebar item opens */
  home: string;
  tabs: SubTab[];
  /** only for things that need action this turn */
  badge?: string;
}

const has = (id: string) => !!getScreen(id);
const inOffice = (g: GameState) => g.phase === 'government' && g.gov.inPower;

/** The screens of the yearly flow, shown with one step indicator instead of tabs. */
export const YEAR_FLOW = new Set(['briefing', 'decisions', 'results']);

export function sections(g: GameState): Section[] {
  const gov = g.phase === 'government';
  const yearHome = gov ? (g.gov.step === 'review' || g.gov.step === 'decide' ? 'decisions' : g.gov.step === 'results' ? 'results' : 'briefing') : g.phase === 'opposition' ? 'opposition' : 'career';
  const year: SubTab[] = gov ? [{ id: yearHome, label: 'This year' }] : [{ id: yearHome, label: g.phase === 'opposition' ? 'Opposition' : 'This season' }];
  if (inOffice(g) && has('referendum') && safe(() => !!activeReferendum(g))) year.push({ id: 'referendum', label: 'Referendum' });

  const country: SubTab[] = [];
  if (has('economy')) country.push({ id: 'economy', label: 'Economy' });
  if (inOffice(g) && has('outlook')) country.push({ id: 'outlook', label: 'Outlook' });
  if (inOffice(g) && has('society')) country.push({ id: 'society', label: 'Society' });
  if (g.sys.citizens && has('citizens')) country.push({ id: 'citizens', label: 'Citizens' });

  const politics: SubTab[] = [
    { id: 'popularity', label: 'Polls' },
    { id: 'parliament', label: cap(g.country.titles.legislatureShort.replace(/^the /i, '')) },
  ];
  if (g.phase !== 'government') politics.push({ id: 'party', label: 'Party' });
  if (gov && g.gov.inPower && g.rung === 'head') politics.push({ id: 'cabinet', label: cap(g.country.titles.cabinet.replace(/^the /i, '')) });
  if (g.gov.pledges.length > 0 || g.decisions.length >= 3) politics.push({ id: 'promises', label: 'Promises' });
  if (has('media')) politics.push({ id: 'media', label: 'Media' });

  const world: SubTab[] = inOffice(g) && has('diplomacy') ? [{ id: 'diplomacy', label: 'Diplomacy' }] : [{ id: 'world', label: 'Other countries' }];
  const history: SubTab[] = [
    { id: 'timeline', label: 'Timeline' },
    { id: 'world', label: 'League table' },
  ];

  const needs = gov ? g.events.filter((e) => e.year === g.year && !e.resolved).length + g.donations.filter((d) => d.status === 'offered').length : 0;
  const issues = inOffice(g) ? safe(() => openIssues(g).length) : 0;

  return [
    { id: 'country', label: 'Country', icon: 'map', home: country[0]?.id ?? 'timeline', tabs: country },
    { id: 'year', label: 'This year', icon: 'decisions', home: yearHome, tabs: year, badge: gov && g.gov.step === 'briefing' && needs ? String(needs) : undefined },
    { id: 'politics', label: 'Politics', icon: 'parliament', home: politics[0].id, tabs: politics },
    { id: 'world', label: 'World', icon: 'handshake', home: world[0].id, tabs: world, badge: issues ? String(issues) : undefined },
    { id: 'history', label: 'History', icon: 'timeline', home: 'timeline', tabs: history },
  ];
}

const ELSEWHERE: Record<string, SectionId> = {
  briefing: 'year',
  decisions: 'year',
  results: 'year',
  budget: 'year',
  campaign: 'year',
  speech: 'year',
  election: 'year',
  career: 'year',
  opposition: 'year',
  referendum: 'year',
  conversation: 'politics',
  legacy: 'history',
};

/** The place a screen belongs to; `world` is in History unless the World place shows it. */
export function sectionOf(g: GameState, screenId: string, list = sections(g)): SectionId {
  if (ELSEWHERE[screenId]) return ELSEWHERE[screenId];
  const hit = list.find((s) => s.id !== 'history' && s.tabs.some((t) => t.id === screenId)) ?? list.find((s) => s.tabs.some((t) => t.id === screenId));
  return hit?.id ?? 'year';
}

function safe<T>(f: () => T): T | 0 {
  try {
    return f();
  } catch {
    return 0;
  }
}
const cap = (s: string) => s.replace(/^\w/, (c) => c.toUpperCase());

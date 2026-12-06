import type { GameEvent, Indicators } from '../../../shared/types';
import { COUNTRIES, HISTORICAL } from '../../data/countries';
import { uid } from '../../engine/rng';
import { startDebate } from '../../game/conv';
import { startElectionNight } from '../../game/flow';
import { EVENT_KINDS } from '../../game/gov';
import { useSettings } from '../../game/settings';
import type { GameState } from '../../game/state';
import { useStore } from '../../game/store';
import { newGame } from '../../game/world';
import { prepareYear, recordEvents } from '../people/director';
import { useShell } from './shell';

/**
 * One-click jumps to strong moments, for judges and for anyone who wants to see a part of the game
 * without a career first. Every state is built from newGame() plus plain edits with a fixed seed,
 * and all text is pre-written, so none of them needs the AI.
 */
export interface QuickStart {
  id: 'crash' | 'election' | 'confidence' | 'debate';
  title: string;
  blurb: string;
  detail: string;
  /** shown on the card: where you land */
  lands: string;
}

export const QUICK_STARTS: QuickStart[] = [
  {
    id: 'crash',
    title: 'Ireland 2008: the crash briefing',
    blurb: 'The banks are running out of money.',
    detail: 'You are Taoiseach in September 2008. Property loans are going bad, funding is leaving the banks, and the Department of Finance wants a decision this week.',
    lands: 'Briefing, with the crisis already on your desk',
  },
  {
    id: 'election',
    title: 'Election night',
    blurb: 'The polls have closed.',
    detail: 'Your government has served its term. Watch the first preferences come in, then the transfers, then find out who forms the next government.',
    lands: 'Election night count',
  },
  {
    id: 'confidence',
    title: 'A vote of no confidence',
    blurb: 'Approval is in the low twenties.',
    detail: 'Ireland, 2010. The bank bill has doubled, your partners are restless and the opposition has tabled a motion. Whether you survive depends on the seats you hold.',
    lands: 'Briefing, with the motion tabled for today',
  },
  {
    id: 'debate',
    title: 'Live TV debate',
    blurb: 'Two rivals, one moderator, a studio audience.',
    detail: 'The leaders’ debate has started. Answer in your own words; the audience meter moves as you speak and the press scores you afterwards.',
    lands: 'Debate studio',
  },
];

const PLAYER = {
  name: 'Niamh Carroll',
  gender: 'woman' as const,
  age: 51,
  background: 'economist' as const,
  regionId: '',
  beliefs: { economy: 20, social: 10, immigration: 10, climate: -10, foreign: -10 },
};

function build(countryId: string, historical: boolean, seed: number, tweak?: (g: GameState) => void): GameState {
  const country = (historical ? HISTORICAL : COUNTRIES).find((c) => c.id === countryId);
  if (!country) throw new Error(`Unknown country ${countryId}`);
  const party = country.parties.find((p) => p.id === country.governingPartyId) ?? country.parties[0];
  const g = newGame({
    country,
    mode: historical ? 'historical' : 'quick',
    player: { ...PLAYER, regionId: country.regions[0].id, beliefs: { ...PLAYER.beliefs, economy: party.econ, social: party.social } },
    path: 'join',
    seed,
  });
  g.difficulty = useSettings.getState().difficulty;
  g.tutorial = { done: true, step: 0 };
  g.gov.pledges = pledgesFor(g);
  tweak?.(g);
  return g;
}

function pledgesFor(g: GameState) {
  const texts = g.country.id === 'ireland-2008'
    ? ['Keep corporation tax at 12.5%', 'No new tax on income below the higher rate', 'Protect health and education front-line services']
    : ['Keep income tax rates where they are', 'Build more social and affordable homes', 'Bring the deficit down every year'];
  return texts.map((text) => ({ id: uid('pl'), text, status: 'open' as const }));
}

type Draft = { title: string; description: string; kind: string; choices: [string, string][] };

function addEvents(g: GameState, drafts: Draft[]) {
  prepareYear(g);
  const made: GameEvent[] = drafts.map((d) => {
    const def = EVENT_KINDS.find((k) => k.kind === d.kind);
    return {
      id: uid('ev'),
      kind: d.kind,
      title: d.title,
      description: d.description,
      severity: def?.severity ?? 'major',
      choices: d.choices.map(([label, detail], j) => ({ id: `c${j}`, label, detail })),
      year: g.year,
      shock: def?.shock ?? {},
    };
  });
  g.events.push(...made);
  recordEvents(g, made);
}

const HISTORIC: Partial<Indicators> = { gdp_growth: -0.3, unemployment: 13.9, inflation: -1.6, debt_to_gdp: 86.8, deficit: 32.1, house_prices: -11, emigration: -2 };

function crash(): GameState {
  return build('ireland-2008', true, 20080930, (g) => {
    addEvents(g, [
      {
        kind: 'bond_market_panic',
        title: 'Banks lose wholesale funding as property loans sour',
        description: 'Three Irish banks cannot roll over short-term borrowing and depositors are moving money abroad. The Central Bank says one lender could fail within days. Developers owe the banks more than the state collects in a year in tax.',
        choices: [
          ['Guarantee all bank liabilities', 'Stops a run tonight. Puts the state behind debts several times the size of the economy.'],
          ['Guarantee deposits only', 'Protects savers and lets bondholders take losses. Risks a funding panic at the weaker banks.'],
          ['Let the weakest bank fail', 'Limits the state’s exposure and sets an example. If depositors panic, the others follow.'],
        ],
      },
      {
        kind: 'employer_leaving',
        title: 'Electronics plant to cut 1,900 jobs in the Mid-West',
        description: 'The company is moving assembly to Poland within a year. Local suppliers say another 3,000 jobs depend on it. The county already has the highest dole queue outside Dublin.',
        choices: [
          ['Offer a retention grant', 'Costs money and may only delay the move by a year or two.'],
          ['Fund retraining on site', 'Accepts the closure and spends on getting workers into new jobs quickly.'],
          ['Court a replacement employer', 'Use the IDA to bring in a new investor. Slow, and no promises.'],
        ],
      },
    ]);
  });
}

function election(): GameState {
  const g = build('ireland', false, 20240301);
  useStore.getState().start(g);
  useStore.getState().update((s) => {
    s.gov.nextElectionYear = s.year;
    s.gov.yearsInPower = 4;
    s.gov.lastElectionYear = s.year - 5;
  });
  startElectionNight();
  return useStore.getState().game as GameState;
}

function confidence(): GameState {
  return build('ireland-2008', true, 20100930, (g) => {
    g.year = 2010;
    g.t = 4;
    g.lastBudget = structuredClone(g.budget);
    g.indicators = { ...g.indicators, ...HISTORIC };
    g.approval = 21;
    for (const k of Object.keys(g.groups) as (keyof typeof g.groups)[]) g.groups[k] = Math.max(8, Math.round(g.groups[k] * 0.55));
    // the polls follow approval: the governing party loses over half its share to the others
    const last = g.polls[g.polls.length - 1];
    const lead = g.country.governingPartyId;
    const lost = (last.shares[lead] ?? 0) * 0.55;
    const rest = Object.keys(last.shares).filter((id) => id !== lead);
    const restTotal = rest.reduce((t, id) => t + last.shares[id], 0) || 1;
    last.shares[lead] = Math.round(((last.shares[lead] ?? 0) - lost) * 10) / 10;
    for (const id of rest) last.shares[id] = Math.round((last.shares[id] + (lost * last.shares[id]) / restTotal) * 10) / 10;
    last.approval = 21;
    g.gov.yearsInPower = 2;
    g.gov.partyUnity = 34;
    g.gov.coalitionStability = 33;
    g.gov.confidenceDue = true;
    g.history.push({ year: 2009, indicators: { ...g.indicators, gdp_growth: -5.1, unemployment: 12, debt_to_gdp: 61.8, deficit: 13.8, house_prices: -19 }, approval: 29, groups: { ...g.groups }, polls: g.polls[0].shares, ratings: { ...g.player.ratings }, inPower: true });
    g.timeline.push({ t: 2, label: '2009', title: 'Emergency budget', detail: 'Public pay and welfare cut to close a €14bn gap.', kind: 'event' });
    g.timeline.push({ t: 3, label: '2009', title: 'Created a state bad bank for property loans', detail: 'The loans were bought at a steep discount to their book value.', kind: 'event' });
    addEvents(g, [
      {
        kind: 'bond_market_panic',
        title: 'Bank bill doubles and the 10-year yield passes 8%',
        description: 'The final cost of rescuing the failed lender is now put at more than €30bn. Investors have stopped buying Irish debt at any sensible price and the ratings agencies are due back next week.',
        choices: [
          ['Open talks on outside support', 'Gets the ECB and IMF in the room. Costs sovereignty and sets conditions on the budget.'],
          ['Announce a four-year plan', 'Sets out cuts and tax rises up front to calm the markets. Hard to sell to your own backbenchers.'],
          ['Say nothing and wait', 'Avoids a fight this week. Leaves the next move to the markets.'],
        ],
      },
    ]);
  });
}

function debate(): GameState {
  const g = build('ireland', false, 20240415);
  useStore.getState().start(g);
  startDebate({ returnTo: 'briefing', title: 'Leaders’ debate', topic: 'Cost of living, housing and who can be trusted with the public finances' });
  useStore.getState().update((s) => {
    const c = s.activeConv;
    if (!c || c.lines.length) return;
    const mod = c.participants.find((p) => p.id === 'moderator') ?? c.participants[0];
    c.lines.push({ speaker: mod.name, role: mod.role, text: 'Good evening. Three leaders, ninety minutes and one question to start: rents and house prices are the first thing voters raise with every party. What would you do in your first year that you are not already doing?' });
  });
  return useStore.getState().game as GameState;
}

/** Builds the state, starts it and lands on the right screen. */
export function launchQuickStart(id: QuickStart['id']): void {
  const make = { crash, election, confidence, debate }[id];
  const g = make();
  if (!useStore.getState().game || useStore.getState().game!.id !== g.id) useStore.getState().start(g);
  const shell = useShell.getState();
  shell.setView('play');
  // screens are set after the game is in the store so the shell renders the right one first time
  if (id === 'crash' || id === 'confidence') useStore.getState().go('briefing');
  window.scrollTo({ top: 0 });
}

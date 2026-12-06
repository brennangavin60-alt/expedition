import type { BeliefKey, GroupKey, Referendum, Region } from '../../../shared/types';
import { BELIEF_KEYS, GROUP_KEYS, GROUP_WEIGHTS } from '../../../shared/types';
import { clamp, makeRng, round, uid } from '../../engine/rng';
import { addNews } from '../../game/common';
import type { GameState } from '../../game/state';
import { addCapital, addGroupDeltas, type YearCtx } from '../../game/systems';
import { governs } from './diplomacy';
import { world } from './types';

type Model = NonNullable<Referendum['model']>;

// ------------------------------------------------------------------ reading a question

const hit = (t: string, re: RegExp) => re.test(t);

/** Keyword reading of a question, used when the AI is offline. Stance is what a yes vote moves towards. */
export function readQuestion(question: string): Pick<Model, 'stance' | 'salience'> {
  const t = question.toLowerCase();
  const stance: Partial<Record<BeliefKey, number>> = {};
  const salience: Partial<Record<BeliefKey, number>> = {};
  const set = (k: BeliefKey, st: number, sal = 0.8) => {
    stance[k] = clamp((stance[k] ?? 0) + st, -100, 100);
    salience[k] = Math.max(salience[k] ?? 0, sal);
  };
  const tighten = hit(t, /restrict|limit|tighten|end |ban|cap |curb|stop/);
  const loosen = hit(t, /allow|expand|extend|welcome|open|legalis|legaliz|lower the|recogni[sz]e|equal/);
  if (hit(t, /\btax|\bdebt|budget|spending|borrow|privati|nationali|pension|wage/)) set('economy', hit(t, /cut|lower|reduce|limit|cap |privati/) ? 40 : -35);
  if (hit(t, /housing|rent|home|tenant/)) set('economy', -30, 0.7);
  if (hit(t, /\beu\b|european|treaty|sovereign|international|union|nato|defence/)) set('foreign', hit(t, /leave|exit|withdraw|opt.?out|reject/) ? 60 : -50);
  if (hit(t, /immigra|asylum|border|citizenship|refugee|migrant/)) set('immigration', tighten ? 55 : loosen ? -50 : 20);
  if (hit(t, /climate|carbon|emission|environment|green|nature|renewable/)) set('climate', hit(t, /repeal|scrap|relax|delay/) ? 55 : -50);
  if (hit(t, /abortion|marriage|divorce|religio|church|blasphem|voting age|\b16\b|republic|monarch|school|gender|equal/)) set('social', tighten ? 45 : loosen ? -45 : -15);
  if (!Object.keys(salience).length) set('foreign', 0, 0.15);
  return { stance, salience };
}

const FALLBACK_MESSAGES: Model['messages'] = [
  { id: 'economy', label: 'The economic case', line: 'Jobs, prices and what it costs the public purse.', appeals: ['business', 'homeowners', 'young'] },
  { id: 'fairness', label: 'The fairness case', line: 'Who gains, who pays and who is left out.', appeals: ['renters', 'public_sector', 'students'] },
  { id: 'security', label: 'Stability and who decides', line: 'Keeping control of the big decisions.', appeals: ['pensioners', 'farmers', 'homeowners'] },
];

export function fallbackFraming(question: string): { framing: string; model: Model; arguments: { yes: string[]; no: string[] } } {
  const read = readQuestion(question);
  return {
    framing: `Voters are asked: ${question.replace(/\?*\s*$/, '')}? A yes changes the law; a no keeps things as they are.`,
    model: { ...read, messages: FALLBACK_MESSAGES },
    arguments: {
      yes: ['Supporters say the change is overdue and would be written into law rather than left to ministers.', 'They argue the status quo has had its chance.'],
      no: ['Opponents say the wording is looser than it looks and the costs are unclear.', 'They say a change this large should not rest on one vote.'],
    },
  };
}

// ------------------------------------------------------------------ the vote model

/** What voters in each region believe, on the same axes as the player's beliefs. Positive = the second pole. */
function voterBeliefs(c: { publicLean: number }, r: Region): Record<BeliefKey, number> {
  const rural = 0.5 - r.urban;
  return {
    economy: c.publicLean * 0.5 + r.lean * 50,
    social: c.publicLean * 0.4 + rural * 50,
    immigration: c.publicLean * 0.4 + rural * 35,
    climate: c.publicLean * 0.3 + rural * 30,
    foreign: c.publicLean * 0.3 + rural * 20,
  };
}

const GROUP_BELIEFS: Record<string, Record<BeliefKey, number>> = {
  union: { economy: -40, social: -20, immigration: -10, climate: -10, foreign: 0 },
  business: { economy: 50, social: 0, immigration: -20, climate: 30, foreign: -20 },
  farmers: { economy: 10, social: 30, immigration: 20, climate: 50, foreign: 20 },
  housing: { economy: -40, social: -50, immigration: -40, climate: -20, foreign: -20 },
  climate: { economy: -20, social: -40, immigration: -30, climate: -70, foreign: -30 },
  church: { economy: 0, social: 60, immigration: 20, climate: 10, foreign: 10 },
  community: { economy: -5, social: 25, immigration: 10, climate: 5, foreign: 5 },
};

const SLANT: Record<string, Record<BeliefKey, number>> = {
  left: { economy: -50, social: -50, immigration: -30, climate: -40, foreign: -10 },
  right: { economy: 50, social: 45, immigration: 40, climate: 30, foreign: 30 },
  business: { economy: 55, social: 0, immigration: -10, climate: 30, foreign: -20 },
  tabloid: { economy: 10, social: 30, immigration: 40, climate: 20, foreign: 40 },
  centre: { economy: 0, social: 0, immigration: 0, climate: 0, foreign: 0 },
};

/** How strongly a position with these beliefs lines up with a yes vote, -1..1. */
function alignment(model: Model, who: Record<BeliefKey, number>): number {
  let dot = 0;
  let norm = 0;
  for (const k of BELIEF_KEYS) {
    const sal = model.salience[k] ?? 0;
    dot += sal * ((model.stance[k] ?? 0) / 100) * (who[k] / 100);
    norm += sal;
  }
  return norm ? clamp(dot / norm / 0.5, -1, 1) : 0;
}

export type Side = 'yes' | 'no' | 'neutral';
const sideOf = (a: number): Side => (a > 0.06 ? 'yes' : a < -0.06 ? 'no' : 'neutral');
const dir = (side: Side) => (side === 'yes' ? 1 : side === 'no' ? -1 : 0);

export function groupSides(s: GameState, ref: Referendum): { id: string; name: string; side: Side; influence: number }[] {
  if (!ref.model) return [];
  return s.pressure.map((g) => ({ id: g.id, name: g.name, side: sideOf(alignment(ref.model!, GROUP_BELIEFS[g.id] ?? GROUP_BELIEFS.community)), influence: g.influence }));
}

export function outletSides(s: GameState, ref: Referendum): { id: string; name: string; side: Side }[] {
  if (!ref.model) return [];
  return s.newspapers.map((n) => ({ id: n.id, name: n.name, side: sideOf(alignment(ref.model!, SLANT[n.slant] ?? SLANT.centre) * 1.2) }));
}

export const INTENSITY = [
  { id: 0 as const, label: 'Low-key', detail: 'Ministers answer questions; no money, no tour.', cost: 0, shift: 0 },
  { id: 1 as const, label: 'Full campaign', detail: 'Posters, a national tour, ministers on every programme.', cost: 2, shift: 1.6 },
  { id: 2 as const, label: 'All in', detail: 'You front it personally for weeks. It will define you.', cost: 5, shift: 3.2 },
];

interface Estimate {
  yes: number;
  turnout: number;
  byRegion: Record<string, number>;
  drivers: { label: string; value: number }[];
}

/** The deterministic vote model. `noise` adds the random part; polls use a different, smaller draw. */
export function estimate(s: GameState, ref: Referendum, noise: number): Estimate {
  const model = ref.model ?? fallbackFraming(ref.question).model;
  const side = dir(ref.playerSide);
  const intensity = INTENSITY[ref.intensity ?? 0];
  const drivers: { label: string; value: number }[] = [];
  const total = s.country.regions.reduce((t, r) => t + r.pop, 0) || 1;

  // shifts common to every region
  const common: { label: string; value: number }[] = [];
  common.push({ label: 'Status quo bias: people hesitate to change things', value: -3 });
  let groupsShift = 0;
  for (const g of groupSides(s, ref)) groupsShift += dir(g.side) * (g.influence / 100) * 1.3;
  if (Math.abs(groupsShift) > 0.1) common.push({ label: 'Pressure groups taking sides', value: round(clamp(groupsShift, -6, 6), 1) });
  let pressShift = 0;
  for (const o of outletSides(s, ref)) pressShift += dir(o.side) * 0.7;
  if (Math.abs(pressShift) > 0.1) common.push({ label: 'Newspapers and broadcasters taking sides', value: round(clamp(pressShift, -4, 4), 1) });
  if (side) {
    common.push({ label: `Your campaign (${intensity.label.toLowerCase()})`, value: round(side * intensity.shift, 1) });
    const msg = model.messages.find((m) => m.id === ref.message);
    if (msg && intensity.shift > 0) {
      const reach = msg.appeals.reduce((t, g) => t + GROUP_WEIGHTS[g], 0);
      common.push({ label: `Your message: ${msg.label.toLowerCase()}`, value: round(side * reach * 6, 1) });
    }
    // the opposition campaigns against the government's side
    common.push({ label: 'The opposition campaigns against you', value: round(-side * 1.4, 1) });
  }
  const gap = noise;
  if (Math.abs(gap) > 0.05) common.push({ label: 'Chance and the mood on the day', value: round(gap, 1) });
  const commonSum = common.reduce((t, c) => t + c.value, 0);

  const byRegion: Record<string, number> = {};
  let yes = 0;
  let beliefs = 0;
  let govt = 0;
  for (const r of s.country.regions) {
    const vb = voterBeliefs(s.country, r);
    const belief = alignment(model, vb) * 22;
    const trust = side ? side * ((s.regions[r.id] ?? s.approval) - 45) * 0.28 : 0;
    const v = clamp(50 + commonSum + belief + trust, 6, 94);
    byRegion[r.id] = round(v, 1);
    yes += (v * r.pop) / total;
    beliefs += (belief * r.pop) / total;
    govt += (trust * r.pop) / total;
  }
  drivers.push(...common);
  drivers.push({ label: 'What voters here already believe about the question', value: round(beliefs, 1) });
  if (side) drivers.push({ label: govt >= 0 ? 'The government is popular, which helps its side' : 'The government is unpopular, which hurts its side', value: round(govt, 1) });
  const salience = BELIEF_KEYS.reduce((t, k) => Math.max(t, model.salience[k] ?? 0), 0);
  const turnout = clamp(round(46 + salience * 8 + (ref.intensity ?? 0) * 3 + noise * 0.4, 0), 35, 78);
  return { yes: round(yes, 1), turnout, byRegion, drivers: drivers.filter((d) => Math.abs(d.value) >= 0.05).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)) };
}

export const pollEstimate = (s: GameState, ref: Referendum): number => {
  const rng = makeRng(s.seed, `ref-poll-${ref.id}-${ref.intensity ?? 0}-${ref.message ?? ''}`);
  return clamp(round(estimate(s, ref, 0).yes + rng.normal(1.6), 1), 5, 95);
};

// ------------------------------------------------------------------ calling and campaigning

const MIN_GAP = 2;

export function referendumBlock(s: GameState): string | undefined {
  if (!governs(s)) return 'Only a sitting head of government can call a referendum.';
  const w = world(s);
  if (s.referendums.some((r) => r.phase === 'campaign')) return 'A referendum is already under way.';
  if (s.gov.nextElectionYear - s.year <= 1) return `No referendums in the year before a general election. The next one is due in ${s.gov.nextElectionYear}.`;
  if (w.lastReferendumYear !== undefined && s.year - w.lastReferendumYear < MIN_GAP) return 'Voters need a break. Wait a year after the last referendum.';
  return undefined;
}

export const activeReferendum = (s: GameState) => s.referendums.find((r) => r.phase === 'campaign');
export const lastReferendum = (s: GameState) => [...s.referendums].reverse().find((r) => r.phase === 'done');

export function callReferendum(s: GameState, question: string, side: Side, framing?: ReturnType<typeof fallbackFraming>, calledBy: Referendum['calledBy'] = 'player', topic: Referendum['topic'] = 'player') {
  if (calledBy === 'player' && referendumBlock(s)) return;
  const f = framing ?? fallbackFraming(question);
  const ref: Referendum = {
    id: uid('ref'),
    question: question.trim(),
    year: s.year,
    calledBy,
    playerSide: side,
    phase: 'campaign',
    yesPoll: 0,
    intensity: 0,
    message: f.model.messages[0]?.id,
    framing: f.framing,
    arguments: f.arguments,
    topic,
    model: f.model,
  };
  ref.yesPoll = pollEstimate(s, ref);
  s.referendums.push(ref);
  addNews(s, 'Newsdesk', calledBy === 'required' ? `A referendum is required: ${ref.question}` : `Referendum called: ${ref.question}`, 'neutral');
  return ref;
}

export function setCampaign(s: GameState, patch: { intensity?: 0 | 1 | 2; message?: string; side?: Side }): string | undefined {
  const ref = activeReferendum(s);
  if (!ref) return;
  if (patch.intensity !== undefined && patch.intensity !== ref.intensity) {
    const delta = INTENSITY[patch.intensity].cost - INTENSITY[ref.intensity ?? 0].cost;
    if (delta > 0 && s.capital < delta) return `You need ${delta} political capital for that.`;
    if (delta > 0) addCapital(s, -delta, 'Referendum campaign');
    else if (delta < 0) {
      s.capital = clamp(round(s.capital - delta, 1), 0, 100);
      s.capitalLog.unshift({ t: s.t, label: String(s.year), delta: -delta, reason: 'Scaled back the referendum campaign' });
    }
    ref.intensity = patch.intensity;
  }
  if (patch.message) ref.message = patch.message;
  if (patch.side) ref.playerSide = patch.side;
  ref.yesPoll = pollEstimate(s, ref);
}

// ------------------------------------------------------------------ forced referendums

const FORCED: { topic: 'constitution' | 'treaty'; question: string; stance: Model['stance']; salience: Model['salience'] }[] = [
  { topic: 'constitution', question: 'Should the Constitution be amended to set a constitutional limit on government debt?', stance: { economy: 45 }, salience: { economy: 0.8 } },
  { topic: 'constitution', question: 'Should the Constitution be amended to lower the voting age to 16?', stance: { social: -40 }, salience: { social: 0.7 } },
  { topic: 'constitution', question: 'Should the Constitution be amended to protect the right to a home?', stance: { economy: -45, social: -15 }, salience: { economy: 0.8, social: 0.3 } },
  { topic: 'constitution', question: 'Should the Constitution be amended to give citizens the right to demand a referendum by petition?', stance: { economy: -5 }, salience: { economy: 0.2 } },
  { topic: 'treaty', question: 'Should the State ratify the new EU treaty on shared defence and security?', stance: { foreign: -55 }, salience: { foreign: 0.9 } },
  { topic: 'treaty', question: 'Should the State ratify the new EU treaty changing how member states vote on tax?', stance: { foreign: -50, economy: -10 }, salience: { foreign: 0.9, economy: 0.4 } },
];

const REQUIRES = new Set(['ireland', 'ireland-2008']);

/** Countries that must put constitutional change to the people occasionally face one. */
export function maybeForceReferendum(s: GameState) {
  if (!governs(s) || !REQUIRES.has(s.country.id)) return;
  const w = world(s);
  if (activeReferendum(s) || s.gov.nextElectionYear - s.year <= 0) return;
  if (w.lastReferendumYear !== undefined && s.year - w.lastReferendumYear < 3) return;
  if (w.lastForcedYear !== undefined && s.year - w.lastForcedYear < 3) return;
  const rng = makeRng(s.seed, `ref-forced-${s.year}`);
  if (!rng.chance(0.3)) return;
  const used = s.referendums.map((r) => r.question);
  const left = FORCED.filter((f) => !used.includes(f.question));
  if (!left.length) return;
  const q = rng.pick(left);
  const f = fallbackFraming(q.question);
  f.model = { ...f.model, stance: q.stance, salience: q.salience };
  w.lastForcedYear = s.year;
  callReferendum(s, q.question, 'yes', f, 'required', q.topic);
}

// ------------------------------------------------------------------ the result

/** In preStep: the vote is held at the end of the campaign year. Approval swings are labelled for "Why?". */
export function holdReferendum(s: GameState, ctx: YearCtx) {
  const ref = activeReferendum(s);
  if (!ref || ref.year !== ctx.year || !governs(s)) return;
  const rng = makeRng(s.seed, `ref-result-${ref.id}`);
  const est = estimate(s, ref, rng.normal(2.2));
  ref.result = { yes: est.yes, turnout: est.turnout, passed: est.yes > 50 };
  ref.byRegion = est.byRegion;
  ref.drivers = est.drivers;
  ref.phase = 'done';
  world(s).lastReferendumYear = ctx.year;
  const side = ref.playerSide;
  const won = side === 'neutral' ? undefined : ref.result.passed === (side === 'yes');
  const margin = Math.abs(est.yes - 50);
  const label = `Referendum ${won === undefined ? 'held' : won ? 'won' : 'lost'}: ${ref.question.replace(/\?$/, '')}`;
  if (won !== undefined) {
    const scale = ref.calledBy === 'required' ? 0.65 : 1;
    const swing = clamp(2 + margin * 0.25, 2, 5) * scale * (won ? 1 : -1.15);
    addGroupDeltas(ctx, label, Object.fromEntries(GROUP_KEYS.map((k) => [k, round(swing, 1)])) as Partial<Record<GroupKey, number>>);
    addCapital(s, won ? 8 : -10, won ? 'Won a referendum' : 'Lost a referendum');
    if (!won) {
      s.gov.partyUnity = clamp(s.gov.partyUnity - 4, 0, 100);
      if (s.gov.governing.length > 1) s.gov.coalitionStability = clamp(s.gov.coalitionStability - 5, 0, 100);
      s.player.ratings.competence = clamp(s.player.ratings.competence - 3, 5, 95);
    } else s.player.ratings.trust = clamp(s.player.ratings.trust + 2, 5, 95);
  }
  const headline = `${ref.result.passed ? 'Yes' : 'No'} wins ${Math.max(est.yes, 100 - est.yes).toFixed(1)}% to ${Math.min(est.yes, 100 - est.yes).toFixed(1)}% on a ${est.turnout}% turnout`;
  ctx.notes.push(`Referendum: ${headline}. ${won === undefined ? 'You stayed neutral.' : won ? 'Your side won.' : 'Your side lost.'}`);
  s.timeline.push({ t: s.t, label: String(ctx.year), title: `Referendum: ${ref.question}`, detail: `${headline}. ${won === undefined ? 'The government stayed neutral.' : won ? 'The government\'s side won.' : 'The government\'s side lost.'}`, kind: 'event', won });
  addNews(s, 'Returning officer', `${headline}.`, won === undefined ? 'neutral' : won ? 'good' : 'bad');
  s.counters.referendums = (s.counters.referendums ?? 0) + 1;
  if (won) s.counters.referendums_won = (s.counters.referendums_won ?? 0) + 1;
}

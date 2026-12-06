import type { Background, BeliefKey, ElectionResult, ElectionSeatResult } from '../../shared/types';
import { RUNG_LABELS } from '../../shared/types';
import { dhondt } from '../engine/elections';
import { makeNames } from '../engine/names';
import { normaliseShares, rawShares, regionGroupMix } from '../engine/politics';
import { clamp, makeRng, round, uid, type Rng } from '../engine/rng';
import { api, withFallback } from './api';
import { addNews, remember } from './common';
import { startDebate, startInterview, startMeeting } from './conv';
import { aiGovernmentYear, electionDue, prepareGeneralElection, runLeadershipContest, type ContestResult } from './flow';
import { core } from './coreState';
import { aiContext, charBrief, currentShares, homeRegion, latestPoll, leaderOf, partyById, playerParty, pollContext, rivals, tickLabel } from './selectors';
import type { GameState, LocalIssue } from './state';
import { getGame, go, update, useStore } from './store';
import { officeTitle } from './world';

// ------------------------------------------------------------------ shared types

type Tone = 'good' | 'bad' | 'neutral';
type CareerX = GameState['career'] & { pendingEvent?: CareerEvent | null };
const cx = (s: GameState) => s.career as CareerX;

export type StatKey = 'local' | 'favour' | 'funds' | 'media' | 'recognition' | 'trust' | 'competence' | 'likeability' | 'member' | 'mp';

export const STAT_LABELS: Record<StatKey, string> = {
  local: 'Local support',
  favour: 'Party favour',
  funds: 'Funds',
  media: 'Media attention',
  recognition: 'Name recognition',
  trust: 'Trust',
  competence: 'Competence',
  likeability: 'Likeability',
  member: 'Member support',
  mp: 'Elected-member support',
};

export interface ActionResult {
  id: string;
  title: string;
  text: string;
  tone: Tone;
  deltas: { key: StatKey; label: string; value: number }[];
  offline?: boolean;
}

export interface CareerEvent {
  id: string;
  title: string;
  description: string;
  choices: { label: string; detail: string; effects: Partial<Record<'party_favour' | 'local_support' | 'media' | 'funds' | 'trust' | 'competence' | 'likeability', number>> }[];
}

export type ActionId =
  | 'doorknock'
  | 'rally'
  | 'localmedia'
  | 'post'
  | 'fundraise'
  | 'endorse'
  | 'interview'
  | 'debate'
  | 'issue'
  | 'leader_meet'
  | 'faction'
  | 'motion'
  | 'deal'
  | 'challenge'
  | 'recruit'
  | 'stunt'
  | 'launch';

export interface ActionSpec {
  id: ActionId;
  name: string;
  icon: string;
  cost: number;
  hint: string;
  /** instant actions resolve on click, panel actions open a resolution panel, conv actions open a conversation */
  kind: 'instant' | 'panel' | 'conv' | 'contest';
}

export const ACTIONS: Record<ActionId, ActionSpec> = {
  doorknock: { id: 'doorknock', name: 'Door-knocking', icon: 'door', cost: 1, hint: 'Local support and name recognition, slowly', kind: 'instant' },
  rally: { id: 'rally', name: 'Rally', icon: 'megaphone', cost: 1, hint: 'Big local and media bump. Costs money', kind: 'instant' },
  localmedia: { id: 'localmedia', name: 'Local media', icon: 'mic', cost: 1, hint: 'Radio and local paper. Media attention and recognition', kind: 'instant' },
  post: { id: 'post', name: 'Social media post', icon: 'phone', cost: 1, hint: 'You write it, a strategist scores reach and reception', kind: 'panel' },
  fundraise: { id: 'fundraise', name: 'Fundraise', icon: 'coins', cost: 1, hint: 'Funds for rallies and slates', kind: 'instant' },
  endorse: { id: 'endorse', name: 'Seek an endorsement', icon: 'handshake', cost: 1, hint: 'Unions, business groups, the local paper', kind: 'instant' },
  interview: { id: 'interview', name: 'Media interview', icon: 'paper', cost: 1, hint: 'A live exchange with a journalist who will push', kind: 'conv' },
  debate: { id: 'debate', name: 'Debate', icon: 'scales', cost: 2, hint: 'Face rivals with the audience watching', kind: 'conv' },
  issue: { id: 'issue', name: 'Local issue', icon: 'pin', cost: 1, hint: 'A constituency problem to take a position on', kind: 'panel' },
  leader_meet: { id: 'leader_meet', name: 'See the leader', icon: 'users', cost: 1, hint: 'Party favour. Ask for something', kind: 'conv' },
  faction: { id: 'faction', name: 'Join a faction', icon: 'flag', cost: 1, hint: 'A bloc to back you, and a rival bloc to resent you', kind: 'panel' },
  motion: { id: 'motion', name: 'Back or oppose a motion', icon: 'vote', cost: 1, hint: 'Follow the line for favour, break it for the members', kind: 'panel' },
  deal: { id: 'deal', name: 'Deal with a colleague', icon: 'handshake', cost: 1, hint: 'Trade support behind closed doors', kind: 'panel' },
  challenge: { id: 'challenge', name: 'Challenge the leader', icon: 'trophy', cost: 2, hint: 'A leadership contest, half members and half elected members', kind: 'contest' },
  recruit: { id: 'recruit', name: 'Recruit candidates', icon: 'users', cost: 1, hint: 'A slate makes the party credible. Costs money', kind: 'instant' },
  stunt: { id: 'stunt', name: 'Media stunt', icon: 'megaphone', cost: 1, hint: 'High risk, high attention', kind: 'instant' },
  launch: { id: 'launch', name: 'Policy launch', icon: 'edit', cost: 1, hint: 'Once a year. Costs money, builds credibility', kind: 'instant' },
};

const JOIN_ACTIONS: ActionId[] = ['doorknock', 'rally', 'localmedia', 'post', 'fundraise', 'endorse', 'interview', 'debate', 'issue', 'leader_meet', 'faction', 'motion', 'deal', 'challenge'];
const FOUND_ACTIONS: ActionId[] = ['doorknock', 'rally', 'localmedia', 'post', 'fundraise', 'endorse', 'recruit', 'stunt', 'launch', 'interview', 'debate', 'issue', 'deal'];

/** Multipliers by background, so the starting profile matters. */
const BG_BONUS: Partial<Record<Background, Partial<Record<ActionId, number>>>> = {
  teacher: { doorknock: 1.2 },
  farmer: { doorknock: 1.15, rally: 1.1 },
  business: { fundraise: 1.6, endorse: 1.1 },
  activist: { rally: 1.35, post: 1.2, stunt: 1.3 },
  doctor: { localmedia: 1.2, doorknock: 1.1 },
  journalist: { localmedia: 1.5, post: 1.2 },
  union: { endorse: 1.3, doorknock: 1.1 },
  lawyer: { fundraise: 1.2 },
  economist: { launch: 1.3 },
};
const bgMult = (s: GameState, id: ActionId) => BG_BONUS[s.player.background]?.[id] ?? 1;

export const fmtK = (g: Pick<GameState, 'country'>, v: number) => `${g.country.currency}${Math.round(v)}k`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const ordinal = (n: number) => (n === 1 ? 'first' : n === 2 ? 'second' : n === 3 ? 'third' : `${n}th`);

// ------------------------------------------------------------------ stats helpers

function snap(s: GameState): Record<StatKey, number> {
  const c = s.career;
  const r = s.player.ratings;
  return { local: c.localSupport, favour: c.partyFavour, funds: c.funds, media: c.mediaAttention, recognition: r.recognition, trust: r.trust, competence: r.competence, likeability: r.likeability, member: c.memberSupport, mp: c.mpSupport };
}

function diff(a: Record<StatKey, number>, b: Record<StatKey, number>) {
  return (Object.keys(a) as StatKey[])
    .map((key) => ({ key, label: STAT_LABELS[key], value: round(b[key] - a[key], 1) }))
    .filter((d) => Math.abs(d.value) >= 0.1);
}

function settle(s: GameState) {
  const c = s.career;
  const r = s.player.ratings;
  c.localSupport = round(clamp(c.localSupport, 0, 100), 1);
  c.partyFavour = round(clamp(c.partyFavour, 0, 100), 1);
  c.funds = round(clamp(c.funds, 0, 9999), 1);
  c.mediaAttention = round(clamp(c.mediaAttention, 0, 100), 1);
  c.memberSupport = round(clamp(c.memberSupport, 0, 100), 1);
  c.mpSupport = round(clamp(c.mpSupport, 0, 100), 1);
  r.trust = round(clamp(r.trust, 5, 95), 1);
  r.competence = round(clamp(r.competence, 5, 95), 1);
  r.likeability = round(clamp(r.likeability, 5, 95), 1);
  r.recognition = round(clamp(r.recognition, 0, 99), 1);
}

/** Gains shrink as a stat fills up. */
const up = (cur: number, amt: number, ceiling = 100) => amt * Math.max(0.25, 1 - cur / (ceiling * 1.3));

function note(s: GameState, text: string, tone: Tone = 'neutral') {
  s.career.log.unshift({ t: s.t, text, tone });
  s.career.log = s.career.log.slice(0, 40);
}

function bump(s: GameState, v: number) {
  if (s.career.path !== 'found') return;
  const id = s.playerPartyId;
  s.momentum[id] = round(clamp((s.momentum[id] ?? 0) + v, 0, 2), 3);
}

const isMP = (s: GameState) => s.career.parliamentSeat;
const hasStanding = (s: GameState) => s.rung === 'candidate' || s.rung === 'leader' || s.rung === 'head' || isMP(s);

/** Seasons until the Spring tick of the next general election (0 when due now). */
export function seasonsToElection(g: GameState): number {
  if (electionDue(g)) return 0;
  const spring = g.t - (g.t % 2);
  return Math.max(0, spring + 2 * (g.gov.nextElectionYear - g.year) - g.t);
}

function labelAt(g: GameState, tick: number): string {
  const y = g.year + Math.floor(tick / 2) - Math.floor(g.t / 2);
  return `${tick % 2 === 0 ? 'Spring' : 'Autumn'} ${y}`;
}

export function slateTarget(g: GameState) {
  return Math.max(8, g.country.regions.length * 4);
}

export const SERIOUS_POLL = 5;

// ------------------------------------------------------------------ action availability

export interface ActionState {
  spec: ActionSpec;
  blocked?: string;
}

export function availableActions(g: GameState): ActionState[] {
  const ids = g.career.path === 'found' ? FOUND_ACTIONS : JOIN_ACTIONS;
  return ids.map((id) => ({ spec: ACTIONS[id], blocked: blockedReason(g, id) }));
}

export function blockedReason(g: GameState, id: ActionId): string | undefined {
  const spec = ACTIONS[id];
  const c = g.career;
  const f = c.flags;
  if (g.phase !== 'career') return 'Not available now';
  if (c.ap < spec.cost) return spec.cost > 1 ? `Needs ${spec.cost} action points` : 'No action points left';
  if (cx(g).pendingEvent) return 'Deal with the pending event first';
  switch (id) {
    case 'rally':
      if (c.funds < RALLY_COST) return `Needs ${fmtK(g, RALLY_COST)} in funds`;
      break;
    case 'recruit':
      if (c.funds < RECRUIT_COST) return `Needs ${fmtK(g, RECRUIT_COST)} in funds`;
      break;
    case 'launch':
      if (c.funds < LAUNCH_COST) return `Needs ${fmtK(g, LAUNCH_COST)} in funds`;
      if (f[`launch_${g.year}`]) return 'Already launched policy this year';
      break;
    case 'endorse':
      if (!endorsementTargets(g).length) return 'No one left to ask';
      break;
    case 'interview':
      if (c.mediaAttention < 10 && g.player.ratings.recognition < 12) return 'No journalist returns your calls yet';
      break;
    case 'debate': {
      if (!hasStanding(g)) return 'Only candidates and leaders are invited';
      if (seasonsToElection(g) > 2) return 'No election within a year';
      if (g.career.path === 'found' && (latestPoll(g)[g.playerPartyId] ?? 0) < SERIOUS_POLL) return `Broadcasters want ${SERIOUS_POLL}% in the polls first`;
      if (f[`debate_done_${g.t}`]) return 'Already debated this season';
      break;
    }
    case 'issue':
      if (openIssue(g)) return 'Resolve the open issue first';
      break;
    case 'leader_meet':
      if (!leaderOf(g, g.playerPartyId)) return 'No leader to meet';
      break;
    case 'motion':
      if (f[`motion_done_${g.t}`]) return 'Already voted this season';
      break;
    case 'challenge': {
      const st = challengeStatus(g);
      if (!st.ok) return st.reason;
      break;
    }
  }
  return undefined;
}

export const openIssue = (g: GameState): LocalIssue | undefined => g.career.localIssues.find((i) => !i.resolved);

// ------------------------------------------------------------------ perform helper

const RALLY_COST = 3;
const RECRUIT_COST = 5;
const LAUNCH_COST = 4;

function perform(id: ActionId, fn: (s: GameState, rng: Rng, m: number) => { text: string; tone?: Tone }): ActionResult | null {
  const g0 = getGame();
  const spec = ACTIONS[id];
  if (!g0 || blockedReason(g0, id)) return null;
  const before = snap(g0);
  let out: { text: string; tone: Tone } = { text: '', tone: 'neutral' };
  update((s) => {
    s.career.ap -= spec.cost;
    const rng = makeRng(s.seed, `${id}-${s.t}-${s.career.ap}`);
    out = { tone: 'neutral', ...fn(s, rng, bgMult(s, id)) };
    settle(s);
    note(s, `${spec.name}. ${out.text}`, out.tone);
  });
  return { id, title: spec.name, text: out.text, tone: out.tone, deltas: diff(before, snap(getGame())) };
}

const TOPICS = ['the bus timetable', 'waiting lists', 'rents', 'the closing post office', 'broadband', 'the bin charges', 'school places', 'flooding on the main road', 'parking', 'the cost of the weekly shop'];

export function runAction(id: ActionId): ActionResult | null {
  switch (id) {
    case 'doorknock':
      return perform(id, (s, rng, m) => {
        const doors = rng.int(140, 260);
        const c = s.career;
        c.localSupport += up(c.localSupport, rng.range(2.6, 4.4) * m);
        s.player.ratings.recognition += up(s.player.ratings.recognition, rng.range(0.7, 1.5));
        s.player.ratings.likeability += rng.range(0, 0.5);
        bump(s, 0.03);
        return { text: `${doors} doors across ${homeRegion(s).name}. Most people wanted to talk about ${rng.pick(TOPICS)}.`, tone: 'good' };
      });
    case 'rally':
      return perform(id, (s, rng, m) => {
        const c = s.career;
        const turnout = Math.round(rng.range(55, 130) * (0.5 + c.localSupport / 60 + s.player.ratings.recognition / 90));
        const thin = turnout < 60;
        const k = thin ? 0.5 : 1;
        c.funds -= RALLY_COST;
        c.localSupport += up(c.localSupport, rng.range(3.2, 5.8) * m * k);
        c.mediaAttention += rng.range(3, 5.5) * k;
        s.player.ratings.recognition += up(s.player.ratings.recognition, rng.range(1.4, 3) * k);
        if (thin) s.player.ratings.likeability -= 0.4;
        bump(s, thin ? 0.02 : 0.09);
        return { text: thin ? `About ${turnout} people turned up to a hall that holds three times that. The local paper noticed.` : `${turnout} people in the hall and a clip on the evening bulletin.`, tone: thin ? 'bad' : 'good' };
      });
    case 'localmedia':
      return perform(id, (s, rng, m) => {
        const c = s.career;
        c.mediaAttention += rng.range(3.5, 6) * m;
        s.player.ratings.recognition += up(s.player.ratings.recognition, rng.range(1, 2.4) * m);
        c.localSupport += rng.range(0.8, 1.8);
        s.player.ratings.trust += rng.range(0, 0.8);
        bump(s, 0.05);
        return { text: rng.pick(['A ten-minute slot on regional radio, then a photo in the weekly paper.', 'The morning show asked about your background and gave you a clear run.', 'The local paper ran your op-ed beside a letter from an angry reader.']), tone: 'good' };
      });
    case 'fundraise':
      return perform(id, (s, rng, m) => {
        const c = s.career;
        const raised = round(rng.range(4, 8) * m * (1 + c.localSupport / 200 + c.partyFavour / 400), 1);
        c.funds += raised;
        c.partyFavour += rng.range(0, 0.5);
        if (rng.chance(0.12)) {
          s.player.ratings.trust -= 1.2;
          return { text: `Raised ${fmtK(s, raised)}. One donor wanted a word about a planning application, and people noticed.`, tone: 'bad' };
        }
        bump(s, 0.03);
        return { text: `Raised ${fmtK(s, raised)} from dinners, a raffle and a few larger cheques.`, tone: 'good' };
      });
    case 'endorse':
      return perform(id, (s, rng, m) => {
        const targets = endorsementTargets(s);
        const best = targets[0];
        const p = clamp(0.3 + best.fit * 0.45 + s.career.localSupport / 300 + s.career.partyFavour / 400, 0.1, 0.9) * (m > 1 ? 1.08 : 1);
        if (rng.chance(p)) {
          s.career.endorsements.push(best.name);
          s.career.localSupport += up(s.career.localSupport, rng.range(2, 4));
          s.career.mediaAttention += rng.range(2, 4);
          s.player.ratings.trust += 0.8;
          s.player.ratings.recognition += up(s.player.ratings.recognition, 1.2);
          if (best.id === 'business') s.career.funds += rng.range(3, 6);
          bump(s, 0.06);
          return { text: `${best.name} will back you. They will say so publicly.`, tone: 'good' };
        }
        s.career.mediaAttention += 0.5;
        return { text: `${best.name} listened politely and said they were not ready to choose sides.`, tone: 'neutral' };
      });
    case 'recruit':
      return perform(id, (s, rng) => {
        const n = rng.int(2, 4);
        s.career.funds -= RECRUIT_COST;
        s.career.candidates += n;
        s.career.mediaAttention += 0.8;
        s.career.localSupport += 0.8;
        bump(s, 0.06);
        return { text: `${n} more people agreed to stand for you. ${s.career.candidates} of ${slateTarget(s)} on the slate.`, tone: 'good' };
      });
    case 'stunt':
      return perform(id, (s, rng, m) => {
        const c = s.career;
        const backfire = rng.chance(0.25);
        c.funds = Math.max(0, c.funds - 1);
        c.mediaAttention += rng.range(6, 10) * m;
        s.player.ratings.recognition += up(s.player.ratings.recognition, rng.range(2, 4));
        if (backfire) {
          s.player.ratings.trust -= 2;
          s.player.ratings.likeability -= 1.5;
          bump(s, -0.04);
          return { text: 'The stunt got coverage, but mostly as an example of unserious politics.', tone: 'bad' };
        }
        s.player.ratings.likeability += 0.5;
        bump(s, 0.14);
        return { text: rng.pick(['You delivered the party leaflet to the minister’s own front door, with a camera crew.', 'A one-person march to the departmental headquarters made the evening news.', 'You turned a closed-down clinic into a pop-up surgery for a day.']), tone: 'good' };
      });
    case 'launch':
      return perform(id, (s, rng, m) => {
        const c = s.career;
        c.funds -= LAUNCH_COST;
        c.flags[`launch_${s.year}`] = true;
        c.mediaAttention += rng.range(4, 6);
        s.player.ratings.recognition += up(s.player.ratings.recognition, rng.range(1.5, 2.5));
        s.player.ratings.trust += 1;
        s.player.ratings.competence += rng.range(0.8, 1.6) * m;
        c.localSupport += 1;
        bump(s, 0.12);
        return { text: 'A costed policy paper, a launch at a hotel function room, and one hard question you answered well.', tone: 'good' };
      });
  }
  return null;
}

// ------------------------------------------------------------------ endorsements

const ENDORSERS: { id: string; name: string; fit: (s: GameState) => number }[] = [
  { id: 'union', name: 'The local trade union branch', fit: (s) => clamp(-s.player.beliefs.economy / 80 + (s.player.background === 'union' ? 0.5 : 0), -0.4, 1) },
  { id: 'business', name: 'The chamber of commerce', fit: (s) => clamp(s.player.beliefs.economy / 80 + (s.player.background === 'business' ? 0.5 : 0), -0.4, 1) },
  { id: 'paper', name: 'The local newspaper’s editorial board', fit: (s) => clamp((s.player.ratings.competence - 40) / 40 + s.career.mediaAttention / 200, 0, 1) },
  { id: 'farm', name: 'The farmers’ association', fit: (s) => clamp((s.player.background === 'farmer' ? 0.7 : 0) + s.player.beliefs.foreign / 300 + s.player.beliefs.climate / 300, -0.2, 1) },
  { id: 'residents', name: 'The residents’ federation', fit: (s) => clamp(s.career.localSupport / 70, 0, 1) },
];

export function endorsementTargets(g: GameState) {
  return ENDORSERS.filter((e) => !g.career.endorsements.includes(e.name))
    .map((e) => ({ id: e.id, name: e.name, fit: e.fit(g) }))
    .sort((a, b) => b.fit - a.fit);
}

// ------------------------------------------------------------------ conversations and meetings

export function startConvAction(id: 'interview' | 'debate' | 'leader_meet'): boolean {
  const g = getGame();
  if (blockedReason(g, id)) return false;
  const cost = ACTIONS[id].cost;
  update((s) => {
    s.career.ap -= cost;
    if (id === 'debate') s.career.flags[`debate_done_${s.t}`] = true;
  });
  const s = getGame();
  if (id === 'interview') startInterview({ returnTo: 'career' });
  else if (id === 'debate') startDebate({ returnTo: 'career', title: `${cap(s.country.titles.legislature)} election debate` });
  else {
    const leader = leaderOf(s, s.playerPartyId);
    if (leader) startMeeting({ returnTo: 'career', characterId: leader.id, purpose: leaderPurpose(s) });
  }
  return true;
}

export function leaderPurpose(g: GameState): string {
  switch (g.rung) {
    case 'member':
    case 'councillor':
      return 'Ask the leader to back you for selection as a candidate at the next general election';
    case 'candidate':
      return 'Ask for the leader’s help in your constituency campaign';
    case 'backbencher':
      return 'Make the case for a place on the front bench';
    case 'frontbench':
      return 'Press for a bigger brief and a role in the next government';
    default:
      return 'Discuss your future in the party';
  }
}

/** Private meeting with any colleague or rival. Costs one action point. */
export function meetCharacter(characterId: string, purpose: string, returnTo = 'career'): boolean {
  const g = getGame();
  if (g.career.ap < 1 || !g.characters.some((c) => c.id === characterId)) return false;
  update((s) => {
    s.career.ap -= 1;
  });
  startMeeting({ returnTo, characterId, purpose });
  return true;
}

export function dealPartners(g: GameState) {
  const ally = g.characters.find((c) => c.id === 'ally-1' && c.active);
  const list = [...(ally ? [ally] : []), ...rivals(g)];
  return list.map((c) => ({
    character: c,
    purpose:
      c.role === 'rival'
        ? 'Find out whether they will back you, stand against you or stay out of it, and what it would cost'
        : g.rung === 'member' || g.rung === 'councillor' || g.rung === 'candidate'
          ? 'Ask them to speak for you at the selection convention, in return for your support on their own priorities'
          : 'Line up quiet backing among elected members for a future leadership bid',
  }));
}

// ------------------------------------------------------------------ factions

export function joinFaction(id: string): ActionResult | null {
  const g0 = getGame();
  const f = g0.factions.find((x) => x.id === id);
  if (!f || g0.career.factionId === id) return null;
  return perform('faction', (s, rng) => {
    const old = s.factions.find((x) => x.id === s.career.factionId);
    const target = s.factions.find((x) => x.id === id)!;
    const lead = s.characters.find((c) => c.id === target.leaderId);
    const other = s.factions.find((x) => x.id !== id);
    const otherLead = s.characters.find((c) => c.id === other?.leaderId);
    const oldLead = s.characters.find((c) => c.id === old?.leaderId);
    s.career.factionId = id;
    s.career.memberSupport += 2;
    if (isMP(s)) s.career.mpSupport += 1.5;
    if (old) {
      s.career.partyFavour -= 2;
      if (oldLead) oldLead.relationship = clamp(oldLead.relationship - 10, -100, 100);
    }
    if (lead) {
      lead.relationship = clamp(lead.relationship + 14, -100, 100);
      remember(s, lead.id, `${s.year}: ${s.player.name} joined ${target.name}`);
    }
    if (otherLead && !old) {
      otherLead.relationship = clamp(otherLead.relationship - rng.int(4, 8), -100, 100);
      remember(s, otherLead.id, `${s.year}: ${s.player.name} threw in with ${target.name}`);
    }
    return { text: `You joined ${target.name}. ${lead ? `${lead.name} will count on your vote.` : ''}`, tone: 'good' };
  });
}

// ------------------------------------------------------------------ motions

export interface Motion {
  id: string;
  title: string;
  detail: string;
  belief: BeliefKey;
  /** which pole of the belief the motion pushes towards */
  pole: -1 | 1;
  /** what the leadership wants */
  line: 'support' | 'oppose';
  where: string;
}

const MOTIONS: Omit<Motion, 'line' | 'where' | 'id'>[] = [
  { title: 'Ring-fence carbon tax receipts for home retrofits', detail: 'Money raised from carbon charges goes only to insulation grants and heat pumps.', belief: 'climate', pole: -1 },
  { title: 'Cap annual rent increases', detail: 'A national limit on rent rises, with penalties for landlords who breach it.', belief: 'economy', pole: -1 },
  { title: 'Cut the corporate tax rate to attract investment', detail: 'A lower headline rate, paid for by slower growth in current spending.', belief: 'economy', pole: 1 },
  { title: 'Tighten asylum processing rules', detail: 'Faster decisions, fewer appeals and a shorter list of safe countries.', belief: 'immigration', pole: 1 },
  { title: 'Open work visas for health staff', detail: 'A fast-track route for nurses, doctors and care workers from abroad.', belief: 'immigration', pole: -1 },
  { title: 'Ratify a new trade agreement with a large partner', detail: 'Cheaper imports and new export markets, with a sovereignty argument attached.', belief: 'foreign', pole: -1 },
  { title: 'Raise defence spending by a fifth', detail: 'A larger budget for the armed forces and cyber defence over three years.', belief: 'foreign', pole: 1 },
  { title: 'Extend paid parental leave', detail: 'Additional weeks of paid leave, shared between parents.', belief: 'social', pole: -1 },
  { title: 'Protect religious ethos in state-funded schools', detail: 'A guarantee on admissions and curriculum for faith schools.', belief: 'social', pole: 1 },
  { title: 'Bring the rail network into public ownership', detail: 'The state takes over the operating franchise at the end of the current contract.', belief: 'economy', pole: -1 },
  { title: 'Freeze public sector recruitment', detail: 'No net new posts for two years outside frontline health and policing.', belief: 'economy', pole: 1 },
  { title: 'Ban new fossil fuel exploration licences', detail: 'No more licences for oil and gas exploration in national waters.', belief: 'climate', pole: -1 },
];

function partyPosition(s: GameState, b: BeliefKey): number {
  const p = playerParty(s);
  if (b === 'economy') return p.econ;
  if (b === 'social') return p.social;
  if (b === 'immigration') return p.social * 0.8;
  if (b === 'climate') return -p.econ * 0.1 + p.social * 0.6;
  return p.econ * 0.3 + p.social * 0.4;
}

export function currentMotion(g: GameState): Motion {
  const rng = makeRng(g.seed, `motion-${g.t}`);
  const m = rng.pick(MOTIONS);
  const pos = partyPosition(g, m.belief);
  const line: Motion['line'] = Math.abs(pos) < 8 ? (rng.chance(0.5) ? 'support' : 'oppose') : pos * m.pole > 0 ? 'support' : 'oppose';
  const mp = isMP(g);
  return { ...m, id: `${g.t}-${m.title}`, line, where: mp ? `${cap(g.country.titles.legislatureShort)} party meeting` : `${playerParty(g).short} branch conference` };
}

export function takePosition(stance: 'follow' | 'break'): ActionResult | null {
  return perform('motion', (s, rng) => {
    const m = currentMotion(s);
    const c = s.career;
    const mine = s.player.beliefs[m.belief] * m.pole; // > 0: you agree with the motion
    const wouldSupport = mine > 0;
    const votedSupport = stance === 'follow' ? m.line === 'support' : m.line !== 'support';
    const hypocrite = votedSupport !== wouldSupport && Math.abs(mine) > 25;
    c.flags[`motion_done_${s.t}`] = true;
    const leader = leaderOf(s, s.playerPartyId);
    if (stance === 'follow') {
      c.partyFavour += rng.range(4, 6);
      c.memberSupport -= 0.6;
      if (isMP(s)) c.mpSupport += 1;
      if (hypocrite) s.player.ratings.trust -= 1.5;
      if (leader) leader.relationship = clamp(leader.relationship + 3, -100, 100);
      return { text: `You voted with the leadership and ${m.line === 'support' ? 'for' : 'against'} the motion on ${m.title.toLowerCase()}.${hypocrite ? ' Some noticed it was not what you used to say.' : ''}`, tone: hypocrite ? 'neutral' : 'good' };
    }
    const k = leader ? 1 - leader.relationship / 250 : 1;
    c.partyFavour -= rng.range(4, 7) * k;
    c.memberSupport += rng.range(2, 3.5);
    c.mediaAttention += rng.range(1.5, 3);
    s.player.ratings.recognition += up(s.player.ratings.recognition, 1);
    if (!hypocrite) s.player.ratings.trust += 1;
    if (leader) {
      leader.relationship = clamp(leader.relationship - 5, -100, 100);
      remember(s, leader.id, `${s.year}: ${s.player.name} broke the whip on "${m.title.slice(0, 60)}"`);
    }
    return { text: `You broke with the leadership on ${m.title.toLowerCase()}. The members liked it more than the whips did.`, tone: 'neutral' };
  });
}

// ------------------------------------------------------------------ social post

export interface PostOutcome {
  reach: number;
  reception: number;
  verdict: string;
  deltas: { trust: number; competence: number; likeability: number; recognition: number };
  replies: { name: string; handle: string; text: string; stance: 'for' | 'against' | 'mixed' }[];
  offline: boolean;
  result: ActionResult;
}

export const PLATFORMS = [
  { id: 'microblog', label: 'Short post' },
  { id: 'photo', label: 'Photo and caption' },
  { id: 'video', label: 'Video caption' },
];

type PostAI = Omit<PostOutcome, 'offline' | 'result'>;

export async function postToSocial(text: string, platform: string): Promise<PostOutcome | null> {
  const g0 = getGame();
  const body = text.trim();
  if (body.length < 8 || blockedReason(g0, 'post')) return null;
  const setBusy = useStore.getState().setBusy;
  setBusy('post');
  try {
    const { data, offline } = await withFallback<PostAI>(
      () => api<PostAI>('/career/post', { context: aiContext(g0), text: body, platform, career: { rung: g0.rung, local_support: g0.career.localSupport, media_attention: g0.career.mediaAttention } }),
      () => scorePostOffline(g0, body),
    );
    const before = snap(g0);
    update((s) => {
      s.career.ap -= ACTIONS.post.cost;
      const reach = clamp(data.reach ?? 30, 0, 100);
      const rec = clamp(data.reception ?? 0, -10, 10);
      const d = data.deltas ?? { trust: 0, competence: 0, likeability: 0, recognition: 0 };
      s.player.ratings.recognition += up(s.player.ratings.recognition, (reach / 100) * 2.6 * bgMult(s, 'post')) + clamp(d.recognition ?? 0, -1, 3);
      s.career.localSupport += rec * 0.3;
      s.career.mediaAttention += (reach / 100) * 2.2 + Math.max(0, rec) * 0.2;
      s.player.ratings.trust += clamp(d.trust ?? 0, -3, 3);
      s.player.ratings.competence += clamp(d.competence ?? 0, -3, 3);
      s.player.ratings.likeability += clamp(d.likeability ?? 0, -3, 3);
      bump(s, Math.max(-0.05, (reach / 100) * 0.14 + rec * 0.01));
      if (rec <= -5 && s.career.mediaAttention > 25) addNews(s, 'Social media', `${s.player.name} faces backlash over a post`, 'bad');
      else if (rec >= 6 && reach >= 60) addNews(s, 'Social media', `A post from ${s.player.name} travels far`, 'good');
      settle(s);
      note(s, `Posted: “${body.slice(0, 60)}${body.length > 60 ? '…' : ''}” Reach ${Math.round(reach)}, reception ${rec > 0 ? '+' : ''}${rec}.`, rec >= 2 ? 'good' : rec <= -2 ? 'bad' : 'neutral');
    });
    const result: ActionResult = { id: 'post', title: 'Social media post', text: data.verdict, tone: data.reception >= 2 ? 'good' : data.reception <= -2 ? 'bad' : 'neutral', deltas: diff(before, snap(getGame())), offline };
    return { ...data, offline, result };
  } finally {
    setBusy(null);
  }
}

function scorePostOffline(g: GameState, text: string): PostAI {
  const rng = makeRng(g.seed, `post-${g.t}-${text.length}`);
  const words = text.split(/\s+/).filter(Boolean).length;
  const caps = (text.match(/[A-Z]/g) ?? []).length / Math.max(1, text.length);
  const excl = (text.match(/!/g) ?? []).length;
  const numbers = /\d/.test(text);
  const region = text.toLowerCase().includes(homeRegion(g).name.toLowerCase());
  const insult = /\b(idiot|stupid|moron|corrupt|liar|scum|clown|useless)\b/i.test(text);
  const concrete = /\b(will|because|plan|cost|jobs|homes|hospital|school|bus|rent|tax)\b/i.test(text);
  const reach = clamp(18 + Math.min(words, 40) * 0.5 + (numbers ? 6 : 0) + (region ? 10 : 0) + g.career.mediaAttention * 0.3 + rng.range(0, 14) + (insult ? 12 : 0), 5, 95);
  let reception = (concrete ? 3 : 0) + (region ? 2 : 0) + (numbers ? 1 : 0) - (insult ? 6 : 0) - (caps > 0.25 ? 3 : 0) - Math.max(0, excl - 2) + rng.range(-1.5, 1.5);
  if (words < 6) reception -= 1;
  reception = round(clamp(reception, -10, 10), 0);
  const verdict = insult
    ? 'It will travel, but for the wrong reasons. Attacks on people read as temper, not leadership.'
    : concrete && (numbers || region)
      ? 'Specific and local, which is why it should land. A named place or a number gives people something to repeat.'
      : words < 10
        ? 'Too thin to stick. Say what you would do and for whom.'
        : 'Reasonable, but it could be about anyone. Add a place, a number or a promise.';
  const names = makeNames(g.country.id, rng, 4);
  const handle = (n: string) => `@${n.toLowerCase().replace(/[^a-z]+/g, '_')}`;
  const pool: PostAI['replies'] =
    reception >= 2
      ? [
          { name: names[0], handle: handle(names[0]), text: 'About time someone said this out loud.', stance: 'for' },
          { name: names[1], handle: handle(names[1]), text: 'Fine words. Will you still say it after the election?', stance: 'mixed' },
          { name: names[2], handle: handle(names[2]), text: 'Shared this in the residents’ group.', stance: 'for' },
          { name: names[3], handle: handle(names[3]), text: 'Where is the money coming from?', stance: 'against' },
        ]
      : [
          { name: names[0], handle: handle(names[0]), text: 'Same line from every politician. Say something new.', stance: 'against' },
          { name: names[1], handle: handle(names[1]), text: 'Not convinced, but at least you showed up.', stance: 'mixed' },
          { name: names[2], handle: handle(names[2]), text: 'Who is this?', stance: 'against' },
          { name: names[3], handle: handle(names[3]), text: 'Fair point on the basics.', stance: 'for' },
        ];
  return {
    reach: round(reach, 0),
    reception,
    verdict,
    deltas: { trust: insult ? -2 : concrete ? 1 : 0, competence: concrete ? 1 : 0, likeability: insult ? -2 : reception > 2 ? 1 : 0, recognition: reach > 50 ? 1 : 0 },
    replies: pool,
  };
}

// ------------------------------------------------------------------ local issues

function fallbackIssues(region: string, currency: string, council: string): { title: string; description: string; options: { label: string; detail: string }[] }[] {
  return [
    {
      title: `${region} emergency department downgrade`,
      description: `The health authority proposes to turn the emergency department in ${region} into a daytime urgent care unit. Managers cite staffing; 70,000 people live within its catchment and the nearest alternative is 45 minutes away.`,
      options: [
        { label: 'Fight the downgrade', detail: 'Popular locally, but you will be accused of ignoring the clinical case.' },
        { label: 'Back a phased review with guarantees', detail: 'Keeps you credible with the health service, but looks like a fudge.' },
        { label: 'Accept the clinical case', detail: 'Sound on safety, bruising on the doorsteps.' },
      ],
    },
    {
      title: 'Wind farm planning application',
      description: `A developer wants to put 14 turbines on ridge land outside ${region}. It would power about 30,000 homes and pay a community fund, but a residents’ group says it will ruin the view and affect house prices.`,
      options: [
        { label: 'Oppose it', detail: 'Wins the neighbours, costs you with climate-minded voters and the party’s energy policy.' },
        { label: 'Support it with a bigger community benefit', detail: 'Pragmatic, and likely to anger the most vocal objectors.' },
        { label: 'Say the decision belongs to the planning authority', detail: 'Safe, but you will be called evasive.' },
      ],
    },
    {
      title: 'Factory shutdown announced',
      description: `A components plant employing 420 people in ${region} will close within six months as production moves overseas. The union wants an emergency taskforce; the company says the decision is final.`,
      options: [
        { label: 'Demand state intervention', detail: 'Strong with the workforce, expensive and hard to deliver.' },
        { label: 'Push for a retraining and local investment package', detail: 'Realistic, but it concedes the closure.' },
        { label: 'Leave it to the company and the union', detail: 'Avoids false promises, looks absent.' },
      ],
    },
    {
      title: 'Asylum accommodation centre proposed',
      description: `The government wants to house 200 people at a disused barracks near ${region}. Local schools and GP practices are already stretched, and a public meeting this week has drawn a large crowd.`,
      options: [
        { label: 'Oppose the location', detail: 'Reflects the loudest voices, but risks being cast as hostile.' },
        { label: 'Accept it if services are funded first', detail: 'Reasonable, and will satisfy neither side fully.' },
        { label: 'Back the plan and defend it publicly', detail: 'Principled, with a real risk on the doorsteps.' },
      ],
    },
    {
      title: 'The bypass that never gets built',
      description: `Traffic through ${region} town centre has doubled since the last plan was shelved. A new route would cut through farmland and cost an estimated ${currency}90 million, which the ${council} cannot fund alone.`,
      options: [
        { label: 'Campaign for the bypass', detail: 'Popular with commuters, hard on the affected landowners.' },
        { label: 'Prefer cheaper traffic calming and better buses', detail: 'Cheaper and greener, and slower to deliver.' },
        { label: 'Call for a fresh study first', detail: 'Cautious, and exactly what people say they are sick of.' },
      ],
    },
    {
      title: 'Data centre asks for a grid connection',
      description: `A technology company proposes a large data centre near ${region}. It promises 150 jobs, but it would take a significant share of local grid capacity and delay new housing connections.`,
      options: [
        { label: 'Welcome the investment', detail: 'Jobs now, with a bill for the grid later.' },
        { label: 'Make homes come first', detail: 'Popular, and the company may walk.' },
        { label: 'Back it only with its own power supply', detail: 'Sensible, and technically complicated to explain.' },
      ],
    },
  ];
}

export async function generateLocalIssue(): Promise<LocalIssue | null> {
  const g0 = getGame();
  if (blockedReason(g0, 'issue')) return null;
  const setBusy = useStore.getState().setBusy;
  setBusy('issue');
  try {
    const region = homeRegion(g0).name;
    const recent = g0.career.localIssues.slice(-5).map((i) => i.title);
    const { data } = await withFallback<{ title: string; description: string; options: { label: string; detail: string }[] }>(
      () => api('/career/issue', { context: aiContext(g0), rung: RUNG_LABELS[g0.rung], region, recent_issues: recent }),
      () => {
        const all = fallbackIssues(region, g0.country.currency, g0.country.titles.council);
        const pool = all.filter((i) => !recent.includes(i.title));
        return makeRng(g0.seed, `issue-${g0.t}-${g0.career.localIssues.length}`).pick(pool.length ? pool : all);
      },
    );
    const issue: LocalIssue = {
      id: uid('issue'),
      title: data.title,
      description: data.description,
      options: data.options.slice(0, 4).map((o, i) => ({ id: `o${i}`, label: o.label, detail: o.detail ?? '' })),
    };
    update((s) => {
      s.career.ap -= ACTIONS.issue.cost;
      s.career.localIssues.push(issue);
      s.career.localIssues = s.career.localIssues.slice(-12);
      note(s, `A local issue lands on your desk: ${issue.title}.`, 'neutral');
    });
    return issue;
  } finally {
    setBusy(null);
  }
}

interface IssueOutcomeAI {
  outcome: string;
  local_support: number;
  party_favour: number;
  media: number;
  trust: number;
}

export async function resolveLocalIssue(issueId: string, choice: { optionId?: string; text?: string }): Promise<ActionResult | null> {
  const g0 = getGame();
  const issue = g0.career.localIssues.find((i) => i.id === issueId);
  if (!issue || issue.resolved) return null;
  const idx = issue.options.findIndex((o) => o.id === choice.optionId);
  const opt = idx >= 0 ? issue.options[idx] : undefined;
  const custom = choice.text?.trim();
  if (!opt && !custom) return null;
  const setBusy = useStore.getState().setBusy;
  setBusy('issue');
  try {
    const pp = playerParty(g0);
    const { data, offline } = await withFallback<IssueOutcomeAI>(
      () =>
        api<IssueOutcomeAI>('/career/issue-outcome', {
          context: aiContext(g0),
          issue: { title: issue.title, description: issue.description },
          position: opt ? { label: opt.label, detail: opt.detail } : null,
          custom_position: opt ? null : custom,
          party: { name: pp.name, econ: pp.econ, social: pp.social },
          beliefs: g0.player.beliefs,
          region: homeRegion(g0).name,
        }),
      () => {
        const rng = makeRng(g0.seed, `issue-out-${issueId}`);
        const table = [
          { l: 4, f: -2, m: 3, t: 0 },
          { l: 1.5, f: 0, m: 1, t: 1 },
          { l: -2, f: 2, m: 0.5, t: 0 },
        ];
        const row = idx >= 0 ? table[Math.min(idx, 2)] : { l: 1, f: -0.5, m: 2, t: 1 };
        return {
          outcome: opt ? `Your position on “${issue.title}” was reported locally. Opinion split roughly as you expected.` : `Your own line on “${issue.title}” got a hearing, mostly because it was not what people expected.`,
          local_support: round(row.l + rng.range(-1, 1), 1),
          party_favour: round(row.f + rng.range(-0.5, 0.5), 1),
          media: round(row.m + rng.range(0, 1.5), 1),
          trust: row.t,
        };
      },
    );
    const before = snap(g0);
    const label = opt?.label ?? `Own position: ${custom!.slice(0, 80)}`;
    update((s) => {
      const c = s.career;
      const i = c.localIssues.find((x) => x.id === issueId);
      if (!i) return;
      const media = clamp(data.media ?? 0, -5, 10);
      c.localSupport += clamp(data.local_support ?? 0, -10, 10);
      c.partyFavour += clamp(data.party_favour ?? 0, -8, 8);
      c.mediaAttention += media;
      s.player.ratings.trust += clamp(data.trust ?? 0, -5, 5);
      s.player.ratings.recognition += up(s.player.ratings.recognition, Math.max(0, media) * 0.15);
      i.resolved = { label, outcome: data.outcome };
      settle(s);
      note(s, `${i.title}: ${label.slice(0, 70)}. ${data.outcome}`, (data.local_support ?? 0) >= 1 ? 'good' : (data.local_support ?? 0) <= -1 ? 'bad' : 'neutral');
    });
    return { id: 'issue', title: issue.title, text: data.outcome, tone: data.local_support >= 1 ? 'good' : data.local_support <= -1 ? 'bad' : 'neutral', deltas: diff(before, snap(getGame())), offline };
  } finally {
    setBusy(null);
  }
}

// ------------------------------------------------------------------ career events

const FALLBACK_EVENTS: CareerEvent[] = [
  {
    id: 'f1',
    title: 'The leader’s office asks you to defend an unpopular decision',
    description: 'A cut in rural bus services has gone down badly. The whips would like someone local to go on regional radio and explain it. It would be you.',
    choices: [
      { label: 'Defend it loyally', detail: 'The leadership will remember it. Your neighbours will too.', effects: { party_favour: 6, local_support: -3, media: 3, trust: -1 } },
      { label: 'Defend it, but name what you would change', detail: 'A careful line that takes some courage.', effects: { party_favour: 2, trust: 1, competence: 1 } },
      { label: 'Decline politely', detail: 'Popular at home, noted at head office.', effects: { party_favour: -5, local_support: 2, trust: 2 } },
    ],
  },
  {
    id: 'f2',
    title: 'A rival briefs against you',
    description: 'A story appears saying you are “more interested in the cameras than the constituency”. The source is unnamed but the phrasing is familiar.',
    choices: [
      { label: 'Respond in public', detail: 'You get the attention, and the row.', effects: { media: 4, party_favour: -2, likeability: -1 } },
      { label: 'Say nothing and work harder', detail: 'Dignified. It takes time to pay off.', effects: { trust: 1, local_support: 2 } },
      { label: 'Confront them privately', detail: 'Earns respect from the people who hear about it.', effects: { party_favour: 2, media: -1 } },
    ],
  },
  {
    id: 'f3',
    title: 'The local paper asks about a donor',
    description: 'A reporter has found that a developer who gave to your campaign has an application before the council. You have declared the donation. The reporter wants to know whether you will abstain.',
    choices: [
      { label: 'Abstain and say why', detail: 'Clean, and slightly costly with the donor.', effects: { trust: 3, funds: -4 } },
      { label: 'Stay in the room and vote on the merits', detail: 'Defensible, and a story for a week.', effects: { trust: -2, media: 3, funds: 2 } },
      { label: 'Return the donation', detail: 'Expensive and unmistakable.', effects: { trust: 3, funds: -8, media: 2 } },
    ],
  },
  {
    id: 'f4',
    title: 'A union offers its backing, with strings',
    description: 'A large public sector union will put its members and its money behind you if you commit to oppose a planned pay freeze.',
    choices: [
      { label: 'Accept the terms', detail: 'Members and money now, a problem with the front bench later.', effects: { local_support: 4, funds: 8, party_favour: -3 } },
      { label: 'Accept the support, not the terms', detail: 'They may not like it. Neither will the front bench if they hear.', effects: { local_support: 2, funds: 3, trust: 1 } },
      { label: 'Politely refuse', detail: 'Independent, and poorer.', effects: { party_favour: 3, trust: 2 } },
    ],
  },
  {
    id: 'f5',
    title: 'A colleague asks for your support in a selection fight',
    description: 'A better-known colleague is in a contest for the same nomination as a friend of yours. They have asked you to speak for them at the convention.',
    choices: [
      { label: 'Back the better-known colleague', detail: 'The safe bet with the people who count.', effects: { party_favour: 5, likeability: -1 } },
      { label: 'Back your friend', detail: 'Loyal and risky.', effects: { party_favour: -3, trust: 2, local_support: 2 } },
      { label: 'Stay neutral', detail: 'Nobody can say you took a side. Nobody thanks you.', effects: { party_favour: 1 } },
    ],
  },
  {
    id: 'f6',
    title: 'Storm damage on your patch',
    description: 'Overnight flooding has cut off several roads and flooded a row of homes. Half the area’s elected representatives are at a party conference two hours away.',
    choices: [
      { label: 'Stay and organise volunteers', detail: 'You will be remembered for turning up.', effects: { local_support: 6, likeability: 2, funds: -2, party_favour: -2 } },
      { label: 'Lean on the council and the minister from the site', detail: 'Visible and productive.', effects: { media: 3, local_support: 3, competence: 1 } },
      { label: 'Stay at the conference and phone it in', detail: 'The whips like it. The street does not.', effects: { party_favour: 3, local_support: -4, trust: -1 } },
    ],
  },
];

export const pendingCareerEvent = (g: GameState): CareerEvent | undefined => cx(g).pendingEvent ?? undefined;

async function generateCareerEvent(): Promise<void> {
  const g0 = getGame();
  if (cx(g0).pendingEvent) return;
  const leader = leaderOf(g0, g0.playerPartyId);
  const { data } = await withFallback<{ title: string; description: string; choices: CareerEvent['choices'] }>(
    () =>
      api('/career/event', {
        context: aiContext(g0),
        rung: RUNG_LABELS[g0.rung],
        region: homeRegion(g0).name,
        party_leader: leader ? charBrief(leader) : null,
        rivals: rivals(g0).map(charBrief),
        recent_log: g0.career.log.slice(0, 5).map((l) => l.text),
        stats: { party_favour: g0.career.partyFavour, local_support: g0.career.localSupport, funds: g0.career.funds },
      }),
    () => {
      const rng = makeRng(g0.seed, `career-event-${g0.t}`);
      const last = g0.career.log.find((l) => l.text.startsWith('Event:'))?.text ?? '';
      const pool = FALLBACK_EVENTS.filter((e) => !last.includes(e.title));
      return rng.pick(pool);
    },
  );
  update((s) => {
    cx(s).pendingEvent = {
      id: uid('ev'),
      title: data.title,
      description: data.description,
      choices: data.choices.slice(0, 3).map((c) => ({ label: c.label, detail: c.detail ?? '', effects: c.effects ?? {} })),
    };
  });
}

export function resolveCareerEvent(choiceIdx: number): ActionResult | null {
  const g0 = getGame();
  const ev = cx(g0).pendingEvent;
  const ch = ev?.choices[choiceIdx];
  if (!ev || !ch) return null;
  const before = snap(g0);
  update((s) => {
    const e = ch.effects ?? {};
    const c = s.career;
    const r = s.player.ratings;
    c.partyFavour += clamp(e.party_favour ?? 0, -10, 10);
    c.localSupport += clamp(e.local_support ?? 0, -8, 8);
    c.mediaAttention += clamp(e.media ?? 0, -5, 10);
    c.funds += clamp(e.funds ?? 0, -10, 15);
    r.trust += clamp(e.trust ?? 0, -5, 5);
    r.competence += clamp(e.competence ?? 0, -5, 5);
    r.likeability += clamp(e.likeability ?? 0, -5, 5);
    cx(s).pendingEvent = null;
    settle(s);
    const net = (e.party_favour ?? 0) + (e.local_support ?? 0) + (e.trust ?? 0);
    note(s, `Event: ${ev.title}. You chose: ${ch.label}.`, net >= 3 ? 'good' : net <= -3 ? 'bad' : 'neutral');
  });
  return { id: 'event', title: ev.title, text: `You chose: ${ch.label}. ${ch.detail}`, tone: 'neutral', deltas: diff(before, snap(getGame())) };
}

// ------------------------------------------------------------------ leadership

export function challengeStatus(g: GameState): { ok: boolean; reason?: string; odds: number; label: string } {
  const r = g.player.ratings;
  const personal = (r.competence - 50) * 0.25 + (r.recognition - 40) * 0.1 + (r.likeability - 50) * 0.12 + (g.approval - 40) * 0.25;
  const pm = Math.max(2, g.career.mpSupport + personal * 0.6);
  const pmem = Math.max(2, g.career.memberSupport + personal * 0.5);
  const odds = round(((pm / (pm + 48) + pmem / (pmem + 50)) / 2) * 100, 0);
  const label = odds >= 52 ? 'Favourite' : odds >= 44 ? 'Even' : odds >= 34 ? 'Long shot' : 'Hopeless';
  const base = { odds, label };
  if (g.career.path === 'found') return { ok: false, reason: 'You lead this party', ...base };
  if (g.rung === 'leader' || g.rung === 'head') return { ok: false, reason: 'You already lead the party', ...base };
  if (!isMP(g) || !['backbencher', 'frontbench', 'minister'].includes(g.rung)) return { ok: false, reason: `Needs a seat in ${g.country.titles.legislatureShort}`, ...base };
  if (!leaderOf(g, g.playerPartyId)) return { ok: false, reason: 'No leader to challenge', ...base };
  if (g.career.flags[`challenged_${g.year}`]) return { ok: false, reason: 'You have already challenged this year', ...base };
  if (g.career.mpSupport < CHALLENGE_MIN || g.career.memberSupport < CHALLENGE_MIN) return { ok: false, reason: `Needs ${CHALLENGE_MIN}% among elected members and members (you have ${Math.round(g.career.mpSupport)}% and ${Math.round(g.career.memberSupport)}%)`, ...base };
  return { ok: true, ...base };
}

export const CHALLENGE_MIN = 25;

/** Runs a contest but keeps the player on their current screen so the result modal can be shown; closing it routes onward. */
function contest(kind: ContestResult['kind']): ContestResult {
  const back = getGame().screen;
  const res = runLeadershipContest(kind);
  update((s) => {
    s.screen = back;
  });
  return res;
}

export function challengeLeader(): ContestResult | null {
  const g = getGame();
  if (blockedReason(g, 'challenge')) return null;
  update((s) => {
    s.career.ap -= ACTIONS.challenge.cost;
    s.career.flags[`challenged_${s.year}`] = true;
  });
  return contest('challenge');
}

export function defendLeadership(): ContestResult | null {
  const g = getGame();
  if (!g.gov.challengeDue || (g.rung !== 'leader' && g.rung !== 'head')) return null;
  return contest('defence');
}

export function routeAfterContest() {
  const g = getGame();
  go(g.phase === 'government' ? 'briefing' : g.phase === 'opposition' ? 'opposition' : 'career');
}

// ------------------------------------------------------------------ ladder

export interface LadderStep {
  id: string;
  label: string;
  state: 'done' | 'current' | 'todo';
  note?: string;
}

const RUNG_ORDER = ['member', 'councillor', 'candidate', 'backbencher', 'frontbench', 'minister', 'leader', 'head'] as const;

export function ladder(g: GameState): LadderStep[] {
  const t = g.country.titles;
  if (g.career.path === 'found') {
    const poll = latestPoll(g)[g.playerPartyId] ?? 0;
    const steps: { id: string; label: string; done: boolean; note: string }[] = [
      { id: 'found', label: 'Found the party', done: true, note: '' },
      { id: 'slate', label: 'Recruit a slate', done: g.career.candidates >= slateTarget(g), note: `${g.career.candidates} of ${slateTarget(g)} candidates` },
      { id: 'poll', label: `${SERIOUS_POLL}% in the polls`, done: poll >= SERIOUS_POLL, note: `Polling ${poll.toFixed(1)}%. Broadcasters take you seriously above ${SERIOUS_POLL}%` },
      { id: 'seat', label: `Win a seat in ${t.legislatureShort}`, done: g.career.parliamentSeat, note: `Next general election ${g.gov.nextElectionYear}` },
      { id: 'head', label: t.headOfGov, done: g.rung === 'head', note: 'Lead the largest party and form a government' },
    ];
    const cur = steps.findIndex((x) => !x.done);
    return steps.map((x, i) => ({ id: x.id, label: x.label, state: x.done ? 'done' : i === cur ? 'current' : 'todo', note: i === cur ? x.note : undefined }));
  }
  const labels: Record<(typeof RUNG_ORDER)[number], string> = {
    member: 'Party member',
    councillor: cap(t.councillor),
    candidate: 'Selected candidate',
    backbencher: t.member,
    frontbench: 'Front bench',
    minister: t.minister,
    leader: 'Party leader',
    head: t.headOfGov,
  };
  const at = RUNG_ORDER.indexOf(g.rung as (typeof RUNG_ORDER)[number]);
  return RUNG_ORDER.map((id, i) => ({ id, label: labels[id], state: i < at ? 'done' : i === at ? 'current' : 'todo', note: i === at ? nextStep(g) : undefined }));
}

export function selectionScore(g: GameState): number {
  const c = g.career;
  return round(c.partyFavour * 0.5 + c.localSupport * 0.4 + (c.councilSeat ? 8 : 0) + c.endorsements.length * 2 + (c.factionId ? 3 : 0) + (g.player.ratings.recognition - 10) * 0.12, 1);
}

const SELECTION_THRESHOLD = 46;

export function selectionOutlook(g: GameState): { label: string; tone: 'pos' | 'neg' | 'faint' } {
  const d = selectionScore(g) - SELECTION_THRESHOLD;
  return d >= 6 ? { label: 'Likely', tone: 'pos' } : d >= -4 ? { label: 'Uncertain', tone: 'faint' } : { label: 'Unlikely', tone: 'neg' };
}

/** The convention is held in the Autumn before the election year. */
function conventionTick(g: GameState): number {
  return Math.max(g.t, g.t - (g.t % 2) + 2 * (g.gov.nextElectionYear - g.year) - 1);
}

export function nextStep(g: GameState): string {
  const t = g.country.titles;
  const c = g.career;
  const gy = g.gov.nextElectionYear;
  switch (g.rung) {
    case 'member':
    case 'councillor': {
      const sel = selectionOutlook(g);
      const local = g.rung === 'member' && c.nextLocal >= g.t ? `Win a council seat in the ${labelAt(g, c.nextLocal)} local elections, or ` : '';
      return cap(`${local}get selected as a candidate at the convention in ${labelAt(g, conventionTick(g))}. Selection outlook: ${sel.label.toLowerCase()}. Party favour and local support count most.`);
    }
    case 'candidate':
      return `Win your seat in the ${gy} ${t.legislature} election. Local support and recognition decide it.`;
    case 'backbencher':
      return `Earn a front-bench role: party favour 60 and competence 50 (now ${Math.round(c.partyFavour)} and ${Math.round(g.player.ratings.competence)}).`;
    case 'frontbench':
      return `Become a minister when your party governs, or challenge the leader with ${CHALLENGE_MIN}% among members and elected members.`;
    case 'minister':
      return `Challenge for the leadership with ${CHALLENGE_MIN}% among members and elected members, or wait for a vacancy.`;
    case 'leader':
      return 'Win a general election.';
    default:
      return '';
  }
}

export interface Upcoming {
  id: string;
  label: string;
  when: string;
  note?: string;
}

export function upcoming(g: GameState): Upcoming[] {
  const out: Upcoming[] = [];
  const standingLocal = g.rung === 'member' || g.rung === 'councillor' || g.rung === 'candidate' || g.career.path === 'found';
  if (standingLocal && g.career.nextLocal >= g.t) out.push({ id: 'local', label: `Local elections (${g.country.titles.council})`, when: labelAt(g, g.career.nextLocal), note: g.career.councilSeat ? 'You hold a seat' : 'You are standing' });
  if (g.career.path !== 'found' && !isMP(g) && !g.career.selected && (g.rung === 'member' || g.rung === 'councillor')) {
    out.push({ id: 'convention', label: 'Selection convention', when: labelAt(g, conventionTick(g)), note: `Outlook: ${selectionOutlook(g).label.toLowerCase()}` });
  }
  const by = core(g).byElectionAt;
  if (by !== undefined) out.push({ id: 'by', label: `By-election in ${homeRegion(g).name}`, when: labelAt(g, by), note: g.career.path === 'found' ? 'You are the candidate' : `Selection outlook: ${selectionOutlook(g).label.toLowerCase()}` });
  out.push({ id: 'general', label: `${cap(g.country.titles.legislature)} election`, when: seasonsToElection(g) === 0 ? 'Now' : labelAt(g, g.t + seasonsToElection(g)), note: hasStanding(g) ? 'You will stand' : 'You are not yet standing' });
  return out;
}

export interface CareerGoal {
  title: string;
  detail: string;
  /** progress towards the thing that decides it */
  meter?: { label: string; value: number; target: number; decimals?: number };
  /** seasons until the deciding event, when there is one */
  seasons?: number;
}

/** The one thing to work on now, with a number to watch. Drives the "next step" banner. */
export function careerGoal(g: GameState): CareerGoal {
  const c = g.career;
  const t = g.country.titles;
  const region = homeRegion(g).name;
  const by = core(g).byElectionAt;
  const seasonsTo = (tick: number) => Math.max(0, tick - g.t);
  const local = (): CareerGoal => ({ title: 'Raise your local support', detail: 'Door-knocking, rallies and local media move it. Whoever the voters know wins.', meter: { label: 'Local support', value: c.localSupport, target: 45 } });
  if (by !== undefined && !isMP(g)) {
    return {
      title: `Win the ${region} by-election`,
      detail: c.path === 'found' ? 'A vacant seat is your way into parliament. Your standing at home decides it.' : `A vacant seat. The party picks a candidate first, and selection outlook is ${selectionOutlook(g).label.toLowerCase()}.`,
      meter: { label: c.path === 'found' ? 'Local support' : 'Selection score', value: c.path === 'found' ? c.localSupport : selectionScore(g), target: c.path === 'found' ? 45 : SELECTION_THRESHOLD - 6 },
      seasons: seasonsTo(by),
    };
  }
  if (c.path === 'found') {
    const poll = latestPoll(g)[g.playerPartyId] ?? 0;
    if (isMP(g)) return { title: `Lead ${playerParty(g).short} into government`, detail: `Win the largest share of seats at the ${g.gov.nextElectionYear} election and form a government.`, meter: { label: 'Poll', value: poll, target: 25, decimals: 1 }, seasons: seasonsToElection(g) };
    if (poll < SERIOUS_POLL) return { title: `Reach ${SERIOUS_POLL}% in the polls`, detail: 'Broadcasters take you seriously above that line, and the debates open up.', meter: { label: 'Poll', value: poll, target: SERIOUS_POLL, decimals: 1 } };
    if (c.candidates < slateTarget(g)) return { title: 'Recruit a slate', detail: 'A party with few candidates cannot win seats. Each recruit costs money.', meter: { label: 'Candidates', value: c.candidates, target: slateTarget(g), decimals: 0 } };
    return { title: `Win a seat in the ${g.gov.nextElectionYear} election`, detail: 'Spend your campaign time where you are strongest.', meter: { label: 'Poll', value: poll, target: 12, decimals: 1 }, seasons: seasonsToElection(g) };
  }
  switch (g.rung) {
    case 'member':
      if (c.nextLocal >= g.t)
        return { title: 'Win a council seat', detail: `${cap(t.council)} elections are in ${labelAt(g, c.nextLocal)}. Your chance in your ward looks ${localOutlook(g) === 'Strong' ? 'good' : localOutlook(g) === 'Open' ? 'open' : 'weak'}.`, meter: { label: 'Local support', value: c.localSupport, target: 45 }, seasons: seasonsTo(c.nextLocal) };
    // falls through when the local elections are behind you
    case 'councillor':
      return { title: 'Get selected as a candidate', detail: `The selection convention is in ${labelAt(g, conventionTick(g))}. Party favour and local support count most. Outlook: ${selectionOutlook(g).label.toLowerCase()}.`, meter: { label: 'Selection score', value: selectionScore(g), target: SELECTION_THRESHOLD, decimals: 0 }, seasons: seasonsTo(conventionTick(g)) };
    case 'candidate':
      return { title: `Win your seat in the ${g.gov.nextElectionYear} election`, detail: 'Local support, recognition and endorsements decide it.', meter: { label: 'Local support', value: c.localSupport, target: 50 }, seasons: seasonsToElection(g) };
    case 'backbencher':
      return { title: 'Win a front-bench role', detail: 'The leader promotes people the party trusts who know their brief.', meter: { label: 'Party favour', value: c.partyFavour, target: 60 } };
    case 'frontbench':
    case 'minister':
      return { title: 'Position yourself for the leadership', detail: `You need ${CHALLENGE_MIN}% among members and elected members before a challenge is credible.`, meter: { label: 'Support', value: Math.min(c.mpSupport, c.memberSupport), target: CHALLENGE_MIN } };
    default:
      return local();
  }
}

// ------------------------------------------------------------------ season loop

const PORTFOLIO: Partial<Record<Background, string>> = { teacher: 'Education', doctor: 'Health', farmer: 'Agriculture', business: 'Enterprise', lawyer: 'Justice', economist: 'Public Expenditure', union: 'Social Protection', activist: 'Climate', soldier: 'Defence', journalist: 'Communications' };

function recomputeSupport(s: GameState) {
  if (s.career.path === 'found' || s.rung === 'leader' || s.rung === 'head') return;
  const c = s.career;
  const r = s.player.ratings;
  const bonus: Record<string, number> = { member: 0, councillor: 4, candidate: 6, backbencher: 8, frontbench: 14, minister: 18 };
  const memberTarget = clamp(4 + (r.recognition - 6) * 0.25 + c.localSupport * 0.18 + c.partyFavour * 0.15 + (c.factionId ? 4 : 0) + c.endorsements.length * 1.5 + (bonus[s.rung] ?? 0), 0, 85);
  c.memberSupport += (memberTarget - c.memberSupport) * 0.3;
  if (isMP(s)) {
    const mpBonus: Record<string, number> = { backbencher: 0, frontbench: 8, minister: 14 };
    const mpTarget = clamp(c.partyFavour * 0.45 + (r.competence - 40) * 0.4 + (c.factionId ? 6 : 0) + (mpBonus[s.rung] ?? 0), 0, 85);
    c.mpSupport += (mpTarget - c.mpSupport) * 0.3;
  } else c.mpSupport = 0;
}

function upkeep(s: GameState) {
  const c = s.career;
  c.ap = c.maxAp;
  c.mediaAttention *= 0.82;
  c.localSupport -= Math.max(0.4, c.localSupport * 0.015);
  if (c.councilSeat) c.funds += 1.5;
  if (c.path === 'found') {
    c.funds -= 1;
    if (c.funds <= 0) note(s, 'The party account is empty. Offices and printing are on credit.', 'bad');
    const floor = Math.min(0.35, (c.candidates / slateTarget(s)) * 0.35);
    const id = s.playerPartyId;
    s.momentum[id] = round(Math.max(floor, (s.momentum[id] ?? 0) * 0.9), 3);
  } else {
    s.momentum = Object.fromEntries(Object.entries(s.momentum).map(([k, v]) => [k, round(v * 0.8, 3)]));
  }
  recomputeSupport(s);
  settle(s);
  s.memberSupportHistory.push({ t: s.t, members: c.memberSupport, mps: c.mpSupport });
  s.memberSupportHistory = s.memberSupportHistory.slice(-40);
}

function promotions(s: GameState) {
  if (s.career.path === 'found') return;
  const c = s.career;
  const governing = s.gov.governing.includes(s.playerPartyId);
  const label = tickLabel(s);
  if ((s.rung === 'backbencher' || s.rung === 'frontbench') && isMP(s) && c.partyFavour >= 60 && s.player.ratings.competence >= 50) {
    const portfolio = c.portfolio ?? PORTFOLIO[s.player.background] ?? 'Housing';
    if (governing) {
      s.rung = 'minister';
      c.portfolio = portfolio;
      s.timeline.push({ t: s.t, label, title: `Appointed ${s.country.titles.minister} for ${portfolio}`, detail: 'The leader rewarded loyalty and competence.', kind: 'office', won: true });
      addNews(s, playerParty(s).name, `${s.player.name} is appointed ${s.country.titles.minister} for ${portfolio}.`, 'good');
      note(s, `Promoted to ${s.country.titles.minister} for ${portfolio}.`, 'good');
    } else if (s.rung === 'backbencher') {
      s.rung = 'frontbench';
      c.portfolio = portfolio;
      s.timeline.push({ t: s.t, label, title: `Named ${portfolio} spokesperson`, detail: 'Moved to the front bench.', kind: 'office', won: true });
      addNews(s, playerParty(s).name, `${s.player.name} joins the front bench as ${portfolio} spokesperson.`, 'good');
      note(s, `Promoted to the front bench as ${portfolio} spokesperson.`, 'good');
    }
  }
  s.office = officeTitle(s);
}

function holdConvention(s: GameState) {
  const flag = `convention_${s.gov.nextElectionYear}`;
  if (s.career.flags[flag]) return;
  s.career.flags[flag] = true;
  if (s.career.path === 'found' || (s.rung !== 'member' && s.rung !== 'councillor')) return;
  const rng = makeRng(s.seed, `convention-${s.t}`);
  const score = selectionScore(s) + rng.normal(5);
  const pp = playerParty(s);
  const label = tickLabel(s);
  if (score >= SELECTION_THRESHOLD) {
    s.career.selected = true;
    s.rung = 'candidate';
    s.career.partyFavour += 2;
    s.career.localSupport += 3;
    s.career.mediaAttention += 3;
    s.timeline.push({ t: s.t, label, title: `Selected as ${pp.short} candidate`, detail: `Chosen to stand for ${homeRegion(s).name} at the ${s.country.titles.legislature} election.`, kind: 'contest', won: true });
    addNews(s, pp.name, `${s.player.name} is selected to contest ${homeRegion(s).name} for ${pp.name}.`, 'good');
    note(s, 'Selected as a candidate at the convention.', 'good');
  } else {
    s.career.partyFavour -= 1;
    const rival = s.characters.find((c) => c.id === 'rival-1');
    if (rival) remember(s, rival.id, `${s.year}: ${s.player.name} was passed over at the selection convention`);
    s.timeline.push({ t: s.t, label, title: 'Passed over for selection', detail: 'The convention chose someone else for your area. There will be another cycle.', kind: 'contest', won: false });
    addNews(s, pp.name, `${s.player.name} loses out at the selection convention.`, 'bad');
    note(s, 'Passed over at the selection convention. Build more support before the next cycle.', 'bad');
  }
  settle(s);
  s.office = officeTitle(s);
}

export async function endSeason(): Promise<void> {
  const g0 = getGame();
  const store = useStore.getState();
  if (!g0 || g0.phase !== 'career' || store.busy || cx(g0).pendingEvent) return;
  store.setBusy('season');
  try {
    const yearTurn = (g0.t + 1) % 2 === 0;
    if (yearTurn) await aiGovernmentYear();
    update((s) => {
      s.t += 1;
      if (s.t % 2 === 0) s.year += 1;
      upkeep(s);
      if (s.t % 2 === 1) s.polls.push({ label: tickLabel(s), t: s.t, shares: currentShares(s), approval: s.approval });
      promotions(s);
      if (s.t % 2 === 1 && s.year === s.gov.nextElectionYear - 1) holdConvention(s);
      if (core(s).byElectionAt !== undefined && s.t >= core(s).byElectionAt! && !electionDue(s)) holdByElection(s);
      planByElection(s);
    });

    const g1 = getGame();
    if (electionDue(g1)) {
      update((s) => {
        holdConvention(s);
        if (s.career.nextLocal <= s.t) s.career.nextLocal = s.t + 8;
      });
      prepareGeneralElection();
      return;
    }
    if (g1.t >= g1.career.nextLocal) {
      startLocalElection();
      return;
    }
    if (makeRng(g1.seed, `event-${g1.t}`).chance(0.4)) await generateCareerEvent();
  } finally {
    useStore.getState().setBusy(null);
  }
}

// ------------------------------------------------------------------ local elections

function startLocalElection() {
  update((s) => {
    const standing = s.rung === 'member' || s.rung === 'councillor' || s.rung === 'candidate' || s.career.path === 'found';
    s.career.nextLocal = s.t + 8;
    if (!standing) return;
    s.pendingElection = buildLocalElection(s);
    s.screen = 'election';
  });
}

const WARD_NAMES = ['Central', 'Riverside', 'Market', 'North', 'South', 'East', 'West', 'Hillfield', 'Abbey', 'Harbour'];

/** Party shares in the player's home area, and the points the player's own standing adds for them. */
function localBase(s: GameState) {
  const region = homeRegion(s);
  const national = latestPoll(s);
  const model = rawShares(pollContext(s), regionGroupMix(region), region.lean);
  const blend: Record<string, number> = {};
  for (const p of s.parties) blend[p.id] = 0.55 * (national[p.id] ?? 0) + 0.45 * (model[p.id] ?? 0);
  const c = s.career;
  const boost = clamp((c.localSupport - 30) * 0.25 + (s.player.ratings.recognition - 10) * 0.08 + c.endorsements.length * 1.2 + (s.player.ratings.likeability - 50) * 0.05 + (c.councilSeat ? 2 : 0), -4, 14);
  return { base: normaliseShares(blend), boost };
}

/** A rough chance of winning a council seat if the vote were held now, for the "next step" panel. */
export function localOutlook(g: GameState): 'Strong' | 'Open' | 'Weak' {
  const { base, boost } = localBase(g);
  const rival = Math.max(...Object.entries(base).filter(([id]) => id !== g.playerPartyId).map(([, v]) => v));
  const me = (base[g.playerPartyId] ?? 0) + boost;
  const pr = g.country.electoral === 'pr';
  const margin = me - (pr ? rival * 0.55 : rival);
  return margin >= 3 ? 'Strong' : margin >= -3 ? 'Open' : 'Weak';
}

export function buildLocalElection(s: GameState): ElectionResult {
  const rng = makeRng(s.seed, `local-${s.t}`);
  const region = homeRegion(s);
  const pid = s.playerPartyId;
  const pr = s.country.electoral === 'pr';
  const wardSeats = pr ? 3 : 1;
  const { base, boost } = localBase(s);

  const names = rng.shuffle(WARD_NAMES).slice(0, 8);
  const playerIdx = 0;
  const wards: ElectionSeatResult[] = names.map((n, i) => {
    const shares: Record<string, number> = {};
    for (const p of s.parties) shares[p.id] = Math.max(0.2, (base[p.id] ?? 0) + rng.normal((base[p.id] ?? 0) * 0.18 + 1));
    const isPlayer = i === playerIdx;
    if (isPlayer) shares[pid] += boost;
    const norm = normaliseShares(shares);
    const winners = pr ? dhondt(norm, wardSeats) : [Object.entries(norm).sort((a, b) => b[1] - a[1])[0][0]];
    return { id: `local-${i}`, name: `${region.name} ${n}`, regionId: region.id, seats: wardSeats, winners, shares: norm, isPlayer };
  });

  const seats: Record<string, number> = {};
  const voteSum: Record<string, number> = {};
  for (const p of s.parties) {
    seats[p.id] = 0;
    voteSum[p.id] = 0;
  }
  for (const w of wards) {
    for (const x of w.winners) seats[x] = (seats[x] ?? 0) + 1;
    for (const [k, v] of Object.entries(w.shares)) voteSum[k] += v;
  }
  const shares: Record<string, number> = {};
  for (const k of Object.keys(voteSum)) shares[k] = round(voteSum[k] / wards.length, 1);
  const mine = wards[playerIdx];
  return {
    id: `local-${s.t}`,
    kind: 'local',
    label: `${cap(s.country.titles.council)} elections ${s.year}`,
    t: s.t,
    shares,
    seats,
    totalSeats: wards.length * wardSeats,
    // the player's ward lands mid-way through the count
    constituencies: placeMiddle(wards, playerIdx),
    playerWonSeat: mine.winners.includes(pid),
    outcome: '',
  };
}

function placeMiddle<T>(list: T[], idx: number): T[] {
  const rest = list.filter((_, i) => i !== idx);
  rest.splice(Math.floor(list.length / 2), 0, list[idx]);
  return rest;
}

export function concludeLocalElection(): void {
  update((s) => {
    const r = s.pendingElection;
    if (!r || r.kind !== 'local') return;
    const pp = playerParty(s);
    const won = !!r.playerWonSeat;
    const label = tickLabel(s);
    const c = s.career;
    const share = round(r.shares[pp.id] ?? 0, 1);
    const councillor = s.country.titles.councillor;
    if (won) {
      const first = !c.councilSeat;
      c.councilSeat = true;
      if (s.rung === 'member') s.rung = 'councillor';
      c.localSupport += 4;
      c.mediaAttention += 4;
      c.partyFavour += first ? 4 : 2;
      s.player.ratings.recognition += up(s.player.ratings.recognition, 3);
      s.player.ratings.trust += 1;
      r.outcome = first ? `${s.player.name} is elected ${councillor}` : `${s.player.name} holds their seat`;
      s.timeline.push({ t: s.t, label, title: first ? `Elected ${councillor} for ${homeRegion(s).name}` : `Re-elected ${councillor}`, detail: `${pp.short} took ${r.seats[pp.id] ?? 0} of ${r.totalSeats} seats, ${share}% of the vote.`, kind: 'election', won: true });
      addNews(s, cap(s.country.titles.council), `${s.player.name} wins a seat for ${pp.name} in ${homeRegion(s).name}.`, 'good');
      note(s, `Won a council seat. ${pp.short} took ${r.seats[pp.id] ?? 0} of ${r.totalSeats} seats overall.`, 'good');
    } else {
      const had = c.councilSeat;
      c.councilSeat = false;
      if (s.rung === 'councillor') s.rung = 'member';
      c.localSupport -= 2;
      c.partyFavour -= 1;
      s.player.ratings.recognition += up(s.player.ratings.recognition, 1.5);
      r.outcome = had ? `${s.player.name} loses their seat` : `${s.player.name} falls short`;
      s.timeline.push({ t: s.t, label, title: had ? `Lost council seat in ${homeRegion(s).name}` : `Narrowly missed a council seat in ${homeRegion(s).name}`, detail: `${pp.short} took ${r.seats[pp.id] ?? 0} of ${r.totalSeats} seats, ${share}% of the vote.`, kind: 'loss', won: false });
      addNews(s, cap(s.country.titles.council), `${s.player.name} fails to win a seat for ${pp.name}.`, 'bad');
      note(s, `Missed out in the local elections. ${pp.short} took ${r.seats[pp.id] ?? 0} of ${r.totalSeats} seats.`, 'bad');
    }
    if (c.path === 'found') {
      const pctShare = r.shares[pp.id] ?? 0;
      bump(s, clamp(pctShare / 30, 0.05, 0.4));
    }
    s.elections.push(r);
    s.pendingElection = undefined;
    settle(s);
    s.office = officeTitle(s);
    s.screen = 'career';
  });
}

// ------------------------------------------------------------------ by-elections

/** Fewest seasons before the next general election that make a by-election worth holding. */
const BY_ELECTION_MIN_GAP = 6;

const waitingForSeat = (s: GameState) => (s.career.path === 'found' ? s.rung === 'leader' : s.rung === 'member' || s.rung === 'councillor') && !isMP(s);

/** Missing out at a general election should not mean five years of waiting: a seat falls vacant within a few seasons. */
function planByElection(s: GameState) {
  const k = core(s);
  if (!waitingForSeat(s) || (s.phase !== 'career' && s.phase !== 'opposition')) return;
  if (k.byElectionAt !== undefined || k.byElectionFor === s.gov.nextElectionYear) return;
  if (seasonsToElection(s) < BY_ELECTION_MIN_GAP) return;
  k.byElectionAt = s.t + 3;
  k.byElectionFor = s.gov.nextElectionYear;
  const when = labelAt(s, k.byElectionAt);
  note(s, `A seat has fallen vacant in ${homeRegion(s).name}. The by-election is in ${when}.`, 'good');
  addNews(s, cap(s.country.titles.legislatureShort), `By-election called in ${homeRegion(s).name} for ${when}.`, 'neutral');
}

function holdByElection(s: GameState) {
  const k = core(s);
  k.byElectionAt = undefined;
  const rng = makeRng(s.seed, `by-${s.t}`);
  const pp = playerParty(s);
  const region = homeRegion(s);
  const found = s.career.path === 'found';
  const label = tickLabel(s);
  const seat = `${region.name} by-election`;
  let selected = true;
  if (!found) selected = selectionScore(s) + rng.normal(4) >= SELECTION_THRESHOLD - 6;
  if (!selected) {
    s.career.partyFavour = clamp(s.career.partyFavour - 1, 0, 100);
    s.timeline.push({ t: s.t, label, title: `Passed over for the ${region.name} by-election`, detail: 'The party chose another candidate. The next chance is the general election.', kind: 'contest', won: false });
    note(s, `The party picked someone else for the ${region.name} by-election.`, 'bad');
    k.byElection = { region: region.name, seat, selected: false, won: false, shares: [], detail: `${pp.name} chose a different candidate for the ${region.name} by-election. Build more support before the convention before the general election.` };
    return;
  }
  const { base, boost } = localBase(s);
  const shares: Record<string, number> = {};
  for (const p of s.parties) shares[p.id] = Math.max(0.2, (base[p.id] ?? 0) + rng.normal((base[p.id] ?? 0) * 0.15 + 0.8));
  // a by-election rewards a known local candidate more than a general election does, and punishes the government
  shares[s.playerPartyId] += boost * 1.4 + (found ? (s.momentum[s.playerPartyId] ?? 0) * 6 : 0);
  for (const id of s.gov.governing) if (id !== s.playerPartyId) shares[id] *= 0.9;
  const norm = normaliseShares(shares);
  const ranked = Object.entries(norm).sort((a, b) => b[1] - a[1]);
  const won = ranked[0][0] === s.playerPartyId;
  const mine = round(norm[s.playerPartyId] ?? 0, 1);
  const detail = won ? `${s.player.name} wins ${seat} for ${pp.name} with ${mine}% of the vote.` : `${s.player.name} finishes ${ordinal(ranked.findIndex(([id]) => id === s.playerPartyId) + 1)} in ${seat} on ${mine}%.`;
  if (won) {
    s.career.parliamentSeat = true;
    if (!found) s.rung = 'backbencher';
    s.career.partyFavour = clamp(s.career.partyFavour + 6, 0, 100);
    s.career.mediaAttention += 8;
    s.career.localSupport += 3;
    s.player.ratings.recognition += up(s.player.ratings.recognition, 4);
    s.timeline.push({ t: s.t, label, title: `Won the ${region.name} by-election`, detail, kind: 'election', won: true });
    addNews(s, cap(s.country.titles.legislatureShort), detail, 'good');
    note(s, `Won the by-election. You take a seat in ${s.country.titles.legislatureShort}.`, 'good');
    s.office = officeTitle(s);
  } else {
    s.career.localSupport = clamp(s.career.localSupport - 2, 0, 100);
    s.player.ratings.recognition += up(s.player.ratings.recognition, 2);
    s.timeline.push({ t: s.t, label, title: `Lost the ${region.name} by-election`, detail, kind: 'loss', won: false });
    addNews(s, cap(s.country.titles.legislatureShort), detail, 'bad');
    note(s, 'Lost the by-election. The next chance is the general election.', 'bad');
  }
  settle(s);
  k.byElection = { region: region.name, seat, selected: true, won, shares: ranked.slice(0, 5).map(([partyId, share]) => ({ partyId, share: round(share, 1) })), detail };
}

/** Opposition years pass without seasons, so the by-election is checked once a year. */
export function oppositionByElection() {
  update((s) => {
    const at = core(s).byElectionAt;
    if (at !== undefined && s.t >= at && !electionDue(s)) holdByElection(s);
    planByElection(s);
  });
}

export function acknowledgeByElection() {
  update((s) => {
    delete core(s).byElection;
  });
}

/** For the integrator: party name for UI chips. */
export const careerPartyName = (g: GameState) => partyById(g, g.playerPartyId)?.name ?? '';

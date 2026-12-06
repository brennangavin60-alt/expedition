import type { Character, ConversationMode, ConversationScore } from '../../shared/types';
import { makeRng, uid } from '../engine/rng';
import { makeNames } from '../engine/names';
import { outletByName, shiftOutlet } from '../features/media/outlets';
import { mediaOf } from '../features/media/state';
import { api, withFallback } from './api';
import { addNews, remember } from './common';
import { aiContext, charBrief, headOfGovernment, latestPoll, leaderOf, tickLabel } from './selectors';
import type { ActiveConversation, ConvParticipant, GameState } from './state';
import { getGame, go, update, useStore } from './store';

export interface StartConvOpts {
  mode: ConversationMode;
  title: string;
  topic: string;
  participants: ConvParticipant[];
  playerRole: 'answerer' | 'asker' | 'proposer';
  returnTo: string;
  situation?: string;
}

/** ActiveConversation plus UI-only flags that ride along in the save. */
export type LiveConv = ActiveConversation & { offline?: boolean; scoreOffline?: boolean };

interface TurnResult {
  lines: { speaker_id: string; text: string }[];
  meter_delta: number;
  note: string;
  done: boolean;
}

type ScoreResult = ConversationScore & { favour_delta?: number; deal?: string | null; outlets?: { id: string; delta: number }[] };

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const pick = <T>(a: T[], n = 0): T => a[((n % a.length) + a.length) % a.length];

/** Hard cap on player contributions per mode. */
const TURN_CAP: Record<ConversationMode, number> = { interview: 6, debate: 5, questions: 5, focus_group: 8, meeting: 5, negotiation: 4, press_conference: 6 };
/** Contributions after which the offline script wraps up. */
const FALLBACK_END: Record<ConversationMode, number> = { interview: 5, debate: 4, questions: 4, focus_group: 99, meeting: 3, negotiation: 3, press_conference: 5 };

export const turnCap = (mode: ConversationMode) => TURN_CAP[mode];

export function modeLabel(mode: ConversationMode, g: Pick<GameState, 'country'>): string {
  switch (mode) {
    case 'interview':
      return 'Interview';
    case 'debate':
      return 'Debate';
    case 'questions':
      return g.country.titles.questions;
    case 'focus_group':
      return 'Focus group';
    case 'press_conference':
      return 'Press conference';
    case 'negotiation':
      return 'Negotiation';
    default:
      return 'Private meeting';
  }
}

export function meterLabels(mode: ConversationMode): { label: string; left: string; right: string } {
  switch (mode) {
    case 'press_conference':
      return { label: 'The room', left: 'Hostile', right: 'Impressed' };
    case 'negotiation':
      return { label: 'Deal prospects', left: 'Far apart', right: 'Close' };
    case 'questions':
      return { label: 'Chamber', left: 'Hostile', right: 'Behind you' };
    case 'focus_group':
      return { label: 'Panel support', left: 'Against', right: 'For' };
    case 'meeting':
      return { label: 'Relationship', left: 'Cooler', right: 'Warmer' };
    default:
      return { label: 'Audience', left: 'Unconvinced', right: 'Convinced' };
  }
}

// ------------------------------------------------------------------ starters

export function startConversation(o: StartConvOpts): void {
  update((g) => {
    const conv: LiveConv = {
      id: uid('conv'),
      mode: o.mode,
      title: o.title,
      topic: o.topic,
      participants: o.participants,
      playerRole: o.playerRole,
      lines: [],
      meter: 0,
      done: false,
      returnTo: o.returnTo,
      situation: o.situation,
    };
    g.activeConv = conv;
  });
  go('conversation');
}

function charRole(c: Character): string {
  const t = c.title || c.role.replace('_', ' ');
  return c.outlet && !t.includes(c.outlet) ? `${t}, ${c.outlet}` : t;
}

/** "Leader of Sinn Féin" rather than "Leader of Sinn Féin, Sinn Féin". */
function partyRole(c: Character, party: string): string {
  const t = c.title || 'Leader';
  return t.includes(party) ? t : `${t}, ${party}`;
}

function charParticipant(c: Character): ConvParticipant {
  return { id: c.id, name: c.name, role: charRole(c), characterId: c.id };
}

const moderator = (role: string): ConvParticipant => ({ id: 'moderator', name: 'Moderator', role });

export function startInterview(opts: { returnTo: string; topic?: string; journalistId?: string }): void {
  const g = getGame();
  const js = g.characters.filter((c) => c.role === 'journalist' && c.active);
  const j = js.find((c) => c.id === opts.journalistId) ?? js[Math.floor(Math.random() * js.length)];
  const part: ConvParticipant = j ? charParticipant(j) : { id: 'journalist', name: 'Interviewer', role: 'Political correspondent' };
  startConversation({
    mode: 'interview',
    title: j?.outlet ? `Interview with ${j.outlet}` : 'Broadcast interview',
    topic: opts.topic ?? 'Your record, your plans and whether you can be trusted with more responsibility',
    participants: [part],
    playerRole: 'answerer',
    returnTo: opts.returnTo,
  });
}

export function startDebate(opts: { returnTo: string; topic?: string; title?: string }): void {
  const g = getGame();
  const shares = latestPoll(g);
  const seen = new Set<string>();
  const rivals = g.characters
    .filter((c) => c.active && c.partyId && c.partyId !== g.playerPartyId && ['other_leader', 'opposition_leader', 'party_leader'].includes(c.role))
    .sort((a, b) => (shares[b.partyId!] ?? 0) - (shares[a.partyId!] ?? 0))
    .filter((c) => (seen.has(c.partyId!) ? false : (seen.add(c.partyId!), true)))
    .slice(0, 2);
  const parts: ConvParticipant[] = [moderator('Chairs the debate')];
  if (rivals.length) {
    for (const c of rivals) {
      const p = g.parties.find((x) => x.id === c.partyId);
      parts.push({ ...charParticipant(c), role: p ? partyRole(c, p.name) : charRole(c) });
    }
  } else {
    const other = g.parties.find((p) => p.id !== g.playerPartyId);
    parts.push({ id: 'rival', name: 'Rival candidate', role: other ? `Candidate, ${other.name}` : 'Rival candidate' });
  }
  startConversation({
    mode: 'debate',
    title: opts.title ?? 'Leaders’ debate',
    topic: opts.topic ?? 'The economy, public services and who is fit to govern',
    participants: parts,
    playerRole: 'answerer',
    returnTo: opts.returnTo,
  });
}

export function startQuestions(opts: { returnTo: string }): void {
  const g = getGame();
  const t = g.country.titles;
  const chair: ConvParticipant = { id: 'chair', name: 'Chair', role: `Presiding officer, ${t.legislatureShort}` };
  if (g.gov.inPower) {
    const askers = g.parties
      .filter((p) => !g.gov.governing.includes(p.id))
      .sort((a, b) => (g.gov.seats[b.id] ?? 0) - (g.gov.seats[a.id] ?? 0))
      .map((p) => ({ p, c: leaderOf(g, p.id) }))
      .filter((x): x is { p: (typeof g.parties)[number]; c: Character } => !!x.c)
      .slice(0, 2)
      .map(({ p, c }) => ({ ...charParticipant(c), role: partyRole(c, p.name) }));
    startConversation({
      mode: 'questions',
      title: t.questions,
      topic: 'The government’s record this year',
      participants: [chair, ...askers],
      playerRole: 'answerer',
      returnTo: opts.returnTo,
    });
  } else {
    const head = headOfGovernment(g);
    startConversation({
      mode: 'questions',
      title: t.questions,
      topic: `Holding the ${t.headOfGov} to account`,
      participants: [chair, head ? { ...charParticipant(head), role: `${t.headOfGov}` } : { id: 'head', name: `The ${t.headOfGov}`, role: t.headOfGov }],
      playerRole: 'asker',
      returnTo: opts.returnTo,
    });
  }
}

export function startFocusGroup(opts: { returnTo: string; proposal?: string }): void {
  const g = getGame();
  const pool = [...g.personas].sort(() => Math.random() - 0.5).slice(0, 4);
  const panel: ConvParticipant[] = pool.map((p) => {
    const region = g.country.regions.find((r) => r.id === p.regionId)?.name ?? p.regionId;
    const party = g.parties.find((x) => x.id === p.vote)?.name ?? p.vote;
    return {
      id: p.id,
      name: p.name,
      role: `${p.age}, ${p.occupation}, ${region}`,
      personaId: p.id,
      bio: `${p.age}-year-old ${p.occupation} from ${region}. Voted ${party}. ${p.bio}`,
    };
  });
  startConversation({
    mode: 'focus_group',
    title: 'Focus group',
    topic: opts.proposal ?? 'Open session: test your ideas on ordinary voters',
    participants: [moderator('Pollster'), ...panel],
    playerRole: 'proposer',
    returnTo: opts.returnTo,
    situation: opts.proposal ? `The player wants to test: ${opts.proposal}` : undefined,
  });
}

export function startMeeting(opts: { returnTo: string; characterId: string; purpose: string }): void {
  const g = getGame();
  const c = g.characters.find((x) => x.id === opts.characterId);
  if (!c) return;
  startConversation({
    mode: 'meeting',
    title: `Meeting with ${c.name}`,
    topic: opts.purpose,
    participants: [charParticipant(c)],
    playerRole: 'proposer',
    returnTo: opts.returnTo,
    situation: `Private, off the record. Purpose of the meeting: ${opts.purpose}`,
  });
}

const PRESS_PREFIX = 'press-';
const KIND_ORDER = ['broadcaster', 'broadsheet', 'tabloid', 'online'] as const;

/** Four reporters, one per outlet kind, reusing the game's journalist characters where they work for that outlet. */
export function startPressConference(opts: { returnTo: string; topic?: string }): void {
  const g = getGame();
  const used = g.characters.map((c) => c.name);
  const parts: ConvParticipant[] = [];
  for (const kind of KIND_ORDER) {
    const paper = g.newspapers.find((n) => (n.kind ?? 'broadsheet') === kind && !parts.some((p) => p.id === PRESS_PREFIX + n.id));
    if (!paper) continue;
    const ch = g.characters.find((c) => c.role === 'journalist' && c.active && c.outlet === paper.name);
    const name = ch?.name ?? makeNames(g.country.id, makeRng(g.seed, `reporter-${paper.id}`), 1, used)[0] ?? 'Reporter';
    const title = ch?.title ?? { broadcaster: 'political correspondent', broadsheet: 'political editor', tabloid: 'political reporter', online: 'politics editor' }[kind];
    parts.push({ id: PRESS_PREFIX + paper.id, name, role: `${title}, ${paper.name}`, characterId: ch?.id });
  }
  if (!parts.length) parts.push({ id: 'journalist', name: 'Reporter', role: 'Political correspondent' });
  startConversation({
    mode: 'press_conference',
    title: 'Press conference',
    topic: opts.topic ?? (g.gov.inPower ? 'The government’s record and what comes next' : 'Your alternative to the government and who pays for it'),
    participants: parts,
    playerRole: 'answerer',
    returnTo: opts.returnTo,
    situation: 'Four reporters from different outlets, rapid questions, each outlet has its own angle and its own history with the player.',
  });
}

/**
 * A short exchange with a foreign leader or partner: 3 to 4 turns, ending in a deal or no deal.
 * After the player continues, read the result with lastNegotiation(game) from src/features/media.
 */
export function startNegotiation(opts: { returnTo: string; partnerName: string; partnerRole: string; topic: string; terms?: string; characterId?: string; situation?: string }): void {
  startConversation({
    mode: 'negotiation',
    title: `Talks with ${opts.partnerName}`,
    topic: opts.topic,
    participants: [{ id: opts.characterId ?? 'partner', name: opts.partnerName, role: opts.partnerRole, characterId: opts.characterId }],
    playerRole: 'proposer',
    returnTo: opts.returnTo,
    situation: [opts.situation, opts.terms ? `A deal would mean: ${opts.terms}` : ''].filter(Boolean).join(' '),
  });
}

// ------------------------------------------------------------------ turn logic

let inFlight = false;
const setBusy = (b: string | null) => useStore.getState().setBusy(b);

const playerTurns = (c: ActiveConversation) => c.lines.filter((l) => l.isPlayer).length;
const aiParts = (c: ActiveConversation) => c.participants;
const isChair = (p: ConvParticipant) => p.id === 'moderator' || p.id === 'chair';

function analyse(text: string) {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const numbers = (text.match(/\d+(\.\d+)?/g) ?? []).length;
  const evasive = /\b(as i('ve)? said|at the end of the day|let me be clear|look,|we will look|i('ll| will) not (be )?(drawn|get into)|the previous government)\b/i.test(text);
  const concrete = /\b(because|will cost|would cost|per cent|%|by 20\d\d|billion|million|hospital|teachers|homes|tax)\b/i.test(text);
  return { words, numbers, evasive, concrete };
}

/** Offline stand-in for the AI's audience reaction: rewards specifics, punishes one-liners and dodges. */
function heuristicDelta(text: string): number {
  const a = analyse(text);
  let d = a.words < 8 ? -5 : a.words < 20 ? -1 : a.words > 140 ? 0 : 2;
  if (a.numbers) d += 2;
  if (a.concrete) d += 1;
  if (a.evasive) d -= 2;
  return clamp(d, -8, 8);
}

function heuristicNote(d: number): string {
  if (d >= 4) return 'Specific and well received';
  if (d >= 1) return 'Reasonable answer, little new';
  if (d <= -4) return 'Too thin to land with viewers';
  if (d < 0) return 'Vague answer, pushed no further';
  return 'Neutral response from the room';
}

const INTERVIEW_QS = (topic: string, country: string) => [
  `Let us start with ${topic.toLowerCase()}. Why should people in ${country} believe you can deliver?`,
  'You have made a lot of promises. Which one will you break first if the money does not add up?',
  'Critics say you are all slogans and no costings. Give me one number we can hold you to.',
  'Your opponents say you have never run anything bigger than a campaign. What is your actual record?',
  `What is the hardest thing you would have to tell voters in ${country} that you have so far avoided saying?`,
];

const REBUTTALS = (n: string) => [
  `That is a fine speech, but ${n} has heard it before. Where is the money coming from?`,
  'Those numbers do not add up, and the public knows it. We have a plan that does.',
  'I would take that more seriously if it came with a record to back it up.',
];

const DEBATE_QS = (topic: string) => [
  `Let us turn to ${topic.toLowerCase()}. What would you do in your first hundred days?`,
  'Voters are struggling with the cost of living. What exactly would you change, and what would it cost?',
  'What is your plan for public services, and who pays for it?',
  'Finally: what is the one thing you would not compromise on in government?',
];

const QUESTIONS = (country: string) => [
  `Can the government explain why families in ${country} are worse off this year than last? [Interruption]`,
  'The government promised action. Can it name one promise it has kept in full?',
  'Is it not the case that the budget protected the powerful and left the rest to cope?',
  'Will the government publish the costings behind its plans today, yes or no?',
  'Does the government accept that confidence in its handling of the economy is falling?',
];

const HEAD_ANSWERS = [
  'The record speaks for itself. We inherited a difficult position and we are dealing with it responsibly, unlike some.',
  'I reject the premise entirely. The figures are there for anyone who wishes to read them.',
  'We will set out the detail in due course, but the direction is right and the public understands that.',
];

const PANEL_POS = [
  'That actually sounds sensible to me. My only worry is whether it would really reach people like us.',
  'I would be in favour if it was fair. If it helps ordinary families, I am listening.',
  'Fair enough, that would make a difference in my area. I would want to see it written down though.',
];
const PANEL_NEG = [
  'I have heard promises like that before. Who is actually paying for it?',
  'Sounds good on paper. It would not help me, and I think it would cost more than they say.',
  'I do not trust it. Politicians say this every time and nothing changes where I live.',
];

const PRESS_QS: Record<'broadsheet' | 'tabloid' | 'broadcaster' | 'online', string[]> = {
  broadcaster: ['Yes or no: will families be better off at the end of this year?', 'Yes or no: will you rule out raising taxes before the next election?', 'Straight answer: what is the one thing you would change if you could?'],
  broadsheet: ['What does the programme cost, and where is the saving that pays for it?', 'The deficit is the number to watch. Which commitment goes first if the money runs short?', 'What is the evidence this works? Name one country where it did.'],
  tabloid: ['What do you say to the family who is worse off this winter?', 'Colleagues are briefing against you. How long do you last?', 'Is anyone around you telling you the truth?'],
  online: ['What is the government not telling people about the cost?', 'Which decision this year do you wish you could take back?', 'Who did you meet before signing this, and what did they ask for?'],
};
const PRESS_FOLLOWUPS = ['That did not answer the question.', 'You still have not given a figure.', 'So, is that a no?', 'Can you be specific?'];

function fallbackTurn(c: ActiveConversation, g: GameState): TurnResult {
  const last = [...c.lines].reverse().find((l) => l.isPlayer);
  const n = playerTurns(c);
  const country = g.country.name;
  const delta = last ? heuristicDelta(last.text) : 0;
  const note = last ? heuristicNote(delta) : '';
  const lastDone = n >= FALLBACK_END[c.mode];
  const parts = aiParts(c);
  const lead = parts.find((p) => !isChair(p)) ?? parts[0];
  const chair = parts.find(isChair);
  const L = (p: ConvParticipant | undefined, text: string) => ({ speaker_id: (p ?? lead).id, text });

  switch (c.mode) {
    case 'interview': {
      if (lastDone) return { lines: [L(lead, 'We are out of time. Thank you for joining us.')], meter_delta: delta, note, done: true };
      return { lines: [L(lead, INTERVIEW_QS(c.topic, country)[n % 5])], meter_delta: delta, note, done: false };
    }
    case 'debate': {
      const rivals = parts.filter((p) => !isChair(p));
      const mod = chair ?? lead;
      if (!last) return { lines: [L(mod, `Welcome to tonight’s debate. Our first question, to all of you: ${DEBATE_QS(c.topic)[0]}`)], meter_delta: 0, note: '', done: false };
      const lines = rivals.map((r, i) => L(r, pick(REBUTTALS(country), n + i)));
      if (lastDone) lines.push(L(mod, 'That is all we have time for. Thank you to all the candidates.'));
      else lines.push(L(mod, DEBATE_QS(c.topic)[n % 4]));
      return { lines, meter_delta: delta, note, done: lastDone };
    }
    case 'questions': {
      const askers = parts.filter((p) => !isChair(p));
      if (c.playerRole === 'asker') {
        const head = askers[0];
        if (!last) return { lines: [L(chair, `Order. I call the member to put a question to the ${g.country.titles.headOfGov}.`)], meter_delta: 0, note: '', done: false };
        const lines = [L(head, pick(HEAD_ANSWERS, n))];
        if (lastDone) lines.push(L(chair, 'Time is up. We move on.'));
        return { lines, meter_delta: delta, note, done: lastDone };
      }
      const asker = pick(askers, n);
      const q = pick(QUESTIONS(country), n);
      if (!last) return { lines: [L(chair, `Order. I call ${asker.name}.`), L(asker, q)], meter_delta: 0, note: '', done: false };
      if (lastDone) return { lines: [L(chair, 'Time. We move to the next item.')], meter_delta: delta, note, done: true };
      return { lines: [L(asker, q)], meter_delta: delta, note, done: false };
    }
    case 'focus_group': {
      const panel = parts.filter((p) => !isChair(p));
      const mod = chair;
      if (!last) return { lines: [L(mod, 'Thanks for coming, everyone. There are no wrong answers here. Please say what you really think. The floor is yours.')], meter_delta: 0, note: '', done: false };
      const pool = delta >= 1 ? PANEL_POS : PANEL_NEG;
      const mixed = panel.slice(0, 2).map((p, i) => L(p, i === 1 && Math.abs(delta) < 4 ? pick(delta >= 1 ? PANEL_NEG : PANEL_POS, n) : pick(pool, n + i)));
      return { lines: [...(mixed.length ? mixed : [L(lead, pick(pool, n))])], meter_delta: delta, note: delta >= 1 ? 'Room leans cautiously positive' : 'Room is sceptical', done: false };
    }
    case 'press_conference': {
      const reporters = parts.filter((p) => !isChair(p));
      if (!reporters.length) return { lines: [L(lead, 'Last question: what happens next?')], meter_delta: delta, note, done: true };
      const kindOf = (p: ConvParticipant) => g.newspapers.find((x) => PRESS_PREFIX + x.id === p.id)?.kind ?? 'broadsheet';
      const ask = (i: number) => {
        const r = reporters[i % reporters.length];
        const qs = PRESS_QS[kindOf(r)];
        return L(r, qs[Math.floor(i / reporters.length) % qs.length]);
      };
      if (!last) return { lines: [ask(0)], meter_delta: 0, note: '', done: false };
      const lines: TurnResult['lines'] = [];
      if (delta < 1) lines.push(L(reporters[(n - 1) % reporters.length], pick(PRESS_FOLLOWUPS, n)));
      if (lastDone) return { lines: lines.length ? lines : [L(reporters[(n - 1) % reporters.length], 'Thank you.')], meter_delta: delta, note, done: true };
      lines.push(ask(n));
      return { lines, meter_delta: delta, note, done: false };
    }
    case 'negotiation': {
      if (!last) return { lines: [L(lead, `Thank you for making the time. Let us be direct about what each side needs on ${c.topic.toLowerCase()}.`)], meter_delta: 0, note: '', done: false };
      const d = clamp(Math.round(delta / 1.5), -5, 5);
      if (lastDone) {
        const deal = c.meter + d >= 6;
        return { lines: [L(lead, deal ? 'Then we have an agreement. My officials will draft the text tonight.' : 'I do not think we can agree today. We will leave it there, and keep talking.')], meter_delta: d, note: deal ? 'Terms agreed in outline' : 'Talks end without a deal', done: true };
      }
      const text = d >= 2 ? 'That is a start. I will need it in writing, and I will need something in return on our side.' : 'That is not enough for my government to move. What else are you offering?';
      return { lines: [L(lead, text)], meter_delta: d, note: d >= 2 ? 'A concrete offer, partner interested' : 'Offer too thin for the partner', done: false };
    }
    default: {
      if (!last) return { lines: [L(lead, 'Thanks for making time. What did you want to talk about?')], meter_delta: 0, note: '', done: false };
      const d = clamp(Math.round(delta / 2), -4, 4);
      const text = lastDone
        ? 'Let us leave it there. I will think about what you have said and be in touch.'
        : d >= 1
          ? 'I hear you. I am not promising anything, but there may be something we can work with.'
          : 'I am not sure I can go along with that. I will need more than words before I commit to anything.';
      return { lines: [L(lead, text)], meter_delta: d, note: d >= 1 ? 'Cautious interest, nothing agreed' : 'Held at arm’s length', done: lastDone };
    }
  }
}

function buildBody(c: ActiveConversation, g: GameState) {
  return {
    mode: c.mode,
    title: c.title,
    topic: c.topic,
    situation: c.situation ?? '',
    player_role: c.playerRole,
    context: aiContext(g),
    participants: c.participants.map((p) => {
      const ch = p.characterId ? g.characters.find((x) => x.id === p.characterId) : undefined;
      const paper = p.id.startsWith(PRESS_PREFIX) ? g.newspapers.find((n) => PRESS_PREFIX + n.id === p.id) : undefined;
      return { id: p.id, name: p.name, role: p.role, bio: p.bio ?? '', ...(ch ? { character: charBrief(ch) } : {}), ...(paper ? { outlet: { name: paper.name, kind: paper.kind, slant: paper.slant, style: paper.style, relationship_with_player: paper.relationship ?? 0 } } : {}) };
    }),
    transcript: c.lines.map((l) => ({ speaker: l.speaker, role: l.role, is_player: !!l.isPlayer, text: l.text })),
    turn_index: playerTurns(c),
    meter: c.meter,
  };
}

async function runTurn(convId: string): Promise<void> {
  const g = getGame();
  const c = g.activeConv;
  if (!c || c.id !== convId) return;
  const { data, offline } = await withFallback<TurnResult>(
    () => api<TurnResult>('/conversation/turn', buildBody(c, g)),
    () => fallbackTurn(c, g),
  );
  const resolve = (r: TurnResult) =>
    r.lines
      .map((l) => ({ p: c.participants.find((x) => x.id === l.speaker_id) ?? c.participants.find((x) => x.name.toLowerCase() === l.speaker_id.toLowerCase()), text: l.text?.trim() }))
      .filter((x): x is { p: ConvParticipant; text: string } => !!x.p && !!x.text);
  let lines = resolve(data);
  let res = data;
  let off = offline;
  if (!lines.length) {
    res = fallbackTurn(c, g);
    lines = resolve(res);
    off = true;
  }
  update((s) => {
    const cur = s.activeConv as LiveConv | undefined;
    if (!cur || cur.id !== convId) return;
    const delta = clamp(Math.round(Number(res.meter_delta) || 0), -15, 15);
    const lastPlayer = [...cur.lines].reverse().find((l) => l.isPlayer);
    if (lastPlayer && lastPlayer.meter === undefined) {
      lastPlayer.meter = delta;
      if (res.note) lastPlayer.note = res.note;
    }
    cur.meter = clamp(cur.meter + delta, -100, 100);
    for (const l of lines) cur.lines.push({ speaker: l.p.name, role: l.p.role, text: l.text });
    if (off) cur.offline = true;
    if (res.done || playerTurns(cur) >= TURN_CAP[cur.mode]) cur.done = true;
  });
}

async function guarded(convId: string): Promise<void> {
  if (inFlight) return;
  inFlight = true;
  setBusy('conv');
  try {
    await runTurn(convId);
  } finally {
    inFlight = false;
    setBusy(null);
  }
}

export async function playerSays(text: string): Promise<void> {
  const t = text.trim();
  const c = getGame().activeConv;
  if (!c || !t || c.done || inFlight) return;
  update((g) => {
    const cur = g.activeConv;
    if (!cur) return;
    cur.lines.push({ speaker: g.player.name, role: g.office, text: t, isPlayer: true });
  });
  await guarded(c.id);
}

export async function aiOpens(): Promise<void> {
  const c = getGame().activeConv;
  if (!c || c.lines.length || c.done || inFlight) return;
  await guarded(c.id);
}

/** Ends the session early so it can be scored. */
export function endConversationEarly(): void {
  update((g) => {
    if (g.activeConv) g.activeConv.done = true;
  });
}

// ------------------------------------------------------------------ scoring

const HEADLINES = {
  good: ['Confident showing leaves rivals on the back foot', 'Straight answers, and the room noticed', 'Clear and costed: a good night for the leader'],
  mid: ['Few surprises as session ends without a clear winner', 'Safe answers, no knockout, no gaffe', 'Steady performance, same old lines'],
  bad: ['Questions linger after hesitant performance', 'Dodged questions pile up', 'Short on detail, long on promises'],
};

function fallbackScore(c: ActiveConversation, g: GameState): ScoreResult {
  const mine = c.lines.filter((l) => l.isPlayer);
  const q = mine.length ? mine.reduce((s, l) => s + heuristicDelta(l.text), 0) / mine.length : -3;
  const overall = Math.round(clamp(48 + c.meter * 0.3 + q * 3, 8, 95));
  const k = (overall - 50) / 12;
  const sc = (m: number) => Math.round(clamp(k * m, -6, 6));
  const exposure = c.mode === 'interview' || c.mode === 'debate' || c.mode === 'questions' || c.mode === 'press_conference';
  const scored = [...mine].sort((a, b) => heuristicDelta(b.text) - heuristicDelta(a.text));
  const short = (s?: string) => (s ? (s.length > 120 ? `${s.slice(0, 117)}...` : s) : 'No answers were given.');
  const word = overall >= 70 ? 'strong' : overall >= 50 ? 'steady' : overall >= 35 ? 'uneven' : 'poor';
  const pool = overall >= 60 ? HEADLINES.good : overall >= 45 ? HEADLINES.mid : HEADLINES.bad;
  const pickH = pool[(g.year + mine.length + c.title.length) % pool.length];

  // press conference: each answer is judged on its own and credited to whoever asked the question
  const outlets: { id: string; delta: number }[] = [];
  if (c.mode === 'press_conference') {
    const byReporter = new Map<string, number[]>();
    let asker: string | undefined;
    for (const l of c.lines) {
      if (l.isPlayer) {
        if (asker) byReporter.set(asker, [...(byReporter.get(asker) ?? []), heuristicDelta(l.text)]);
      } else asker = c.participants.find((p) => p.name === l.speaker)?.id ?? asker;
    }
    for (const p of c.participants) {
      const v = byReporter.get(p.id);
      if (v?.length) outlets.push({ id: p.id, delta: Math.round(clamp((v.reduce((a, b) => a + b, 0) / v.length) * 1.4, -10, 10)) });
    }
  }
  const deal = c.mode === 'negotiation' && c.meter >= 6 ? `Terms agreed in outline with ${c.participants[0]?.name ?? 'the counterpart'} on ${c.topic.toLowerCase().slice(0, 80)}.` : null;
  const meeting = c.mode === 'meeting';
  return {
    overall,
    verdict: `A ${word} showing. Answers with figures and clear commitments helped; short or evasive replies cost ground. (Offline assessment.)`,
    headline: c.mode === 'negotiation' ? (deal ? 'Talks end in agreement' : 'Talks end without a deal') : pickH,
    deltas: { trust: sc(2), competence: sc(3), likeability: sc(1.5), recognition: exposure ? Math.max(1, sc(1.5)) : 0 },
    approval: Math.round(clamp(k * 0.8, -3, 3) * 10) / 10,
    best_moment: short(scored[0]?.text),
    worst_moment: short(scored[scored.length - 1]?.text),
    favour_delta: meeting ? Math.round(clamp((overall - 50) / 4, -12, 12)) : 0,
    deal,
    outlets,
  };
}

export async function finishConversation(): Promise<void> {
  const g = getGame();
  const c = g.activeConv;
  if (!c || c.score || inFlight) return;
  inFlight = true;
  setBusy('conv-score');
  try {
    const { data, offline } = await withFallback<ScoreResult>(
      () =>
        api<ScoreResult>('/conversation/score', {
          mode: c.mode,
          title: c.title,
          topic: c.topic,
          context: aiContext(g),
          situation: c.situation ?? '',
          participants: c.participants.map((p) => ({ id: p.id, name: p.name, role: p.role })),
          transcript: c.lines.map((l) => ({ speaker: l.speaker, role: l.role, is_player: !!l.isPlayer, text: l.text })),
          avoid_repeating: g.conversations.slice(-8).flatMap((r) => [r.score?.headline, r.score?.verdict].filter(Boolean)),
        }),
      () => fallbackScore(c, g),
    );
    update((s) => {
      const cur = s.activeConv as LiveConv | undefined;
      if (!cur || cur.id !== c.id) return;
      cur.score = {
        ...data,
        overall: clamp(Math.round(data.overall), 0, 100),
        deltas: {
          trust: clamp(Number(data.deltas?.trust) || 0, -8, 8),
          competence: clamp(Number(data.deltas?.competence) || 0, -8, 8),
          likeability: clamp(Number(data.deltas?.likeability) || 0, -8, 8),
          recognition: clamp(Number(data.deltas?.recognition) || 0, -8, 8),
        },
        approval: clamp(Number(data.approval) || 0, -4, 4),
        favour_delta: c.mode === 'meeting' ? clamp(Number(data.favour_delta) || 0, -15, 15) : 0,
        deal: c.mode === 'meeting' || c.mode === 'negotiation' ? data.deal ?? null : null,
      };
      if (offline) cur.scoreOffline = true;
    });
  } finally {
    inFlight = false;
    setBusy(null);
  }
}

// ------------------------------------------------------------------ applying

export function applyConversationResult(): void {
  const c0 = getGame().activeConv;
  if (!c0 || !c0.score || c0.applied) return;
  const back = c0.returnTo;
  update((g) => {
    const c = g.activeConv;
    if (!c || !c.score || c.applied) return;
    c.applied = true;
    const sc = c.score;
    const r = g.player.ratings;
    r.trust = clamp(r.trust + (sc.deltas.trust ?? 0), 5, 95);
    r.competence = clamp(r.competence + (sc.deltas.competence ?? 0), 5, 95);
    r.likeability = clamp(r.likeability + (sc.deltas.likeability ?? 0), 5, 95);
    r.recognition = clamp(r.recognition + (sc.deltas.recognition ?? 0), 0, 99);

    const ap = sc.approval ?? 0;
    g.approval = clamp(g.approval + ap, 0, 100);
    for (const k of Object.keys(g.groups) as (keyof typeof g.groups)[]) g.groups[k] = clamp(g.groups[k] + ap, 0, 100);

    const fav = sc.favour_delta ?? 0;
    if (c.mode === 'meeting') {
      g.career.partyFavour = clamp(g.career.partyFavour + fav, 0, 100);
      for (const p of c.participants) {
        const ch = p.characterId ? g.characters.find((x) => x.id === p.characterId) : undefined;
        if (ch) ch.relationship = clamp(ch.relationship + fav * 2, -100, 100);
      }
    }

    const scored = sc as ScoreResult;
    if (c.mode === 'press_conference') {
      for (const p of c.participants) {
        const paper = g.newspapers.find((n) => PRESS_PREFIX + n.id === p.id);
        if (!paper) continue;
        const raw = scored.outlets?.find((o) => o.id === p.id)?.delta;
        const d = clamp(Math.round((Number.isFinite(Number(raw)) && raw !== undefined ? Number(raw) : (sc.overall - 50) / 5) * 0.5), -6, 6);
        shiftOutlet(g, paper.id, d, `Press conference: ${d >= 2 ? 'answers held up' : d <= -2 ? 'answers fell short' : 'a quiet exchange'}`);
      }
    } else if (c.mode === 'interview') {
      for (const p of c.participants) {
        const paper = outletByName(g, p.characterId ? g.characters.find((x) => x.id === p.characterId)?.outlet : undefined);
        if (paper) shiftOutlet(g, paper.id, clamp(Math.round((sc.overall - 50) / 8), -6, 6), `Interview: ${sc.overall >= 60 ? 'a strong showing' : sc.overall < 40 ? 'a poor showing' : 'a fair showing'}`);
      }
    } else if (c.mode === 'negotiation') {
      const m = mediaOf(g);
      m.negotiations.unshift({ id: c.id, year: g.year, partner: c.participants[0]?.name ?? 'Counterpart', topic: c.topic, deal: sc.deal ?? null, overall: sc.overall });
      m.negotiations = m.negotiations.slice(0, 10);
      g.timeline.push({ t: g.t, label: tickLabel(g), title: c.title, detail: sc.deal ? `Deal: ${sc.deal}` : 'Talks ended without a deal.', kind: 'event', won: !!sc.deal });
    }

    const label = modeLabel(c.mode, g).toLowerCase();
    for (const p of c.participants) {
      if (!p.characterId) continue;
      const bits = [`${g.year}: ${c.mode === 'meeting' ? 'met' : `faced the player in a ${label}`} on "${c.topic.slice(0, 80)}". Rated ${sc.overall}/100.`];
      if (sc.worst_moment) bits.push(`Weak point: ${sc.worst_moment.slice(0, 90)}`);
      if ((c.mode === 'meeting' || c.mode === 'negotiation') && sc.deal) bits.push(`Outcome: ${sc.deal.slice(0, 100)}`);
      remember(g, p.characterId, bits.join(' '));
    }

    if (sc.headline) {
      const outlet = c.participants.find((p) => p.characterId && g.characters.find((x) => x.id === p.characterId)?.outlet);
      const source = (outlet && g.characters.find((x) => x.id === outlet.characterId)?.outlet) || modeLabel(c.mode, g);
      if (c.mode !== 'meeting' && c.mode !== 'focus_group') addNews(g, source, sc.headline, sc.overall >= 60 ? 'good' : sc.overall < 40 ? 'bad' : 'neutral');
    }

    if (c.mode === 'debate' || c.mode === 'questions') {
      g.timeline.push({ t: g.t, label: tickLabel(g), title: c.title, detail: sc.headline || sc.verdict, kind: 'event', won: sc.overall >= 55 });
    }
    if (c.mode === 'questions') g.gov.questionsDoneYear = g.year;

    g.conversations.push({
      id: c.id,
      mode: c.mode,
      t: g.t,
      title: c.title,
      lines: c.lines,
      score: { overall: sc.overall, verdict: sc.verdict, headline: sc.headline, deltas: sc.deltas, approval: sc.approval, best_moment: sc.best_moment, worst_moment: sc.worst_moment },
    });
    g.conversations = g.conversations.slice(-30);
    g.activeConv = undefined;
  });
  go(back);
}

export function abandonConversation(): void {
  const c = getGame().activeConv;
  if (!c) return;
  const walkedOut = (c.mode === 'interview' || c.mode === 'debate') && c.lines.length > 0 && !c.done;
  update((g) => {
    if (walkedOut) g.player.ratings.trust = clamp(g.player.ratings.trust - 2, 5, 95);
    g.activeConv = undefined;
  });
  go(c.returnTo);
}

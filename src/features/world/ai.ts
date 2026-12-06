import { hashString } from '../../engine/rng';
import { api, withFallback } from '../../game/api';
import { aiContext } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { getGame, update } from '../../game/store';
import { classifyText, type OfferResult } from './diplomacy';
import { fallbackFraming } from './referendum';
import { leaderOfPartner, partnerById } from './partners';
import type { DiplomacyIssue, Negotiation, OfferDef } from './types';
import { world } from './types';
import type { BeliefKey, GroupKey } from '../../../shared/types';

// ------------------------------------------------------------------ negotiation

type Signal = OfferResult['signal'] | 'deal' | 'nodeal';

/** Plain, polite and transactional. Used whenever the AI is slow or offline. */
const REPLIES: Record<Signal, string[]> = {
  close: [
    'That moves us a long way. Give me one more thing I can take home and I think we can sign.',
    'We are close. My ministers will want a small gesture on the remaining point, nothing more.',
    'I can work with that. A little more and the text is done.',
  ],
  moving: [
    'That helps, and I will say so at home. It does not yet cover what my side needs.',
    'I appreciate the offer. We are still some way apart, and I need more before I can defend it.',
    'It is a start. My officials say the gap is real, and they are not wrong.',
  ],
  far: [
    'I hear you, but this is not enough to put to my cabinet. What else can you offer?',
    'Thank you. That does not reach what we discussed. I need to see more movement from your side.',
    'I understand your position. My position is that I cannot sell this at home yet.',
  ],
  cold: [
    'I will be plain: that is not helpful. Threats do not move my ministers.',
    'I would rather we kept to what each side can give. That tone will cost us both.',
    'If that is your final word I will note it. I would prefer a better one.',
  ],
  deal: [
    'Then we have an agreement. My officials will draft the text tonight. Thank you for your flexibility.',
    'We can sign on that basis. Each side gives something; each side gets something. That is a fair deal.',
    'Agreed. I will brief my cabinet in the morning. I expect this will serve us both.',
  ],
  nodeal: [
    'I am sorry. We were not able to bridge the gap. My door stays open if your position changes.',
    'We cannot agree today. I will report that we talked in good faith, and that more is needed.',
    'No deal for now. I would like to try again when both sides have more room.',
  ],
};

function fallbackReply(sig: Signal, partnerName: string, lastLines: string[], round: number): string {
  const bank = REPLIES[sig];
  let i = (hashString(`${partnerName}-${round}-${sig}`) + round) % bank.length;
  for (let k = 0; k < bank.length && lastLines.includes(bank[i]); k++) i = (i + 1) % bank.length;
  return bank[i];
}

interface Reply {
  reply: string;
  generosity?: number;
  tag?: string;
}

function leaderBrief(g: GameState, neg: Negotiation, issue: DiplomacyIssue) {
  const p = partnerById(g, neg.partnerId)!;
  const l = leaderOfPartner(g, p);
  return {
    country: g.country.name,
    year: g.year,
    partner: p.name,
    leader: { name: l?.name ?? 'The envoy', title: l?.title ?? p.name, personality: l?.personality, voice: l?.voice },
    issue: { title: issue.title, kind: issue.kind, brief: issue.brief },
    relationship: Math.round(p.relationship),
    exchange: neg.round,
    max_exchanges: neg.maxRounds,
    transcript: neg.lines.slice(-6).map((x) => ({ who: x.who, text: x.text })),
    avoid_repeating: neg.lines.filter((x) => x.who === 'leader').map((x) => x.text),
  };
}

/** One fast AI call for the leader's answer to one offer, with a deterministic fallback line. */
export async function leaderReply(g: GameState, offer: { text: string; tag: string; type: OfferDef['type'] }, result: OfferResult): Promise<string> {
  const neg = world(g).diplomacy.neg!;
  const issue = world(g).diplomacy.issues.find((i) => i.id === neg.issueId)!;
  const p = partnerById(g, neg.partnerId)!;
  const last = neg.lines.filter((l) => l.who === 'leader').map((l) => l.text);
  const { data } = await withFallback(
    () => api<Reply>('/ext/world/negotiate', { ...leaderBrief(g, neg, issue), offer: { text: offer.text, tag: offer.tag, type: offer.type }, signal: result.signal, stage: 'reply' }, { timeout: 14000 }),
    () => ({ reply: fallbackReply(result.signal, p.name, last, neg.round) }),
  );
  return data.reply;
}

/** Reads a typed offer: how generous it is and what to call it. */
export async function readTypedOffer(g: GameState, text: string): Promise<{ type: OfferDef['type']; gen: number; tag: string; reply?: string }> {
  const neg = world(g).diplomacy.neg!;
  const issue = world(g).diplomacy.issues.find((i) => i.id === neg.issueId)!;
  const local = classifyText(text);
  const { data } = await withFallback(
    () => api<Reply & { type?: OfferDef['type'] }>('/ext/world/negotiate', { ...leaderBrief(g, neg, issue), offer: { text, tag: '', type: 'typed' }, signal: neg.signal ?? 'far', stage: 'classify' }, { timeout: 14000 }),
    () => ({ reply: '', generosity: local.gen, tag: local.tag, type: local.type }),
  );
  const type = data.type && ['concede', 'sweeten', 'trade', 'hold', 'threaten'].includes(data.type) ? data.type : local.type;
  return { type, gen: Math.max(-1, Math.min(2.2, data.generosity ?? local.gen)), tag: (data.tag || local.tag).slice(0, 40), reply: data.reply || undefined };
}

export async function closingLine(g: GameState, deal: boolean): Promise<string> {
  const neg = world(g).diplomacy.neg!;
  const issue = world(g).diplomacy.issues.find((i) => i.id === neg.issueId)!;
  const p = partnerById(g, neg.partnerId)!;
  const last = neg.lines.filter((l) => l.who === 'leader').map((l) => l.text);
  const { data } = await withFallback(
    () => api<Reply>('/ext/world/negotiate', { ...leaderBrief(g, neg, issue), offer: { text: '', tag: 'Close the talks', type: 'close' }, signal: deal ? 'deal' : 'nodeal', stage: 'close' }, { timeout: 14000 }),
    () => ({ reply: fallbackReply(deal ? 'deal' : 'nodeal', p.name, last, neg.round) }),
  );
  return data.reply;
}

// ------------------------------------------------------------------ referendum framing

interface FrameReply {
  framing: string;
  stance: Partial<Record<BeliefKey, number>>;
  salience: Partial<Record<BeliefKey, number>>;
  messages: { id: string; label: string; line: string; appeals: GroupKey[] }[];
  yes: string[];
  no: string[];
}

export async function frameReferendum(g: GameState, question: string) {
  const fb = fallbackFraming(question);
  const { data, offline } = await withFallback(
    () => api<FrameReply>('/ext/world/referendum', { context: aiContext(g), question, recent_questions: g.referendums.slice(-4).map((r) => r.question) }, { timeout: 16000 }),
    () => ({ framing: fb.framing, stance: fb.model.stance, salience: fb.model.salience, messages: fb.model.messages, yes: fb.arguments.yes, no: fb.arguments.no }),
  );
  const msgs = data.messages.length >= 2 ? data.messages.slice(0, 3) : fb.model.messages;
  const cl = (o: Partial<Record<BeliefKey, number>>, lo: number, hi: number) => Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, Math.max(lo, Math.min(hi, v as number))])) as Partial<Record<BeliefKey, number>>;
  return {
    offline,
    framing: data.framing || fb.framing,
    model: { stance: cl(data.stance, -100, 100), salience: cl(data.salience, 0, 1), messages: msgs },
    arguments: { yes: data.yes.slice(0, 3), no: data.no.slice(0, 3) },
  };
}

// ------------------------------------------------------------------ demand wording

/** Optional: the groups say their demands in their own voice. The checkable demand text stays as it was. */
export async function writeDemandText(): Promise<void> {
  const g = getGame();
  const w = world(g);
  if (!g.pressure.length || w.society.aiYear === g.year) return;
  update((s) => (world(s).society.aiYear = s.year));
  const { data, offline } = await withFallback(
    () =>
      api<{ groups: { id: string; line: string }[] }>(
        '/ext/world/demands',
        {
          context: aiContext(g),
          groups: g.pressure.map((p) => ({ id: p.id, name: p.name, kind: p.kind, mood: p.mood, asks: (p.asks ?? []).map((a) => a.text), reasons: (p.reasons ?? []).slice(0, 3).map((r) => r.label) })),
          avoid_repeating: g.pressure.map((p) => p.demands[0]).filter(Boolean),
        },
        { timeout: 16000 },
      ),
    () => ({ groups: [] as { id: string; line: string }[] }),
  );
  if (offline || !data.groups.length) return;
  update((s) => {
    for (const x of data.groups) {
      const grp = s.pressure.find((p) => p.id === x.id);
      if (grp && x.line && grp.demandsYear === s.year) grp.voice = x.line.slice(0, 220);
    }
  });
}

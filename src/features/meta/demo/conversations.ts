/**
 * Scripted but responsive conversation turns for demo mode. The speaker lines come from fixed banks,
 * but which line is used depends on how the player just answered: vague answers get pushed, answers
 * with a number get a new angle, and the meter moves with what was actually said.
 */

import { gapClause } from './flavour';

interface Part {
  id: string;
  name: string;
  role?: string;
}
interface Line {
  speaker?: string;
  text: string;
  is_player?: boolean;
}

const words = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;
const NUM = /(\d[\d,.]*\s?(%|per cent|percent|bn|billion|million|m\b|k\b|thousand|euro|€|£|\$|years?|weeks?|months?))|[€£$]\s?\d/i;
const HEDGE = /\b(maybe|perhaps|i think|possibly|we will see|we'll see|in due course|i would not want|i wouldn't want|look at all options|a number of|at the appropriate time|no comment|can't say|cannot say)\b/i;
const BECAUSE = /\b(because|so that|which means|the reason|the evidence|for example|for instance|in 20\d\d|compared with)\b/i;

/** Rough read of one answer: -10 (dodge) to 10 (specific, reasoned, costed). */
export function readAnswer(text: string): { delta: number; note: string; vague: boolean; hasNumber: boolean } {
  const w = words(text);
  const hasNumber = NUM.test(text);
  const hedge = HEDGE.test(text);
  const because = BECAUSE.test(text);
  let d = 0;
  if (w < 8) d -= 5;
  else if (w < 18) d -= 2;
  else if (w > 120) d -= 1;
  else d += 1;
  if (hasNumber) d += 4;
  if (because) d += 3;
  if (hedge) d -= 4;
  if (/\b(sorry|i was wrong|i got that wrong|mistake)\b/i.test(text)) d += 2;
  d = Math.max(-10, Math.min(10, d));
  const note =
    w < 8 ? 'One-line answer, no detail' : hedge ? 'Hedged where a plain answer was needed' : hasNumber && because ? 'Gave a figure and a reason' : hasNumber ? 'Put a number on it' : because ? 'Explained the reasoning, no figures' : 'General answer, little to check';
  return { delta: d, note, vague: w < 14 || hedge || !hasNumber, hasNumber };
}

const ind = (b: any) => b?.context?.indicators ?? {};
const f1 = (n: unknown, dp = 1) => (typeof n === 'number' ? n.toFixed(dp) : '');
const pick = <T>(a: T[], n: number): T => a[((n % a.length) + a.length) % a.length];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const lastPlayer = (t: Line[]) => [...t].reverse().find((l) => l.is_player)?.text ?? '';
const turns = (t: Line[]) => t.filter((l) => l.is_player).length;
const ai = (b: any): Part[] => (b.participants ?? []) as Part[];
const chair = (parts: Part[]) => parts.find((p) => /moderator|chair|speaker|ceann/i.test(`${p.id} ${p.name} ${p.role ?? ''}`));
const others = (parts: Part[]) => parts.filter((p) => p !== chair(parts));

// ------------------------------------------------------------------ interview

function interviewQuestions(b: any): string[] {
  const i = ind(b);
  const c = b.context ?? {};
  const you = c.player?.name ?? 'you';
  return [
    `Let us start with the number everyone is looking at. Unemployment is ${f1(i.unemployment)}%. What will it be in twelve months, and what are you doing that makes you say so?`,
    `${cap(gapClause(i.deficit))}. Name one cut and one tax rise you would not make, and tell me how the sums work without them.`,
    `Debt is ${f1(i.debt_to_gdp, 0)}% of GDP. At what level do you tell the country that borrowing has to stop?`,
    `${c.pledges?.[0] ? `You promised: "${c.pledges[0]}". ` : 'You made promises at the last election. '}Can you say now, on air, which of them you will break?`,
    `Voters on the phone-in say they cannot see who is gaining from any of this. Who is, ${you === 'you' ? '' : `${you}, `}and who is not?`,
  ];
}

function interviewTurn(b: any, n: number) {
  const parts = ai(b);
  const who = parts[0]?.id ?? 'journalist';
  const t = (b.transcript ?? []) as Line[];
  const turn = turns(t);
  const last = lastPlayer(t);
  const r = last ? readAnswer(last) : null;
  const qs = interviewQuestions(b);
  if (!last) return { lines: [{ speaker_id: who, text: `Good evening. Our guest tonight has been in government through a hard stretch. ${qs[0]}` }], meter_delta: 0, note: '', done: false };
  if (turn >= 5) return { lines: [{ speaker_id: who, text: 'We have run out of time. Thank you for coming in, and for answering what you did answer.' }], meter_delta: r?.delta ?? 0, note: r?.note ?? '', done: true };
  let q: string;
  if (r?.vague && turn < 4) {
    q = pick(
      [
        'You did not answer that. I asked for a figure and a date. What are they?',
        'That is what you said last month. What has changed, and what will you do differently?',
        'I will ask it a different way: if you are wrong, what is the first thing you cut?',
      ],
      n + turn,
    );
  } else {
    q = qs[Math.min(turn, qs.length - 1)];
  }
  return { lines: [{ speaker_id: who, text: q }], meter_delta: r?.delta ?? 0, note: r?.note ?? '', done: false };
}

// ------------------------------------------------------------------ debate

function debateTurn(b: any, n: number) {
  const parts = ai(b);
  const mod = chair(parts) ?? parts[0];
  const rivals = others(parts);
  const t = (b.transcript ?? []) as Line[];
  const turn = turns(t);
  const last = lastPlayer(t);
  const r = last ? readAnswer(last) : null;
  const i = ind(b);
  const me = b.context?.player?.name ?? 'the Taoiseach';
  const questions = [
    'Rents and house prices come up at every door. What do you do in your first year that you are not doing already?',
    `Unemployment is ${f1(i.unemployment)}%. A young person leaving school this summer asks you what is for them here. What do you say?`,
    'Who pays for the next budget: those who earn, those who borrow, or those who use the services? Pick one.',
    'Closing question: one thing your opponents have right, and one thing you would change about your own record.',
  ];
  if (!last) {
    return {
      lines: [{ speaker_id: mod.id, text: `Good evening and welcome to the leaders’ debate. We have ninety minutes. First question to all three: ${questions[0]}` }],
      meter_delta: 0,
      note: '',
      done: false,
    };
  }
  const lines: { speaker_id: string; text: string }[] = [];
  const attacks = [
    (x: string) => `${me} spoke for a minute and I did not hear a figure. Unemployment is ${f1(i.unemployment)}% and that is what people take home from this.`,
    (x: string) => `We have heard it before. ${cap(gapClause(i.deficit))}, and that is what the last plan produced. A different answer needs different people.`,
    (x: string) => `That answer sounds good until you ask what it costs. Nobody on that side of the table has told you how it is paid for.`,
    (x: string) => `With respect, ${me} has had the time. People are not asking for another plan, they are asking what became of the last one.`,
  ];
  const soft = [
    (x: string) => `I will give credit where it is due: that was a straight answer. I would still go further, and faster.`,
    (x: string) => `A fair point, and I would add that the people on the lower pay scales are carrying more of this than anyone has said tonight.`,
  ];
  rivals.slice(0, 2).forEach((rv, k) => {
    const good = r && r.delta >= 4;
    const text = (good && k === 1 ? pick(soft, n + turn) : pick(attacks, n + turn + k))('');
    lines.push({ speaker_id: rv.id, text });
  });
  if (turn >= 4) lines.push({ speaker_id: mod.id, text: 'That is all we have time for. Thank you to all three, and to the audience.' });
  else lines.push({ speaker_id: mod.id, text: questions[Math.min(turn, questions.length - 1)] });
  const delta = r ? Math.max(-12, Math.min(12, Math.round(r.delta * 1.1))) : 0;
  return { lines, meter_delta: delta, note: r?.note ?? '', done: turn >= 4 };
}

// ------------------------------------------------------------------ questions (the legislature)

function questionsTurn(b: any, n: number) {
  const parts = ai(b);
  const ch = chair(parts);
  const askers = others(parts);
  const t = (b.transcript ?? []) as Line[];
  const turn = turns(t);
  const last = lastPlayer(t);
  const r = last ? readAnswer(last) : null;
  const i = ind(b);
  const asker = pick(askers.length ? askers : parts, turn);
  const answerer = b.player_role === 'asker';
  if (answerer) {
    const head = askers[0] ?? parts[0];
    const replies = [
      'The Deputy knows full well that the situation we inherited was the worst in the history of the state, and we are dealing with it.',
      'I reject the premise. The figures are published and anyone can read them.',
      'We will set out the detail in the budget, and the Deputy will have the chance to vote against it.',
    ];
    if (!last) return { lines: ch ? [{ speaker_id: ch.id, text: 'Order. The Taoiseach will take the next question.' }] : [{ speaker_id: head.id, text: pick(replies, n) }], meter_delta: 0, note: '', done: false };
    const out = [{ speaker_id: head.id, text: pick(replies, n + turn) }];
    if (turn >= 4 && ch) out.push({ speaker_id: ch.id, text: 'Time is up. We move on.' });
    return { lines: out, meter_delta: r?.delta ?? 0, note: r?.note ?? '', done: turn >= 4 };
  }
  const qs = [
    `The Taoiseach said last year there would be no further cuts to front-line services. Can he explain the closure of 40 beds in a hospital that already has patients on trolleys?`,
    `Unemployment is ${f1(i.unemployment)}%. Will the Taoiseach tell the House how many of the jobs he promised have been created, and how many people have left the country?`,
    `Can the Taoiseach name one decision this Government has taken that he now wishes he had taken differently?`,
    `${cap(gapClause(i.deficit))}. Will he rule out another increase in income tax this year, yes or no?`,
    'Will the Taoiseach confirm that he intends to see out the term, and if not, when does he intend to leave?',
  ];
  const q = r?.vague && turn < 4 ? 'The Taoiseach did not answer the question. I will put it again, and I ask for a straight reply.' : qs[Math.min(turn, qs.length - 1)];
  if (!last) {
    const lines = [{ speaker_id: (ch ?? asker).id, text: `Order. I call Deputy ${asker.name.split(' ').slice(-1)[0]}.` }, { speaker_id: asker.id, text: qs[0] }];
    return { lines, meter_delta: 0, note: '', done: false };
  }
  if (turn >= 4) return { lines: [{ speaker_id: (ch ?? asker).id, text: 'The time for questions has expired.' }], meter_delta: r?.delta ?? 0, note: r?.note ?? '', done: true };
  return { lines: [{ speaker_id: asker.id, text: `${r?.vague ? '[Interruption] ' : ''}${q}` }], meter_delta: r?.delta ?? 0, note: r?.note ?? '', done: false };
}

// ------------------------------------------------------------------ focus group

const PANEL_YES = [
  'That makes sense to me. I just want to see it actually reach people like us, not just get announced.',
  'I would back that if it is fair. It cannot be the same people paying every time.',
  'If it brings the cost of living down even a bit, I am listening. Say how long it takes.',
  'Fair enough. At least it is a plan. Last year there was nothing.',
];
const PANEL_NO = [
  'We have heard promises like that before. Who is actually paying for it?',
  'It sounds fine on paper. It would not help me, and I think it costs more than they say.',
  'I do not trust it. Every government says this, and nothing changes where I live.',
  'What does that mean for my rent, though? That is what I am asking.',
];

function focusTurn(b: any, n: number) {
  const parts = ai(b);
  const mod = chair(parts);
  const panel = others(parts);
  const t = (b.transcript ?? []) as Line[];
  const last = lastPlayer(t);
  const r = last ? readAnswer(last) : null;
  if (!last) return { lines: [{ speaker_id: (mod ?? parts[0]).id, text: 'Thanks for coming, everyone. There are no wrong answers. Say what you really think. The floor is yours.' }], meter_delta: 0, note: '', done: false };
  const good = (r?.delta ?? 0) >= 2;
  const turn = turns(t);
  const speakers = panel.slice(0, 3);
  const lines = speakers.slice(0, good ? 2 : 3).map((p, k) => ({ speaker_id: p.id, text: pick(good && k === 0 ? PANEL_YES : k === 1 && good ? PANEL_NO : good ? PANEL_YES : PANEL_NO, n + turn + k) }));
  return { lines: lines.length ? lines : [{ speaker_id: parts[0].id, text: pick(good ? PANEL_YES : PANEL_NO, n) }], meter_delta: Math.round((r?.delta ?? 0) * 0.9), note: good ? 'Room leans cautiously positive' : 'Room is sceptical', done: false };
}

// ------------------------------------------------------------------ private meeting

function meetingTurn(b: any, n: number) {
  const parts = ai(b);
  const who = parts[0];
  const t = (b.transcript ?? []) as Line[];
  const last = lastPlayer(t);
  const r = last ? readAnswer(last) : null;
  const turn = turns(t);
  if (!last) return { lines: [{ speaker_id: who.id, text: 'Thanks for making time. I know why you are here. Go on, say what you want.' }], meter_delta: 0, note: '', done: false };
  const good = (r?.delta ?? 0) >= 2;
  const text = turn >= 3
    ? good
      ? 'All right. I will not make a public promise, but you have my support on this one. I will remember it, and so should you.'
      : 'I do not think we are going to agree. I will think about it, but do not count on me.'
    : good
      ? 'That is more than I expected. I am not promising anything yet. What happens to my people if this goes wrong?'
      : 'I need more than that. Give me something I can take back to the group.';
  return { lines: [{ speaker_id: who.id, text }], meter_delta: Math.round((r?.delta ?? 0) / 2), note: good ? 'Cautious interest, nothing agreed' : 'Held at arm’s length', done: turn >= 3 };
}

export function conversationTurn(b: any, counter: number) {
  switch (b.mode) {
    case 'debate':
      return debateTurn(b, counter);
    case 'questions':
      return questionsTurn(b, counter);
    case 'focus_group':
      return focusTurn(b, counter);
    case 'meeting':
    case 'negotiation':
      return meetingTurn(b, counter);
    default:
      return interviewTurn(b, counter);
  }
}

// ------------------------------------------------------------------ scoring

export function conversationScore(b: any) {
  const lines = ((b.transcript ?? []) as Line[]).filter((l) => l.is_player);
  const reads = lines.map((l) => ({ l, r: readAnswer(l.text) }));
  const avg = reads.length ? reads.reduce((s, x) => s + x.r.delta, 0) / reads.length : -4;
  const overall = Math.round(Math.max(8, Math.min(95, 52 + avg * 4.2)));
  const best = [...reads].sort((a, c) => c.r.delta - a.r.delta)[0];
  const worst = [...reads].sort((a, c) => a.r.delta - c.r.delta)[0];
  const k = (overall - 50) / 12;
  const sc = (m: number) => Math.round(Math.max(-6, Math.min(6, k * m)));
  const short = (s?: string) => (s ? (s.length > 130 ? `${s.slice(0, 127)}...` : s) : 'No answers were given.');
  const band = overall >= 68 ? 'strong' : overall >= 52 ? 'steady' : overall >= 38 ? 'uneven' : 'poor';
  const verdicts: Record<string, string> = {
    strong: 'Specific and reasoned for most of the session, with figures where the questions asked for them. The weak moments were short.',
    steady: 'A sound performance with some good answers, and a few that dodged the question. Nothing that will hurt or help much by the weekend.',
    uneven: 'Some answers had figures and a reason, others were hedged or too short to check. The questioners noticed which were which.',
    poor: 'Several answers avoided the question or gave nothing to check. The follow-ups kept returning to the same gaps, and the room noticed.',
  };
  const headlines: Record<string, string[]> = {
    strong: ['Figures and a plan: a confident night for the Taoiseach', 'Straight answers leave rivals on the back foot'],
    steady: ['No knockout as the session ends level', 'Few surprises as leaders trade familiar lines'],
    uneven: ['Questions linger after patchy performance', 'Some answers land, others do not'],
    poor: ['Hedging and few numbers as pressure builds', 'Taoiseach struggles to answer the basic questions'],
  };
  const meeting = b.mode === 'meeting' || b.mode === 'negotiation';
  return {
    overall,
    verdict: verdicts[band],
    headline: pick(headlines[band], overall),
    deltas: { trust: sc(2), competence: sc(3), likeability: sc(1.5), recognition: b.mode === 'interview' || b.mode === 'debate' || b.mode === 'questions' ? Math.max(1, sc(1.5)) : 0 },
    approval: Math.round(Math.max(-3, Math.min(3, k * 0.8)) * 10) / 10,
    best_moment: short(best?.l.text),
    worst_moment: short(worst?.l.text),
    favour_delta: meeting ? Math.round(Math.max(-12, Math.min(12, (overall - 50) / 4))) : 0,
    deal: meeting && overall >= 62 ? 'Agreed in principle to back the package, with a say in the detail.' : null,
  };
}

import { GROUP_KEYS, GROUP_LABELS, type GroupKey } from '../../../shared/types';
import { clamp, uid } from '../../engine/rng';
import { api, withFallback } from '../../game/api';
import { addNews } from '../../game/common';
import { aiContext, charBrief, oppositionLeader } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { getGame, go, update, useStore } from '../../game/store';
import { addCapital } from '../../game/systems';
import { balanceText, outletBrief, shiftOutlet } from './outlets';
import { mediaOf, type ActiveSpeech, type SpeechOccasion, type SpeechPress, type SpeechResult } from './state';

// ------------------------------------------------------------------ occasions

interface OccasionDef {
  label: string;
  title: (g: GameState) => string;
  expected: (g: GameState) => string[];
  /** keywords that show the speech did what the occasion calls for (offline scoring) */
  hits: RegExp[];
  recognition: number;
}

const OCCASIONS: Record<SpeechOccasion, OccasionDef> = {
  budget: {
    label: 'Budget day',
    title: (g) => `Budget statement, ${g.year}`,
    expected: () => [
      'Say what the package is for in one sentence.',
      'Say who pays and who gains, with at least one figure.',
      'Admit one real cost or trade-off.',
      'Show how the sums add up against the deficit.',
    ],
    hits: [/\b(pay|paid|funded|raise|revenue|tax)\b/i, /\b(deficit|borrow|debt|balance)\b/i, /\b(cost|cut|trade-?off|difficult|hard choice)\b/i, /\d/],
    recognition: 1,
  },
  conference: {
    label: 'Party conference',
    title: (g) => `${g.parties.find((p) => p.id === g.playerPartyId)?.name ?? 'Party'} conference`,
    expected: (g) => [
      g.gov.inPower ? 'Defend the record so far, with results rather than adjectives.' : 'Say what you would do differently, with one costed example.',
      'Give members something to do or to believe in this year.',
      'Speak to the rest of the country, not only the hall.',
      g.gov.inPower ? 'Deal with the splits and sore points inside the party.' : 'Name the target: seats, polling or a policy to win.',
    ],
    hits: [/\b(record|delivered|result|achieved|promise|kept)\b/i, /\b(members|party|colleagues|activists|volunteers)\b/i, /\b(country|everyone|families|voters|people)\b/i, /\d/],
    recognition: 1,
  },
  election_launch: {
    label: 'Election launch',
    title: (g) => `${g.year} election launch`,
    expected: (g) => [
      'Make your case in one line a voter could repeat.',
      g.gov.inPower ? 'Own the record, including what went wrong.' : 'Say why change is needed, with evidence.',
      'Make two or three promises, each with a cost and a date.',
      'Say who you are asking to vote for you, and why they should.',
    ],
    hits: [/\b(vote|elect|election|choose|choice)\b/i, /\b(record|change|plan|promise|pledge)\b/i, /\b(cost|pay|fund|budget|billion|million)\b/i, /\d/],
    recognition: 2,
  },
  concession: {
    label: 'Concession',
    title: () => 'Conceding the result',
    expected: () => [
      'Accept the result plainly and early. No blaming the count or the press.',
      'Congratulate the winner by name and mean it.',
      'Thank supporters and staff.',
      'Say what you and the party will do next.',
    ],
    hits: [/\b(accept|result|voters have spoken|respect)\b/i, /\b(congratulat\w+)\b/i, /\b(thank\w*|grateful)\b/i, /\b(next|continue|rebuild|opposition|serve)\b/i],
    recognition: 1,
  },
  victory: {
    label: 'Victory',
    title: () => 'Accepting the result',
    expected: () => [
      'Thank voters and your team without gloating.',
      'Speak to those who voted against you.',
      'Set out the first hundred days with at least one figure.',
      'Be honest about what the mandate does and does not cover.',
    ],
    hits: [/\b(thank\w*|grateful|humbled)\b/i, /\b(everyone|those who|did not vote|every voter|all of us)\b/i, /\b(first (hundred|100)|days|first year|immediately)\b/i, /\d/],
    recognition: 2,
  },
};

export const occasionLabel = (o: SpeechOccasion) => OCCASIONS[o].label;

/** Groups most likely to be listening: the least happy first, as they are the ones to win over. */
function watching(g: GameState, n = 3): GroupKey[] {
  return [...GROUP_KEYS].sort((a, b) => g.groups[a] - g.groups[b]).slice(0, n);
}

function stakes(g: GameState): string {
  const i = g.indicators;
  const bits = [`${g.gov.inPower ? 'Approval' : 'Favourability'} ${Math.round(g.approval)}%`, `unemployment ${i.unemployment.toFixed(1)}%`, `inflation ${i.inflation.toFixed(1)}%`, balanceText(i.deficit)];
  const cold = [...g.newspapers].filter((n) => (n.relationship ?? 0) <= -15).map((n) => n.name);
  return `${bits.join(', ')}.${cold.length ? ` Cool towards you: ${cold.slice(0, 2).join(', ')}.` : ''}`;
}

export function canGive(g: GameState, o: SpeechOccasion): boolean {
  return mediaOf(g).done[o] !== g.year;
}

// ------------------------------------------------------------------ start and submit

export function startSpeech(occasion: SpeechOccasion, opts: { returnTo?: string } = {}): void {
  const g0 = getGame();
  const def = OCCASIONS[occasion];
  const back = opts.returnTo ?? (g0.screen && g0.screen !== 'speech' ? g0.screen : g0.phase === 'government' ? 'briefing' : 'opposition');
  update((g) => {
    mediaOf(g).speech = {
      id: uid('speech'),
      occasion,
      title: def.title(g),
      returnTo: back,
      expected: def.expected(g),
      watching: watching(g),
      stakes: stakes(g),
      text: '',
    };
  });
  go('speech');
}

export function setSpeechText(text: string): void {
  update((g) => {
    const sp = mediaOf(g).speech;
    if (sp && !sp.result) sp.text = text.slice(0, 3000);
  });
}

export const speechWords = (t: string) => t.trim().split(/\s+/).filter(Boolean).length;

interface CitizenLite {
  id: string;
  name: string;
  place: string;
  occupation: string;
  group: GroupKey;
}
const citizensOf = (g: GameState): CitizenLite[] => ((g.sys.citizens as { list?: CitizenLite[] } | undefined)?.list ?? []).filter((c) => c && c.name);

interface AiSpeech {
  clarity: number;
  credibility: number;
  overall: number;
  verdict: string;
  best_line: string;
  weakest_line: string;
  groups: { group: GroupKey; delta: number; why: string }[];
  press: { outlet_id: string; quote: string; tone: 'warm' | 'neutral' | 'hostile' }[];
  opposition: string;
  social: { name: string; handle: string; text: string; stance: 'for' | 'against' | 'mixed' }[];
  citizen: { id: string; text: string } | null;
}

let inFlight = false;

export async function submitSpeech(): Promise<void> {
  const g = getGame();
  const sp = mediaOf(g).speech;
  if (!sp || sp.result || inFlight || speechWords(sp.text) < 8) return;
  inFlight = true;
  useStore.getState().setBusy('speech');
  try {
    const opp = oppositionLeader(g);
    const recent = mediaOf(g).speeches.slice(0, 4).flatMap((s) => s.quotes);
    const offline = scoreOffline(sp, g);
    const { data, offline: failed } = await withFallback<AiSpeech | null>(
      () =>
        api<AiSpeech>('/ext/media/speech', {
          occasion: sp.occasion,
          title: sp.title,
          expected: sp.expected,
          watching: sp.watching.map((k) => ({ group: k, label: GROUP_LABELS[k], approval: Math.round(g.groups[k]) })),
          text: sp.text,
          context: aiContext(g),
          outlets: g.newspapers.map(outletBrief),
          opposition_leader: opp ? charBrief(opp) : undefined,
          citizens: citizensOf(g).map((c) => ({ id: c.id, name: c.name, occupation: c.occupation, place: c.place })),
          avoid_repeating: recent,
        }),
      () => null,
    );
    const result = data ? fromAi(data, offline, g) : offline;
    update((s) => {
      const cur = mediaOf(s).speech;
      if (!cur || cur.id !== sp.id) return;
      cur.result = result;
      if (failed) cur.offline = true;
    });
  } finally {
    inFlight = false;
    useStore.getState().setBusy(null);
  }
}

/** Validates the AI reply and fills any missing piece from the offline version. */
function fromAi(a: AiSpeech, off: SpeechResult, g: GameState): SpeechResult {
  const n = (v: number) => clamp(Math.round(Number(v) || 0), 0, 100);
  const press: SpeechPress[] = [];
  for (const p of a.press ?? []) {
    const o = g.newspapers.find((x) => x.id === p.outlet_id);
    if (o && p.quote?.trim() && !press.some((x) => x.outletId === o.id)) press.push({ outletId: o.id, outlet: o.name, quote: p.quote.trim(), tone: p.tone });
  }
  for (const p of off.press) if (press.length < 3 && !press.some((x) => x.outletId === p.outletId)) press.push(p);
  const groups = (a.groups ?? []).filter((x) => GROUP_KEYS.includes(x.group)).map((x) => ({ group: x.group, delta: clamp(Math.round((Number(x.delta) || 0) * 10) / 10, -5, 5), why: x.why ?? '' }));
  const cit = a.citizen ? citizensOf(g).find((c) => c.id === a.citizen!.id) : undefined;
  return {
    clarity: n(a.clarity),
    credibility: n(a.credibility),
    overall: n(a.overall),
    verdict: a.verdict?.trim() || off.verdict,
    bestLine: a.best_line?.trim() ?? '',
    weakestLine: a.weakest_line?.trim() ?? '',
    groups: groups.length ? groups : off.groups,
    press,
    opposition: a.opposition?.trim() || off.opposition,
    social: (a.social ?? []).filter((p) => p.text?.trim()).slice(0, 4),
    citizen: cit && a.citizen?.text?.trim() ? { name: cit.name, place: cit.place, text: a.citizen.text.trim() } : off.citizen,
    effects: [],
  };
}

// ------------------------------------------------------------------ offline scoring

const CLICHES = [/hard-?working (families|people)/i, /let me be (absolutely )?clear/i, /at the end of the day/i, /better future/i, /now more than ever/i, /shoulder to shoulder/i, /going forward/i, /make no mistake/i, /that is why we are/i, /the people of/i, /bold vision/i, /every step of the way/i];
const TRADEOFF = /\b(cost|costs|pay for|paid for|trade-?off|difficult|hard choice|will not|cannot|can't|mistake|i was wrong|we got it wrong|no easy|painful|risk)\b/i;
const GROUP_WORDS: Record<GroupKey, RegExp> = {
  young: /\b(young people|young|under 30|emigrat\w+|graduates?)\b/i,
  pensioners: /\b(pension\w*|retire\w*|older people|elderly)\b/i,
  farmers: /\b(farm\w*|rural|agricultur\w*)\b/i,
  business: /\b(business\w*|employers?|enterprise|investment|jobs)\b/i,
  public_sector: /\b(nurses?|teachers?|gardaí|police|public sector|hospital\w*|health service|doctors?)\b/i,
  renters: /\b(rent\w*|tenants?|landlords?)\b/i,
  homeowners: /\b(homeowners?|mortgage\w*|home ownership|property)\b/i,
  students: /\b(students?|fees|university|college|education)\b/i,
};

const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const pickBy = <T,>(arr: T[], seed: number) => arr[seed % arr.length];

export function scoreOffline(sp: Pick<ActiveSpeech, 'text' | 'occasion' | 'watching'>, g: GameState): SpeechResult {
  const text = sp.text.trim();
  const def = OCCASIONS[sp.occasion];
  const words = speechWords(text);
  const sentences = text.split(/(?<=[.!?])\s+/).filter((s) => speechWords(s) > 1);
  const avg = sentences.length ? words / sentences.length : words;
  const numbers = (text.match(/\d+(\.\d+)?/g) ?? []).length;
  const cliches = CLICHES.filter((c) => c.test(text)).length;
  const tradeoff = TRADEOFF.test(text);
  const hits = def.hits.filter((r) => r.test(text)).length;
  const promisesNoFigure = sentences.filter((s) => /\b(will|we shall|i will|we will)\b/i.test(s) && !/\d/.test(s)).length;
  const lengthOk = words >= 60 && words <= 450;

  let clarity = 38 + (lengthOk ? 14 : words < 30 ? -22 : words < 60 ? -4 : -6) + (avg <= 22 ? 14 : avg > 34 ? -14 : 0) + Math.min(sentences.length, 8) * 1.5 - cliches * 4;
  let credibility = 34 + Math.min(numbers, 5) * 5 + (tradeoff ? 11 : 0) + hits * 3.5 - cliches * 5 - Math.min(promisesNoFigure, 5) * 2;
  if (g.gov.inPower && g.indicators.deficit > 3 && /\b(cut|cutting|lower|abolish)\w*\b.*\btax/i.test(text) && !/\b(pay|paid|fund|afford|offset)\w*\b/i.test(text)) credibility -= 10;
  if (words < 25) {
    clarity = Math.min(clarity, 28);
    credibility = Math.min(credibility, 28);
  }
  clarity = clamp(Math.round(clarity), 5, 95);
  credibility = clamp(Math.round(credibility), 5, 95);
  const overall = clamp(Math.round(clarity * 0.4 + credibility * 0.4 + (hits / def.hits.length) * 20), 5, 95);

  // sentence with a figure is the best line; the longest unspecific one is the weakest
  const best = sentences.find((s) => /\d/.test(s) && speechWords(s) < 40) ?? sentences.find((s) => speechWords(s) >= 8 && speechWords(s) < 30) ?? '';
  const weakest = [...sentences].filter((s) => !/\d/.test(s)).sort((a, b) => speechWords(b) - speechWords(a))[0] ?? '';

  const named = GROUP_KEYS.filter((k) => GROUP_WORDS[k].test(text));
  const groupKeys = [...new Set([...sp.watching, ...named])].slice(0, 5);
  const groups = groupKeys.map((k) => {
    const mood = g.groups[k];
    const d = (overall - 50) / 12 + (named.includes(k) ? 1.2 : -0.4) - (mood < 40 ? 0.6 : 0);
    const why = named.includes(k) ? (overall >= 55 ? 'Spoke to their concerns directly' : 'Named them without a plan') : overall >= 55 ? 'Heard the general case' : 'Nothing here for them';
    return { group: k, delta: clamp(Math.round(d * 10) / 10, -5, 5), why };
  });

  const press = offlinePress(g, overall, best, text);
  const s = hash(text);
  const opposition = numbers === 0
    ? pickBy([`Not one figure in the whole speech. People are owed the costings.`, `Where are the numbers? A speech without a single figure is a wish list.`], s)
    : overall >= 65
      ? pickBy([`A better speech than the record deserves. People will judge the results, not the speech.`, `Fine words. We will check the figures against what actually happens.`], s)
      : pickBy([`That was long on promises and short on how they are paid for.`, `Families heard a speech. They are still waiting for the plan.`, `Every one of those promises has been made before.`], s);

  const posts = [
    overall >= 60
      ? { name: 'Niamh B.', handle: '@niamhbuilds', text: 'Listened to the whole thing. First time in a while it sounded like someone had read the figures.', stance: 'for' as const }
      : { name: 'Niamh B.', handle: '@niamhbuilds', text: 'Forty minutes and I still could not tell you what changes for me.', stance: 'against' as const },
    numbers
      ? { name: 'Tom Healy', handle: '@thealy_', text: `He gave actual numbers. Now let's see if they hold up in the autumn.`, stance: 'mixed' as const }
      : { name: 'Tom Healy', handle: '@thealy_', text: 'No numbers, no plan. Same as last time.', stance: 'against' as const },
    { name: 'Dee Walsh', handle: '@deewalsh', text: overall >= 50 ? 'Better than I expected, to be fair.' : 'Switched over after ten minutes.', stance: overall >= 50 ? ('mixed' as const) : ('against' as const) },
  ];

  const cits = citizensOf(g);
  const cit = cits.find((c) => named.includes(c.group)) ?? cits[hash(text) % Math.max(1, cits.length)];
  const citizen = cit
    ? { name: cit.name, place: cit.place, text: overall >= 60 ? 'Heard some of it at work. It was the first speech in a while that mentioned things I deal with.' : 'I had it on in the background. Nothing in it changes my week.' }
    : null;

  return {
    clarity,
    credibility,
    overall,
    verdict: `${overall >= 70 ? 'A strong speech.' : overall >= 50 ? 'A fair speech.' : 'A weak speech.'} ${numbers === 0 ? 'It had no figures to hold on to. ' : ''}${tradeoff ? 'Naming a cost helped its credibility. ' : 'It never admitted a cost or trade-off. '}${avg > 30 ? 'Sentences ran long.' : cliches ? 'Stock phrases cost it some clarity.' : ''} (Offline assessment.)`.replace(/\s+/g, ' ').trim(),
    bestLine: best,
    weakestLine: weakest,
    groups,
    press,
    opposition,
    social: posts,
    citizen,
    effects: [],
  };
}

const QUOTES: Record<'broadsheet' | 'tabloid' | 'broadcaster' | 'online', Record<'warm' | 'neutral' | 'hostile', string[]>> = {
  broadsheet: {
    warm: ['A clear speech with a plan behind it. The test now is delivery.', 'The figures were set out plainly, and the admission of cost was a surprise.'],
    neutral: ['The speech set out the aims. The costings were thinner than the ambition.', 'Few surprises. The detail will matter more than the delivery.'],
    hostile: ['Plenty of promises, few numbers. Voters have heard this one before.', 'The central question, how it is paid for, was not answered.'],
  },
  tabloid: {
    warm: ['Finally, a straight talker.', 'Short, sharp and about time.'],
    neutral: ['Big words. Will your wallet notice?', 'Fine on the night. Ask us again in the autumn.'],
    hostile: ['Words, words, words. Where is the cash?', 'Forty minutes of nothing. Families deserve better.'],
  },
  broadcaster: {
    warm: ['Our political editor says it was a clear speech that answered the obvious questions.', 'Commentators in the studio agreed it was the best of the year so far.'],
    neutral: ['Reaction in the studio was mixed: clear on aims, light on cost.', 'The speech got a polite response in the hall and a cautious one outside it.'],
    hostile: ['Our correspondent says the speech avoided the question it was meant to answer.', 'Analysts in the studio said the speech lacked a single new idea.'],
  },
  online: {
    warm: ['This one had actual numbers in it. That is rarer than it should be.', 'Short version: clear, specific, and not what we expected.'],
    neutral: ['What it said, what it skipped, and what to watch for next.', 'Mixed. Good on the problem, vague on the fix.'],
    hostile: ['Here is what the speech did not mention.', 'A lot of words for a very short list of commitments.'],
  },
};

function offlinePress(g: GameState, overall: number, best: string, text: string): SpeechPress[] {
  const seed = hash(text);
  const order = (['broadcaster', 'broadsheet', 'tabloid', 'online'] as const).flatMap((k) => {
    const o = g.newspapers.find((n) => (n.kind ?? 'broadsheet') === k);
    return o ? [o] : [];
  });
  return order.slice(0, 3).map((o, i) => {
    const score = overall - 50 + (o.relationship ?? 0) / 4;
    const tone: SpeechPress['tone'] = score > 12 ? 'warm' : score < -12 ? 'hostile' : 'neutral';
    const kind = (o.kind ?? 'broadsheet') as keyof typeof QUOTES;
    let quote = pickBy(QUOTES[kind][tone], seed + i);
    if (kind === 'broadsheet' && best && tone !== 'hostile' && i === 1) quote = `"${best.length > 110 ? `${best.slice(0, 107)}...` : best}" Whether it holds is the question.`;
    return { outletId: o.id, outlet: o.name, quote, tone };
  });
}

// ------------------------------------------------------------------ apply

/** Labelled effects of a scored speech; shown on screen and applied once when the player continues. */
export function speechEffects(sp: ActiveSpeech, g: GameState): SpeechResult['effects'] {
  const r = sp.result!;
  const def = OCCASIONS[sp.occasion];
  const out: SpeechResult['effects'] = [];
  const push = (label: string, value: number, unit = '', group?: 'press') => {
    if (value) out.push({ label, value, unit, ...(group ? { group } : {}) });
  };
  push('Trust', clamp(Math.round((r.credibility - 50) / 12), -4, 4));
  push('Competence', clamp(Math.round((r.clarity - 50) / 12), -4, 4));
  push('Likeability', clamp(Math.round((r.overall - 50) / 25), -2, 2));
  push('Name recognition', def.recognition);
  push(g.gov.inPower ? 'Approval' : 'Favourability', approvalSwing(r));
  for (const gr of r.groups) push(GROUP_LABELS[gr.group], groupSwing(gr.delta), ' pts');
  push('Political capital', capitalSwing(r));
  for (const [id, d] of Object.entries(outletSwings(r, g))) push(g.newspapers.find((n) => n.id === id)?.name ?? id, d, '', 'press');
  return out;
}

const approvalSwing = (r: SpeechResult) => Math.round(clamp(((r.overall - 50) / 50) * 1.6, -1.6, 1.6) * 10) / 10;
const groupSwing = (d: number) => Math.round(clamp(d * 0.5, -2, 2) * 10) / 10;
const capitalSwing = (r: SpeechResult) => (r.overall >= 75 ? 3 : r.overall >= 60 ? 1.5 : r.overall <= 30 ? -2 : 0);

function outletSwings(r: SpeechResult, g: GameState): Record<string, number> {
  const out: Record<string, number> = {};
  const lift = (r.overall - 50) / 25;
  for (const n of g.newspapers) {
    const q = r.press.find((p) => p.outletId === n.id);
    out[n.id] = Math.round(q ? (q.tone === 'warm' ? 2 + lift : q.tone === 'hostile' ? -2 + lift : lift) : lift * 0.5);
  }
  return out;
}

export function finishSpeech(): void {
  const sp0 = mediaOf(getGame()).speech;
  if (!sp0?.result || sp0.applied) return;
  const back = sp0.returnTo;
  update((g) => {
    const m = mediaOf(g);
    const sp = m.speech;
    if (!sp?.result || sp.applied) return;
    const r = sp.result;
    r.effects = speechEffects(sp, g);
    sp.applied = true;

    const ratings = g.player.ratings;
    const eff = (label: string) => r.effects.find((e) => e.label === label)?.value ?? 0;
    ratings.trust = clamp(ratings.trust + eff('Trust'), 5, 95);
    ratings.competence = clamp(ratings.competence + eff('Competence'), 5, 95);
    ratings.likeability = clamp(ratings.likeability + eff('Likeability'), 5, 95);
    ratings.recognition = clamp(ratings.recognition + eff('Name recognition'), 0, 99);
    addCapital(g, capitalSwing(r), `${sp.title}: ${r.overall >= 60 ? 'well received' : 'badly received'}`);

    const ap = approvalSwing(r);
    const groups: Partial<Record<GroupKey, number>> = {};
    for (const gr of r.groups) groups[gr.group] = (groups[gr.group] ?? 0) + groupSwing(gr.delta);
    const delayed = g.gov.inPower && g.phase === 'government' && (sp.occasion === 'budget' || sp.occasion === 'conference');
    if (delayed) m.pending.push({ label: sp.title, approval: ap, groups });
    else {
      g.approval = clamp(g.approval + ap, 0, 100);
      for (const [k, d] of Object.entries(groups) as [GroupKey, number][]) g.groups[k] = clamp(g.groups[k] + d, 0, 100);
    }

    for (const [id, d] of Object.entries(outletSwings(r, g))) shiftOutlet(g, id, d, sp.title);

    const lead = r.press[0];
    if (lead) addNews(g, lead.outlet, lead.quote.length > 120 ? `${lead.quote.slice(0, 117)}...` : lead.quote, lead.tone === 'warm' ? 'good' : lead.tone === 'hostile' ? 'bad' : 'neutral');
    m.done[sp.occasion] = g.year;
    m.speeches.unshift({ id: sp.id, occasion: sp.occasion, year: g.year, title: sp.title, overall: r.overall, quotes: [...r.press.map((p) => p.quote), r.opposition].filter(Boolean) });
    m.speeches = m.speeches.slice(0, 12);
    m.speech = undefined;
  });
  go(back);
}

export function abandonSpeech(): void {
  const sp = mediaOf(getGame()).speech;
  if (!sp) return;
  const back = sp.returnTo;
  update((g) => {
    mediaOf(g).speech = undefined;
  });
  go(back);
}

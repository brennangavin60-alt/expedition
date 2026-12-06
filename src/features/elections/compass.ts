import type { DecisionReview } from '../../../shared/types';
import { round } from '../../engine/rng';
import type { GameState } from '../../game/state';

export interface Pos {
  econ: number;
  social: number;
}

const clamp = (v: number) => Math.max(-100, Math.min(100, v));

/** Keyword leanings: econ + is free market, social + is traditional. Magnitudes are rough on purpose. */
const WORDS: { re: RegExp; econ?: number; social?: number }[] = [
  { re: /privati[sz]|deregulat|cut red tape|lighter regulation|free trade|market reform/i, econ: 45 },
  { re: /nationali[sz]|public ownership|rent (cap|control|freeze)|price (cap|control)|minimum wage|windfall|wealth tax|state-?(run|owned)/i, econ: -45 },
  { re: /subsid|public (housing|investment|service)|social housing|universal/i, econ: -25 },
  { re: /means[- ]test|user charge|private (provider|sector)|outsourc/i, econ: 30 },
  { re: /abortion|contracepti|same[- ]sex|gender|assisted dying|decriminali[sz]|drug (law|reform)|secular/i, social: -50 },
  { re: /religio|faith school|traditional famil|marriage (bonus|allowance)|censor/i, social: 45 },
  { re: /asylum|border|deport|migration cap|visa (limit|cut)|immigration (limit|cap|control)|detention/i, social: 40 },
  { re: /refugee|open borders|amnesty|integration fund|citizenship (path|for)/i, social: -40 },
  { re: /police|prison|sentenc|crime|surveillance|security (law|powers)/i, social: 30 },
  { re: /climate|carbon tax|renewable|emission|net zero|insulation|retrofit/i, social: -20, econ: -10 },
  { re: /defen[cs]e|military|army|conscription/i, social: 25 },
];

/** Where a decision sits, from its stated position if the AI gave one, otherwise from the budget lines and wording. */
export function positionOf(d: DecisionReview): Pos | undefined {
  if (d.position) return { econ: clamp(d.position.econ), social: clamp(d.position.social) };
  const text = d.summary;
  let econ = 0;
  let social = 0;
  let hits = 0;
  const m = text.match(/^(Raise|Cut|Increase)\s+(.+?)(?:\s+\d|\s+by|\s+spending|$)/i);
  if (d.source === 'budget' && m) {
    const up = /^(raise|increase)/i.test(m[1]);
    if (/tax|vat/i.test(m[2])) {
      econ += up ? -35 : 35;
      hits++;
      if (/corporate/i.test(m[2])) econ += up ? -10 : 10;
    } else {
      const k = m[2].toLowerCase();
      // more state spending leans left, less leans right; defence and welfare also carry a social colour
      econ += up ? -30 : 30;
      hits++;
      if (k.startsWith('defence')) social += up ? 20 : -20;
      if (k.startsWith('climate')) social += up ? -20 : 20;
      if (k.startsWith('welfare')) social += up ? -10 : 10;
    }
  } else if (d.source === 'budget' && /spending/i.test(text)) {
    const up = /increase|raise/i.test(text);
    econ += up ? -30 : 30;
    hits++;
  }
  for (const w of WORDS) {
    if (w.re.test(text)) {
      econ += w.econ ?? 0;
      social += w.social ?? 0;
      hits++;
    }
  }
  if (!hits) return undefined;
  return { econ: clamp(econ), social: clamp(social) };
}

export interface RecordSummary {
  stated: Pos;
  actual: Pos | null;
  /** distance between the two on the 200 x 200 plane */
  gap: number;
  n: number;
  /** the decisions furthest from what the player said */
  contradictions: { year: number; summary: string; axis: 'econ' | 'social'; side: string }[];
  text: string;
}

const AXIS_LABEL = {
  econ: (v: number) => (v < 0 ? 'state-led' : 'free-market'),
  social: (v: number) => (v < 0 ? 'progressive' : 'traditional'),
};

/** Stated beliefs against the average of what the player actually did. Recent years count for more. */
export function recordVsRhetoric(s: GameState): RecordSummary {
  const stated: Pos = { econ: s.player.beliefs.economy, social: s.player.beliefs.social };
  const list = s.decisions.map((d) => ({ d, p: positionOf(d) })).filter((x): x is { d: DecisionReview; p: Pos } => !!x.p);
  const n = list.length;
  if (n === 0) return { stated, actual: null, gap: 0, n, contradictions: [], text: 'No decisions to judge yet.' };
  let w = 0;
  let e = 0;
  let sc = 0;
  for (const { d, p } of list) {
    const k = Math.pow(0.8, Math.max(0, s.year - d.year));
    w += k;
    e += p.econ * k;
    sc += p.social * k;
  }
  // single decisions are small steps on the plane, so the average is stretched to be comparable to a stated belief
  const stretch = 1.6;
  const actual: Pos = { econ: clamp(round((e / w) * stretch, 0)), social: clamp(round((sc / w) * stretch, 0)) };
  const gap = Math.hypot(stated.econ - actual.econ, stated.social - actual.social);
  const contradictions: RecordSummary['contradictions'] = [];
  for (const axis of ['econ', 'social'] as const) {
    const said = stated[axis];
    if (Math.abs(said) < 30) continue;
    const worst = list.filter(({ p }) => Math.sign(p[axis]) !== Math.sign(said) && Math.abs(p[axis]) >= 25).sort((a, b) => Math.abs(b.p[axis]) - Math.abs(a.p[axis]))[0];
    if (worst) contradictions.push({ year: worst.d.year, summary: worst.d.summary, axis, side: AXIS_LABEL[axis](worst.p[axis]) });
  }
  const text = `You describe yourself as ${AXIS_LABEL.econ(stated.econ)} on the economy and ${AXIS_LABEL.social(stated.social)} on social issues. Your decisions point ${AXIS_LABEL.econ(actual.econ)} and ${AXIS_LABEL.social(actual.social)}. The gap is ${Math.round(gap)} points.`;
  return { stated, actual, gap: round(gap, 0), n, contradictions, text };
}

/** Lines an opponent could use: only when the gap is big enough for voters to notice. */
export function flipFlopLines(r: RecordSummary): string[] {
  if (!r.actual || r.n < 4 || r.gap < 45) return [];
  return r.contradictions.map((c) => `${c.year}: said they were ${AXIS_LABEL[c.axis](r.stated[c.axis])} on the ${c.axis === 'econ' ? 'economy' : 'social issues'}, then chose a ${c.side} policy: ${c.summary}`);
}

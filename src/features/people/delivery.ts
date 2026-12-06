import type { DecisionReview, IndicatorKey, SpendKey } from '../../../shared/types';
import { SPEND_KEYS } from '../../../shared/types';
import { bnToPct } from '../../engine/economy';
import { clamp, makeRng, round } from '../../engine/rng';
import type { GameState } from '../../game/state';
import { stateCapacity } from './data';
import type { Beat, DeliveryState, DeliveryStatus, Programme, ProgrammeKind, RiskFactors } from './types';

export const KIND_LABEL: Record<ProgrammeKind, string> = {
  housing: 'Housing',
  health: 'Health',
  it: 'IT system',
  infrastructure: 'Infrastructure',
  climate: 'Climate',
  education: 'Education',
  welfare: 'Welfare',
  defence: 'Defence',
  reform: 'Reform',
  other: 'Programme',
};

/** How hard this kind of thing is to deliver, from the record of public projects. */
const INHERENT: Record<ProgrammeKind, number> = { it: 0.75, housing: 0.6, infrastructure: 0.6, defence: 0.55, health: 0.5, climate: 0.5, reform: 0.45, education: 0.3, other: 0.3, welfare: 0.15 };

const KEYWORDS: [ProgrammeKind, RegExp][] = [
  ['it', /\bIT (system|project|programme|upgrade)\b|\b(digital|software|portal|database|e-?government|online system|computer|platform)\b/i],
  ['housing', /\b(hous\w*|homes?|rents?|planning|dwellings?|apartments?|affordable)\b/i],
  ['health', /\b(health\w*|hospitals?|nurses?|doctors?|clinics?|medical|waiting lists?|nhs|gp)\b/i],
  ['climate', /\b(climate|carbon|renewables?|retrofit\w*|wind|solar|emissions?|net.?zero|insulation|heat pumps?|energy transition)\b/i],
  ['infrastructure', /\b(rail\w*|roads?|metro|bridges?|ports?|airports?|broadband|grid|infrastructure|tunnel|water|pipeline|motorway)\b/i],
  ['education', /\b(schools?|teachers?|universit\w*|education|apprentice\w*|training|classrooms?)\b/i],
  ['defence', /\b(defen[cs]e|army|military|navy|frigates?|procure\w*)\b/i],
  ['welfare', /\b(pensions?|benefits?|welfare|child\w*|payments?|allowances?|grants?|credits?|subsid\w*)\b/i],
  ['reform', /\b(reform\w*|restructur\w*|merge\w*|agency|overhaul\w*|privati[sz]\w*|devol\w*|regulat\w*|new body|commission)\b/i],
];

const SPEND_KIND: Record<SpendKey, ProgrammeKind> = { health: 'health', education: 'education', housing: 'housing', defence: 'defence', welfare: 'welfare', infrastructure: 'infrastructure', climate: 'climate' };

export interface Classified {
  kind: ProgrammeKind;
  costPct: number;
  name: string;
}

/** Decides whether a decision is a programme that has to be delivered, and what sort. Tax changes and cuts are not. */
export function classify(s: GameState, summary: string, source: DecisionReview['source'], costBn = 0): Classified | null {
  const text = summary.trim();
  // the budget panel's own wording, recognised whichever way the preflight labelled it
  if (/^(Raise|Cut) .*(rate|VAT)/i.test(text) && source !== 'text') return null;
  const bm = /^(Increase|Cut) (\w+) spending.*\((-?[\d.]+)% → (-?[\d.]+)% of GDP\)/i.exec(text);
  if (bm && (SPEND_KEYS as string[]).includes(bm[2])) {
    if (bm[1].toLowerCase() === 'cut') return null;
    const kind = SPEND_KIND[bm[2] as SpendKey];
    return { kind, costPct: Math.max(0, Number(bm[4]) - Number(bm[3])), name: `${KIND_LABEL[kind]} spending increase` };
  }
  if (source === 'budget') return null;
  if (/^(response to ".*": )?(cut|scrap|abolish|repeal|freeze|end|reduce|lower)\b/i.test(text.replace(/^Response to "[^"]*": /, '')) && !/\b(plan|programme|scheme|build)\b/i.test(text)) return null;
  const probe = responsePart(text);
  const hit = KEYWORDS.find(([, re]) => re.test(probe));
  if (!hit && /\b(tax|vat|levy|duty)\b/i.test(probe)) return null;
  const kind = hit?.[0] ?? 'other';
  const name = shortName(text);
  const costPct = Math.max(0, bnToPct(s.country, costBn));
  // political manoeuvres and gestures with no cost and no recognisable programme have nothing to deliver
  if (kind === 'other' && costPct < 0.02) return null;
  return { kind, costPct, name };
}

function responsePart(text: string): string {
  return text.replace(/^Response to "[^"]*": /, '');
}

function shortName(text: string): string {
  const body = responsePart(text);
  // event responses read "Label: detail"; the label names the programme
  const label = /^([^:]{6,48}): /.exec(body)?.[1];
  const t = label ?? body;
  if (t.length <= 64) return t;
  const cut = t.slice(0, 64);
  return `${cut.slice(0, cut.lastIndexOf(' ') > 30 ? cut.lastIndexOf(' ') : 64)}…`;
}

const BAD = /\b(fail\w*|overran|over budget|overrun|delay\w*|scrapp\w*|abandon\w*|collaps\w*|cancel\w*|botch\w*|missed|shortfall|cost more)\b/i;
const GOOD = /\b(succe\w*|worked|delivered|on time|on budget|completed|lasting)\b/i;

export interface RiskInput {
  kind: ProgrammeKind;
  costPct: number;
  /** programmes launched this year, including this one */
  launched: number;
  effectsAbs: number;
  precedents: { what_happened: string }[];
  confidence?: 'low' | 'medium' | 'high';
  failedBefore: number;
  deliveredBefore: number;
}

export function riskOf(s: GameState, i: RiskInput): { risk: number; factors: RiskFactors; reasons: string[] } {
  const capacity = stateCapacity(s.country);
  const ambition = clamp(i.costPct / 0.7 + 0.15 * clamp(i.effectsAbs / 1.5, 0, 1), 0, 1);
  const overload = clamp((i.launched - 2) * 0.25, 0, 1);
  const bad = i.precedents.filter((p) => BAD.test(p.what_happened)).length;
  const good = i.precedents.filter((p) => GOOD.test(p.what_happened)).length;
  const precedent = i.precedents.length ? clamp(0.3 + 0.35 * bad - 0.2 * good, 0, 1) : i.confidence === undefined ? 0.4 : 0.55;
  const record = clamp(i.failedBefore * 0.25 - i.deliveredBefore * 0.1, 0, 1);
  const inherent = INHERENT[i.kind];
  const diffMult = s.difficulty === 'easy' ? 0.8 : s.difficulty === 'hardcore' ? 1.25 : 1;
  const raw = 0.02 + 0.22 * inherent + 0.3 * (1 - capacity) + 0.16 * ambition + 0.06 * overload + 0.08 * precedent + 0.06 * record + (i.confidence === 'low' ? 0.03 : 0);
  const risk = round(clamp(raw * 0.85 * diffMult, 0.04, 0.85), 2);
  const reasons: string[] = [];
  if (capacity < 0.5) reasons.push('The state has a weak record of delivering projects');
  else if (capacity > 0.7) reasons.push('A capable civil service lowers the risk');
  if (inherent >= 0.55) reasons.push(`${KIND_LABEL[i.kind]} projects often run late or over budget`);
  if (ambition > 0.5) reasons.push('Large and ambitious for one budget');
  if (overload > 0) reasons.push(`${i.launched} new programmes launched at once strain the system`);
  if (bad > 0) reasons.push('Similar efforts elsewhere ran into trouble');
  else if (!i.precedents.length) reasons.push('No clear precedent to learn from');
  if (record > 0.2) reasons.push('Your earlier programmes have already slipped');
  return { risk, factors: { capacity: round(1 - capacity, 2), ambition: round(ambition, 2), overload: round(overload, 2), precedent: round(precedent, 2), inherent: round(inherent, 2), record: round(record, 2) }, reasons: reasons.slice(0, 4) };
}

export const riskLabel = (r: number) => (r >= 0.4 ? 'High' : r >= 0.22 ? 'Medium' : 'Low');

// ------------------------------------------------------------------ state

export function deliveryOf(s: GameState): DeliveryState {
  return (s.sys.delivery as DeliveryState | undefined) ?? initDelivery(s);
}
export function initDelivery(s: GameState): DeliveryState {
  const st = (s.sys.delivery ??= { v: 1, programmes: [], preparedYear: s.year - 1 }) as DeliveryState;
  return st;
}

/** Programmes registered in the year being signed. */
export function registerProgrammes(s: GameState, reviews: DecisionReview[], year: number) {
  const st = initDelivery(s);
  const rows = reviews
    .map((r) => ({ r, c: classify(s, r.summary, r.source, r.fiscal_cost_bn) }))
    .filter((x): x is { r: DecisionReview; c: Classified } => !!x.c && !st.programmes.some((p) => p.decisionId === x.r.id));
  const failedBefore = st.programmes.filter((p) => p.status === 'failed').length;
  const deliveredBefore = st.programmes.filter((p) => p.status === 'delivered' && !p.history.some((h) => h.status !== 'on_track' && h.status !== 'delivered')).length;
  rows.forEach(({ r, c }, idx) => {
    const effectsAbs = r.effects.reduce((t, e) => t + Math.abs(e.delta), 0);
    const { risk, factors, reasons } = riskOf(s, { kind: c.kind, costPct: c.costPct, launched: rows.length, effectsAbs, precedents: r.precedents, confidence: r.confidence, failedBefore, deliveredBefore });
    const rng = makeRng(s.seed, `fate-${r.id}-${idx}`);
    const steps: DeliveryStatus[] = [];
    if (rng.chance(risk * 0.85)) {
      const failW = 0.12 + 0.35 * factors.ambition + 0.15 * factors.capacity;
      const overW = 0.3;
      const delayW = 0.5;
      const x = rng.next() * (failW + overW + delayW);
      const first: DeliveryStatus = x < delayW ? 'delayed' : x < delayW + overW ? 'over_budget' : 'failed';
      steps.push(first);
      if (first === 'delayed' && rng.chance(0.35 + 0.25 * factors.ambition)) steps.push(rng.chance(0.65) ? 'over_budget' : 'failed');
      else if (first === 'over_budget' && rng.chance(0.15 + 0.2 * factors.ambition)) steps.push('failed');
    }
    const maxLag = Math.max(0, ...r.effects.map((e) => e.lag_years));
    const endsYear = year + clamp(maxLag + 2, 2, 4);
    st.programmes.push({
      id: `dlv-${r.id}`,
      decisionId: r.id,
      summary: c.name,
      kind: c.kind,
      year,
      costPct: round(c.costPct, 2),
      risk,
      factors,
      reasons,
      status: 'on_track',
      statusYear: year,
      history: [{ year, status: 'on_track', note: 'Announced and under way' }],
      fate: { onset: 1 + (rng.chance(0.4) ? 1 : 0), steps },
      overrunPct: 0,
      pending: [],
      endsYear,
    });
  });
}

// ------------------------------------------------------------------ yearly transitions

const NOUN: Record<ProgrammeKind, string> = { housing: 'housing programme', health: 'hospital programme', it: 'IT system', infrastructure: 'infrastructure project', climate: 'retrofit and climate scheme', education: 'schools programme', welfare: 'payments scheme', defence: 'procurement programme', reform: 'reform', other: 'programme' };
const TITLES: Record<ProgrammeKind, Record<'delayed' | 'over_budget' | 'failed', string>> = {
  housing: { delayed: 'Housing delivery falls behind target', over_budget: 'Housing scheme costs overrun', failed: 'Housing target missed by a wide margin' },
  health: { delayed: 'Hospital project delayed', over_budget: 'Hospital build over budget', failed: 'Health reform stalls' },
  it: { delayed: 'Government IT system running late', over_budget: 'IT system over budget again', failed: 'IT system scrapped after costly failure' },
  infrastructure: { delayed: 'Major project delayed again', over_budget: 'Infrastructure bill climbs', failed: 'Flagship project shelved' },
  climate: { delayed: 'Retrofit scheme falls behind', over_budget: 'Climate scheme costs overrun', failed: 'Climate programme misses its targets' },
  education: { delayed: 'School programme running late', over_budget: 'Schools budget overspent', failed: 'Education plan quietly dropped' },
  welfare: { delayed: 'Payments delayed by system problems', over_budget: 'Payments scheme costs more than planned', failed: 'Payments scheme collapses in error' },
  defence: { delayed: 'Defence order delayed', over_budget: 'Defence procurement over budget', failed: 'Defence contract cancelled' },
  reform: { delayed: 'Reform stuck in the system', over_budget: 'Reform costs more than promised', failed: 'Reform abandoned' },
  other: { delayed: 'Government plan falls behind', over_budget: 'Government programme over budget', failed: 'Government programme fails' },
};

function beatFor(s: GameState, p: Programme, status: 'delayed' | 'over_budget' | 'failed', year: number): Beat {
  const noun = NOUN[p.kind];
  const age = year - p.year;
  const title = TITLES[p.kind][status];
  const gap = status === 'delayed' ? 'a year behind' : status === 'over_budget' ? `costing about ${Math.round(30 + p.risk * 40)}% more than planned` : 'unlikely ever to deliver what was promised';
  const facts = [
    `Programme: "${p.summary}" (announced ${p.year}, ${age} year${age === 1 ? '' : 's'} ago)`,
    `Status now: ${status.replace('_', ' ')}; the ${noun} is ${gap}`,
    `Why it was risky: ${p.reasons.slice(0, 2).join('; ') || 'ambitious for the state to deliver'}`,
    'Delivery problems like this are a gap between announcing a policy and making it work; do not invent causes beyond these',
  ];
  return {
    id: `beat-${p.id}-${status}-${year}`,
    year,
    storyId: p.id,
    kind: 'delivery',
    eventKind: `delivery_${status}`,
    label: 'Delivery problem',
    severity: status === 'failed' ? 'major' : status === 'over_budget' ? 'major' : 'minor',
    facts,
    hint: {
      title,
      description:
        status === 'delayed'
          ? `The ${noun} announced in ${p.year} is behind schedule. Officials blame planning, procurement and staffing; the opposition calls it a promise that has not been kept.`
          : status === 'over_budget'
            ? `The ${noun} announced in ${p.year} is now forecast to cost well above its budget. The finance department has asked for a review of every contract.`
            : `The ${noun} announced in ${p.year} has been halted after an internal review found it cannot deliver what was promised. Money already spent will not be recovered.`,
      choices: [
        ['Own up and reset', 'Publish a new timetable and name a minister who answers for it.'],
        ['Blame the contractors', 'Say delays are down to suppliers and planning and hold the line.'],
        ['Bring in outside help', 'Hire an independent delivery unit with powers to step in.'],
      ],
    },
    shock: status === 'over_budget' ? { deficit: round(0.1 + p.costPct * 0.15, 2) } : {},
    scandal: status === 'failed' ? 1.4 : status === 'over_budget' ? 0.7 : 0.35,
    weight: status === 'failed' ? 3 : status === 'over_budget' ? 2 : 1,
  };
}

/** Moves every live programme one year on. Returns the beats for events. Idempotent per year via preparedYear. */
export function advanceDelivery(s: GameState, year: number): Beat[] {
  const st = initDelivery(s);
  if (st.preparedYear >= year) return [];
  st.preparedYear = year;
  const beats: Beat[] = [];
  for (const p of st.programmes) {
    if (p.status === 'delivered' || p.status === 'failed') continue;
    const age = year - p.year;
    if (age < 1) continue;
    const i = p.history.length - 1;
    if (i < p.fate.steps.length && age >= p.fate.onset + i) {
      const next = p.fate.steps[i];
      p.status = next;
      p.statusYear = year;
      applyTransition(s, p, next, year);
      beats.push(beatFor(s, p, next as 'delayed' | 'over_budget' | 'failed', year));
    } else if (i >= p.fate.steps.length && year >= p.endsYear) {
      const late = p.history.some((h) => h.status === 'delayed' || h.status === 'over_budget');
      p.status = 'delivered';
      p.statusYear = year;
      p.overrunPct = 0;
      p.history.push({ year, status: 'delivered', note: late ? 'Delivered late' : 'Delivered' });
    }
  }
  return beats;
}

function applyTransition(s: GameState, p: Programme, status: DeliveryStatus, year: number) {
  const items = s.pipeline.filter((x) => x.decisionId === p.decisionId);
  if (status === 'delayed') {
    for (const it of items) if (it.realised === undefined && it.landsYear >= year) it.landsYear += 1;
    p.endsYear += 1;
    p.history.push({ year, status, note: `Slipped a year; ${items.filter((x) => x.realised === undefined).length} expected effect(s) pushed back` });
  } else if (status === 'over_budget') {
    p.overrunPct = round(Math.max(0.03, p.costPct * 0.3), 2);
    p.history.push({ year, status, note: `Costs running over, about ${p.overrunPct}% of GDP a year extra` });
  } else if (status === 'failed') {
    let cut = 0;
    for (const it of items) {
      if (it.realised === undefined && it.landsYear >= year) {
        it.delta = round(it.delta * 0.35, 2);
        it.range = [round(it.range[0] * 0.35, 2), round(it.range[1] * 0.35, 2)];
        if (!it.summary.endsWith('(failed delivery)')) it.summary = `${it.summary} (failed delivery)`;
        cut++;
      } else if (it.realised !== undefined && Math.abs(it.realised) >= 0.05) {
        p.pending.push({ indicator: it.indicator as IndicatorKey, value: round(-0.3 * it.realised, 2), label: `${p.summary}: delivery failed, part of the benefit lost` });
      }
    }
    p.overrunPct = round(Math.max(0.02, p.costPct * 0.15), 2);
    p.history.push({ year, status, note: cut ? `Failed; ${cut} expected effect(s) cut to about a third` : 'Failed; money already spent is lost' });
  }
}

// ------------------------------------------------------------------ what the simulation sees

export const activeProgrammes = (s: GameState) => initDelivery(s).programmes.filter((p) => p.status !== 'delivered' && p.status !== 'failed' && p.history.length > 0);

/** Keeps the recurring-cost list in step with programme overruns; one entry per programme. */
export function syncOverruns(s: GameState) {
  const st = initDelivery(s);
  const ids = new Set<string>();
  for (const p of st.programmes) {
    const live = (p.status === 'over_budget' || p.status === 'failed') && p.overrunPct > 0 && s.year - p.statusYear <= 3;
    if (live) {
      ids.add(p.id);
      const row = s.gov.recurring.find((r) => r.id === p.id);
      if (row) row.pct = p.overrunPct;
      else s.gov.recurring.push({ id: p.id, summary: `${p.summary}: cost overrun`, pct: p.overrunPct });
    }
  }
  s.gov.recurring = s.gov.recurring.filter((r) => !r.id.startsWith('dlv-') || ids.has(r.id));
}

export function describeProgramme(p: Programme) {
  return { programme: p.summary, announced: p.year, status: p.status.replace('_', ' '), risk: riskLabel(p.risk).toLowerCase() };
}

/** Failures the opposition can use, for AI context. */
export function failuresForContext(s: GameState) {
  return initDelivery(s)
    .programmes.filter((p) => p.status === 'delayed' || p.status === 'over_budget' || p.status === 'failed')
    .slice(-5)
    .map((p) => describeProgramme(p));
}


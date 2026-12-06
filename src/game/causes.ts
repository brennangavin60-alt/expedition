import type { Cause, CauseKind, Causes, GroupKey, IndicatorKey, Indicators } from '../../shared/types';
import { GROUP_KEYS, GROUP_WEIGHTS, INDICATOR_KEYS } from '../../shared/types';
import { stepYear, type StepInput } from '../engine/economy';
import { clamp, round } from '../engine/rng';

/** A labelled contribution that went straight into the macro model as an effect or shock. */
export interface Labelled {
  label: string;
  indicator: IndicatorKey;
  value: number;
  kind: CauseKind;
  fromYear?: number;
}

const tidy = (list: Cause[], eps: number) =>
  list
    .map((c) => ({ ...c, value: round(c.value, 2) }))
    .filter((c) => Math.abs(c.value) >= eps)
    .sort((a, b) => Math.abs(b.value) - Math.abs(a.value));

/**
 * Splits each indicator's change into: the underlying trend (no budget change, no effects),
 * this year's budget, each labelled effect or shock, and knock-on effects through the model
 * (e.g. slower growth pushing up unemployment). Uses counterfactual runs of the same seeded
 * step, so the parts add up to the actual change.
 */
export function indicatorCauses(inp: StepInput, after: Indicators, pieces: Labelled[]): Causes {
  const noFx = stepYear({ ...inp, effects: {}, shocks: {} });
  const flat = stepYear({ ...inp, budget: inp.prevBudget, recurringPct: inp.prevRecurringPct, effects: {}, shocks: {} });
  const out: Causes = {};
  for (const k of INDICATOR_KEYS) {
    const list: Cause[] = [
      { label: 'Underlying trend', value: flat[k] - inp.prev[k], kind: 'trend' },
      { label: "This year's budget", value: noFx[k] - flat[k], kind: 'budget' },
    ];
    const direct = pieces.filter((p) => p.indicator === k);
    // merge pieces with the same label (several effects of one decision)
    const merged = new Map<string, Cause>();
    for (const p of direct) {
      const m = merged.get(p.label);
      if (m) m.value += p.value;
      else merged.set(p.label, { label: p.label, value: p.value, kind: p.kind, fromYear: p.fromYear });
    }
    list.push(...merged.values());
    const knock = after[k] - noFx[k] - direct.reduce((t, p) => t + p.value, 0);
    list.push({ label: 'Knock-on effects through the economy', value: knock, kind: 'knock-on' });
    out[k] = tidy(list, 0.01);
  }
  return out;
}

const wmean = (deltas: Partial<Record<GroupKey, number>>) => {
  let s = 0;
  let w = 0;
  for (const g of GROUP_KEYS) {
    s += (deltas[g] ?? 0) * GROUP_WEIGHTS[g];
    w += GROUP_WEIGHTS[g];
  }
  return s / w;
};

export interface ApprovalCauseInput {
  approvalBefore: number;
  /** approval straight after the group update */
  approvalAfterUpdate: number;
  /** final approval after pledges and systems */
  approvalFinal: number;
  decisions: { label: string; kind: CauseKind; deltas: Partial<Record<GroupKey, number>> }[];
  mood: Record<GroupKey, number>;
  /** flat hits applied to every group */
  flat: { label: string; value: number; kind: CauseKind }[];
  /** known adjustments made after the group update */
  post: { label: string; value: number; kind: CauseKind }[];
}

export function approvalCauses(a: ApprovalCauseInput): Cause[] {
  const list: Cause[] = [];
  for (const d of a.decisions) list.push({ label: d.label, value: wmean(d.deltas), kind: d.kind });
  const mood = Object.fromEntries(GROUP_KEYS.map((g) => [g, clamp(a.mood[g], -10, 10)])) as Record<GroupKey, number>;
  list.push({ label: 'The economy and the cost of living', value: wmean(mood), kind: 'trend' });
  for (const f of a.flat) list.push({ label: f.label, value: -f.value, kind: f.kind });
  const explained = list.reduce((t, c) => t + c.value, 0);
  list.push({ label: 'Drift towards your party base, and time in office', value: a.approvalAfterUpdate - a.approvalBefore - explained, kind: 'politics' });
  for (const p of a.post) list.push(p);
  const rest = a.approvalFinal - a.approvalAfterUpdate - a.post.reduce((t, c) => t + c.value, 0);
  list.push({ label: 'Other political events', value: rest, kind: 'other' });
  return tidy(list, 0.1);
}

export const CAUSE_KIND_LABEL: Record<CauseKind, string> = {
  trend: 'Background',
  budget: 'Budget',
  decision: 'Decision this year',
  delayed: 'Earlier decision',
  event: 'Event',
  'knock-on': 'Knock-on',
  system: 'Politics',
  politics: 'Politics',
  other: 'Other',
};

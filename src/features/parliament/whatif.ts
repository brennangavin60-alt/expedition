// "What if?" preview: engine projection first, optional AI estimate on top.
import type { GroupKey, IndicatorKey, SpendKey, TaxKey } from '../../../shared/types';
import { GROUP_LABELS, INDICATOR_KEYS, INDICATOR_META, SPEND_KEYS, SPEND_LABELS, TAX_KEYS, TAX_LABELS } from '../../../shared/types';
import { bnToPct, project } from '../../engine/economy';
import { api, withFallback } from '../../game/api';
import { finalDecisions } from '../../game/gov';
import { aiContext } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { getGame, update } from '../../game/store';
import { spendCapital } from '../../game/systems';
import { toast } from '../../ui/kit';
import { COST } from './engine';
import { parliament, type WhatIfGroup, type WhatIfResult } from './state';

const THRESH: Record<IndicatorKey, number> = { gdp_growth: 0.1, unemployment: 0.1, inflation: 0.1, debt_to_gdp: 1, deficit: 0.2, house_prices: 0.4, emigration: 0.15, gini: 0.1 };

const SPEND_GROUPS: Record<SpendKey, Partial<Record<GroupKey, number>>> = {
  health: { pensioners: 1, public_sector: 0.5 },
  education: { students: 1, young: 0.6, public_sector: 0.4 },
  housing: { renters: 1, young: 0.5 },
  defence: {},
  welfare: { pensioners: 0.5, renters: 0.5, young: 0.3 },
  infrastructure: { business: 0.4, farmers: 0.3 },
  climate: { young: 0.4 },
};
const TAX_GROUPS: Record<TaxKey, Partial<Record<GroupKey, number>>> = {
  income_tax: { business: -0.6, public_sector: -0.2, homeowners: -0.2, young: -0.3 },
  corporate_tax: { business: -1 },
  vat: { renters: -0.3, pensioners: -0.3, young: -0.3, students: -0.3 },
};

const sizeOf = (x: number, unit: number): WhatIfResult['indicators'][number]['size'] => (x >= unit * 7 ? 'large' : x >= unit * 3 ? 'moderate' : 'small');

/** Fingerprint of the package so the same preview is never charged twice. */
export function packageKey(s: GameState): string {
  return JSON.stringify([s.year, s.draft.budget, finalDecisions(s).map((d) => d.summary)]);
}

export function whatIfStatus(s: GameState) {
  const used = s.whatIfUsed;
  const left = Math.max(0, COST.whatIfFree - used);
  const p = parliament(s);
  const cached = !!p.whatIf && p.whatIf.key === packageKey(s);
  return { used, left, free: left > 0, cost: COST.whatIf, cached, canAfford: left > 0 || s.capital >= COST.whatIf };
}

/** Deterministic projection of the package against carrying on as now. */
export function engineWhatIf(s: GameState): WhatIfResult {
  const decisions = finalDecisions(s);
  const recurring = s.gov.recurring.reduce((t, r) => t + r.pct, 0);
  const extra = (s.gov.preflight?.decisions ?? []).filter((d) => decisions.find((x) => x.summary === d.summary)?.source !== 'budget').reduce((t, d) => t + bnToPct(s.country, d.cost_bn), 0);
  const base = project(s.country, s.indicators, s.lastBudget, recurring, s.pipeline, s.year, 3, s.seed);
  const withPkg = project(s.country, s.indicators, s.draft.budget, recurring + extra, s.pipeline, s.year, 3, s.seed);
  const indicators: WhatIfResult['indicators'] = [];
  for (const k of INDICATOR_KEYS) {
    const b3 = base[2].mid[k];
    const p3 = withPkg[2].mid[k];
    const d = p3 - b3;
    const t = THRESH[k];
    const m = INDICATOR_META[k];
    const dp = m.decimals + (m.decimals === 0 ? 0 : 0);
    const note =
      Math.abs(d) < t
        ? `${m.label} barely moves: ${p3.toFixed(dp)}${m.unit} in three years either way.`
        : `${m.label} ${s.indicators[k].toFixed(dp)} now, ${p3.toFixed(dp)}${m.unit} in three years with the package, against ${b3.toFixed(dp)}${m.unit} on current policy.`;
    indicators.push({ indicator: k, direction: Math.abs(d) < t ? 'flat' : d > 0 ? 'up' : 'down', size: sizeOf(Math.abs(d), t), note, now: s.indicators[k], in3: p3 });
  }
  const gscore: Partial<Record<GroupKey, number>> = {};
  const top: Partial<Record<GroupKey, { v: number; what: string }>> = {};
  const credit = (g: GroupKey, v: number, what: string) => {
    gscore[g] = (gscore[g] ?? 0) + v;
    if (Math.abs(v) > Math.abs(top[g]?.v ?? 0)) top[g] = { v, what };
  };
  for (const k of SPEND_KEYS) {
    const d = (s.draft.budget.spending[k] - s.lastBudget.spending[k]) * 3;
    for (const [g, w] of Object.entries(SPEND_GROUPS[k])) credit(g as GroupKey, d * (w as number), `${SPEND_LABELS[k].toLowerCase()} spending`);
  }
  for (const k of TAX_KEYS) {
    const d = (s.draft.budget.taxes[k] - s.lastBudget.taxes[k]) * 0.5;
    for (const [g, w] of Object.entries(TAX_GROUPS[k])) credit(g as GroupKey, d * (w as number), TAX_LABELS[k].toLowerCase());
  }
  const groups: WhatIfGroup[] = Object.entries(gscore)
    .filter(([, v]) => Math.abs(v as number) >= 0.4)
    .sort((a, b) => Math.abs(b[1] as number) - Math.abs(a[1] as number))
    .slice(0, 5)
    .map(([g, v]) => ({ group: g, direction: (v as number) > 0 ? 'up' : 'down', size: Math.abs(v as number) >= 2.5 ? 'large' : Math.abs(v as number) >= 1.2 ? 'moderate' : 'small', note: `Mostly because of the change to ${top[g as GroupKey]?.what ?? 'the budget'}.` }));
  const moved = indicators.filter((i) => i.direction !== 'flat');
  const worst = [...moved].sort((a, b) => Number(b.size === 'large') - Number(a.size === 'large'))[0];
  const nonBudget = decisions.filter((d) => d.source !== 'budget').length;
  return {
    source: 'engine',
    summary: moved.length ? `On the engine’s numbers the package mainly moves ${moved.slice(0, 3).map((i) => INDICATOR_META[i.indicator as IndicatorKey].label.toLowerCase()).join(', ')} over three years.` : 'On the engine’s numbers the package changes little over three years.',
    confidence: 'low',
    indicators,
    groups,
    risks: [
      ...(nonBudget ? [`${nonBudget} decision${nonBudget === 1 ? '' : 's'} in the package are not in the budget panel. The engine only counts their stated cost, not their effects.`] : []),
      ...(worst ? [`The biggest swing is in ${INDICATOR_META[worst.indicator as IndicatorKey].label.toLowerCase()}.`] : []),
    ],
  };
}

interface WhatIfReply {
  summary: string;
  confidence: 'low' | 'medium' | 'high';
  indicators: { indicator: string; direction: 'up' | 'down' | 'flat'; size: 'small' | 'moderate' | 'large'; note: string }[];
  groups: { group: string; direction: 'up' | 'down' | 'flat'; size: 'small' | 'moderate' | 'large'; note: string }[];
  risks: string[];
}

/** Run the preview. Shows the engine projection at once; the AI estimate replaces the wording when it arrives. */
export async function requestWhatIf(): Promise<boolean> {
  const g = getGame();
  const st = whatIfStatus(g);
  const key = packageKey(g);
  const p = parliament(g);
  if (p.whatIf?.key === key) return true;
  if (!st.canAfford) {
    toast(`Previews are used up. Another costs ${COST.whatIf} political capital and you have ${Math.round(g.capital)}.`);
    return false;
  }
  const engine = engineWhatIf(g);
  update((s) => {
    if (s.whatIfUsed < COST.whatIfFree) s.whatIfUsed += 1;
    else spendCapital(s, COST.whatIf, 'Commissioned a policy preview');
    parliament(s).whatIf = { year: s.year, key, result: engine };
  });
  const decisions = finalDecisions(g);
  const { data, offline } = await withFallback(
    () =>
      api<WhatIfReply>('/ext/parliament/whatif', {
        context: aiContext(g),
        decisions: decisions.map((d) => ({ summary: d.summary, source: d.source, cost_bn: g.gov.preflight?.decisions.find((x) => x.summary === d.summary)?.cost_bn ?? 0 })),
        engine: engine.indicators.filter((i) => i.direction !== 'flat').map((i) => ({ indicator: i.indicator, direction: i.direction, size: i.size, now: i.now, in_three_years: i.in3 })),
      }),
    () => null as unknown as WhatIfReply,
  );
  if (offline || !data?.indicators) return true;
  const valid = new Set<string>(INDICATOR_KEYS);
  const groupOk = new Set<string>(Object.keys(GROUP_LABELS));
  const merged: WhatIfResult = {
    source: 'ai',
    summary: data.summary,
    confidence: data.confidence,
    indicators: data.indicators
      .filter((i) => valid.has(i.indicator))
      .map((i) => {
        const e = engine.indicators.find((x) => x.indicator === i.indicator);
        return { ...i, now: e?.now, in3: e?.in3 };
      }),
    groups: data.groups.filter((x) => groupOk.has(x.group)),
    risks: data.risks.slice(0, 4),
  };
  update((s) => {
    const w = parliament(s).whatIf;
    if (w && w.key === key) w.result = merged;
  });
  return true;
}

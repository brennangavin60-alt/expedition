import type { Budget, Country, Indicators, SpendKey, TaxKey } from '../../../shared/types';
import { SPEND_KEYS, SPEND_LABELS, TAX_KEYS } from '../../../shared/types';
import { fiscalPicture, otherSpending, revenueFor, type FiscalPicture } from '../../engine/economy';
import type { GameState } from '../../game/state';
import { econ, recurringOf } from './state';

export interface Line {
  id: string;
  label: string;
  side: 'revenue' | 'spend';
  /** % of GDP */
  pct: number;
  /** same line in the comparison column, if there is one */
  was?: number;
  detail?: string;
}

export interface Snapshot {
  label: string;
  year?: number;
  lines: Line[];
  revenue: number;
  spending: number;
  /** spending minus revenue, % of GDP: positive is a deficit */
  gap: number;
  picture: FiscalPicture;
}

/** Rough shares of baseline revenue by source. The remainder is social contributions, excise, property and the rest. */
function revenueShares(c: Country): Record<TaxKey | 'other', number> {
  if (c.id.startsWith('usa')) return { income_tax: 0.5, corporate_tax: 0.07, vat: 0.04, other: 0.39 };
  if (c.tags.includes('tax haven') || c.economy === 'tech') return { income_tax: 0.3, corporate_tax: 0.17, vat: 0.17, other: 0.36 };
  if (c.id.startsWith('uk')) return { income_tax: 0.28, corporate_tax: 0.09, vat: 0.17, other: 0.46 };
  return { income_tax: 0.28, corporate_tax: 0.08, vat: 0.2, other: 0.44 };
}

const TAX_NAMES: Record<TaxKey, string> = { income_tax: 'Income tax', corporate_tax: 'Corporate tax', vat: 'VAT and sales taxes' };

/** Revenue by source. The three taxes are the baseline share plus what revenueFor says the rate change adds, so the parts sum to revenueFor. */
export function revenueParts(c: Country, b: Budget): Record<TaxKey | 'other', number> {
  const share = revenueShares(c);
  const out = { income_tax: 0, corporate_tax: 0, vat: 0, other: c.revenue * share.other } as Record<TaxKey | 'other', number>;
  for (const k of TAX_KEYS) {
    const only: Budget = { taxes: { ...c.budget.taxes, [k]: b.taxes[k] }, spending: c.budget.spending };
    out[k] = c.revenue * share[k] + (revenueFor(c, only) - c.revenue);
  }
  return out;
}

export function snapshot(c: Country, b: Budget, ind: Indicators, recurring: number, label: string, year?: number): Snapshot {
  const rev = revenueParts(c, b);
  const pic = fiscalPicture(c, b, ind, recurring);
  const lines: Line[] = [
    ...TAX_KEYS.map((k) => ({ id: k, label: TAX_NAMES[k], side: 'revenue' as const, pct: rev[k] })),
    { id: 'other_rev', label: 'Social contributions and other revenue', side: 'revenue', pct: rev.other },
    ...SPEND_KEYS.map((k: SpendKey) => ({ id: k, label: SPEND_LABELS[k], side: 'spend' as const, pct: b.spending[k] })),
    { id: 'other_spend', label: 'Pensions, public pay and other fixed spending', side: 'spend', pct: otherSpending(c) },
    { id: 'interest', label: 'Debt interest', side: 'spend', pct: pic.interest },
    { id: 'recurring', label: 'New recurring commitments', side: 'spend', pct: recurring },
  ];
  return { label, year, lines, revenue: pic.revenue, spending: pic.programmes + pic.other + pic.recurring + pic.interest, gap: pic.deficit, picture: pic };
}

export type CompareMode = 'year' | 'draft';

export interface BudgetView {
  now: Snapshot;
  then: Snapshot;
  mode: CompareMode;
  /** the deficit the model actually booked last year after stabilisers and one-offs */
  bookedDeficit?: number;
  adjustment?: number;
}

export const draftDiffers = (s: GameState) => {
  const d = s.draft?.budget;
  if (!d || s.phase !== 'government') return false;
  return [...TAX_KEYS.map((k) => d.taxes[k] !== s.budget.taxes[k]), ...SPEND_KEYS.map((k) => Math.abs(d.spending[k] - s.budget.spending[k]) > 1e-6)].some(Boolean);
};

/** What the screen shows: the budget in force against last year's, or your draft against the one in force. */
export function budgetView(s: GameState, mode: CompareMode): BudgetView {
  const c = s.country;
  const rec = recurringOf(s);
  const records = econ(s).budgets;
  const prev = records.length >= 2 ? records[records.length - 2] : undefined;
  const thenSnap = prev
    ? { ...snapshot(c, prev.budget, c.baseline, prev.recurringPct, `${prev.year}`, prev.year), picture: prev.picture }
    : snapshot(c, c.budget, c.baseline, 0, `${c.startYear - 1}`, c.startYear - 1);
  if (mode === 'draft' && draftDiffers(s)) {
    const inForce = snapshot(c, s.budget, s.indicators, rec, 'In force');
    const draft = snapshot(c, s.draft.budget, s.indicators, rec, 'Your draft');
    return { now: draft, then: inForce, mode };
  }
  const nowYear = records.length ? records[records.length - 1].year : undefined;
  const now = snapshot(c, s.budget, s.indicators, rec, nowYear ? `${nowYear} budget` : 'In force', nowYear);
  const last = records[records.length - 1];
  return { now, then: { ...thenSnap, label: prev ? `${prev.year}` : `${c.startYear - 1} (start)` }, mode: 'year', bookedDeficit: last?.deficit, adjustment: last ? last.deficit - last.picture.deficit : undefined };
}

export const lineWas = (v: BudgetView, id: string) => v.then.lines.find((l) => l.id === id)?.pct ?? 0;

import type { Pledge } from '../../../shared/types';
import { api, withFallback } from '../../game/api';
import type { GameState } from '../../game/state';
import { gdpLocalBn, revenueFor } from '../../engine/economy';
import { costOffline, mergeCouncil } from './costing';
import { checkPledge, isSettled, pledgeFromDraft, type PledgeDraft } from './pledges';
import { elSys, type CouncilReport } from './state';

/** Costs the package: first the budget model, then the AI fiscal council on top. Never throws. */
export async function costManifesto(s: GameState, drafts: PledgeDraft[]): Promise<CouncilReport> {
  const base = costOffline(s, drafts);
  const { data, offline } = await withFallback(
    () =>
      api<{ lines: { id: string; cost_pct: number; flags: string[]; comment: string }[]; summary: string }>('/ext/elections/cost-manifesto', {
        country: s.country.name,
        currency: s.country.currency,
        gdp_local_bn: Math.round(gdpLocalBn(s.country)),
        fiscal: {
          budget_position: balanceText(s.indicators.deficit),
          debt_pct_gdp: s.indicators.debt_to_gdp,
          revenue_pct_gdp: Math.round(10 * revenueFor(s.country, s.budget)) / 10,
          ceiling: 'a package should not push the deficit above 3% of GDP, or above today\'s level if it is already higher',
          model_net_cost_pct_gdp: base.net_cost_pct,
          model_borrowing_with_package: balanceText(base.implied_deficit),
          model_verdict: base.verdict,
        },
        indicators: s.indicators,
        budget: s.budget,
        pledges: drafts.map((d, i) => ({ id: d.id, n: i + 1, text: d.text, category: d.category, kind: d.target.kind, cost_pct_of_gdp: base.lines[i].cost_pct, model_flags: base.lines[i].flags })),
      }),
    () => null,
  );
  if (offline || !data || !data.lines?.length) return base;
  return mergeCouncil(s, drafts, base, data);
}

/** Files the current manifesto's record, then replaces it with the new pledges. Called inside update(). */
export function publishManifesto(s: GameState, drafts: PledgeDraft[], report: CouncilReport) {
  const e = elSys(s);
  if (s.gov.pledges.length) {
    const old: Pledge[] = s.gov.pledges.map((p) => {
      if (isSettled(p)) return p;
      const c = checkPledge(s, p, s.year + 1);
      return { ...p, status: c.status === 'kept' ? 'kept' : 'broken', note: c.note, settledYear: s.year };
    });
    e.archive.push({ year: s.manifestoYear ?? s.year, pledges: old });
    e.archive = e.archive.slice(-3);
  }
  const by = s.gov.nextElectionYear + (s.country.termYears || 4);
  s.gov.pledges = drafts.map((d, i) => {
    const l = report.lines.find((x) => x.id === d.id) ?? report.lines[i];
    const p = pledgeFromDraft(s, { ...d, target: { ...d.target, by }, cost_pct: l?.cost_pct ?? d.cost_pct }, l?.flags ?? [], l?.cost_bn, l?.comment);
    return p;
  });
  s.manifestoYear = s.gov.nextElectionYear;
  e.council = report;
}

/** Spells out the sign convention so nobody reads a surplus as a deficit. */
export function balanceText(deficit: number) {
  return deficit < 0 ? `surplus of ${Math.abs(deficit).toFixed(1)}% of GDP` : `deficit of ${deficit.toFixed(1)}% of GDP`;
}

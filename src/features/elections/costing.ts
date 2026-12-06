import { pctToBn } from '../../engine/economy';
import { round } from '../../engine/rng';
import type { GameState } from '../../game/state';
import type { CouncilLine, CouncilReport } from './state';
import type { PledgeDraft } from './pledges';

/** Deficit above which a package is judged against the existing gap rather than the 3% reference. */
const REFERENCE_DEFICIT = 3;

export interface CostedLine extends CouncilLine {
  draft: PledgeDraft;
}

/** First-pass costing straight from the budget model, with the flags a fiscal council would raise. */
export function costOffline(s: GameState, drafts: PledgeDraft[]): CouncilReport {
  const lines: CouncilLine[] = drafts.map((d) => {
    const flags: string[] = [];
    let comment = '';
    if (d.yieldGap) {
      flags.push('Implausible yield');
      comment = 'A higher rate raises less than the headline sum suggests: people shift income and profits, or the base is already stretched.';
    }
    const t = d.target;
    const clash = drafts.find((o) => o !== d && o.target.kind === t.kind && o.target.key === t.key && t.kind !== 'reform');
    if (clash) {
      flags.push(clash.target.dir === t.dir ? 'Double counting' : 'Contradiction');
      comment = clash.target.dir === t.dir ? 'Two promises cover the same line of the budget. The money can only be spent or raised once.' : 'This pledge cuts against another in the same package.';
    }
    if (t.kind === 'indicator') comment ||= 'An outcome target. It costs nothing directly, but other pledges can pull against it.';
    if (t.kind === 'reform') {
      flags.push('Vague');
      comment ||= 'No measurable commitment. The cost is a rough placeholder.';
    }
    return { id: d.id, cost_pct: round(d.cost_pct, 2), cost_bn: round(pctToBn(s.country, d.cost_pct), 1), flags, comment: comment || costComment(s, d), source: 'model' as const };
  });
  return summarise(s, drafts, lines, true);
}

function costComment(s: GameState, d: PledgeDraft): string {
  if (d.cost_pct > 0.005) return `Adds ${round(d.cost_pct, 2)}% of GDP to annual spending.`;
  if (d.cost_pct < -0.005) return `Raises about ${round(-d.cost_pct, 2)}% of GDP a year before behaviour changes.`;
  return d.target.dir === 'hold' ? 'No cost: a promise not to change the rate.' : 'No direct cost.';
}

/** Sums a package, adds package-level flags and sets the verdict. */
export function summarise(s: GameState, drafts: PledgeDraft[], lines: CouncilLine[], offline: boolean, aiSummary?: string): CouncilReport {
  const net = lines.reduce((t, l) => t + l.cost_pct, 0);
  const deficit = s.indicators.deficit;
  const implied = deficit + net;
  const spend = lines.filter((l) => l.cost_pct > 0).reduce((t, l) => t + l.cost_pct, 0);
  const raise = -lines.filter((l) => l.cost_pct < 0).reduce((t, l) => t + l.cost_pct, 0);
  const ceiling = Math.max(REFERENCE_DEFICIT, deficit);
  const gapPct = Math.max(0, implied - ceiling);
  const verdict: CouncilReport['verdict'] = gapPct > 0.15 ? 'does_not_add_up' : net > 0.25 && implied > REFERENCE_DEFICIT - 0.5 ? 'tight' : 'adds_up';
  if (spend > 0.5 && raise < spend * 0.3 && verdict !== 'adds_up') {
    for (const l of lines) if (l.cost_pct > 0.2 && !l.flags.includes('Unfunded')) l.flags.push('Unfunded');
  }
  if (verdict === 'adds_up') for (const l of lines) l.flags = l.flags.filter((x) => x !== 'Unfunded');
  // an outcome pledge on borrowing is checked against the package's own arithmetic, whatever else was flagged
  for (const d of drafts) {
    if (d.target.kind !== 'indicator' || d.target.key !== 'deficit') continue;
    const l = lines.find((x) => x.id === d.id);
    if (!l) continue;
    const to = d.target.to ?? REFERENCE_DEFICIT;
    l.flags = l.flags.filter((x) => x !== 'Contradiction');
    if (implied > to + 0.15) {
      l.flags.push('Contradiction');
      l.comment = `The package itself would push borrowing to ${round(implied, 1)}% of GDP, above the ${to}% promised.`;
    }
  }
  const gdp = pctToBn(s.country, 1);
  const cur = s.country.currency;
  const fmt = (bn: number) => `${cur}${Math.abs(bn) >= 10 ? Math.round(Math.abs(bn)) : round(Math.abs(bn), 1)}bn`;
  const text =
    verdict === 'adds_up'
      ? `The package ${net > 0 ? `costs about ${fmt(net * gdp)} a year` : `saves about ${fmt(-net * gdp)} a year`}. With a ${balanceText(deficit)} today, the balance would be a ${balanceText(implied)}.`
      : `The package adds about ${fmt(net * gdp)} a year. Starting from a ${balanceText(deficit)}, the balance would move to a ${balanceText(implied)}: ${fmt(gapPct * gdp)} a year more than the ${round(ceiling, 1)}% ceiling.`;
  return {
    year: s.gov.nextElectionYear,
    lines,
    verdict,
    net_cost_bn: round(net * gdp, 1),
    net_cost_pct: round(net, 2),
    gap_bn: round(gapPct * gdp, 1),
    implied_deficit: round(implied, 1),
    summary: aiSummary ?? text,
    offline,
  };
}

/** Takes the council's reply and keeps its numbers only where they are sane next to the budget model. */
export function mergeCouncil(s: GameState, drafts: PledgeDraft[], base: CouncilReport, ai: { lines: { id: string; cost_pct: number; flags: string[]; comment: string }[]; summary: string }): CouncilReport {
  const max = 3;
  const lines: CouncilLine[] = base.lines.map((b) => {
    const a = ai.lines.find((x) => x.id === b.id);
    if (!a) return b;
    const det = b.cost_pct;
    const ok = Number.isFinite(a.cost_pct) && Math.abs(a.cost_pct) <= max && (Math.abs(det) < 0.05 ? Math.abs(a.cost_pct) <= 0.6 : Math.sign(a.cost_pct) === Math.sign(det) && Math.abs(a.cost_pct) >= Math.abs(det) * 0.4 && Math.abs(a.cost_pct) <= Math.abs(det) * 2.5);
    const pct = ok ? round(a.cost_pct, 2) : det;
    const flags = [...new Set([...b.flags, ...a.flags.map((f) => f.trim()).filter(Boolean).slice(0, 3)])];
    return { id: b.id, cost_pct: pct, cost_bn: round(pctToBn(s.country, pct), 1), flags, comment: a.comment || b.comment, source: 'council' as const };
  });
  return summarise(s, drafts, lines, false, ai.summary || undefined);
}

/** Spells out the sign convention so nobody reads a surplus as a deficit. */
export function balanceText(deficit: number) {
  return deficit < 0 ? `surplus of ${Math.abs(deficit).toFixed(1)}% of GDP` : `deficit of ${deficit.toFixed(1)}% of GDP`;
}

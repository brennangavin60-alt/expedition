import { useMemo, useState } from 'react';
import { fmtMoney } from '../../game/selectors';
import { pctToBn } from '../../engine/economy';
import { go, useGame } from '../../game/store';
import type { GameState } from '../../game/state';
import { Button, Delta, Panel, Tabs, Tag } from '../../ui/kit';
import { WhyButton, WhyProvider } from '../../ui/why';
import { budgetView, draftDiffers, type BudgetView, type CompareMode, type Line, type Snapshot } from './budget';
import './economy.css';

const pct = (v: number) => `${v.toFixed(1)}%`;
const CHANGED = 0.05;

function money(g: GameState, p: number) {
  return fmtMoney(g, pctToBn(g.country, Math.abs(p)));
}

/** Revenue and spending as two bars on one scale. The unfunded gap is shaded in the revenue bar; a surplus in the spending bar. */
function PairedBars({ g, now }: { g: GameState; now: Snapshot }) {
  const rev = now.lines.filter((l) => l.side === 'revenue' && l.pct > 0);
  const spend = now.lines.filter((l) => l.side === 'spend' && l.pct > 0.001);
  const scale = Math.max(now.revenue, now.spending) || 1;
  const gap = now.gap;
  const label = `Revenue ${pct(now.revenue)} of GDP, spending ${pct(now.spending)}. ${gap > 0.05 ? `Gap of ${pct(gap)} borrowed.` : gap < -0.05 ? `Surplus of ${pct(-gap)}.` : 'Roughly balanced.'}`;
  const shade = (i: number, n: number) => 1 - (i / Math.max(1, n)) * 0.72;
  return (
    <div className="ec-bars" role="img" aria-label={label}>
      <div className="ec-bar-row">
        <span className="ec-bar-name eyebrow">Revenue</span>
        <div className="ec-bar-track">
          {rev.map((l, i) => (
            <span key={l.id} className="ec-seg" title={`${l.label}: ${pct(l.pct)} of GDP`} style={{ width: `${(l.pct / scale) * 100}%`, opacity: shade(i, rev.length) }} />
          ))}
          {gap > 0.05 && (
            <span className="ec-gap" style={{ width: `${(gap / scale) * 100}%` }} title={`Unfunded gap: ${pct(gap)} of GDP`}>
              {gap / scale > 0.2 && <span className="ec-gap-label">Gap {pct(gap)}</span>}
            </span>
          )}
        </div>
        <span className="num ec-bar-val">{pct(now.revenue)}</span>
      </div>
      <div className="ec-bar-row">
        <span className="ec-bar-name eyebrow">Spending</span>
        <div className="ec-bar-track">
          {spend.map((l, i) => (
            <span key={l.id} className="ec-seg" title={`${l.label}: ${pct(l.pct)} of GDP`} style={{ width: `${(l.pct / scale) * 100}%`, opacity: shade(i, spend.length) }} />
          ))}
          {gap < -0.05 && (
            <span className="ec-gap is-surplus" style={{ width: `${(-gap / scale) * 100}%` }} title={`Surplus: ${pct(-gap)} of GDP`}>
              {-gap / scale > 0.2 && <span className="ec-gap-label">Surplus {pct(-gap)}</span>}
            </span>
          )}
        </div>
        <span className="num ec-bar-val">{pct(now.spending)}</span>
      </div>
      <div className="faint ec-bar-note">
        {gap > 0.05
          ? `Spending is ${pct(gap)} of GDP (${money(g, gap)}) more than revenue. That is borrowed.`
          : gap < -0.05
            ? `Revenue is ${pct(-gap)} of GDP (${money(g, gap)}) more than spending. Part of it pays down debt.`
            : 'Revenue and spending roughly match.'}
      </div>
    </div>
  );
}

function Rows({ g, v, side, title }: { g: GameState; v: BudgetView; side: Line['side']; title: string }) {
  const lines = v.now.lines.filter((l) => l.side === side && (l.pct > 0.001 || v.then.lines.find((x) => x.id === l.id)?.pct));
  const max = Math.max(...lines.map((l) => l.pct), 1);
  const total = side === 'revenue' ? v.now.revenue : v.now.spending;
  const totalThen = side === 'revenue' ? v.then.revenue : v.then.spending;
  return (
    <Panel eyebrow={side === 'revenue' ? 'Where the money comes from' : 'Where the money goes'} title={title}>
      <table className="ec-table">
        <thead>
          <tr>
            <th scope="col">Line</th>
            <th scope="col" className="ec-hide-sm" aria-label="Share of the largest line" />
            <th scope="col" className="num">% of GDP</th>
            <th scope="col" className="num ec-hide-sm">Amount</th>
            <th scope="col" className="num">vs {v.then.label}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const was = v.then.lines.find((x) => x.id === l.id)?.pct ?? 0;
            const d = l.pct - was;
            const changed = Math.abs(d) >= CHANGED;
            return (
              <tr key={l.id} className={changed ? 'is-changed' : ''}>
                <th scope="row">
                  {l.label}
                  {l.id === 'recurring' && g.gov.recurring.length > 0 && (
                    <ul className="ec-sub faint">
                      {g.gov.recurring.map((r) => (
                        <li key={r.id}>
                          {r.summary} <span className="num">{r.pct.toFixed(2)}%</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </th>
                <td className="ec-hide-sm">
                  <span className="ec-mini">
                    <i style={{ width: `${(l.pct / max) * 100}%` }} />
                  </span>
                </td>
                <td className="num">{pct(l.pct)}</td>
                <td className="num ec-hide-sm">{money(g, l.pct)}</td>
                <td className="num">
                  <Delta value={d} good={side === 'revenue' ? 1 : 0} decimals={2} hideZero suffix=" pts" />
                  {!changed && <span className="faint">&ndash;</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Total</th>
            <td className="ec-hide-sm" />
            <td className="num">{pct(total)}</td>
            <td className="num ec-hide-sm">{money(g, total)}</td>
            <td className="num">
              <Delta value={total - totalThen} good={side === 'revenue' ? 1 : 0} decimals={2} hideZero suffix=" pts" />
            </td>
          </tr>
        </tfoot>
      </table>
    </Panel>
  );
}

function BudgetBody() {
  const g = useGame();
  const canDraft = draftDiffers(g);
  const [mode, setMode] = useState<CompareMode>(canDraft && (g.gov.step === 'decide' || g.gov.step === 'review') ? 'draft' : 'year');
  const v = useMemo(() => budgetView(g, canDraft ? mode : 'year'), [g, mode, canDraft]);
  const r = g.gov.lastResults;
  const gapNow = v.now.gap;
  const gapThen = v.then.gap;
  const changedLines = v.now.lines.filter((l) => Math.abs(l.pct - (v.then.lines.find((x) => x.id === l.id)?.pct ?? 0)) >= CHANGED);
  return (
    <div className="page ec-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">{g.phase === 'government' ? 'Treasury' : "The government's books"}</div>
          <h1>The budget</h1>
          <p className="sub">Where the money comes from, where it goes, and how that changed on {v.then.label}. Shares are % of GDP; amounts are in {g.country.currency}.</p>
        </div>
        <div className="row">
          {canDraft && (
            <Tabs
              size="sm"
              tabs={[
                { id: 'year' as const, label: 'In force' },
                { id: 'draft' as const, label: 'Your draft' },
              ]}
              value={mode}
              onChange={setMode}
            />
          )}
          <Button onClick={() => go('outlook')}>Where this leads</Button>
        </div>
      </div>

      <Panel eyebrow={v.mode === 'draft' ? 'Your draft against what is in force' : v.now.label} title="Revenue against spending">
        <div className="ec-top">
          <div className="ec-figures">
            <div>
              <div className="eyebrow">Revenue</div>
              <div className="ec-big num">{pct(v.now.revenue)}</div>
              <div className="faint num">{money(g, v.now.revenue)}</div>
            </div>
            <div>
              <div className="eyebrow">Spending</div>
              <div className="ec-big num">{pct(v.now.spending)}</div>
              <div className="faint num">{money(g, v.now.spending)}</div>
            </div>
            <div>
              <div className="eyebrow">{gapNow >= 0 ? 'Deficit at these settings' : 'Surplus at these settings'}</div>
              <div className={`ec-big num ${gapNow > 3 ? 'ec-neg' : ''}`}>{pct(Math.abs(gapNow))}</div>
              <div className="faint num">
                {money(g, gapNow)} <Delta value={gapNow - gapThen} good={-1} decimals={2} hideZero suffix=" pts" />
              </div>
            </div>
          </div>
          <PairedBars g={g} now={v.now} />
        </div>
        {v.mode === 'year' && v.bookedDeficit !== undefined && (
          <div className="ec-booked">
            {r ? (
              <WhyButton k="deficit" year={r.year} causes={r.causes} from={r.before.deficit} to={r.after.deficit} className="ec-why">
                <span>
                  Booked deficit last year: <strong className="num">{v.bookedDeficit.toFixed(1)}%</strong>
                  {v.adjustment !== undefined && Math.abs(v.adjustment) >= 0.1 && (
                    <span className="faint"> ({v.adjustment > 0 ? '+' : '\u2212'}
                      {Math.abs(v.adjustment).toFixed(1)} pts from the economy, ageing costs and market charges, not the budget lines)</span>
                  )}
                </span>
              </WhyButton>
            ) : (
              <span>
                Booked deficit last year: <strong className="num">{v.bookedDeficit.toFixed(1)}%</strong>
              </span>
            )}
          </div>
        )}
      </Panel>

      <div className="grid g-2 ec-grid">
        <Rows g={g} v={v} side="revenue" title="Revenue by source" />
        <Rows g={g} v={v} side="spend" title="Spending by department" />
      </div>

      <Panel eyebrow="Changes" title={`What moved on ${v.then.label}`}>
        {changedLines.length === 0 ? (
          <p className="muted">Nothing moved by more than 0.05% of GDP. The budget is the same shape as before.</p>
        ) : (
          <ul className="ec-changes">
            {changedLines.map((l) => {
              const d = l.pct - (v.then.lines.find((x) => x.id === l.id)?.pct ?? 0);
              return (
                <li key={l.id}>
                  <Tag tone={l.side === 'revenue' ? (d > 0 ? 'pos' : 'neg') : 'neutral'}>{l.side === 'revenue' ? 'Revenue' : 'Spending'}</Tag>
                  <span className="grow">{l.label}</span>
                  <span className="num">
                    {d > 0 ? '+' : '\u2212'}
                    {Math.abs(d).toFixed(2)} pts
                  </span>
                  <span className="num faint ec-hide-sm">
                    {d > 0 ? '+' : '\u2212'}
                    {money(g, d)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}

export function BudgetScreen() {
  return (
    <WhyProvider>
      <BudgetBody />
    </WhyProvider>
  );
}

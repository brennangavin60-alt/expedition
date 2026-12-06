// Country → Economy: the one place with full indicator detail. The top bar and the briefing only show headlines.
import { INDICATOR_KEYS, INDICATOR_META } from '../../../shared/types';
import { pipelineAhead } from '../../game/gov';
import { fmtMoney } from '../../game/selectors';
import { go, useGame } from '../../game/store';
import { fiscalPicture, pctToBn } from '../../engine/economy';
import { Button, Empty } from '../../ui/kit';
import { WhyProvider } from '../../ui/why';
import { ChartPanel, IndicatorCard, recurringPct } from './govParts';

export function EconomyScreen() {
  const g = useGame();
  const gov = g.phase === 'government';
  const fiscal = fiscalPicture(g.country, g.budget, g.indicators, recurringPct(g));
  const ahead = gov ? pipelineAhead(g) : [];
  const hasWhy = !!g.history[g.history.length - 1]?.causes;
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Economy</h1>
          {hasWhy && <p className="sub">Select a number to see what moved it last year.</p>}
        </div>
      </div>

      <WhyProvider>
        <div className="ec-cards">
          {INDICATOR_KEYS.map((k) => (
            <IndicatorCard key={k} g={g} k={k} />
          ))}
        </div>
      </WhyProvider>

      <ChartPanel g={g} />

      <section className="ec-section">
        <h2>Public finances</h2>
        <p className="faint">Per cent of GDP at current settings.</p>
        <div className="col ec-books">
          <Row label="Revenue" v={fiscal.revenue} />
          <Row label="Programme spending" v={fiscal.programmes} />
          <Row label="Other fixed spending" v={fiscal.other} />
          {fiscal.recurring !== 0 && <Row label="New commitments" v={fiscal.recurring} />}
          <Row label="Debt interest" v={fiscal.interest} />
          <Row label={fiscal.deficit >= 0 ? 'Deficit' : 'Surplus'} v={Math.abs(fiscal.deficit)} strong extra={fmtMoney(g, pctToBn(g.country, Math.abs(fiscal.deficit)))} />
        </div>
        {gov && g.gov.inPower && (
          <Button size="sm" variant="secondary" onClick={() => go('budget')}>
            Open the budget
          </Button>
        )}
      </section>

      {gov && (
        <section className="ec-section">
          <h2>Effects still to land</h2>
          {!ahead.length ? (
            <Empty>Nothing pending. Most structural decisions take one to four years to show up.</Empty>
          ) : (
            <table className="gv-table">
              <thead>
                <tr>
                  <th>Lands</th>
                  <th>From</th>
                  <th>Indicator</th>
                  <th className="r">Expected</th>
                  <th className="r">Range</th>
                </tr>
              </thead>
              <tbody>
                {ahead.slice(0, 12).map((p) => (
                  <tr key={p.id}>
                    <td className="num">{p.landsYear}</td>
                    <td className="gv-clip">{p.summary}</td>
                    <td>{INDICATOR_META[p.indicator].short}</td>
                    <td className="r num">
                      {p.delta > 0 ? '+' : ''}
                      {p.delta.toFixed(2)}
                    </td>
                    <td className="r num faint">
                      {p.range[0].toFixed(1)} to {p.range[1].toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </div>
  );
}

function Row({ label, v, strong, extra }: { label: string; v: number; strong?: boolean; extra?: string }) {
  return (
    <div className={`spread ec-row ${strong ? 'is-total' : ''}`}>
      <span className={strong ? '' : 'muted'}>{label}</span>
      <span className="row">
        {extra && <span className="faint num">{extra}</span>}
        <span className="num">{v.toFixed(1)}%</span>
      </span>
    </div>
  );
}

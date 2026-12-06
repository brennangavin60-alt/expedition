import { go, useGame } from '../../game/store';
import { Sparkline } from '../../ui/charts';
import { Button, Delta, Panel, Tag } from '../../ui/kit';
import { isInvestmentGrade, marketWarnings, notchOf } from './markets';
import './economy.css';

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);

function RatingBox({ rating }: { rating: string }) {
  const n = notchOf(rating);
  return (
    <div className={`ec-rating ${!isInvestmentGrade(n) ? 'is-junk' : n <= 2 ? 'is-top' : ''}`} aria-label={`Credit rating ${rating}${isInvestmentGrade(n) ? '' : ', below investment grade'}`}>
      {rating}
    </div>
  );
}

/** Briefing: the central bank, the rating, borrowing costs and EU rules. */
export function MarketsPanel() {
  const g = useGame();
  const m = g.markets;
  const hist = m.history;
  const prev = hist.length >= 2 ? hist[hist.length - 2] : hist[0];
  const warnings = marketWarnings(g);
  const grade = isInvestmentGrade(notchOf(m.rating));
  return (
    <Panel eyebrow="Markets" title="Borrowing and the central bank" actions={<Button size="sm" variant="ghost" onClick={() => go('outlook')}>Outlook</Button>}>
      <div className="ec-mkt">
        <div className="ec-mkt-top">
          <RatingBox rating={m.rating} />
          <div>
            <div style={{ fontWeight: 600 }}>
              Rated {m.rating} <Tag tone={m.outlook === 'negative' ? 'neg' : m.outlook === 'positive' ? 'pos' : 'neutral'}>{m.outlook} outlook</Tag>
            </div>
            <div className="faint" style={{ fontSize: 12.5 }}>
              {grade ? 'Investment grade.' : 'Below investment grade: many funds cannot hold the debt.'}
            </div>
          </div>
        </div>
        <div className="ec-mkt-rows">
          <div className="kv">
            <span className="faint">{cap(m.bankName)} policy rate</span>
            <span className="num">
              {m.policyRate.toFixed(2)}%
              {hist.length >= 2 && <Delta value={m.policyRate - prev.policyRate} good={0} decimals={2} hideZero suffix=" pts" />}
            </span>
          </div>
          <div className="kv">
            <span className="faint">10-year borrowing cost</span>
            <span className="num">
              {m.bondYield.toFixed(2)}% {hist.length >= 2 && <Delta value={m.bondYield - prev.bondYield} good={-1} decimals={2} hideZero suffix=" pts" />}
            </span>
          </div>
          {m.fiscalRules && (
            <div className="kv">
              <span className="faint">EU rules (3% deficit, 60% debt)</span>
              <span className="num">{m.edp ? `Procedure open, year ${m.ruleBreachYears}` : m.ruleBreachYears > 0 ? `Breach, year ${m.ruleBreachYears}` : 'Within limits'}</span>
            </div>
          )}
        </div>
        {hist.length >= 3 && (
          <div className="row" style={{ gap: 16 }}>
            <div className="col" style={{ gap: 2 }}>
              <span className="eyebrow">Policy rate</span>
              <Sparkline data={hist.map((h) => h.policyRate)} width={120} height={28} />
            </div>
            <div className="col" style={{ gap: 2 }}>
              <span className="eyebrow">Borrowing cost</span>
              <Sparkline data={hist.map((h) => h.bondYield)} width={120} height={28} color="var(--accent)" />
            </div>
          </div>
        )}
        {warnings.map((w) => (
          <div key={w.text} className={`ec-warn tone-${w.tone}`}>
            {w.text}
          </div>
        ))}
        <div className="faint" style={{ fontSize: 12 }}>
          {cap(m.bankName)} sets the rate on its own. You can only react to it.
        </div>
      </div>
    </Panel>
  );
}

/** Results: what the markets did with this year's numbers. */
export function RatingResultsPanel() {
  const g = useGame();
  const r = g.gov.lastResults;
  const m = g.markets;
  if (!r) return null;
  const hist = m.history;
  const now = hist.find((h) => h.year === r.year);
  const before = [...hist].reverse().find((h) => h.year < r.year);
  if (!now) return null;
  const changed = m.lastChange && m.lastChange.year === r.year ? m.lastChange : undefined;
  const worse = changed ? notchOf(changed.to) > notchOf(changed.from) : false;
  const panic = m.panicYear === r.year;
  return (
    <Panel eyebrow="Markets" title={changed ? (worse ? 'Credit rating cut' : 'Credit rating raised') : panic ? 'Bond market panic' : 'Markets held steady'}>
      <div className="ec-mkt">
        <div className="ec-mkt-top">
          <RatingBox rating={now.rating} />
          <div>
            {changed ? (
              <>
                <div style={{ fontWeight: 600 }}>
                  {changed.from} <span className="faint">to</span> {changed.to}
                </div>
                <div className="faint" style={{ fontSize: 12.5 }}>
                  Because {changed.reasons.join(', ')}.
                </div>
              </>
            ) : (
              <>
                <div style={{ fontWeight: 600 }}>Rating unchanged at {now.rating}</div>
                <div className="faint" style={{ fontSize: 12.5 }}>
                  Outlook {m.outlook}.
                </div>
              </>
            )}
          </div>
        </div>
        <div className="ec-mkt-rows">
          <div className="kv">
            <span className="faint">10-year borrowing cost</span>
            <span className="num">
              {now.bondYield.toFixed(2)}% {before && <Delta value={now.bondYield - before.bondYield} good={-1} decimals={2} hideZero suffix=" pts" />}
            </span>
          </div>
          <div className="kv">
            <span className="faint">{cap(m.bankName)} policy rate</span>
            <span className="num">
              {now.policyRate.toFixed(2)}% {before && <Delta value={now.policyRate - before.policyRate} good={0} decimals={2} hideZero suffix=" pts" />}
            </span>
          </div>
        </div>
        {panic && <div className="ec-warn tone-neg">Investors dumped the country&apos;s bonds this year. Borrowing costs jumped and growth took a hit.</div>}
        {m.fiscalRules && m.edp && <div className="ec-warn tone-neg">Excessive deficit procedure open: year {m.ruleBreachYears} in breach of the EU rules.</div>}
      </div>
    </Panel>
  );
}

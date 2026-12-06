import { useState } from 'react';
import type { DecisionReview, FrontPage } from '../../../shared/types';
import { GROUP_LABELS, INDICATOR_KEYS, INDICATOR_META } from '../../../shared/types';
import { beginNextYear } from '../../game/gov';
import { fmtMoney, oppositionLeader, partyById } from '../../game/selectors';
import { go, useGame } from '../../game/store';
import { Button, Delta, Empty, Panel, Spinner, Tabs, Tag, Ticker } from '../../ui/kit';
import { Icon } from '../../ui/Icon';
import { GroupApproval, fmtInd } from './govParts';
import { Slot } from '../../ui/slots';
import { WhyButton, WhyProvider } from '../../ui/why';

export function ResultsScreen() {
  const g = useGame();
  const r = g.gov.lastResults;
  if (!r) {
    return (
      <div className="page">
        <Empty>
          No results yet. Sign your first package into law to see how it lands.{' '}
          <Button onClick={() => go('decisions')}>Go to decisions</Button>
        </Empty>
      </div>
    );
  }
  const opp = oppositionLeader(g);
  const fresh = g.gov.step === 'results' && r.year === g.year;
  const parties = Object.keys(r.pollsAfter)
    .map((id) => ({ id, p: partyById(g, id), before: r.pollsBefore[id] ?? r.pollsAfter[id], after: r.pollsAfter[id] }))
    .filter((x) => x.p)
    .sort((a, b) => b.after - a.after);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">End of year {r.year}</div>
          <h1>The verdict</h1>
          <p className="sub">{r.reviews.length ? `${r.reviews.length} decision${r.reviews.length === 1 ? '' : 's'} reviewed by the independent fiscal council. Every estimate is a range, not a promise.` : r.headlines[0]}</p>
        </div>
        {fresh && (
          <Button variant="primary" size="lg" iconRight="chevron" onClick={beginNextYear}>
            Begin {g.year + 1}
          </Button>
        )}
      </div>

      <WhyProvider>
        <div className="gv-results-top">
          <WhyButton k="approval" year={r.year} causes={r.causes} from={r.approvalBefore} to={r.approvalAfter} className="gv-approval">
            <div className="eyebrow">Approval</div>
            <div className="gv-approval-num">
              <Ticker value={r.approvalAfter} from={fresh ? r.approvalBefore : undefined} decimals={0} suffix="%" duration={900} delay={fresh ? INDICATOR_KEYS.length * 180 + 200 : 0} />
            </div>
            <Delta value={r.approvalAfter - r.approvalBefore} decimals={1} suffix=" pts" size={13} />
          </WhyButton>
          <div className="gv-results-inds">
            {INDICATOR_KEYS.map((k, i) => {
              const m = INDICATOR_META[k];
              return (
                <WhyButton key={k} k={k} year={r.year} causes={r.causes} from={r.before[k]} to={r.after[k]} className={`gv-mini ${fresh ? 'gv-reveal' : ''}`}>
                  <span className="eyebrow" style={fresh ? { animationDelay: `${i * 180}ms` } : undefined}>
                    {m.short}
                  </span>
                  <span className="num gv-mini-val">
                    <Ticker value={r.after[k]} from={fresh ? r.before[k] : undefined} decimals={m.decimals} suffix={m.unit === '%' ? '%' : ''} delay={fresh ? i * 180 : 0} />
                  </span>
                  <Delta value={r.after[k] - r.before[k]} good={m.good} decimals={m.decimals} />
                </WhyButton>
              );
            })}
          </div>
        </div>
        {r.causes && <p className="faint gv-note">Select any number to see what moved it: this year's decisions, earlier decisions landing now, events and the wider economy.</p>}
      </WhyProvider>

      {(r.scandal || r.brokenPledges.length > 0 || r.notes.length > 0) && (
        <div className="col" style={{ gap: 10 }}>
          {r.scandal && (
            <div className="gv-callout is-neg">
              <Icon name="paper" />
              <div className="grow">
                <div className="eyebrow">Leaked memo</div>
                <strong>{r.scandal.title}</strong>
                <p className="muted">{r.scandal.story}</p>
              </div>
            </div>
          )}
          {r.brokenPledges.map((p) => (
            <div key={p} className="gv-callout is-neg">
              <Icon name="x" />
              <div className="grow">
                <strong>Broken promise:</strong> <span className="muted">{p}</span>
              </div>
            </div>
          ))}
          {r.notes.map((n) => (
            <div key={n} className="gv-callout">
              <Icon name="alert" />
              <div className="grow muted">{n}</div>
            </div>
          ))}
        </div>
      )}

      <FrontPages pages={r.frontPages} fallback={r.headlines} />

      <Slot name="results.main" g={g} />

      <div className="grid g-main">
        <div className="col" style={{ gap: 'var(--gap)' }}>
          {r.reviews.length === 0 ? (
            <Panel title="Decision reviews">
              <Empty>No decisions became law this year.</Empty>
            </Panel>
          ) : (
            r.reviews.map((d, i) => <ReviewCard key={d.id} d={d} n={i + 1} />)
          )}
        </div>
        <div className="col" style={{ gap: 'var(--gap)' }}>
          {r.oppositionAttack && (
            <Panel eyebrow={opp ? `${opp.name} · ${opp.title}` : g.country.titles.oppositionLeader} title="The opposition responds">
              <blockquote className="gv-quote">{r.oppositionAttack}</blockquote>
              {r.oppositionAlternative && (
                <p className="muted gv-note" style={{ marginTop: 10 }}>
                  <strong>Their alternative:</strong> {r.oppositionAlternative}
                </p>
              )}
            </Panel>
          )}
          <Slot name="results.side" g={g} />
          <Panel eyebrow="Voting intention" title="The polls moved">
            <ul className="gv-polls">
              {parties.map(({ id, p, before, after }) => (
                <li key={id}>
                  <span className="gv-dot" style={{ background: p!.color }} />
                  <span className="grow">{p!.short}</span>
                  <span className="num">{after.toFixed(1)}%</span>
                  <span className="gv-poll-delta">
                    <Delta value={after - before} decimals={1} hideZero />
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel eyebrow="Change on last year" title="Approval by group">
            <GroupApproval g={g} before={r.groupsBefore} />
          </Panel>
          <Panel eyebrow="Social media" title="What people are saying">
            {!g.feed.length ? (
              <div className="row muted">
                <Spinner /> Reading the timelines…
              </div>
            ) : (
              <ul className="gv-feed">
                {g.feed.slice(0, 6).map((p) => (
                  <li key={p.id}>
                    <div className="row">
                      <strong>{p.name}</strong>
                      <span className="faint">{p.handle}</span>
                      <span className={`gv-stance ${p.stance === 'for' ? 'yes' : p.stance === 'against' ? 'no' : 'abstain'}`}>{p.stance}</span>
                    </div>
                    <p>{p.text}</p>
                    {p.persona && <div className="faint gv-note">{p.persona}</div>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      {fresh && (
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <Button variant="primary" size="lg" iconRight="chevron" onClick={beginNextYear}>
            Begin {g.year + 1}
          </Button>
        </div>
      )}
    </div>
  );
}

function ReviewCard({ d, n }: { d: DecisionReview; n: number }) {
  const g = useGame();
  const [open, setOpen] = useState(n === 1);
  const scoreTone = d.score > 0.2 ? 'pos' : d.score < -0.2 ? 'neg' : 'faint';
  return (
    <article className="panel gv-review">
      <header className="gv-review-head" onClick={() => setOpen(!open)}>
        <span className="num faint">{String(n).padStart(2, '0')}</span>
        <div className="grow">
          <h3>{d.summary}</h3>
          <div className="row wrap" style={{ marginTop: 6 }}>
            <Tag tone={d.confidence === 'high' ? 'pos' : d.confidence === 'low' ? 'neg' : 'neutral'}>{d.confidence} confidence</Tag>
            {d.source !== 'budget' && Math.abs(d.fiscal_cost_bn) > 0.01 && <Tag>{d.fiscal_cost_bn > 0 ? `Costs ${fmtMoney(g, d.fiscal_cost_bn)} a year` : `Raises ${fmtMoney(g, -d.fiscal_cost_bn)} a year`}</Tag>}
          </div>
        </div>
        <div className="gv-score" title="Fit with the evidence and the country's problems">
          <span className="eyebrow">Fit</span>
          <span className={`num ${scoreTone}`}>
            {d.score > 0 ? '+' : ''}
            {d.score.toFixed(1)}
          </span>
          <span className="gv-score-bar">
            <i className={scoreTone} style={d.score >= 0 ? { left: '50%', width: `${d.score * 50}%` } : { right: '50%', width: `${-d.score * 50}%` }} />
          </span>
        </div>
        <Icon name="chevron" className={`gv-chev ${open ? 'is-open' : ''}`} />
      </header>
      {open && (
        <div className="panel-body col" style={{ gap: 16 }}>
          <p className="gv-verdict">{d.review}</p>
          {d.effects.length > 0 && (
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>
                Estimated effects
              </div>
              <table className="gv-table">
                <thead>
                  <tr>
                    <th>Indicator</th>
                    <th className="r">Central</th>
                    <th>Likely range</th>
                    <th className="r">Lands</th>
                  </tr>
                </thead>
                <tbody>
                  {d.effects.map((e, i) => (
                    <tr key={i}>
                      <td>{INDICATOR_META[e.indicator].label}</td>
                      <td className="r num">
                        {e.delta > 0 ? '+' : ''}
                        {e.delta.toFixed(2)}
                      </td>
                      <td>
                        <RangeBar lo={e.range[0]} hi={e.range[1]} mid={e.delta} good={INDICATOR_META[e.indicator].good} />
                      </td>
                      <td className="r num faint">{e.lag_years === 0 ? 'now' : d.year + e.lag_years}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {d.precedents.length > 0 && (
            <div>
              <div className="eyebrow" style={{ marginBottom: 6 }}>
                Historical precedents
              </div>
              <ul className="gv-precedents">
                {d.precedents.map((p, i) => (
                  <li key={i}>
                    <span className="gv-prec-tag">
                      <strong>{p.country}</strong>
                      <span className="num">{p.year}</span>
                    </span>
                    <span className="muted">{p.what_happened}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="grid g-2">
            {d.winners.length > 0 && (
              <div>
                <div className="eyebrow pos">Winners</div>
                <ul className="gv-wl">{d.winners.map((w) => <li key={w}>{w}</li>)}</ul>
              </div>
            )}
            {d.losers.length > 0 && (
              <div>
                <div className="eyebrow neg">Losers</div>
                <ul className="gv-wl">{d.losers.map((w) => <li key={w}>{w}</li>)}</ul>
              </div>
            )}
          </div>
          {d.group_approval.length > 0 && (
            <div className="row wrap">
              {d.group_approval.map((x) => (
                <span key={x.group} className="gv-chip">
                  {GROUP_LABELS[x.group]} <Delta value={x.delta} decimals={0} />
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

/** Range of an effect around zero, with the central estimate marked. */
function RangeBar({ lo, hi, mid, good }: { lo: number; hi: number; mid: number; good: 1 | -1 | 0 }) {
  const ext = Math.max(Math.abs(lo), Math.abs(hi), 0.1) * 1.15;
  const x = (v: number) => 50 + (v / ext) * 50;
  const tone = good === 0 ? 'var(--text-2)' : Math.sign(mid) === good ? 'var(--pos)' : 'var(--neg)';
  return (
    <div className="gv-range">
      <span className="gv-range-zero" />
      <span className="gv-range-band" style={{ left: `${x(lo)}%`, width: `${Math.max(1, x(hi) - x(lo))}%`, background: tone }} />
      <span className="gv-range-mid" style={{ left: `${x(mid)}%`, background: tone }} />
      <span className="num faint gv-range-lbl">
        {lo.toFixed(1)} to {hi.toFixed(1)}
      </span>
    </div>
  );
}

function FrontPages({ pages, fallback }: { pages: FrontPage[]; fallback: string[] }) {
  const g = useGame();
  const [i, setI] = useState(0);
  if (!pages.length) {
    return (
      <section className="gv-papers is-loading">
        <div className="row muted">
          <Spinner /> The first editions are being printed…
        </div>
        {fallback[0] && <div className="gv-paper-head">{fallback[0]}</div>}
      </section>
    );
  }
  const p = pages[Math.min(i, pages.length - 1)];
  return (
    <section className="col" style={{ gap: 10 }}>
      <div className="spread wrap">
        <div className="eyebrow">Tomorrow's front pages</div>
        <Tabs size="sm" value={String(i)} onChange={(v) => setI(Number(v))} tabs={pages.map((x, k) => ({ id: String(k), label: x.paper }))} />
      </div>
      <article className={`gv-paper slant-${p.slant}`}>
        <header className="gv-paper-mast">
          <span className="gv-paper-meta">{g.country.name} edition</span>
          <span className="gv-paper-name">{p.paper}</span>
          <span className="gv-paper-meta num">January {g.gov.lastResults ? g.gov.lastResults.year + 1 : g.year}</span>
        </header>
        <h2 className="gv-paper-head">{p.headline}</h2>
        {p.standfirst && <p className="gv-paper-stand">{p.standfirst}</p>}
        <div className="gv-paper-cols">
          {p.body && <p className="gv-paper-body">{p.body}</p>}
          {p.secondary.length > 0 && (
            <ul className="gv-paper-side">
              {p.secondary.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          )}
        </div>
      </article>
    </section>
  );
}

export { fmtInd };

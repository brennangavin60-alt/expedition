import { useEffect, useState } from 'react';
import { INDICATOR_META } from '../../../shared/types';
import { electionDue, prepareGeneralElection, runConfidenceVote, runLeadershipContest } from '../../game/flow';
import { beginNextYear, coalitionPartners, loadEvents, pipelineAhead } from '../../game/gov';
import { fmtMoney, governingSeats, majorityNeeded, oppositionLeader, playerParty, rivals } from '../../game/selectors';
import { go, update, useGame, useStore } from '../../game/store';
import { startInterview, startQuestions } from '../../game/conv';
import { fiscalPicture, pctToBn } from '../../engine/economy';
import { Button, Delta, Empty, Panel, Skeleton, Tag } from '../../ui/kit';
import { WhyButton, WhyProvider } from '../../ui/why';
import { Icon } from '../../ui/Icon';
import { ConfidenceModal, ContestModal } from '../career/ContestModal';
import { ChartPanel, GroupApproval, IndicatorGrid, StepTrail, recurringPct } from './govParts';
import { Slot } from '../../ui/slots';

export function BriefingScreen() {
  const g = useGame();
  const busy = useStore((s) => s.busy);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const t = g.country.titles;
  const events = g.events.filter((e) => e.year === g.year);
  const due = electionDue(g);
  const pending = g.gov.confidenceDue || g.gov.challengeDue || due;

  useEffect(() => {
    if (g.phase !== 'government' || g.gov.step === 'results' || due) return;
    if (g.events.some((e) => e.year === g.year)) return;
    setLoadingEvents(true);
    loadEvents().finally(() => setLoadingEvents(false));
  }, [g.year, g.phase, due]);

  const fiscal = fiscalPicture(g.country, g.budget, g.indicators, recurringPct(g));
  const ahead = pipelineAhead(g);
  const opp = oppositionLeader(g);
  const pp = playerParty(g);
  const seats = governingSeats(g);
  const majority = majorityNeeded(g);
  const lastRec = g.history[g.history.length - 1];
  const prevRec = g.history[g.history.length - 2];
  const unresolved = events.filter((e) => !(g.draft.responses[e.id]?.choiceId || g.draft.responses[e.id]?.text)).length;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">
            Department of the {t.headOfGov} · {g.year}
          </div>
          <h1>Morning briefing</h1>
          <p className="sub">
            Year {g.gov.yearsInPower + 1} in office. {pp.name} {g.gov.governing.length > 1 ? 'leads a coalition' : seats >= majority ? 'governs with a majority' : 'governs as a minority'} of{' '}
            <span className="num">{seats}</span> seats ({majority} needed). Next election due {g.gov.nextElectionYear}.
          </p>
        </div>
        <StepTrail step={g.gov.step} />
      </div>

      {g.gov.step === 'briefing' && !pending && (
        <div className="gv-callout is-accent">
          <Icon name="edit" />
          <div className="grow">
            <strong>Your move.</strong>{' '}
            <span className="muted">
              {events.length ? `${events.length - unresolved} of ${events.length} event${events.length === 1 ? '' : 's'} answered. Answer them below or on the next screen, then set the budget.` : 'A quiet night. Set the budget and decide.'}
            </span>
          </div>
          <Button variant="primary" size="lg" iconRight="chevron" onClick={() => go('decisions')}>
            Make decisions
          </Button>
        </div>
      )}

      {g.gov.step === 'results' && (
        <div className="gv-callout">
          <Icon name="check" />
          <div className="grow">
            <strong>{g.year} is signed off.</strong> <span className="muted">Review the results, then start the next year.</span>
          </div>
          <Button variant="ghost" onClick={() => go('results')}>
            Results
          </Button>
          <Button variant="primary" iconRight="chevron" onClick={beginNextYear}>
            Begin {g.year + 1}
          </Button>
        </div>
      )}

      {g.gov.step !== 'results' && pending && (
        <div className="col" style={{ gap: 10 }}>
          {g.gov.confidenceDue && (
            <div className="gv-callout is-neg">
              <Icon name="alert" />
              <div className="grow">
                <strong>Motion of no confidence.</strong>{' '}
                <span className="muted">
                  {opp?.name ?? 'The opposition'} has tabled a motion of no confidence in the government. The vote is today. You hold {seats} of {g.country.seats} seats with your partners.
                </span>
              </div>
              <Button variant="primary" onClick={() => runConfidenceVote()}>
                Face the vote
              </Button>
            </div>
          )}
          {g.gov.challengeDue && !g.gov.confidenceDue && (
            <div className="gv-callout is-neg">
              <Icon name="party" />
              <div className="grow">
                <strong>Leadership challenge.</strong>{' '}
                <span className="muted">
                  {rivals(g).sort((a, b) => b.ambition - a.ambition)[0]?.name ?? 'A senior colleague'} has gathered the signatures to challenge you for the leadership of {pp.name}.
                </span>
              </div>
              <Button variant="primary" onClick={() => runLeadershipContest('defence')}>
                Fight the challenge
              </Button>
            </div>
          )}
          {due && !g.gov.confidenceDue && !g.gov.challengeDue && (
            <div className="gv-callout is-accent">
              <Icon name="vote" />
              <div className="grow">
                <strong>Election year.</strong> <span className="muted">{t.legislature} has been dissolved. The country votes before any new budget can pass.</span>
              </div>
              <Button variant="primary" iconRight="chevron" onClick={prepareGeneralElection}>
                Go to the country
              </Button>
            </div>
          )}
        </div>
      )}

      <IndicatorGrid g={g} />

      <div className="grid g-main">
        <div className="col" style={{ gap: 'var(--gap)' }}>
          <Panel
            eyebrow={`${events.length} ${events.length === 1 ? 'item needs' : 'items need'} a response`}
            title="On your desk"
            actions={
              g.gov.step !== 'results' && !due ? (
                <Button variant="primary" iconRight="chevron" onClick={() => go('decisions')} disabled={!!g.gov.confidenceDue || !!g.gov.challengeDue}>
                  {unresolved ? 'Respond and decide' : 'Go to decisions'}
                </Button>
              ) : null
            }
          >
            {loadingEvents && !events.length ? (
              <div className="col" style={{ gap: 12 }} aria-label="Officials are compiling overnight developments">
                <Skeleton w="30%" h={14} />
                <Skeleton w="60%" h={18} />
                <Skeleton lines={2} />
              </div>
            ) : due ? (
              <Empty>Government business is suspended until the election.</Empty>
            ) : !events.length ? (
              <Empty>A quiet night. No new crises.</Empty>
            ) : (
              <div className="col" style={{ gap: 14 }}>
                {events.map((e) => (
                  <article key={e.id} className="gv-event">
                    <div className="row">
                      <Tag tone={e.severity === 'crisis' ? 'neg' : e.severity === 'major' ? 'accent' : 'neutral'}>{e.severity}</Tag>
                      {(g.draft.responses[e.id]?.choiceId || g.draft.responses[e.id]?.text) && <Tag tone="pos">Response chosen</Tag>}
                    </div>
                    <h3>{e.title}</h3>
                    <p className="muted">{e.description}</p>
                    {e.shock && Object.keys(e.shock).length > 0 && (
                      <div className="row wrap faint gv-shock">
                        Immediate impact:
                        {Object.entries(e.shock).map(([k, v]) => (
                          <span key={k} className="num">
                            {INDICATOR_META[k as keyof typeof INDICATOR_META].short} {(v as number) > 0 ? '+' : ''}
                            {v}
                          </span>
                        ))}
                      </div>
                    )}
                    {g.gov.step === 'briefing' && e.choices.length > 0 && (
                      <div className="gv-choices" role="group" aria-label={`Respond to ${e.title}`}>
                        {e.choices.map((c) => {
                          const r = g.draft.responses[e.id];
                          const on = r?.choiceId === c.id && !r?.text;
                          return (
                            <button key={c.id} type="button" className={`choice ${on ? 'is-selected' : ''}`} aria-pressed={on} onClick={() => update((s) => void (s.draft.responses[e.id] = on ? {} : { choiceId: c.id }))}>
                              <strong>{c.label}</strong>
                              <span className="muted">{c.detail}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </Panel>

          <ChartPanel g={g} />

          <Panel eyebrow="Effects still to land" title="Policy pipeline">
            {!ahead.length ? (
              <Empty>No delayed effects pending. Most structural decisions take one to four years to show up.</Empty>
            ) : (
              <table className="gv-table">
                <thead>
                  <tr>
                    <th>Lands</th>
                    <th>From decision</th>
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
          </Panel>
          <Slot name="briefing.main" g={g} />
        </div>

        <div className="col" style={{ gap: 'var(--gap)' }}>
          <Slot name="briefing.side" g={g} />
          <WhyProvider>
            <Panel eyebrow={`Overall ${g.approval.toFixed(0)}%`} title="Approval by group">
              {lastRec?.causes?.approval?.length ? (
                <WhyButton k="approval" year={lastRec.year} causes={lastRec.causes} from={prevRec?.approval ?? g.approval} to={g.approval} className="gv-why-row">
                  <span className="muted">Change last year</span>
                  <Delta value={g.approval - (prevRec?.approval ?? g.approval)} decimals={1} suffix=" pts" />
                </WhyButton>
              ) : null}
              <GroupApproval g={g} />
            </Panel>
          </WhyProvider>

          <Panel eyebrow="Public finances, % of GDP" title="The books">
            <div className="col gv-books">
              <Row label="Revenue" v={fiscal.revenue} />
              <Row label="Programme spending" v={fiscal.programmes} />
              <Row label="Other fixed spending" v={fiscal.other} />
              {fiscal.recurring !== 0 && <Row label="New commitments" v={fiscal.recurring} />}
              <Row label="Debt interest" v={fiscal.interest} />
              <div className="divider" />
              <Row label={fiscal.deficit >= 0 ? 'Deficit at current settings' : 'Surplus at current settings'} v={Math.abs(fiscal.deficit)} strong extra={fmtMoney(g, pctToBn(g.country, Math.abs(fiscal.deficit)))} />
              <Button size="sm" variant="ghost" onClick={() => go('budget')}>
                Full breakdown
              </Button>
            </div>
          </Panel>

          <Panel eyebrow="Pressure" title="Parliament and party">
            <div className="col" style={{ gap: 10 }}>
              <Stat label="Party unity" v={g.gov.partyUnity} />
              {coalitionPartners(g).length > 0 && <Stat label="Coalition stability" v={g.gov.coalitionStability} />}
              <Stat label="Support among your MPs" v={g.career.mpSupport} />
              {coalitionPartners(g).map(({ party, leader }) => (
                <div key={party.id} className="gv-partner">
                  <div className="row">
                    <span className="gv-dot" style={{ background: party.color }} />
                    <strong>{party.name}</strong>
                    <span className="faint">{leader?.name}</span>
                  </div>
                  {leader?.redLines?.length ? <div className="faint gv-note">Red lines: {leader.redLines.join('; ')}</div> : null}
                </div>
              ))}
            </div>
          </Panel>

          <Panel eyebrow="Parliament and media" title="Face the scrutiny">
            <div className="col" style={{ gap: 8 }}>
              <Button
                icon="parliament"
                disabled={g.gov.questionsDoneYear === g.year || due}
                onClick={() => startQuestions({ returnTo: 'briefing' })}
              >
                {g.gov.questionsDoneYear === g.year ? `${t.questions} done this year` : `Take ${t.questions}`}
              </Button>
              <Button
                icon="mic"
                disabled={g.career.ap < 1 || busy !== null}
                onClick={() => {
                  update((s) => {
                    s.career.ap -= 1;
                  });
                  startInterview({ returnTo: 'briefing' });
                }}
              >
                Sit-down interview <span className="faint">(1 action)</span>
              </Button>
              <p className="faint gv-note">
                Actions left this year: <span className="num">{g.career.ap}</span> of {g.career.maxAp}. Focus groups are on the Popularity page.
              </p>
            </div>
          </Panel>

          {g.gov.lastResults?.oppositionAttack && (
            <Panel eyebrow={opp ? `${opp.name}, ${opp.title}` : t.oppositionLeader} title="The opposition says">
              <blockquote className="gv-quote">{g.gov.lastResults.oppositionAttack}</blockquote>
            </Panel>
          )}

          <Panel title="Wires">
            {!g.news.length ? (
              <Empty>Nothing on the wires yet.</Empty>
            ) : (
              <ul className="gv-news">
                {g.news.slice(0, 7).map((n) => (
                  <li key={n.id}>
                    <span className={`gv-dot tone-${n.tone}`} />
                    <div>
                      <div className="faint gv-note">
                        {n.source} · {n.label}
                      </div>
                      {n.text}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <ConfidenceModal />
      <ContestModal />
    </div>
  );
}

function Row({ label, v, strong, extra }: { label: string; v: number; strong?: boolean; extra?: string }) {
  return (
    <div className="spread" style={{ fontWeight: strong ? 600 : 400 }}>
      <span className={strong ? '' : 'muted'}>{label}</span>
      <span className="row">
        {extra && <span className="faint num">{extra}</span>}
        <span className="num">{v.toFixed(1)}%</span>
      </span>
    </div>
  );
}

function Stat({ label, v }: { label: string; v: number }) {
  return (
    <div className="col" style={{ gap: 4 }}>
      <div className="spread">
        <span className="muted">{label}</span>
        <span className="num">{v.toFixed(0)}</span>
      </div>
      <div className="gv-stat">
        <i style={{ width: `${v}%`, background: v < 35 ? 'var(--neg)' : v < 55 ? 'var(--text-2)' : 'var(--pos)' }} />
      </div>
    </div>
  );
}

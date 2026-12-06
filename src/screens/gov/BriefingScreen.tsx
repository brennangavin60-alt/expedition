import { useEffect, useState } from 'react';
import type { Cause, IndicatorKey } from '../../../shared/types';
import { INDICATOR_KEYS, INDICATOR_META } from '../../../shared/types';
import { electionDue, prepareGeneralElection, runConfidenceVote, runLeadershipContest } from '../../game/flow';
import { beginNextYear, coalitionPartners, loadEvents } from '../../game/gov';
import { governingSeats, majorityNeeded, oppositionLeader, playerParty, rivals } from '../../game/selectors';
import { go, update, useGame, useStore } from '../../game/store';
import { startInterview, startQuestions } from '../../game/conv';
import { Button, Delta, Skeleton, Tag } from '../../ui/kit';
import { WhyButton, WhyProvider } from '../../ui/why';
import { ConfidenceModal, ContestModal } from '../career/ContestModal';
import { GroupApproval, StepTrail, fmtInd } from './govParts';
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

  const opp = oppositionLeader(g);
  const pp = playerParty(g);
  const seats = governingSeats(g);
  const majority = majorityNeeded(g);
  const signed = g.gov.step === 'results';

  // the one action on this screen
  let action: { label: string; run: () => void } | null = null;
  if (signed) action = { label: 'Next year', run: beginNextYear };
  else if (g.gov.confidenceDue) action = { label: 'Face the vote', run: () => runConfidenceVote() };
  else if (g.gov.challengeDue) action = { label: 'Fight the challenge', run: () => runLeadershipContest('defence') };
  else if (due) action = { label: 'Go to the country', run: prepareGeneralElection };
  else action = { label: 'Decide', run: () => go('decisions') };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Briefing</h1>
          <p className="sub">
            Year {g.gov.yearsInPower + 1} in office. {pp.short} {g.gov.governing.length > 1 ? 'leads a coalition' : seats >= majority ? 'has a majority' : 'governs as a minority'} with <span className="num">{seats}</span> of <span className="num">{g.country.seats}</span> seats. Next election due <span className="num">{g.gov.nextElectionYear}</span>.
          </p>
        </div>
        <StepTrail step={g.gov.step} />
      </div>

      {pending && !signed && (
        <div className="gv-alert">
          {g.gov.confidenceDue ? (
            <>
              <strong>Motion of no confidence</strong>
              <p className="muted">
                {opp?.name ?? 'The opposition'} has tabled a motion of no confidence. The vote is today. You hold {seats} of {g.country.seats} seats with your partners.
              </p>
            </>
          ) : g.gov.challengeDue ? (
            <>
              <strong>Leadership challenge</strong>
              <p className="muted">
                {rivals(g).sort((a, b) => b.ambition - a.ambition)[0]?.name ?? 'A senior colleague'} has the signatures to challenge you for the leadership of {pp.name}.
              </p>
            </>
          ) : (
            <>
              <strong>Election year</strong>
              <p className="muted">{t.legislature} has been dissolved. The country votes before any new budget can pass.</p>
            </>
          )}
        </div>
      )}

      {action && (
        <div className="gv-cta">
          <Button variant="primary" size="lg" iconRight="chevron" onClick={action.run} data-tour="decide">
            {action.label}
          </Button>
          {signed && (
            <Button variant="ghost" onClick={() => go('results')}>
              See the results
            </Button>
          )}
        </div>
      )}

      <WhatChanged />

      {!signed && !due && (
        <section className="gv-section">
          <h2>Needs a decision</h2>
          {loadingEvents && !events.length ? (
            <div className="col" style={{ gap: 12 }} aria-label="Loading this year's events">
              <Skeleton w="60%" h={18} />
              <Skeleton lines={2} />
            </div>
          ) : !events.length ? (
            <p className="muted">Nothing new this year.</p>
          ) : (
            <ul className="gv-events">
              {events.map((e) => {
                const answered = !!(g.draft.responses[e.id]?.choiceId || g.draft.responses[e.id]?.text);
                return (
                  <li key={e.id}>
                    <div className="row">
                      <strong>{e.title}</strong>
                      {e.severity === 'crisis' && <Tag tone="neg">Crisis</Tag>}
                      {answered && <Tag tone="pos">Answered</Tag>}
                    </div>
                    <p className="muted">{e.description}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <Slot name="briefing.main" g={g} />

      <section className="gv-section">
        <h2>Party support</h2>
        <div className="gv-stats">
          <Stat label="Party unity" v={g.gov.partyUnity} />
          {coalitionPartners(g).length > 0 && <Stat label="Coalition stability" v={g.gov.coalitionStability} />}
          <Stat label="Support among your MPs" v={g.career.mpSupport} />
        </div>
        {coalitionPartners(g).map(({ party, leader }) =>
          leader?.redLines?.length ? (
            <p key={party.id} className="gv-note">
              <span className="gv-dot" style={{ background: party.color }} /> <strong>{party.short}</strong> <span className="muted">red lines: {leader.redLines.join('; ')}</span>
            </p>
          ) : null,
        )}
      </section>

      <Slot name="briefing.side" g={g} />

      <section className="gv-section">
        <h2>Questions and interviews</h2>
        <div className="row wrap">
          <Button variant="secondary" icon="parliament" disabled={g.gov.questionsDoneYear === g.year || due} onClick={() => startQuestions({ returnTo: 'briefing' })}>
            {g.gov.questionsDoneYear === g.year ? `${t.questions} done` : `Take ${t.questions}`}
          </Button>
          <Button
            variant="secondary"
            icon="mic"
            disabled={g.career.ap < 1 || busy !== null}
            onClick={() => {
              update((s) => {
                s.career.ap -= 1;
              });
              startInterview({ returnTo: 'briefing' });
            }}
          >
            Give an interview
          </Button>
        </div>
        <p className="faint gv-note">
          An interview uses one action. <span className="num">{g.career.ap}</span> of {g.career.maxAp} left this year.
        </p>
      </section>

      {g.gov.lastResults?.oppositionAttack && (
        <section className="gv-section">
          <h2>The opposition says</h2>
          <blockquote className="gv-quote">{g.gov.lastResults.oppositionAttack}</blockquote>
          <p className="faint gv-note">{opp ? `${opp.name}, ${opp.title}` : t.oppositionLeader}</p>
        </section>
      )}

      <ConfidenceModal />
      <ContestModal />
    </div>
  );
}

/** Last year's movers, each with its main cause and the full "Why?" breakdown. */
function WhatChanged() {
  const g = useGame();
  const last = g.history[g.history.length - 1];
  const prev = g.history[g.history.length - 2];
  if (!last || !prev) {
    return (
      <section className="gv-section">
        <h2>What changed</h2>
        <p className="muted">Your first year. The full picture is under Country.</p>
      </section>
    );
  }
  const moved = INDICATOR_KEYS.map((k) => ({ k, d: last.indicators[k] - prev.indicators[k] }))
    .filter((x) => Math.abs(x.d) >= 0.15)
    .sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
    .slice(0, 4);
  const top = (list?: Cause[]) => [...(list ?? [])].sort((a, b) => Math.abs(b.value) - Math.abs(a.value))[0]?.label;
  const ap = last.approval - prev.approval;
  return (
    <WhyProvider>
      <section className="gv-section">
        <h2>What changed in {last.year}</h2>
        <ul className="gv-changes">
          <li>
            <WhyButton k="approval" year={last.year} causes={last.causes} from={prev.approval} to={last.approval} className="gv-change">
              <span className="gv-change-label">Approval</span>
              <span className="num">{last.approval.toFixed(0)}%</span>
              <Delta value={ap} decimals={1} suffix=" pts" size={14} />
              <span className="gv-change-why muted">{top(last.causes?.approval) ?? ''}</span>
            </WhyButton>
          </li>
          {moved.map(({ k, d }) => (
            <li key={k}>
              <WhyButton k={k as IndicatorKey} year={last.year} causes={last.causes} from={prev.indicators[k]} to={last.indicators[k]} className="gv-change">
                <span className="gv-change-label">{INDICATOR_META[k].label}</span>
                <span className="num">{fmtInd(k, last.indicators[k])}</span>
                <Delta value={d} good={INDICATOR_META[k].good} decimals={INDICATOR_META[k].decimals} size={14} />
                <span className="gv-change-why muted">{top(last.causes?.[k]) ?? ''}</span>
              </WhyButton>
            </li>
          ))}
        </ul>
      </section>
      <section className="gv-section">
        <h2>Approval by group</h2>
        <GroupApproval g={g} />
      </section>
    </WhyProvider>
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
        <i style={{ width: `${v}%`, background: v < 35 ? 'var(--neg)' : 'var(--text-2)' }} />
      </div>
    </div>
  );
}

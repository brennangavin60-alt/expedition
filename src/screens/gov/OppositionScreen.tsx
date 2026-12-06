import { useState, type ReactNode } from 'react';
import type { Party } from '../../../shared/types';
import { INDICATOR_META, type IndicatorKey } from '../../../shared/types';
import { clamp, makeRng } from '../../engine/rng';
import { addNews, remember } from '../../game/common';
import { startFocusGroup, startInterview, startQuestions } from '../../game/conv';
import { oppositionByElection } from '../../game/career';
import { core } from '../../game/coreState';
import { advanceOppositionYear, electionDue, prepareGeneralElection, runLeadershipContest } from '../../game/flow';
import { governmentApprovalAI, headOfGovernment, partyById, playerParty, tickLabel } from '../../game/selectors';
import { getGame, update, useGame } from '../../game/store';
import { Sparkline } from '../../ui/charts';
import { PartyChip, PartyLogo } from '../../ui/emblems';
import { Icon, type IconName } from '../../ui/Icon';
import { Button, Delta, Empty, Panel, toast } from '../../ui/kit';
import { ContestModal } from '../career/ContestModal';
import { ByElectionModal } from '../career/NextStep';
import { WhyButton, WhyProvider } from '../../ui/why';
import { Slot } from '../../ui/slots';
import './house.css';

const NO_CONFIDENCE_CEILING = 35;
const SHOWN: IndicatorKey[] = ['gdp_growth', 'unemployment', 'inflation', 'debt_to_gdp', 'deficit', 'house_prices'];

function PartyMark({ p, size = 28 }: { p: Party; size?: number }) {
  return p.logo ? <PartyLogo spec={p.logo} size={size} /> : <PartyChip color={p.color} short={p.short} size="sm" />;
}

interface ActionProps {
  icon: IconName;
  title: string;
  note: ReactNode;
  cost: number;
  ap: number;
  onGo: () => void;
  goLabel: string;
  disabledReason?: string;
  children?: ReactNode;
}

function Action({ icon, title, note, cost, ap, onGo, goLabel, disabledReason, children }: ActionProps) {
  const off = ap < cost || !!disabledReason;
  return (
    <div className={`hs-action ${off ? 'is-off' : ''}`}>
      <Icon name={icon} size={20} />
      <div className="hs-action-body">
        <span className="hs-action-title">{title}</span>
        <span className="hs-action-note">{disabledReason ?? note}</span>
      </div>
      <div className="hs-action-go">
        <span className="hs-cost num">{cost} AP</span>
        <Button size="sm" variant="secondary" disabled={off} onClick={onGo}>
          {goLabel}
        </Button>
      </div>
      {children}
    </div>
  );
}

/** Chance a motion of no confidence carries, from the opposition's share of seats and how unpopular the government is. */
function motionChance(oppShare: number, approval: number) {
  return clamp((oppShare - 0.33) * 1.3 + (NO_CONFIDENCE_CEILING - approval) / 55, 0.04, 0.85);
}

function chanceLabel(p: number) {
  return p < 0.2 ? 'Long odds' : p < 0.4 ? 'Uphill' : p < 0.6 ? 'Close call' : 'Good prospects';
}

export function OppositionScreen() {
  const g = useGame();
  const t = g.country.titles;
  const pp = playerParty(g);
  const ap = g.career.ap;
  const govApproval = governmentApprovalAI(g);
  const govParties = g.gov.governing.map((id) => partyById(g, id)).filter((p): p is Party => !!p);
  const head = headOfGovernment(g);
  const ownSeats = g.gov.seats[g.playerPartyId] ?? 0;
  const govSeats = g.gov.governing.reduce((n, id) => n + (g.gov.seats[id] ?? 0), 0);
  const oppShare = (g.country.seats - govSeats) / g.country.seats;
  const yearsToElection = g.gov.nextElectionYear - g.year;
  const questionsDone = g.gov.questionsDoneYear === g.year;

  const [open, setOpen] = useState<null | 'policy' | 'focus'>(null);
  const [draft, setDraft] = useState('');
  const [ending, setEnding] = useState(false);

  const spend = (cost: number) =>
    update((s) => {
      s.career.ap = Math.max(0, s.career.ap - cost);
    });

  const takeQuestions = () => {
    spend(1);
    startQuestions({ returnTo: 'opposition' });
  };

  const takeInterview = () => {
    spend(1);
    startInterview({ returnTo: 'opposition' });
  };

  const launchPolicy = () => {
    const text = draft.trim();
    if (text.length < 8) return toast('Write a line or two on what you would do.', 'error');
    update((s) => {
      s.career.ap = Math.max(0, s.career.ap - 1);
      const rng = makeRng(s.seed, `shadow-${s.t}-${text.length}-${s.career.ap}`);
      const boost = rng.range(0.2, 0.5);
      s.momentum[s.playerPartyId] = (s.momentum[s.playerPartyId] ?? 0) + boost;
      s.player.ratings.competence = clamp(s.player.ratings.competence + 1, 0, 100);
      s.career.mediaAttention = clamp(s.career.mediaAttention + 3, 0, 100);
      const hog = headOfGovernment(s);
      const short = text.length > 140 ? `${text.slice(0, 137)}...` : text;
      addNews(s, pp.name, `${s.player.name} unveils an alternative: ${short}`, 'neutral');
      if (hog) remember(s, hog.id, `${s.year}: ${s.player.name} launched a rival policy: ${short}`);
    });
    setDraft('');
    setOpen(null);
    toast('Policy launched. Expect the government to answer it.', 'good');
  };

  const tour = () => {
    update((s) => {
      s.career.ap = Math.max(0, s.career.ap - 1);
      const rng = makeRng(s.seed, `tour-${s.t}-${s.career.ap}`);
      s.career.localSupport = clamp(s.career.localSupport + rng.range(2, 5), 0, 100);
      s.player.ratings.recognition = clamp(s.player.ratings.recognition + rng.range(1, 3), 0, 100);
      addNews(s, pp.name, `${s.player.name} tours the country, meeting voters from ${s.country.regions[rng.int(0, s.country.regions.length - 1)].name} to the coast.`, 'neutral');
    });
    toast('A week on the road. Recognition and local support are up.', 'good');
  };

  const runFocusGroup = () => {
    const proposal = draft.trim() || undefined;
    spend(2);
    setDraft('');
    setOpen(null);
    startFocusGroup({ returnTo: 'opposition', proposal });
  };

  const tableMotion = () => {
    const s0 = getGame();
    const approval = governmentApprovalAI(s0);
    const govN = s0.gov.governing.reduce((n, id) => n + (s0.gov.seats[id] ?? 0), 0);
    const chance = motionChance((s0.country.seats - govN) / s0.country.seats, approval);
    const won = makeRng(s0.seed, `nocon-${s0.t}-${s0.career.ap}`).chance(chance);
    update((s) => {
      s.career.ap = Math.max(0, s.career.ap - 2);
      const label = tickLabel(s);
      if (won) {
        s.gov.nextElectionYear = s.year;
        s.timeline.push({ t: s.t, label, title: 'Brought down the government', detail: `A motion of no confidence in ${s.gov.headName} carried; an election was forced.`, kind: 'contest', won: true });
        addNews(s, t.legislatureShort, `${s.gov.headName}'s government falls on a motion tabled by ${s.player.name}. An election follows.`, 'good');
        s.player.ratings.recognition = clamp(s.player.ratings.recognition + 3, 0, 100);
      } else {
        s.player.ratings.competence = clamp(s.player.ratings.competence - 2, 0, 100);
        s.timeline.push({ t: s.t, label, title: 'Motion of no confidence defeated', detail: `${s.gov.headName}'s government held on.`, kind: 'contest', won: false });
        addNews(s, t.legislatureShort, `${s.gov.headName} sees off a no-confidence motion tabled by ${s.player.name}.`, 'bad');
      }
    });
    toast(won ? 'The motion carried. An election will be called when you end the year.' : 'The motion failed. The government held its numbers.', won ? 'good' : 'error');
  };

  const faceChallenge = () => runLeadershipContest('defence');

  const endYear = async () => {
    setEnding(true);
    try {
      await advanceOppositionYear();
      oppositionByElection();
      if (electionDue(getGame())) prepareGeneralElection();
    } finally {
      setEnding(false);
    }
  };

  const chance = motionChance(oppShare, govApproval);
  const canMotion = govApproval < NO_CONFIDENCE_CEILING;
  const forced = yearsToElection <= 0;
  const hist = g.history.slice(-8);
  const prev = g.history.length >= 2 ? g.history[g.history.length - 2] : undefined;
  const last = g.history[g.history.length - 1];
  const byAt = core(g).byElectionAt;

  return (
    <WhyProvider>
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{`Leader of ${pp.name}`}</h1>
          <div className="sub">
            In opposition in {g.year}. Hold {g.gov.headName}&rsquo;s government to account, build your party&rsquo;s numbers and be ready when the country is.
          </div>
        </div>
        <div className="row hs-ap" title="Action points left this year">
          <span className="eyebrow">Action points</span>
          {Array.from({ length: g.career.maxAp }).map((_, i) => (
            <i key={i} className={i < ap ? '' : 'is-spent'} />
          ))}
          <span className="num muted">
            {ap}/{g.career.maxAp}
          </span>
          <Button variant={ap === 0 ? 'primary' : 'secondary'} iconRight="chevron" loading={ending} onClick={endYear}>
            {forced ? 'Go to the country' : 'End the year'}
          </Button>
        </div>
      </div>

      {byAt !== undefined && !g.career.parliamentSeat && (
        <div className="hs-warn">
          <Icon name="vote" size={22} />
          <div className="hs-warn-body">
            <strong>By-election in {g.country.regions.find((r) => r.id === g.player.regionId)?.name ?? 'your home area'}, {byAt - g.t <= 2 ? 'next year' : `in ${Math.ceil((byAt - g.t) / 2)} years`}</strong>
            <span className="muted">You lead the party but have no seat. Win this one and you can sit in {t.legislatureShort}. Touring the country and your approval decide it.</span>
          </div>
        </div>
      )}

      <div className="hs-lead">
        <div className="hs-side is-player">
          <span className="eyebrow">Opposition</span>
          <div className="row" style={{ gap: 10 }}>
            <PartyMark p={pp} size={32} />
            <h2>{pp.name}</h2>
          </div>
          <div className="hs-figs">
            <div className="hs-fig">
              <span className="num hs-fig-n">{ownSeats}</span>
              <span className="faint">seats</span>
            </div>
            <WhyButton k="approval" year={last?.year ?? g.year} causes={last?.causes} from={prev?.approval ?? g.approval} to={g.approval} className="hs-fig">
              <span className="num hs-fig-n">{Math.round(g.approval)}%</span>
              <span className="faint">your approval</span>
            </WhyButton>
            <div className="hs-fig">
              <span className="num hs-fig-n">{Math.round(g.career.mpSupport)}%</span>
              <span className="faint">support from {t.member}s</span>
            </div>
          </div>
        </div>
        <span className="hs-vs">against</span>
        <div className="hs-side is-gov">
          <span className="eyebrow">Government</span>
          <h2>{g.gov.headName}</h2>
          <div className="hs-chips">
            {govParties.map((p) => (
              <PartyChip key={p.id} color={p.color} short={p.short} size="sm" />
            ))}
          </div>
          <div className="hs-figs">
            <div className="hs-fig">
              <span className="num hs-fig-n">{govSeats}</span>
              <span className="faint">seats</span>
            </div>
            <div className="hs-fig">
              <span className={`num hs-fig-n ${govApproval < NO_CONFIDENCE_CEILING ? 'neg' : ''}`}>{Math.round(govApproval)}%</span>
              <span className="faint">approval</span>
            </div>
          </div>
          {head && head.memory.length > 0 && <span className="faint house-note">{head.name} remembers: {head.memory[head.memory.length - 1]}</span>}
        </div>
      </div>

      {g.gov.challengeDue && (
        <div className="hs-warn">
          <Icon name="alert" size={22} />
          <div className="hs-warn-body">
            <strong>Your leadership is being challenged</strong>
            <span className="muted">Colleagues think the party is drifting under you. Half the vote is {t.member}s, half is members. It will be decided before the year ends.</span>
          </div>
          <Button variant="danger" icon="scales" onClick={faceChallenge}>
            Face the challenge
          </Button>
        </div>
      )}

      <div className="grid g-main">
        <div className="col" style={{ gap: 'var(--gap)', minWidth: 0 }}>
          <Panel title="This year" eyebrow="Your actions">
            <div className="hs-actions">
              <Action
                icon="mic"
                title={`Hold the government to account in ${t.questions}`}
                note="Put the government's record to its head, live, and see if they squirm."
                cost={1}
                ap={ap}
                goLabel={questionsDone ? 'Done' : 'Go'}
                disabledReason={questionsDone ? `You have already taken part in ${t.questions} this year.` : undefined}
                onGo={takeQuestions}
              />
              <Action icon="phone" title="Media interview" note="A journalist who will push on anything weak. Moves trust, competence and recognition." cost={1} ap={ap} goLabel="Go" onGo={takeInterview} />
              <Action
                icon="paper"
                title="Launch a shadow policy"
                note="Set out what you would do instead. Gives the party a short-lived poll bump and puts the government on notice."
                cost={1}
                ap={ap}
                goLabel={open === 'policy' ? 'Close' : 'Write'}
                onGo={() => setOpen(open === 'policy' ? null : 'policy')}
              >
                {open === 'policy' && (
                  <div className="hs-form">
                    <textarea rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="e.g. Ring-fence a third of the windfall for a public housing build, paid for by closing the landlord tax relief." />
                    <div className="hs-form-row">
                      <Button size="sm" variant="primary" disabled={ap < 1} onClick={launchPolicy}>
                        Launch policy
                      </Button>
                    </div>
                  </div>
                )}
              </Action>
              <Action icon="megaphone" title="Tour the country" note="Rallies, market squares and local radio. Lifts your local support and name recognition." cost={1} ap={ap} goLabel="Go" onGo={tour} />
              <Action
                icon="users"
                title="Run a focus group"
                note="Test an idea on a panel of voters before you commit to it."
                cost={2}
                ap={ap}
                goLabel={open === 'focus' ? 'Close' : 'Set up'}
                onGo={() => setOpen(open === 'focus' ? null : 'focus')}
              >
                {open === 'focus' && (
                  <div className="hs-form">
                    <input type="text" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Policy to test (optional)" />
                    <div className="hs-form-row">
                      <Button size="sm" variant="primary" disabled={ap < 2} onClick={runFocusGroup}>
                        Convene the panel
                      </Button>
                    </div>
                  </div>
                )}
              </Action>
              <Action
                icon="scales"
                title="Table a motion of no confidence"
                note={
                  <>
                    {chanceLabel(chance)}. It needs the government under {NO_CONFIDENCE_CEILING}% approval and enough of the house behind you. If it carries, an election is forced; if not, you look reckless.
                  </>
                }
                cost={2}
                ap={ap}
                goLabel="Table it"
                disabledReason={canMotion ? undefined : `Not yet. The government is on ${Math.round(govApproval)}%; members will not back a motion above ${NO_CONFIDENCE_CEILING}%.`}
                onGo={tableMotion}
              />
            </div>
          </Panel>

          <Panel title="The government's record" eyebrow="What you are running against">
            {hist.length < 2 ? (
              <Empty>Not enough years on the books to show a trend.</Empty>
            ) : (
              <div className="hs-inds">
                {SHOWN.map((k) => {
                  const m = INDICATOR_META[k];
                  const now = g.indicators[k];
                  return (
                    <WhyButton className="hs-ind" key={k} k={k} year={last?.year ?? g.year} causes={last?.causes} from={prev?.indicators[k] ?? now} to={now}>
                      <span className="faint">{m.label}</span>
                      <div className="hs-ind-row">
                        <span className="num hs-ind-val">
                          {now.toFixed(m.decimals)}
                          <span className="faint gv-unit"> {m.unit}</span>
                        </span>
                        <Sparkline data={hist.map((h) => h.indicators[k])} width={84} height={28} />
                      </div>
                      {prev && <Delta value={now - prev.indicators[k]} good={m.good} decimals={m.decimals} />}
                    </WhyButton>
                  );
                })}
              </div>
            )}
          </Panel>
          <Slot name="opposition.main" g={g} />
        </div>

        <div className="col" style={{ gap: 'var(--gap)', minWidth: 0 }}>
          <Panel title="Election" eyebrow="Countdown">
            <div className="hs-countdown">
              <span className="num hs-countdown-n">{forced ? 'Now' : yearsToElection}</span>
              {!forced && <span className="muted">{yearsToElection === 1 ? 'year' : 'years'} to the next {t.legislatureShort} election ({g.gov.nextElectionYear})</span>}
              {forced && <span className="muted">An election is due. Ending the year takes you to the country.</span>}
            </div>
          </Panel>

          <Panel title="In the news" eyebrow="Recent coverage">
            {g.news.length === 0 ? (
              <Empty>Quiet so far.</Empty>
            ) : (
              <ul className="hs-news">
                {g.news.slice(0, 7).map((n) => (
                  <li key={n.id}>
                    <span className={`hs-news-dot tone-${n.tone}`} />
                    <span>
                      {n.text}
                      <div className="hs-news-meta">
                        {n.source}, {n.label}
                      </div>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>

      <div className="hs-end">
        <Button variant="primary" size="lg" iconRight="chevron" loading={ending} onClick={endYear}>
          {forced ? 'End the year and go to the country' : 'End the year'}
        </Button>
      </div>

      <ByElectionModal />
      <ContestModal />
    </div>
    </WhyProvider>
  );
}

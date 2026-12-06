import { useEffect, useRef, useState } from 'react';
import { electionDue, startElectionNight } from '../../game/flow';
import { isLeader } from '../../game/selectors';
import { go, update, useGame } from '../../game/store';
import { elSys, readEl } from './state';
import { Button, Tabs } from '../../ui/kit';
import { Flag } from '../../ui/emblems';
import { CandidatesTab } from './CandidatesTab';
import { CAMPAIGN_DAYS, allocOf, totals } from './campaign';
import { ManifestoTab, type ManifestoState } from './ManifestoTab';
import { TrailTab } from './TrailTab';
import './elections.css';

type Tab = 'manifesto' | 'trail' | 'candidates';

/** Before the count: manifesto, campaign trail and (for a founded party) candidates. Every step is optional. */
export function CampaignScreen() {
  const g = useGame();
  const leads = isLeader(g);
  const [tab, setTab] = useState<Tab>(leads ? 'manifesto' : 'trail');
  const saved = readEl(g).draft;
  const [st, setSt] = useState<ManifestoState>({ drafts: saved?.year === g.gov.nextElectionYear ? saved.drafts : [], report: null, published: false });
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    update((s) => {
      elSys(s).draft = { year: s.gov.nextElectionYear, drafts: st.drafts };
    });
  }, [st.drafts]);
  const due = electionDue(g);
  const found = g.career.path === 'found';
  const used = totals(allocOf(g));
  const published = st.published || (g.manifestoYear === g.gov.nextElectionYear && g.gov.pledges.length > 0);
  const back = () => go(g.phase === 'government' ? 'briefing' : g.phase === 'opposition' ? 'opposition' : 'career');

  const tabs: { id: Tab; label: string }[] = [
    ...(leads ? [{ id: 'manifesto' as Tab, label: 'Manifesto' }] : []),
    { id: 'trail', label: 'Campaign trail' },
    ...(found ? [{ id: 'candidates' as Tab, label: 'Candidates' }] : []),
  ];

  return (
    <div className="page el-page">
      <div className="page-head">
        <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
          <Flag spec={g.country.flag} width={34} />
          <div>
            <span className="eyebrow">Election year {g.gov.nextElectionYear}</span>
            <h1>The campaign</h1>
            <p className="sub">
              {due ? `${g.country.titles.legislature} has been dissolved. ` : ''}
              {leads
                ? `${found ? 'Three' : 'Two'} optional steps before the count: write the manifesto, decide where to campaign${found ? ', and pick your candidates' : ''}. Skip any of them and the count goes ahead on your current standing.`
                : 'Decide where to spend your campaign days. The default spreads them by population; skip this and the count goes ahead.'}
            </p>
          </div>
        </div>
      </div>

      <Tabs<Tab> value={tab} onChange={setTab} tabs={tabs} />

      {tab === 'manifesto' && <ManifestoTab g={g} st={st} setSt={(f) => setSt(f)} />}
      {tab === 'trail' && <TrailTab g={g} />}
      {tab === 'candidates' && <CandidatesTab g={g} />}

      <div className="el-bar">
        <div className="el-bar-text">
          {leads && <span className={published ? 'pos' : 'muted'}>{published ? `Manifesto published: ${g.gov.pledges.length} promises` : 'No new manifesto'}</span>}
          <span className="faint num">
            {CAMPAIGN_DAYS - used.days} campaign day{CAMPAIGN_DAYS - used.days === 1 ? '' : 's'} unspent
          </span>
        </div>
        {due ? (
          <Button variant="primary" size="lg" iconRight="chevron" onClick={startElectionNight}>
            {published || used.days < CAMPAIGN_DAYS ? 'Go to election night' : 'Skip and go to election night'}
          </Button>
        ) : (
          <Button variant="secondary" onClick={back}>
            Back to the game
          </Button>
        )}
      </div>
    </div>
  );
}

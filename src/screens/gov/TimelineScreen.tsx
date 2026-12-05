import { useState } from 'react';
import type { CareerEntry, DecisionReview } from '../../../shared/types';
import { INDICATOR_META } from '../../../shared/types';
import { playerParty } from '../../game/selectors';
import { useGame } from '../../game/store';
import { Icon, type IconName } from '../../ui/Icon';
import { Empty, Panel, Tabs, Tag } from '../../ui/kit';
import './house.css';

type Filter = 'all' | 'elections' | 'office' | 'scandals' | 'events';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'elections', label: 'Elections' },
  { id: 'office', label: 'Office' },
  { id: 'scandals', label: 'Scandals' },
  { id: 'events', label: 'Events' },
];

const KIND_ICON: Record<CareerEntry['kind'], IconName> = {
  election: 'vote',
  office: 'flag',
  contest: 'scales',
  event: 'clock',
  scandal: 'alert',
  loss: 'down',
};

const KIND_LABEL: Record<CareerEntry['kind'], string> = {
  election: 'Election',
  office: 'Office',
  contest: 'Contest',
  event: 'Event',
  scandal: 'Scandal',
  loss: 'Loss of office',
};

const matches = (f: Filter, k: CareerEntry['kind']) =>
  f === 'all' || (f === 'elections' && (k === 'election' || k === 'contest')) || (f === 'office' && (k === 'office' || k === 'loss')) || (f === 'scandals' && k === 'scandal') || (f === 'events' && k === 'event');

const yearOf = (e: CareerEntry, start: number) => {
  const m = /\d{4}/.exec(e.label);
  return m ? m[0] : String(start + Math.floor(e.t / 2));
};

export function TimelineScreen() {
  const g = useGame();
  const [filter, setFilter] = useState<Filter>('all');
  const entries = g.timeline.filter((e) => matches(filter, e.kind));
  const decisions = [...g.decisions].reverse();
  const pp = playerParty(g);
  const elections = [...g.elections].reverse();

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Timeline</h1>
          <div className="sub">
            Every office, election and crisis of your career, with the decisions you took and how they were judged.
          </div>
        </div>
      </div>

      <div className="grid g-main">
        <Panel title="Career" eyebrow={`${g.timeline.length} ${g.timeline.length === 1 ? 'entry' : 'entries'}`} actions={undefined}>
          <div className="hs-filter" style={{ marginBottom: 14 }}>
            <Tabs size="sm" tabs={FILTERS} value={filter} onChange={setFilter} />
          </div>
          {entries.length === 0 ? (
            <Empty>{g.timeline.length === 0 ? 'Nothing on the record yet. Your first office or election will appear here.' : 'No entries of this kind yet.'}</Empty>
          ) : (
            <ol className="hs-tl">
              {entries.map((e, i) => {
                const y = yearOf(e, g.country.startYear);
                const repeat = i > 0 && yearOf(entries[i - 1], g.country.startYear) === y;
                const state = e.won === true ? 'is-won' : e.won === false ? 'is-lost' : '';
                return (
                  <li key={`${e.t}-${i}`} className={`hs-tl-item ${state}`}>
                    <span className={`hs-tl-year num ${repeat ? 'is-repeat' : ''}`}>{y}</span>
                    <span className="hs-tl-node">
                      <Icon name={KIND_ICON[e.kind]} size={16} />
                    </span>
                    <div className="hs-tl-card">
                      <div className="hs-tl-meta">
                        <Tag tone={e.won === true ? 'pos' : e.won === false ? 'neg' : 'neutral'}>{KIND_LABEL[e.kind]}</Tag>
                        <span className="faint">{e.label}</span>
                      </div>
                      <span className="hs-tl-title">{e.title}</span>
                      {e.detail && <span className="hs-tl-detail">{e.detail}</span>}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </Panel>

        <Panel title="Elections" eyebrow="Results">
          {elections.length === 0 ? (
            <Empty>No elections contested yet.</Empty>
          ) : (
            <div className="house-table-wrap">
              <table className="house-table">
                <thead>
                  <tr>
                    <th>Election</th>
                    <th className="r">{pp.short} seats</th>
                    <th className="r">Share</th>
                  </tr>
                </thead>
                <tbody>
                  {elections.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <span className="col" style={{ gap: 2 }}>
                          <span>{e.label}</span>
                          <span className="faint">{e.outcome}</span>
                        </span>
                      </td>
                      <td className="r num">{e.totalSeats ? `${e.seats[g.playerPartyId] ?? 0}/${e.totalSeats}` : '—'}</td>
                      <td className="r num">{e.shares[g.playerPartyId] !== undefined ? `${e.shares[g.playerPartyId].toFixed(1)}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Decisions log" eyebrow={`${g.decisions.length} ${g.decisions.length === 1 ? 'decision' : 'decisions'}`}>
        {decisions.length === 0 ? <Empty>No decisions signed yet. Each one is reviewed against historical precedent and filed here.</Empty> : <div>{decisions.map((d) => <DecisionRow key={d.id} d={d} />)}</div>}
      </Panel>
    </div>
  );
}

function DecisionRow({ d }: { d: DecisionReview }) {
  const [open, setOpen] = useState(false);
  const pct = Math.round(Math.min(1, Math.abs(d.score)) * 50);
  return (
    <div className={`hs-dec ${open ? 'is-open' : ''}`}>
      <button className="hs-dec-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="num faint">{d.year}</span>
        <span className="hs-dec-sum">{d.summary}</span>
        <span className="hs-dec-conf">
          <Tag tone={d.confidence === 'high' ? 'pos' : d.confidence === 'low' ? 'neg' : 'neutral'}>{d.confidence} confidence</Tag>
        </span>
        <span className="hs-score" role="img" aria-label={`Fit score ${d.score.toFixed(2)}`}>
          <i className={d.score >= 0 ? 'is-pos' : 'is-neg'} style={{ width: `${pct}%` }} />
        </span>
        <Icon name="chevron" size={16} className="hs-dec-chev" />
      </button>
      {open && (
        <div className="hs-dec-body">
          <p style={{ margin: 0 }}>{d.review}</p>
          <div className="hs-dec-cols">
            <div>
              <div className="eyebrow">Winners</div>
              {d.winners.length ? (
                <ul className="hs-dec-list">
                  {d.winners.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              ) : (
                <span className="faint">None identified</span>
              )}
            </div>
            <div>
              <div className="eyebrow">Losers</div>
              {d.losers.length ? (
                <ul className="hs-dec-list">
                  {d.losers.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              ) : (
                <span className="faint">None identified</span>
              )}
            </div>
          </div>
          {d.effects.length > 0 && (
            <div>
              <div className="eyebrow">Expected effects</div>
              <ul className="hs-dec-list">
                {d.effects.map((e, i) => {
                  const m = INDICATOR_META[e.indicator];
                  const dp = m.decimals;
                  return (
                    <li key={i}>
                      {m.label}: <span className="num">{e.delta > 0 ? '+' : ''}{e.delta.toFixed(dp)}</span> (range <span className="num">{e.range[0].toFixed(dp)}</span> to <span className="num">{e.range[1].toFixed(dp)}</span>)
                      {e.lag_years > 0 ? `, over ${e.lag_years} ${e.lag_years === 1 ? 'year' : 'years'}` : ', immediately'}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {d.precedents.length > 0 && (
            <div>
              <div className="eyebrow">Precedents</div>
              <ul className="hs-prec">
                {d.precedents.map((p, i) => (
                  <li key={i}>
                    <strong>
                      {p.country}, {p.year}.
                    </strong>{' '}
                    {p.what_happened}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

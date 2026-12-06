import { useState } from 'react';
import { useGame } from '../../game/store';
import { Delta, Empty, Panel, Tag } from '../../ui/kit';
import { Portrait } from '../art/Portrait';
import { usePending } from './ai';
import { JOB_LABEL, MoodBar, lifeTone } from './CitizenCards';
import { cashFormatter } from './citizens';
import { fallbackText } from './text';
import type { CitizensState } from './types';
import './people.css';

export function CitizensScreen() {
  const g = useGame();
  const st = g.sys.citizens as CitizensState | undefined;
  const [pick, setPick] = useState(0);
  const pending = usePending((s) => s.years);
  if (!st?.list.length) {
    return (
      <div className="page">
        <Empty>No citizens yet.</Empty>
      </div>
    );
  }
  const c = st.list[Math.min(pick, st.list.length - 1)];
  const fmt = cashFormatter(g.country);
  const n = c.now;
  const s0 = c.start;
  const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : 0);
  const entries = [...c.log].reverse();
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Five lives</div>
          <h1>Citizens</h1>
          <p className="sub">Five fictional people from {g.country.name}, followed for the whole game. What happens to them is calculated from the economy and your decisions.</p>
        </div>
      </div>
      <div className="pp-screen">
        <div className="pp-pick" role="group" aria-label="Choose a citizen">
          {st.list.map((x, i) => (
            <button key={x.id} aria-pressed={i === pick} onClick={() => setPick(i)}>
              <Portrait id={x.id} name={x.name} kind="citizen" role={x.occupation} age={x.age} size={32} />
              <span className="pp-name">{x.short}</span>
              <span className="pp-role">{x.occupation}</span>
              <span className="pp-role">{x.now.job === 'abroad' ? 'Abroad' : x.hostile ? 'Turned against you' : JOB_LABEL[x.now.job]}</span>
            </button>
          ))}
        </div>
        <div className="col" style={{ gap: 'var(--gap)' }}>
          <Panel eyebrow={`${c.place}, age ${c.age}`} title={c.name} actions={c.hostile ? <Tag tone="neg">Turned against you</Tag> : n.job === 'abroad' ? <Tag>Living abroad</Tag> : undefined}>
            <div className="col" style={{ gap: 14 }}>
              <p className="muted" style={{ margin: 0 }}>
                {c.occupation[0].toUpperCase() + c.occupation.slice(1)}. {JOB_LABEL[n.job]}.
              </p>
              <div className="pp-compare">
                <div>
                  <span className="eyebrow">Income</span>
                  <span className="big">{fmt(n.income)}</span>
                  <Delta value={pct(n.income, s0.income)} decimals={0} suffix="% since start" hideZero />
                </div>
                <div>
                  <span className="eyebrow">{n.tenure === 'renting' ? 'Rent' : n.tenure === 'mortgage' ? 'Mortgage' : 'Upkeep'}</span>
                  <span className="big">{fmt(n.housing)}/mo</span>
                  <Delta value={pct(n.housing, s0.housing)} good={-1} decimals={0} suffix="% since start" hideZero />
                </div>
                <div>
                  <span className="eyebrow">Savings</span>
                  <span className="big">{fmt(n.savings)}</span>
                  <Delta value={pct(n.savings, s0.savings || 1)} decimals={0} suffix="% since start" hideZero />
                </div>
                <div>
                  <span className="eyebrow">Hospital wait</span>
                  <span className="big">{n.wait} wks</span>
                  <Delta value={n.wait - s0.wait} good={-1} decimals={0} suffix=" wks since start" hideZero />
                </div>
              </div>
              <MoodBar value={n.mood} />
            </div>
          </Panel>
          <Panel eyebrow="Story so far" title="Year by year">
            {entries.length === 0 ? (
              <Empty>Nothing yet. Their first update arrives after your first year.</Empty>
            ) : (
              <ol className="pp-timeline">
                {entries.map((l) => {
                  const writing = !l.text && pending.includes(l.year);
                  return (
                    <li key={l.year}>
                      <span className="pp-year">{l.year}</span>
                      <div>
                        {l.life.length > 0 && (
                          <div className="pp-tags" style={{ marginBottom: 6 }}>
                            {l.life.map((e) => (
                              <Tag key={e.kind + e.label} tone={lifeTone(e)}>
                                {e.label}
                              </Tag>
                            ))}
                          </div>
                        )}
                        {writing ? (
                          <div className="pp-skel" aria-label="Writing an update">
                            <span />
                            <span />
                            <span />
                          </div>
                        ) : (
                          <p>{l.text ?? fallbackText(c, l, fmt)}</p>
                        )}
                        <p className="pp-drivers">
                          {l.snap.job === 'abroad' ? 'Abroad' : `${fmt(l.snap.income)} a year, ${fmt(l.snap.housing)} a month on housing, ${l.snap.wait} week wait`}
                          {l.drivers.length ? ` · ${l.drivers.join('; ')}` : ''}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

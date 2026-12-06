import { useState } from 'react';
import { useStore } from '../../game/store';
import { Flag } from '../../ui/emblems';
import { Button, Empty, Panel, Tag } from '../../ui/kit';
import { ACHIEVEMENTS } from './achievements';
import { loadRuns, type RunRecord } from './runs';
import { closePage } from './shell';

const MODE: Record<string, string> = { career: 'Career', quick: 'Head of government', historical: 'Historical start' };

export function PastRunsScreen() {
  const [runs] = useState<RunRecord[]>(loadRuns);
  const game = useStore((s) => s.game);
  return (
    <div className="page mt-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Record</div>
          <h1>Past runs</h1>
          <p className="sub">Every career you have taken to a legacy report, with its grade. Kept in this browser, apart from your current save.</p>
        </div>
        <Button variant="secondary" icon="back" onClick={closePage}>
          Back
        </Button>
      </div>

      {runs.length === 0 ? (
        <Empty>No finished careers yet. A run appears here when you read its legacy report.</Empty>
      ) : (
        <div className="grid g-2">
          {runs.map((r) => (
            <Panel key={r.id} className="mt-run">
              <div className="mt-run-head">
                <span className="mt-grade num" aria-label={`Grade ${r.grade}`}>
                  {r.grade}
                </span>
                <div className="col" style={{ gap: 2, minWidth: 0 }}>
                  <strong>{r.title}</strong>
                  <span className="muted">
                    {r.player}, {r.office || 'politician'}
                  </span>
                </div>
                <Flag spec={r.flag} width={34} />
              </div>
              <div className="row wrap" style={{ gap: 6 }}>
                <Tag>
                  {r.country} <span className="num">{r.startYear}–{r.endYear}</span>
                </Tag>
                <Tag>{MODE[r.mode] ?? r.mode}</Tag>
                <Tag tone="party">{r.party}</Tag>
                <Tag>{r.difficulty}</Tag>
                {r.daily && <Tag tone="accent">Daily {r.daily}</Tag>}
              </div>
              <p className="mt-run-verdict">{r.epitaph || r.verdict}</p>
              <dl className="mt-run-stats">
                <div>
                  <dt className="eyebrow">Score</dt>
                  <dd className="num">{r.score}</dd>
                </div>
                <div>
                  <dt className="eyebrow">Years in power</dt>
                  <dd className="num">{r.yearsInPower}</dd>
                </div>
                <div>
                  <dt className="eyebrow">Elections</dt>
                  <dd className="num">{r.elections}</dd>
                </div>
                <div>
                  <dt className="eyebrow">Final approval</dt>
                  <dd className="num">{r.approval}%</dd>
                </div>
              </dl>
              {(r.best.length > 0 || r.worst.length > 0) && (
                <div className="mt-run-pts">
                  {r.best.map((b) => (
                    <p key={b}>
                      <span className="pos">Best</span> {b}
                    </p>
                  ))}
                  {r.worst.map((b) => (
                    <p key={b}>
                      <span className="neg">Worst</span> {b}
                    </p>
                  ))}
                </div>
              )}
              {r.achievements.length > 0 && <p className="faint mt-run-ach">{r.achievements.join(' · ')}</p>}
              <p className="faint mt-run-date">{new Date(r.finishedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>
            </Panel>
          ))}
        </div>
      )}

      <AchievementsPanel earned={game?.achievements.map((a) => a.id) ?? []} />
    </div>
  );
}

/** The understated list: plain text, earned ones marked. */
export function AchievementsPanel({ earned }: { earned: string[] }) {
  const have = new Set(earned);
  return (
    <Panel eyebrow={`${earned.length} of ${ACHIEVEMENTS.length} in this game`} title="Achievements">
      <ul className="mt-ach">
        {ACHIEVEMENTS.map((a) => (
          <li key={a.id} className={have.has(a.id) ? 'is-earned' : ''}>
            <span className="mt-ach-mark" aria-hidden>
              {have.has(a.id) ? '■' : '□'}
            </span>
            <div className="col" style={{ gap: 1 }}>
              <strong>
                {a.label}
                {have.has(a.id) && <span className="sr-only"> (earned)</span>}
              </strong>
              <span className="faint">{a.detail}</span>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

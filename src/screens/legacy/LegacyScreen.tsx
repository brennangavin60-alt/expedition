import { useEffect, useMemo, useState } from 'react';
import type { CareerEntry, IndicatorKey } from '../../../shared/types';
import { INDICATOR_META } from '../../../shared/types';
import { generateLegacy, getLegacy, indicatorRows, legacyIsFresh, legacyScore, yearRange, type LegacyReport } from '../../game/legacy';
import { playerParty } from '../../game/selectors';
import { renderShareCard } from '../../game/shareCard';
import type { GameState } from '../../game/state';
import { go, useGame, useStore } from '../../game/store';
import { Bar, LineChart } from '../../ui/charts';
import { PartyChip } from '../../ui/emblems';
import { Icon, type IconName } from '../../ui/Icon';
import { Button, Delta, Empty, Panel, Spinner, Tag, toast, WorkingSteps } from '../../ui/kit';
import { AchievementsPanel } from '../../features/meta/PastRunsScreen';
import { MemoirPanel } from '../../features/meta/MemoirPanel';
import { recordRun } from '../../features/meta/runs';
import './legacy.css';

const KIND_ICON: Record<CareerEntry['kind'], IconName> = {
  election: 'vote',
  office: 'flag',
  contest: 'scales',
  event: 'paper',
  scandal: 'alert',
  loss: 'down',
};

const HIST_KEYS: IndicatorKey[] = ['gdp_growth', 'unemployment', 'inflation', 'debt_to_gdp', 'deficit', 'house_prices'];

const fmt = (k: IndicatorKey, v: number) => {
  const m = INDICATOR_META[k];
  return `${v.toFixed(m.decimals)}${m.unit === '%' || m.unit === '% y/y' ? '%' : ''}`;
};

export function LegacyScreen() {
  const g = useGame();
  const report = getLegacy(g);
  const fresh = legacyIsFresh(g);

  useEffect(() => {
    if (!legacyIsFresh(useStore.getState().game as GameState)) void generateLegacy();
  }, []);

  const backTo = g.phase === 'government' ? 'briefing' : g.phase === 'opposition' ? 'opposition' : 'career';

  return (
    <div className="lg">
      <header className="lg-top">
        <div className="lg-brand">
          <span className="brand-mark" aria-hidden>
            <i style={{ height: 8 }} />
            <i style={{ height: 14 }} />
            <i style={{ height: 11 }} />
          </span>
          <span>Mandate</span>
        </div>
        <div className="row">
          {g.phase !== 'ended' && (
            <Button variant="secondary" size="sm" icon="back" onClick={() => go(backTo)}>
              Back to the game
            </Button>
          )}
          <NewCareer />
        </div>
      </header>

      <main className="lg-page">
        {!report ? (
          <div className="lg-working">
            <div className="eyebrow">Legacy report</div>
            <h1>Writing the first draft of history</h1>
            <WorkingSteps steps={['Going through the record', 'Weighing each decision against precedent', 'Comparing you with leaders from history', 'Writing the verdict']} />
          </div>
        ) : (
          <Report g={g} report={report} updating={!fresh} />
        )}
      </main>
    </div>
  );
}

function NewCareer() {
  const [sure, setSure] = useState(false);
  if (!sure)
    return (
      <Button variant="primary" size="sm" onClick={() => setSure(true)}>
        Start a new career
      </Button>
    );
  return (
    <div className="row">
      <span className="faint lg-sure">This clears the current save.</span>
      <Button variant="danger" size="sm" onClick={() => useStore.getState().reset()}>
        Start over
      </Button>
      <Button variant="ghost" size="sm" onClick={() => setSure(false)}>
        Cancel
      </Button>
    </div>
  );
}

function Report({ g, report, updating }: { g: GameState; report: LegacyReport; updating: boolean }) {
  const party = playerParty(g);
  const [from, to] = yearRange(g);
  const sc = useMemo(() => legacyScore(g), [g]);
  const hist = g.country.historical;
  // every finished career is kept for the past runs page
  useEffect(() => recordRun(g), [report.stamp, report.grade]);

  return (
    <>
      <section className="lg-hero" style={{ ['--party' as string]: party.color }}>
        <div className="lg-grade" aria-label={`Final grade ${report.grade}`}>
          <span className="lg-grade-letter num">{report.grade}</span>
          <span className="eyebrow">Final grade</span>
        </div>
        <div className="lg-hero-text">
          <div className="row lg-hero-meta">
            <PartyChip color={party.color} short={party.short} />
            <span className="muted">
              {g.player.name} <span className="faint">/</span> {g.country.name}{' '}
              <span className="num faint">
                {from}&ndash;{to}
              </span>
            </span>
            {updating && (
              <span className="row faint" style={{ fontSize: 12 }}>
                <Spinner size={12} /> Updating
              </span>
            )}
            {report.offline && <Tag>Written offline</Tag>}
          </div>
          <h1 className="lg-title">{report.title}</h1>
          <p className="lg-verdict">{report.verdict}</p>
          <p className="lg-epitaph">{report.epitaph}</p>
        </div>
        <div className="lg-score">
          <div className="eyebrow">By the numbers</div>
          {(
            [
              ['Decisions', sc.decisions],
              ['Approval', sc.approval],
              ['Economy', sc.economy],
              ['Career', sc.career],
            ] as const
          ).map(([label, v]) => (
            <div key={label} className="lg-score-row">
              <span className="muted">{label}</span>
              <Bar value={v} max={100} color="var(--accent)" height={6} />
              <span className="num lg-score-n">{Math.round(v)}</span>
            </div>
          ))}
        </div>
      </section>

      <div className="grid g-main lg-cols">
        <Panel title="Career timeline" eyebrow={`${g.timeline.length} entries`}>
          {g.timeline.length === 0 ? (
            <Empty>Nothing on the record yet.</Empty>
          ) : (
            <ol className="lg-timeline">
              {g.timeline.map((e, i) => (
                <li key={`${e.t}-${i}`} className={`lg-tl lg-tl-${e.kind}`}>
                  <span className="lg-tl-icon">
                    <Icon name={KIND_ICON[e.kind]} size={15} />
                  </span>
                  <div className="lg-tl-body">
                    <div className="spread">
                      <span className="lg-tl-title">{e.title}</span>
                      <span className="row lg-tl-when">
                        {e.won !== undefined && (
                          <span className={e.won ? 'pos' : 'neg'} title={e.won ? 'Won' : 'Lost'}>
                            <Icon name={e.won ? 'check' : 'x'} size={14} />
                          </span>
                        )}
                        <span className="faint num">{e.label}</span>
                      </span>
                    </div>
                    {e.detail && <div className="muted lg-tl-detail">{e.detail}</div>}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <div className="col" style={{ gap: 16 }}>
          <Scorecard g={g} />
          <ApprovalChart g={g} />
        </div>
      </div>

      <div className="grid g-2">
        <Decisions title="Best decisions" tone="pos" items={report.best} empty="No decision stood out as clearly good." />
        <Decisions title="Worst decisions" tone="neg" items={report.worst} empty="No decision stood out as clearly bad." />
      </div>

      <Panel title="How history would place you" eyebrow="Real leaders with a similar record">
        <div className="grid g-3 lg-compare">
          {report.comparisons.map((c) => (
            <div key={c.leader} className="lg-cmp">
              <div className="lg-cmp-name">{c.leader}</div>
              <div className="faint lg-cmp-meta">
                {c.country}
                {c.years ? <span className="num"> {c.years}</span> : null}
              </div>
              <p>{c.comparison}</p>
            </div>
          ))}
        </div>
      </Panel>

      {hist && <History g={g} report={report} />}

      <MemoirPanel />

      <AchievementsPanel earned={g.achievements.map((a) => a.id)} />

      <ShareCard g={g} report={report} />
    </>
  );
}

function Scorecard({ g }: { g: GameState }) {
  const rows = indicatorRows(g);
  return (
    <Panel title="Scorecard" eyebrow="Start of the record to now">
      <table className="lg-table">
        <thead>
          <tr>
            <th>Indicator</th>
            <th className="r">Start</th>
            <th className="r">End</th>
            <th className="r">Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const m = INDICATOR_META[r.key];
            return (
              <tr key={r.key}>
                <td>{m.label}</td>
                <td className="r num faint">{fmt(r.key, r.start)}</td>
                <td className="r num">{fmt(r.key, r.end)}</td>
                <td className="r">
                  <Delta value={r.delta} good={m.good} decimals={m.decimals} hideZero />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

function ApprovalChart({ g }: { g: GameState }) {
  const pts = g.history.map((h) => ({ x: h.year, y: h.approval }));
  return (
    <Panel title="Approval over time" eyebrow="Your standing with voters">
      {pts.length < 2 ? (
        <p className="faint" style={{ margin: 0 }}>
          Not enough years in the record to draw a trend.
        </p>
      ) : (
        <LineChart series={[{ id: 'approval', label: 'Approval', color: 'var(--accent)', points: pts }]} height={190} yFormat={(v) => `${Math.round(v)}%`} refLine={{ y: 50, label: '50%' }} />
      )}
    </Panel>
  );
}

function Decisions({ title, tone, items, empty }: { title: string; tone: 'pos' | 'neg'; items: LegacyReport['best']; empty: string }) {
  return (
    <Panel title={title}>
      {items.length === 0 ? (
        <p className="faint" style={{ margin: 0 }}>
          {empty}
        </p>
      ) : (
        <ul className="lg-dec">
          {items.map((d, i) => (
            <li key={i} className={`lg-dec-item is-${tone}`}>
              <div className="lg-dec-summary">{d.summary}</div>
              <div className="muted">{d.why}</div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function History({ g, report }: { g: GameState; report: LegacyReport }) {
  const hist = g.country.historical!;
  const keys = HIST_KEYS.filter((k) => (hist.series[k]?.length ?? 0) > 1);
  const start = g.country.startYear;
  return (
    <section className="lg-hist">
      <div className="lg-hist-head">
        <div className="eyebrow">What actually happened</div>
        <h2>{hist.headline}</h2>
        <p className="muted lg-hist-sum">{hist.summary}</p>
      </div>
      <div className="grid g-main">
        <div className="col" style={{ gap: 14 }}>
          <div className="lg-hist-leader">
            <span className="eyebrow">In charge in reality</span>
            <span className="lg-hist-name">{hist.realLeader}</span>
            <span className="muted">{hist.fate}</span>
          </div>
          {report.versus_history && (
            <div className="lg-versus">
              <div className="eyebrow">You against history</div>
              <p>{report.versus_history}</p>
            </div>
          )}
        </div>
        <ol className="lg-hist-tl">
          {hist.timeline.map((t) => (
            <li key={t.year}>
              <span className="num lg-hist-year">{t.year}</span>
              <span className="muted">{t.text}</span>
            </li>
          ))}
        </ol>
      </div>
      {keys.length > 0 && (
        <>
          <div className="row lg-legend">
            <span className="row" style={{ gap: 6 }}>
              <span className="swatch" style={{ background: 'var(--accent)' }} /> Your record
            </span>
            <span className="row" style={{ gap: 6 }}>
              <span className="swatch" style={{ background: 'var(--text-2)' }} /> What actually happened
            </span>
          </div>
          <div className="grid g-2">
            {keys.map((k) => {
              const m = INDICATOR_META[k];
              const mine = g.history.map((h) => ({ x: h.year, y: h.indicators[k] }));
              const real = (hist.series[k] ?? []).map((y, i) => ({ x: start + i, y }));
              return (
                <Panel key={k} title={m.label} eyebrow={m.unit}>
                  <LineChart
                    height={170}
                    yFormat={(v) => v.toFixed(m.decimals)}
                    series={[
                      { id: 'real', label: 'Actual', color: 'var(--text-2)', points: real, dashed: true },
                      { id: 'mine', label: 'You', color: 'var(--accent)', points: mine },
                    ]}
                  />
                </Panel>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}

function ShareCard({ g, report }: { g: GameState; report: LegacyReport }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    renderShareCard(g, report)
      .then((b) => {
        if (alive) setBlob(b);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
    // redraw only when the report itself changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [report.stamp, report.grade, report.title]);

  useEffect(() => {
    if (!blob) return;
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);

  const download = async () => {
    try {
      const b = blob ?? (await renderShareCard(g, report));
      const href = URL.createObjectURL(b);
      const a = document.createElement('a');
      a.href = href;
      a.download = `mandate-${g.player.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${g.country.id}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 2000);
    } catch {
      toast('Could not create the summary card in this browser.', 'error');
    }
  };

  return (
    <Panel title="Summary card" eyebrow="Share your record" actions={<Button variant="primary" size="sm" icon="download" onClick={download}>Download summary card</Button>}>
      <div className="lg-card">
        {url ? <img src={url} alt={`Summary card: ${g.player.name}, grade ${report.grade}`} /> : failed ? <p className="faint">The card could not be drawn here.</p> : <Spinner size={18} />}
      </div>
    </Panel>
  );
}

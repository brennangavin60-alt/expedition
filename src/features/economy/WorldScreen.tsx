import { useMemo, useState } from 'react';
import { INDICATOR_META, SPEND_KEYS, SPEND_LABELS, TAX_KEYS, TAX_LABELS, type IndicatorKey } from '../../../shared/types';
import { useGame } from '../../game/store';
import type { GameState } from '../../game/state';
import { LineChart } from '../../ui/charts';
import { Panel, Tabs, Tag } from '../../ui/kit';
import { LEAGUE_KEYS, LEAGUE_RULES, REAL_KEYS, fmtLeague, isHistorical, leagueRows, ordinal, overall, rankOf, realPath, sortedFor, type LeagueKey, type LeagueRow, type LeagueSet } from './compare';
import './economy.css';

function dataNote(g: GameState, which: LeagueSet) {
  if (which === 'then') return 'Real countries at the start of each historical scenario. Sources: national statistics, IMF, Eurostat and OECD; approximate.';
  const years = [...new Set(realYears(g))].join(', ');
  return `Real countries at their ${years} baseline (IMF WEO, Eurostat and national statistics; approximate). Your country is shown as it is now, in ${g.year}.`;
}
const realYears = (g: GameState) => leagueRowsReal(g).map((r) => r.year);
const leagueRowsReal = (g: GameState) => leagueRows(g, 'now').filter((r) => !r.you);

function Strip({ rows, k }: { rows: LeagueRow[]; k: LeagueKey }) {
  const vals = rows.map((r) => r.value[k]);
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const pos = (v: number) => ((v - lo) / (hi - lo || 1)) * 100;
  const you = rows.find((r) => r.you)!;
  const rank = rankOf(rows, k);
  const rule = LEAGUE_RULES[k];
  return (
    <div className="ec-strip">
      <div className="spread">
        <span className="eyebrow">{rule.label}</span>
        <span className="num" style={{ fontSize: 13 }}>
          {fmtLeague(k, you.value[k])} <span className="faint">&middot; {ordinal(rank)} of {rows.length}</span>
        </span>
      </div>
      <div className="ec-dots" role="img" aria-label={`${rule.label}: you are ${ordinal(rank)} of ${rows.length} at ${fmtLeague(k, you.value[k])}. Range ${fmtLeague(k, lo)} to ${fmtLeague(k, hi)}.`}>
        {rows
          .filter((r) => !r.you)
          .map((r) => (
            <span key={r.id} className="ec-dot is-real" style={{ left: `${pos(r.value[k])}%` }} title={`${r.name}: ${fmtLeague(k, r.value[k])}`} />
          ))}
        <span className="ec-dot is-you" style={{ left: `${pos(you.value[k])}%` }} title={`You: ${fmtLeague(k, you.value[k])}`} />
      </div>
      <div className="spread faint num" style={{ fontSize: 11 }}>
        <span>{fmtLeague(k, lo)}</span>
        <span>{rule.note}</span>
        <span>{fmtLeague(k, hi)}</span>
      </div>
    </div>
  );
}

function League({ g, rows, set }: { g: GameState; rows: LeagueRow[]; set: LeagueSet }) {
  const [metric, setMetric] = useState<LeagueKey | 'overall'>('overall');
  const sorted = metric === 'overall' ? null : sortedFor(rows, metric);
  const ov = overall(rows);
  return (
    <Panel eyebrow={set === 'then' ? 'Historical starts' : 'Real countries'} title="League table">
      <div style={{ overflowX: 'auto', marginBottom: 12 }}>
        <Tabs
          size="sm"
          tabs={[{ id: 'overall' as const, label: 'Overall' }, ...LEAGUE_KEYS.map((k) => ({ id: k, label: LEAGUE_RULES[k].label }))]}
          value={metric}
          onChange={setMetric}
        />
      </div>
      <table className="ec-league">
        <thead>
          <tr>
            <th className="ec-rank" scope="col">#</th>
            <th scope="col">Country</th>
            <th scope="col" className="num">{metric === 'overall' ? 'Average rank' : `${LEAGUE_RULES[metric].label}, ${LEAGUE_RULES[metric].unit}`}</th>
            <th scope="col" className="num ec-hide-sm">Data</th>
          </tr>
        </thead>
        <tbody>
          {(sorted ?? ov.map((o) => rows.find((r) => r.id === o.id)!)).map((r, i) => (
            <tr key={r.id} className={r.you ? 'is-you' : ''}>
              <td className="num">{i + 1}</td>
              <th scope="row">
                {r.you ? `${r.name} (you)` : r.name}
              </th>
              <td className="num">{metric === 'overall' ? ov.find((o) => o.id === r.id)!.avg.toFixed(1) : fmtLeague(metric, r.value[metric])}</td>
              <td className="num faint ec-hide-sm">{r.you ? g.year : r.year}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="faint ec-note" style={{ marginTop: 10 }}>
        {metric === 'overall' ? 'Average of the rank on all six measures. ' : `${LEAGUE_RULES[metric].note[0].toUpperCase()}${LEAGUE_RULES[metric].note.slice(1)}. `}
        {dataNote(g, set)}
      </p>
    </Panel>
  );
}

function HistoricalCompare({ g }: { g: GameState }) {
  const h = g.country.historical!;
  const pairs = realPath(g);
  const have = REAL_KEYS.filter((k) => h.series[k]?.length);
  const [k, setK] = useState<IndicatorKey>(have[0]);
  const both = pairs.filter((p) => p.you);
  const meta = INDICATOR_META[k];
  const f = (v?: number) => (v === undefined ? '\u2013' : v.toFixed(meta.decimals));
  return (
    <Panel eyebrow={`${g.country.name}, ${g.country.startYear} onwards`} title="Your version against what actually happened">
      <p className="muted" style={{ marginTop: 0, marginBottom: 14 }}>
        <strong>{h.realLeader}</strong> was in charge. {h.summary}
      </p>
      <div style={{ overflowX: 'auto', marginBottom: 10 }}>
        <Tabs size="sm" tabs={have.map((x) => ({ id: x, label: INDICATOR_META[x].label }))} value={k} onChange={setK} />
      </div>
      {both.length >= 1 ? (
        <div role="img" aria-label={`${meta.label}, real against yours: ${pairs.filter((p) => p.real[k] !== undefined).map((p) => `${p.year} real ${f(p.real[k])}${p.you ? `, yours ${f(p.you[k])}` : ''}`).join('; ')}`}>
          <LineChart
            height={200}
            xFormat={(v) => String(v)}
            yFormat={(v) => v.toFixed(meta.decimals)}
            series={[
              { id: 'real', label: 'Real', color: 'var(--text-2)', dashed: true, points: pairs.filter((p) => p.real[k] !== undefined).map((p) => ({ x: p.year, y: p.real[k]! })) },
              { id: 'you', label: 'Yours', color: 'var(--accent)', points: both.filter((p) => p.you?.[k] !== undefined).map((p) => ({ x: p.year, y: p.you![k]! })) },
            ]}
          />
        </div>
      ) : (
        <p className="faint">Play a year and your line appears next to the real one.</p>
      )}
      <div className="ec-legend" aria-hidden>
        <span>
          <i className="dashed" /> Real
        </span>
        <span>
          <i style={{ borderTopColor: 'var(--accent)' }} /> Yours
        </span>
      </div>
      <div style={{ overflowX: 'auto', marginTop: 12 }}>
        <table className="ec-cmp">
          <thead>
            <tr>
              <th scope="col">{meta.label}</th>
              {pairs.map((p) => (
                <th key={p.year} scope="col" className="num">{p.year}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="is-real">
              <th scope="row">Real</th>
              {pairs.map((p) => (
                <td key={p.year} className="num">{f(p.real[k])}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">Yours</th>
              {pairs.map((p) => (
                <td key={p.year} className="num">{f(p.you?.[k])}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="divider" />
      <div className="eyebrow">What the real government did</div>
      <ul className="ec-changes">
        {h.timeline.map((t) => (
          <li key={t.year + t.text}>
            <span className="num faint" style={{ width: 40 }}>{t.year}</span>
            <span className="grow">{t.text}</span>
          </li>
        ))}
      </ul>
      <p className="faint ec-note" style={{ marginTop: 10 }}>
        <strong>How it ended:</strong> {h.fate} Real figures: {g.country.source}
      </p>
    </Panel>
  );
}

function RealVersion({ g }: { g: GameState }) {
  const real = g.country.baseline;
  const rows = REAL_KEYS.concat(['gini', 'emigration'] as IndicatorKey[]);
  const yours = g.indicators;
  return (
    <Panel eyebrow={`The real ${g.country.name}`} title="Your version against the real one">
      <p className="muted" style={{ marginTop: 0, marginBottom: 14 }}>
        The real column is the country&apos;s actual figures at the start of the game ({g.country.startYear}). The other column is where your decisions have taken it by {g.year}.
      </p>
      <table className="ec-cmp">
        <thead>
          <tr>
            <th scope="col">Indicator</th>
            <th scope="col" className="num">Real ({g.country.startYear})</th>
            <th scope="col" className="num">Yours ({g.year})</th>
            <th scope="col" className="num">Change</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((k) => {
            const m = INDICATOR_META[k];
            const d = yours[k] - real[k];
            return (
              <tr key={k}>
                <th scope="row">{m.label}</th>
                <td className="num is-real">{real[k].toFixed(m.decimals)}</td>
                <td className="num">{yours[k].toFixed(m.decimals)}</td>
                <td className={`num ${Math.abs(d) < 0.05 ? 'faint' : (d > 0 ? 1 : -1) === m.good ? 'ec-pos' : 'ec-neg'}`}>
                  {d > 0 ? '+' : d < 0 ? '\u2212' : ''}
                  {Math.abs(d).toFixed(m.decimals)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className="divider" />
      <div className="eyebrow">Budget</div>
      <table className="ec-cmp">
        <thead>
          <tr>
            <th scope="col">Setting</th>
            <th scope="col" className="num">Real</th>
            <th scope="col" className="num">Yours</th>
            <th scope="col" className="num">Change</th>
          </tr>
        </thead>
        <tbody>
          {[
            ...TAX_KEYS.map((k) => ({ id: k, label: `${TAX_LABELS[k]} rate`, a: g.country.budget.taxes[k], b: g.budget.taxes[k], unit: '%' })),
            ...SPEND_KEYS.map((k) => ({ id: k, label: `${SPEND_LABELS[k]} spending`, a: g.country.budget.spending[k], b: g.budget.spending[k], unit: '% of GDP' })),
          ].map((r) => (
            <tr key={r.id}>
              <th scope="row">{r.label}</th>
              <td className="num is-real">{r.a.toFixed(1)}</td>
              <td className="num">{r.b.toFixed(1)}</td>
              <td className={`num ${Math.abs(r.b - r.a) < 0.05 ? 'faint' : ''}`}>
                {r.b > r.a ? '+' : r.b < r.a ? '\u2212' : ''}
                {Math.abs(r.b - r.a).toFixed(1)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

export function WorldScreen() {
  const g = useGame();
  const hist = isHistorical(g.country);
  const [set, setSet] = useState<LeagueSet>(hist ? 'then' : 'now');
  const rows = useMemo(() => leagueRows(g, set), [g.indicators, g.country, g.year, set]);
  const ov = overall(rows);
  const place = ov.findIndex((o) => o.you) + 1;
  return (
    <div className="page ec-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">The world</div>
          <h1>How you compare</h1>
          <p className="sub">
            Ranked on average position across growth, unemployment, inflation, debt, deficit and inequality: <strong>{ordinal(place)} of {rows.length}</strong>.
          </p>
        </div>
        {hist && (
          <Tabs
            size="sm"
            tabs={[
              { id: 'then' as const, label: 'Other historical starts' },
              { id: 'now' as const, label: "Today's countries" },
            ]}
            value={set}
            onChange={setSet}
          />
        )}
      </div>
      <Panel eyebrow="Where you stand" title="Six measures">
        <div className="grid g-3 ec-strips">
          {LEAGUE_KEYS.map((k) => (
            <Strip key={k} rows={rows} k={k} />
          ))}
        </div>
        <p className="faint ec-note" style={{ marginTop: 12 }}>
          The amber dot is you. Grey dots are real countries.
        </p>
      </Panel>
      <div className="grid g-2 ec-grid" style={{ alignItems: 'start' }}>
        <League g={g} rows={rows} set={set} />
        {hist ? <HistoricalCompare g={g} /> : g.country.custom ? <Panel title="Custom country"><p className="muted">Your country is invented, so there is no real version to compare with. The league table still shows how it would rank.</p><Tag>Custom</Tag></Panel> : <RealVersion g={g} />}
      </div>
    </div>
  );
}

/** Compact summary for the popularity page. */
export function LeaguePanel() {
  const g = useGame();
  const set: LeagueSet = isHistorical(g.country) ? 'then' : 'now';
  const rows = useMemo(() => leagueRows(g, set), [g.indicators, g.country, g.year, set]);
  const ov = overall(rows);
  const place = ov.findIndex((o) => o.you) + 1;
  const ranks = LEAGUE_KEYS.map((k) => ({ k, r: rankOf(rows, k) })).sort((a, b) => a.r - b.r);
  const best = ranks[0];
  const worst = ranks[ranks.length - 1];
  return (
    <Panel eyebrow="Against the world" title="League table">
      <div className="spread">
        <div>
          <div className="ec-big num">{ordinal(place)}</div>
          <div className="faint">of {rows.length} on average position</div>
        </div>
        <div className="col" style={{ gap: 4, textAlign: 'right', fontSize: 13 }}>
          <span>
            Best: {LEAGUE_RULES[best.k].label} <span className="num faint">{ordinal(best.r)}</span>
          </span>
          <span>
            Weakest: {LEAGUE_RULES[worst.k].label} <span className="num faint">{ordinal(worst.r)}</span>
          </span>
        </div>
      </div>
    </Panel>
  );
}

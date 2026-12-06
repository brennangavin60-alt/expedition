import { useEffect, useMemo, useState } from 'react';
import { api, withFallback } from '../../game/api';
import { go, useGame } from '../../game/store';
import type { GameState } from '../../game/state';
import { LineChart, type Band, type Series } from '../../ui/charts';
import { Button, Panel, Tabs, Tag } from '../../ui/kit';
import { draftDiffers } from './budget';
import { longOutlook, type Flag, type Outlook, type Pt } from './outlook';
import './economy.css';

type Horizon = 10 | 20;

const fmtHomes = (k: number) => (Math.abs(k) >= 1000 ? `${(k / 1000).toFixed(1)}m` : `${Math.round(k)}k`);

function describe(name: string, now: number | undefined, pts: Pt[], horizon: number, f: (v: number) => string) {
  const at = (n: number) => pts[Math.min(n, pts.length) - 1];
  const a = at(Math.min(10, horizon));
  const b = at(horizon);
  return `${name}. ${now !== undefined ? `Today ${f(now)}. ` : ''}${a.year}: ${f(a.mid)}, range ${f(a.lo)} to ${f(a.hi)}. ${b.year}: ${f(b.mid)}, range ${f(b.lo)} to ${f(b.hi)}.`;
}

interface CardProps {
  title: string;
  sub?: string;
  history?: { x: number; y: number }[];
  band: Pt[];
  horizon: number;
  target?: { year: number; value: number }[];
  targetLabel?: string;
  yFormat: (v: number) => string;
  now?: number;
  refLine?: { y: number; label: string };
  name: string;
  extraLegend?: string;
}

function ChartCard({ title, sub, history = [], band, horizon, target, targetLabel, yFormat, now, refLine, name, extraLegend }: CardProps) {
  const pts = band.slice(0, horizon);
  const bands: Band[] = [{ points: pts.map((p) => ({ x: p.year, lo: p.lo, mid: p.mid, hi: p.hi })) }];
  const series: Series[] = [];
  if (history.length) series.push({ id: 'history', label: 'History', color: 'var(--text)', points: history });
  if (target) series.push({ id: 'target', label: targetLabel ?? 'Target', color: 'var(--accent)', dashed: true, width: 1.5, points: target.slice(0, horizon).map((t) => ({ x: t.year, y: t.value })) });
  if (!history.length && !target) series.push({ id: 'mid', label: 'Central estimate', color: 'var(--text)', points: pts.map((p) => ({ x: p.year, y: p.mid })) });
  return (
    <Panel>
      <div className="ec-chart-head">
        <h4>{title}</h4>
        {sub && <span className="faint num" style={{ fontSize: 12 }}>{sub}</span>}
      </div>
      <div role="img" aria-label={describe(name, now, pts, horizon, yFormat)}>
        <LineChart series={series} bands={bands} height={190} yFormat={yFormat} refLine={refLine} />
      </div>
      <div className="ec-legend" aria-hidden>
        {history.length > 0 && (
          <span>
            <i /> History
          </span>
        )}
        <span>
          <i className="dashed" /> Central estimate
        </span>
        <span>
          <i className="band" /> 10th to 90th percentile
        </span>
        {target && (
          <span>
            <i className="dashed" style={{ borderTopColor: 'var(--accent)' }} /> {targetLabel ?? 'Target'}
          </span>
        )}
        {extraLegend && <span>{extraLegend}</span>}
      </div>
    </Panel>
  );
}

function FlagItem({ f }: { f: Flag }) {
  return (
    <li className={`ec-flag tone-${f.tone}`}>
      <div className="ec-flag-head">
        <Tag tone={f.tone === 'bad' ? 'neg' : f.tone === 'good' ? 'pos' : 'accent'}>{f.tone === 'bad' ? 'Problem' : f.tone === 'warn' ? 'Watch' : 'Holding'}</Tag>
      </div>
      <h4>{f.title}</h4>
      <p>{f.detail}</p>
      {f.drivers.length > 0 && (
        <ul>
          {f.drivers.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </li>
  );
}

const notes = new Map<string, string>();

function fallbackNote(o: Outlook, horizon: number): string {
  const bad = o.flags.filter((f) => f.tone !== 'good');
  const i = horizon - 1;
  const lead = `At current settings debt is ${o.debt[i].mid.toFixed(0)}% of GDP by ${o.debt[i].year}, within a range of ${o.debt[i].lo.toFixed(0)}% to ${o.debt[i].hi.toFixed(0)}%.`;
  if (!bad.length) return `${lead} Nothing in the long-run projections is flagged. That holds only while these settings do.`;
  const first = bad[0];
  const second = bad[1];
  return `${lead} ${first.title}. ${first.drivers[0] ? `${first.drivers[0]}. ` : ''}${second ? `${second.title}. ` : ''}These are central estimates from many simulated futures, and the ranges are wide.`;
}

function CivilServiceNote({ g, o, horizon }: { g: GameState; o: Outlook; horizon: Horizon }) {
  const key = `${g.id}|${g.year}|${horizon}|${o.debt[horizon - 1].mid}|${o.flags.map((f) => f.id + f.tone).join()}`;
  const [text, setText] = useState<string | null>(notes.get(key) ?? null);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const hit = notes.get(key);
    if (hit) {
      setText(hit);
      return;
    }
    setText(null);
    let live = true;
    const i = horizon - 1;
    withFallback(
      () =>
        api<{ note: string }>('/ext/economy/outlook-note', {
          country: g.country.name,
          horizon,
          flags: o.flags.map((f) => ({ tone: f.tone, title: f.title, detail: f.detail, drivers: f.drivers })),
          numbers: { debt_now: g.indicators.debt_to_gdp, debt_mid: o.debt[i].mid, deficit_mid: o.deficit[i].mid, ageing_cost_gdp: o.ageing[i].mid, housing_shortfall_pct: o.housing[i].mid },
        }).then((r) => r.note),
      () => fallbackNote(o, horizon),
    ).then(({ data, offline: off }) => {
      if (!live) return;
      notes.set(key, data);
      setOffline(off);
      setText(data);
    });
    return () => {
      live = false;
    };
  }, [key]);
  return (
    <Panel eyebrow="Treasury note" title="The civil service view" actions={offline ? <Tag>Written offline</Tag> : undefined}>
      {text === null ? (
        <div aria-busy="true" aria-label="Treasury is drafting the note">
          <div className="ec-skel" style={{ width: '92%' }} />
          <div className="ec-skel" style={{ width: '84%' }} />
          <div className="ec-skel" style={{ width: '60%' }} />
        </div>
      ) : (
        <p className="ec-ai">{text}</p>
      )}
    </Panel>
  );
}

export function OutlookScreen() {
  const g = useGame();
  const canDraft = draftDiffers(g);
  const [horizon, setHorizon] = useState<Horizon>(10);
  const [useDraft, setUseDraft] = useState(false);
  const budget = useDraft && canDraft ? g.draft.budget : g.budget;
  const o = useMemo(() => longOutlook(g, horizon, budget), [g.indicators, g.budget, g.draft?.budget, useDraft, g.pipeline, g.gov.recurring, g.country, g.seed, g.history.length, horizon]);
  const hist = (k: 'debt_to_gdp' | 'deficit') => g.history.slice(-8).map((h) => ({ x: h.year, y: h.indicators[k] }));
  const fromYear = o.debt[0].year - 1;
  const euRules = g.markets.fiscalRules;
  const pct = (v: number) => `${v.toFixed(0)}%`;
  const pct1 = (v: number) => `${v.toFixed(1)}%`;
  const rows: { label: string; today?: string; at: (i: number) => string }[] = [
    { label: 'Debt, % of GDP', today: pct(g.indicators.debt_to_gdp), at: (i) => `${o.debt[i].mid.toFixed(0)} (${o.debt[i].lo.toFixed(0)} to ${o.debt[i].hi.toFixed(0)})` },
    { label: 'Deficit, % of GDP', today: pct1(g.indicators.deficit), at: (i) => `${o.deficit[i].mid.toFixed(1)} (${o.deficit[i].lo.toFixed(1)} to ${o.deficit[i].hi.toFixed(1)})` },
    { label: 'Extra pension and health cost, % of GDP', today: '0.0%', at: (i) => `+${o.ageing[i].mid.toFixed(1)} (${o.ageing[i].lo.toFixed(1)} to ${o.ageing[i].hi.toFixed(1)})` },
    { label: 'Housing shortfall, % of stock', at: (i) => `${o.housing[i].mid.toFixed(1)} (${fmtHomes(o.homesShort[i].mid)} homes)` },
    ...(o.climateApplies ? [{ label: 'Emissions index (start = 100) against target', at: (i: number) => `${o.emissions[i].mid.toFixed(0)} v ${o.emissionsTarget[i].value.toFixed(0)}` }] : []),
  ];
  const cols = [3, 10, ...(horizon === 20 ? [20] : [])];
  return (
    <div className="page ec-page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Treasury</div>
          <h1>Long-term outlook</h1>
          <p className="sub">What today&apos;s policies do to debt, pensions, housing and emissions over the next {horizon} years. Nothing new is decided in this projection. Shaded areas show where 8 in 10 simulated futures land.</p>
        </div>
        <div className="row" style={{ flexWrap: 'wrap' }}>
          <Tabs
            size="sm"
            tabs={[
              { id: '10' as const, label: '10 years' },
              { id: '20' as const, label: '20 years' },
            ]}
            value={String(horizon) as '10' | '20'}
            onChange={(v) => setHorizon(Number(v) as Horizon)}
          />
          {canDraft && (
            <Tabs
              size="sm"
              tabs={[
                { id: 'in' as const, label: 'In force' },
                { id: 'draft' as const, label: 'Your draft' },
              ]}
              value={useDraft ? 'draft' : 'in'}
              onChange={(v) => setUseDraft(v === 'draft')}
            />
          )}
          <Button onClick={() => go('budget')}>Budget breakdown</Button>
        </div>
      </div>

      <Panel eyebrow={useDraft && canDraft ? 'Your draft budget, held for the whole period' : 'Current budget, held for the whole period'} title="What looks fine now and fails later">
        <ul className="ec-flags">
          {o.flags.filter((f) => f.id !== 'deficit' || f.tone !== 'good').map((f) => (
            <FlagItem key={f.id} f={f} />
          ))}
        </ul>
        <p className="faint ec-note" style={{ marginTop: 12 }}>
          Surpluses are assumed to be saved, not spent. Ageing, housing and emissions figures use rough country parameters and are illustrative, not forecasts.
        </p>
      </Panel>

      <CivilServiceNote g={g} o={o} horizon={horizon} />

      <Panel eyebrow="Summary" title="Where each measure stands">
        <div style={{ overflowX: 'auto' }}>
          <table className="ec-table ec-summary">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                <th scope="col" className="num">Today</th>
                {cols.map((n) => (
                  <th key={n} scope="col" className="num">
                    {o.debt[n - 1].year}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row">{r.label}</th>
                  <td className="num">{r.today ?? '\u2013'}</td>
                  {cols.map((n) => (
                    <td key={n} className="num">
                      {r.at(n - 1)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="ec-charts">
        <ChartCard title="Public debt" sub="% of GDP" name="Public debt as % of GDP" history={hist('debt_to_gdp')} band={o.debt} horizon={horizon} yFormat={pct} now={g.indicators.debt_to_gdp} refLine={euRules ? { y: 60, label: 'EU reference value' } : undefined} />
        <ChartCard title="Deficit" sub="% of GDP" name="Budget deficit as % of GDP" history={hist('deficit')} band={o.deficit} horizon={horizon} yFormat={pct1} now={g.indicators.deficit} refLine={euRules ? { y: 3, label: 'EU limit' } : undefined} />
        <ChartCard title="Ageing: extra pension and health cost" sub="% of GDP against the start" name="Extra pension and health spending from an older population, as % of GDP" band={o.ageing} horizon={horizon} yFormat={pct1} extraLegend={`Over-65s per 100 of working age: ${o.dependency[0].value.toFixed(0)} now, ${o.dependency[horizon - 1].value.toFixed(0)} by ${o.dependency[horizon - 1].year}`} />
        <ChartCard title="Housing shortfall" sub={`% of stock, ${fmtHomes(o.homesShort[horizon - 1].mid)} homes by ${o.housing[horizon - 1].year}`} name="Housing shortfall as % of the housing stock" band={o.housing} horizon={horizon} yFormat={pct1} />
        {o.climateApplies ? (
          <ChartCard title="Emissions against target" sub="start year = 100" name="Emissions index against the climate target" band={o.emissions} horizon={horizon} target={o.emissionsTarget} targetLabel="Target pathway" yFormat={pct} />
        ) : (
          <Panel eyebrow="Climate" title="No national target in this period">
            <p className="muted">{o.climateNote}</p>
          </Panel>
        )}
        <ChartCard title="Growth" sub="% a year" name="Real GDP growth, % a year" history={g.history.slice(-8).map((h) => ({ x: h.year, y: h.indicators.gdp_growth }))} band={o.growth} horizon={horizon} yFormat={pct1} now={g.indicators.gdp_growth} />
      </div>
      {o.climateApplies && <p className="faint ec-note">{o.climateNote} Projection starts after {fromYear}.</p>}
    </div>
  );
}

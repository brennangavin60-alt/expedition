import { useMemo, useState } from 'react';
import type { IndicatorKey } from '../../../shared/types';
import { GROUP_KEYS, GROUP_LABELS, INDICATOR_KEYS, INDICATOR_META } from '../../../shared/types';
import { project } from '../../engine/economy';
import type { GameState } from '../../game/state';
import { Bar, LineChart, Sparkline, type Series } from '../../ui/charts';
import { Delta, Tabs, Ticker } from '../../ui/kit';
import { WhyButton, WhyProvider } from '../../ui/why';
import './gov.css';

export function fmtInd(k: IndicatorKey, v: number) {
  const m = INDICATOR_META[k];
  return `${v.toFixed(m.decimals)}${m.unit === '%' ? '%' : ''}`;
}

export const unitLabel = (k: IndicatorKey) => {
  const u = INDICATOR_META[k].unit;
  return u === '%' ? '' : u;
};

export function recurringPct(g: GameState) {
  return g.gov.recurring.reduce((t, r) => t + r.pct, 0);
}

export function useProjection(g: GameState, years = 3) {
  return useMemo(
    () => project(g.country, g.indicators, g.budget, recurringPct(g), g.pipeline, g.history.length ? g.history[g.history.length - 1].year : g.year - 1, years, g.seed),
    [g.indicators, g.budget, g.pipeline, g.history.length, g.country, g.seed],
  );
}

/** Indicator card: value, change on last year, sparkline with projection band. */
export function IndicatorCard({ g, k, from, onClick, active }: { g: GameState; k: IndicatorKey; from?: number; onClick?: () => void; active?: boolean }) {
  const m = INDICATOR_META[k];
  const hist = g.history.map((h) => h.indicators[k]);
  const prev = hist.length >= 2 ? hist[hist.length - 2] : hist[0] ?? g.indicators[k];
  const now = g.indicators[k];
  const proj = useProjection(g, 3);
  const last = g.history[g.history.length - 1];
  const body = (
    <>
      <div className="spread">
        <span className="eyebrow">{m.label}</span>
        <span className="faint gv-unit">{unitLabel(k)}</span>
      </div>
      <div className="spread gv-ind-row">
        <span className="gv-ind-val">
          <Ticker value={now} from={from} decimals={m.decimals} suffix={m.unit === '%' ? '%' : ''} />
        </span>
        <Sparkline data={hist.slice(-8)} width={92} height={30} color={active ? 'var(--accent)' : 'var(--text-2)'} projection={proj.map((p) => ({ lo: p.lo[k], hi: p.hi[k], mid: p.mid[k] }))} />
      </div>
      <Delta value={now - prev} good={m.good} decimals={m.decimals} suffix={m.unit === '%' ? ' pts' : ''} />
    </>
  );
  // a plain card with a "Why?" breakdown of last year's change, unless the card is a selector
  if (!onClick && last?.causes?.[k]?.length) {
    return (
      <WhyButton k={k} year={last.year} causes={last.causes} from={prev} to={now} className="gv-ind">
        {body}
      </WhyButton>
    );
  }
  return (
    <button className={`gv-ind ${active ? 'is-active' : ''}`} onClick={onClick} type="button">
      {body}
    </button>
  );
}

export function IndicatorGrid({ g, fromMap, selected, onSelect }: { g: GameState; fromMap?: Partial<Record<IndicatorKey, number>>; selected?: IndicatorKey; onSelect?: (k: IndicatorKey) => void }) {
  return (
    <WhyProvider>
      <div className="grid g-4 gv-ind-grid">
        {INDICATOR_KEYS.map((k) => (
          <IndicatorCard key={k} g={g} k={k} from={fromMap?.[k]} active={selected === k} onClick={onSelect ? () => onSelect(k) : undefined} />
        ))}
      </div>
    </WhyProvider>
  );
}

/** History plus a shaded projection band of the next three years. */
export function MainChart({ g, k }: { g: GameState; k: IndicatorKey }) {
  const proj = useProjection(g, 3);
  const m = INDICATOR_META[k];
  const hist = g.history.map((h) => ({ x: h.year, y: h.indicators[k] }));
  const last = hist[hist.length - 1];
  const hc = g.country.historical;
  const real = hc?.series[k];
  const series: Series[] = [{ id: 'hist', label: 'Outturn', color: 'var(--accent)', points: hist, width: 2 }];
  if (real && g.mode === 'historical') {
    // the real path is only revealed for years already played
    const played = hist.length ? last.x : g.country.startYear;
    const pts = real.map((y, i) => ({ x: g.country.startYear + i, y })).filter((p) => p.x <= played);
    if (pts.length > 1) series.push({ id: 'real', label: 'Real world', color: 'var(--text-3)', points: pts, width: 1.25, dashed: true });
  }
  return (
    <LineChart
      height={240}
      series={series}
      bands={last ? [{ points: [{ x: last.x, lo: last.y, mid: last.y, hi: last.y }, ...proj.map((p) => ({ x: p.year, lo: p.lo[k], mid: p.mid[k], hi: p.hi[k] }))] }] : []}
      yFormat={(v) => v.toFixed(m.decimals)}
      refLine={k === 'inflation' ? { y: 2, label: 'Target 2%' } : k === 'deficit' ? { y: 3, label: '3% rule' } : undefined}
    />
  );
}

export function ChartPanel({ g }: { g: GameState }) {
  const [k, setK] = useState<IndicatorKey>('gdp_growth');
  const m = INDICATOR_META[k];
  return (
    <section className="panel">
      <header className="panel-head">
        <div className="col" style={{ gap: 2 }}>
          <div className="eyebrow">History and projection</div>
          <h3>
            {m.label} <span className="faint gv-unit">{m.unit}</span>
          </h3>
        </div>
      </header>
      <div className="panel-body col" style={{ gap: 12 }}>
        <div className="gv-tabs-scroll">
          <Tabs size="sm" value={k} onChange={setK} tabs={INDICATOR_KEYS.map((x) => ({ id: x, label: INDICATOR_META[x].short }))} />
        </div>
        <MainChart g={g} k={k} />
        <p className="faint gv-note">
          Solid line: outturn. Shaded band: likely range if nothing else changes, including effects still in the policy pipeline. {m.description}.
        </p>
      </div>
    </section>
  );
}

export function GroupApproval({ g, before }: { g: GameState; before?: Record<string, number> }) {
  const prev = before ?? (g.history.length >= 2 ? g.history[g.history.length - 2].groups : undefined);
  return (
    <div className="col gv-groups">
      {GROUP_KEYS.map((k) => {
        const v = g.groups[k];
        return (
          <div key={k} className="gv-group">
            <span className="gv-group-label">{GROUP_LABELS[k]}</span>
            <Bar value={v} max={100} color={v >= 50 ? 'var(--pos)' : v < 30 ? 'var(--neg)' : 'var(--text-2)'} marker={50} />
            <span className="num gv-group-val">{v.toFixed(0)}%</span>
            <span className="gv-group-delta">{prev ? <Delta value={v - (prev[k] ?? v)} hideZero decimals={0} /> : null}</span>
          </div>
        );
      })}
    </div>
  );
}

export function StepTrail({ step }: { step: GameState['gov']['step'] }) {
  const steps: [GameState['gov']['step'], string][] = [
    ['briefing', 'Briefing'],
    ['decide', 'Decide'],
    ['review', 'Before signing'],
    ['results', 'Results'],
  ];
  const idx = steps.findIndex((s) => s[0] === step);
  return (
    <ol className="gv-trail" aria-label="Year progress">
      {steps.map(([id, label], i) => (
        <li key={id} className={i < idx ? 'is-done' : i === idx ? 'is-active' : ''}>
          <span className="num">{i + 1}</span>
          {label}
        </li>
      ))}
    </ol>
  );
}

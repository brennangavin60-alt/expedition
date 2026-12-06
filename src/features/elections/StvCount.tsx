import { useEffect, useMemo, useRef, useState } from 'react';
import type { Party } from '../../../shared/types';
import type { StvCount as Count, StvStage } from '../../engine/stv';
import { Icon } from '../../ui/Icon';
import { Button } from '../../ui/kit';
import { PartyChip } from '../../ui/emblems';
import './stv.css';

const fmt = (n: number) => Math.round(n).toLocaleString('en-IE');
const ROW = 38;

export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const m = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!m) return;
    const on = () => setReduced(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return reduced;
}

const KIND_LABEL: Record<StvStage['kind'], string> = {
  first: 'First preferences',
  surplus: 'Surplus distributed',
  elimination: 'Elimination',
  final: 'Last seat filled',
};

/** One constituency's PR-STV count, stepped count by count with the votes moving between candidates. */
export function StvCountView({ count, parties, autoPlay = true, label }: { count: Count; parties: Party[]; autoPlay?: boolean; label?: string }) {
  const reduced = usePrefersReducedMotion();
  const last = count.stages.length - 1;
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(autoPlay && !reduced);
  const [fast, setFast] = useState(false);
  const live = useRef<HTMLParagraphElement>(null);

  // a new constituency starts again from the first count
  useEffect(() => {
    setI(0);
    setPlaying(autoPlay && !reduced);
  }, [count, autoPlay, reduced]);

  useEffect(() => {
    if (!playing || reduced) return;
    if (i >= last) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => setI((x) => Math.min(last, x + 1)), (i === 0 ? 2200 : 3000) / (fast ? 2 : 1));
    return () => clearTimeout(id);
  }, [playing, i, last, fast, reduced]);

  const byParty = useMemo(() => Object.fromEntries(parties.map((p) => [p.id, p])), [parties]);
  const stage = count.stages[i];
  const first = count.stages[0].votes;
  const order = useMemo(() => [...count.candidates].sort((a, b) => (first[b.id] ?? 0) - (first[a.id] ?? 0)), [count, first]);
  const idx = Object.fromEntries(order.map((c, k) => [c.id, k]));
  const scale = Math.max(count.quota * 1.12, ...Object.values(first)) * 1.04;
  const electedAt: Record<string, number> = {};
  const outAt: Record<string, number> = {};
  count.stages.forEach((st, k) => {
    for (const e of st.elected) electedAt[e] ??= k;
    for (const e of st.eliminated) outAt[e] ??= k;
  });
  const gain: Record<string, number> = {};
  const loss: Record<string, number> = {};
  for (const f of stage.flows) {
    gain[f.to] = (gain[f.to] ?? 0) + f.votes;
    loss[f.from] = (loss[f.from] ?? 0) + f.votes;
  }
  const maxFlow = Math.max(1, ...stage.flows.map((f) => f.votes));
  const lane = 60;
  const height = order.length * ROW;
  const ys = (id: string) => (idx[id] ?? 0) * ROW + ROW / 2;

  useEffect(() => {
    if (live.current) live.current.textContent = `Count ${i + 1} of ${count.stages.length}. ${stage.note}`;
  }, [i, stage, count.stages.length]);

  const done = i >= last;
  const electedNow = count.stages.slice(0, i + 1).flatMap((st) => st.elected);

  return (
    <div className="stv" data-testid="stv-count">
      <div className="stv-head">
        <div className="col" style={{ gap: 2 }}>
          <span className="eyebrow">{label ?? 'The count'}</span>
          <span className="stv-meta num">
            {count.seats} seats · quota {fmt(count.quota)} · {fmt(count.valid)} valid votes
          </span>
        </div>
        <div className="stv-controls" role="group" aria-label="Count controls">
          <span className="stv-counter num" aria-hidden>
            Count {i + 1} of {count.stages.length}
          </span>
          <Button size="sm" variant="secondary" aria-label="Previous count" onClick={() => (setPlaying(false), setI((x) => Math.max(0, x - 1)))} disabled={i === 0}>
            <Icon name="back" size={14} />
          </Button>
          <Button size="sm" variant={playing ? 'secondary' : 'primary'} onClick={() => (i >= last ? (setI(0), setPlaying(!reduced)) : setPlaying((p) => !p))}>
            {playing ? 'Pause' : i >= last ? 'Replay' : 'Play'}
          </Button>
          <Button size="sm" variant="secondary" aria-label="Next count" onClick={() => (setPlaying(false), setI((x) => Math.min(last, x + 1)))} disabled={done}>
            <Icon name="chevron" size={14} />
          </Button>
          <Button size="sm" variant="ghost" onClick={() => (setPlaying(false), setI(last))} disabled={done}>
            Skip to end
          </Button>
          <button className={`stv-speed ${fast ? 'is-on' : ''}`} onClick={() => setFast((f) => !f)} aria-pressed={fast}>
            2x
          </button>
        </div>
      </div>

      <div className="stv-steps" role="tablist" aria-label="Counts">
        {count.stages.map((st, k) => (
          <button key={k} role="tab" aria-selected={k === i} aria-label={`Count ${k + 1}: ${KIND_LABEL[st.kind]}`} className={`stv-step ${k === i ? 'is-on' : k < i ? 'is-past' : ''}`} onClick={() => (setPlaying(false), setI(k))}>
            <span className="num">{k + 1}</span>
          </button>
        ))}
      </div>

      <div className="stv-board">
        <div className="stv-quota-label faint" style={{ left: `calc(var(--stv-name) + (100% - var(--stv-name) - var(--stv-lane) - var(--stv-num)) * ${count.quota / scale})` }}>
          <span>Quota</span> <span className="num">{fmt(count.quota)}</span>
        </div>
        <ol className="stv-rows" style={{ height }}>
          {order.map((c) => {
            const p = byParty[c.partyId];
            const v = stage.votes[c.id] ?? 0;
            const out = outAt[c.id] !== undefined && outAt[c.id] <= i;
            const el = electedAt[c.id] !== undefined && electedAt[c.id] <= i;
            const solid = Math.min(v, count.quota);
            const extra = Math.max(0, v - count.quota);
            const color = p?.color ?? 'var(--text-3)';
            const g = gain[c.id];
            const l = loss[c.id];
            return (
              <li key={c.id} className={`stv-row ${el ? 'is-elected' : ''} ${out ? 'is-out' : ''} ${c.ownParty ? 'is-own' : ''}`} style={{ height: ROW }}>
                <div className="stv-name">
                  <PartyChip color={color} short={p?.short ?? c.partyId} size="sm" />
                  <span className="stv-cand" title={c.name}>
                    {c.name}
                    {c.isPlayer ? ' (you)' : ''}
                  </span>
                </div>
                <div className="stv-track">
                  <div className="stv-fill" style={{ width: `${(solid / scale) * 100}%`, background: color }} />
                  <div className="stv-fill stv-fill-extra" style={{ left: `${(solid / scale) * 100}%`, width: `${(extra / scale) * 100}%`, background: color }} />
                  <span className="stv-state">{el ? 'Elected' : out ? 'Out' : ''}</span>
                </div>
                <div className="stv-lanecell" />
                <div className="stv-num num">
                  {fmt(v)}
                  {g ? <span className="stv-gain pos">+{fmt(g)}</span> : l ? <span className="stv-gain neg">-{fmt(l)}</span> : null}
                </div>
              </li>
            );
          })}
        </ol>
        <div className="stv-quota-line" style={{ left: `calc(var(--stv-name) + (100% - var(--stv-name) - var(--stv-lane) - var(--stv-num)) * ${count.quota / scale})`, height }} aria-hidden />
        <svg className="stv-flows" width={lane} height={height} viewBox={`0 0 ${lane} ${height}`} preserveAspectRatio="none" aria-hidden key={`${i}-${reduced}`}>
          {stage.flows
            .filter((f) => f.votes > maxFlow * 0.02)
            .map((f, k) => {
              const y1 = ys(f.from);
              const y2 = ys(f.to);
              const color = byParty[count.candidates.find((c) => c.id === f.from)?.partyId ?? '']?.color ?? 'var(--text-3)';
              const w = Math.max(1.5, Math.min(13, (f.votes / maxFlow) * 12));
              return <path key={k} className="stv-flow" pathLength={1} d={`M 0 ${y1} C ${lane * 0.6} ${y1}, ${lane * 0.4} ${y2}, ${lane} ${y2}`} stroke={color} strokeWidth={w} fill="none" style={{ animationDelay: `${k * 60}ms` }} />;
            })}
        </svg>
      </div>

      <div className="stv-caption">
        <span className="eyebrow">{KIND_LABEL[stage.kind]}</span>
        <p className="stv-note">{stage.note}</p>
        {stage.lost > 5 && <p className="faint stv-lost">{fmt(stage.lost)} votes had no further preference.</p>}
      </div>
      <p className="sr-only" ref={live} aria-live="polite" />

      {done && (
        <div className="stv-result">
          <span className="eyebrow">Elected</span>
          <div className="row" style={{ gap: 14, flexWrap: 'wrap' }}>
            {electedNow.map((id) => {
              const c = count.candidates.find((x) => x.id === id)!;
              const p = byParty[c.partyId];
              return (
                <span key={id} className="row" style={{ gap: 6 }}>
                  <PartyChip color={p?.color ?? 'var(--text-3)'} short={p?.short ?? c.partyId} size="sm" />
                  <span>{c.name}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

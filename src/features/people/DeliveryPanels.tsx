import { finalDecisions } from '../../game/gov';
import { useGame } from '../../game/store';
import { Empty, Panel, Tag } from '../../ui/kit';
import { classify, deliveryOf, KIND_LABEL, riskLabel, riskOf } from './delivery';
import type { DeliveryStatus, Programme } from './types';
import './people.css';

const STATUS: Record<DeliveryStatus, { label: string; tone: 'neutral' | 'accent' | 'pos' | 'neg' }> = {
  on_track: { label: 'On track', tone: 'neutral' },
  delayed: { label: 'Delayed', tone: 'accent' },
  over_budget: { label: 'Over budget', tone: 'neg' },
  failed: { label: 'Failed', tone: 'neg' },
  delivered: { label: 'Delivered', tone: 'pos' },
};

function RiskBar({ risk }: { risk: number }) {
  return (
    <div className="pp-risk" role="img" aria-label={`Delivery risk ${riskLabel(risk)}, ${Math.round(risk * 100)} percent`}>
      <span>{riskLabel(risk)} risk</span>
      <div className="bar">
        <div className="bar-fill" style={{ width: `${Math.round(risk * 100)}%`, background: risk >= 0.4 ? 'var(--neg)' : risk >= 0.22 ? 'var(--accent)' : 'var(--text-3)' }} />
      </div>
      <span className="num">{Math.round(risk * 100)}%</span>
    </div>
  );
}

function Row({ p }: { p: Programme }) {
  const st = STATUS[p.status];
  const last = p.history[p.history.length - 1];
  return (
    <li>
      <div className="pp-prog-top">
        <div>
          <div className="pp-prog-name">{p.summary}</div>
          <div className="pp-prog-meta">
            {KIND_LABEL[p.kind]} · announced {p.year}
            {p.costPct ? ` · about ${p.costPct}% of GDP a year` : ''}
          </div>
        </div>
        <Tag tone={st.tone}>{st.label}</Tag>
      </div>
      <RiskBar risk={p.risk} />
      <div className="pp-hist">{last.year === p.year ? last.note : `${last.year}: ${last.note}`}</div>
      <details>
        <summary>Why this risk</summary>
        <ul>
          {p.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        {p.history.length > 1 && (
          <ul>
            {p.history.slice(1).map((h) => (
              <li key={h.year + h.status}>
                {h.year}: {h.note}
              </li>
            ))}
          </ul>
        )}
      </details>
    </li>
  );
}

/** Briefing: every programme being tracked, and how it is going. */
export function DeliveryTracker() {
  const g = useGame();
  const st = deliveryOf(g);
  const live = st.programmes.filter((p) => p.status !== 'delivered');
  const done = st.programmes.filter((p) => p.status === 'delivered').slice(-3);
  const rows = [...live, ...done].sort((a, b) => b.year - a.year || b.risk - a.risk);
  return (
    <Panel eyebrow="Announced is not delivered" title="Delivery tracker">
      {rows.length === 0 ? (
        <Empty>Nothing to track yet. Every spending or reform decision you sign is tracked here, with its chance of slipping or failing.</Empty>
      ) : (
        <ul className="pp-prog">
          {rows.slice(0, 8).map((p) => (
            <Row key={p.id} p={p} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

/** Decisions review step: the delivery risk of what is about to be signed, before the independent review. */
export function DeliveryPreview() {
  const g = useGame();
  const decisions = finalDecisions(g);
  const costs = g.gov.preflight?.decisions ?? [];
  const rows = decisions
    .map((d) => ({ d, c: classify(g, d.summary, d.source, costs.find((x) => x.summary === d.summary)?.cost_bn ?? 0) }))
    .filter((x): x is { d: (typeof decisions)[number]; c: NonNullable<ReturnType<typeof classify>> } => !!x.c);
  if (!rows.length) return null;
  const st = deliveryOf(g);
  const failedBefore = st.programmes.filter((p) => p.status === 'failed').length;
  const deliveredBefore = st.programmes.filter((p) => p.status === 'delivered').length;
  const scored = rows.map((x) => ({ ...x, r: riskOf(g, { kind: x.c.kind, costPct: x.c.costPct, launched: rows.length, effectsAbs: 0, precedents: [], failedBefore, deliveredBefore }) }));
  return (
    <Panel eyebrow="Before you sign" title="Delivery risk">
      <ul className="pp-prog">
        {scored.map(({ d, c, r }) => (
          <li key={d.summary}>
            <div className="pp-prog-top">
              <div>
                <div className="pp-prog-name">{c.name}</div>
                <div className="pp-prog-meta">{KIND_LABEL[c.kind]}</div>
              </div>
            </div>
            <RiskBar risk={r.risk} />
            {r.reasons.length > 0 && (
              <details>
                <summary>Why</summary>
                <ul>
                  {r.reasons.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ul>
      <p className="pp-foot" style={{ marginTop: 10 }}>
        A rough estimate from state capacity, size and how many programmes you launch at once. Signing a decision does not deliver it; the tracker follows each one.
      </p>
    </Panel>
  );
}

import { createContext, useContext, useState, type CSSProperties, type ReactNode } from 'react';
import type { Cause, Causes, IndicatorKey } from '../../shared/types';
import { INDICATOR_META } from '../../shared/types';
import { CAUSE_KIND_LABEL } from '../game/causes';
import { Modal } from './kit';
import './why.css';

interface WhyTarget {
  key: IndicatorKey | 'approval';
  year: number;
  causes: Cause[];
  from: number;
  to: number;
}

const WhyCtx = createContext<(t: WhyTarget) => void>(() => {});

/** Wrap a screen so any <WhyButton> inside can open the breakdown. */
export function WhyProvider({ children }: { children: ReactNode }) {
  const [t, setT] = useState<WhyTarget | null>(null);
  return (
    <WhyCtx.Provider value={setT}>
      {children}
      <WhyModal t={t} onClose={() => setT(null)} />
    </WhyCtx.Provider>
  );
}

const metaFor = (key: WhyTarget['key']) =>
  key === 'approval' ? { label: 'Approval', unit: ' pts', decimals: 1, good: 1 as const } : { label: INDICATOR_META[key].label, unit: INDICATOR_META[key].unit === '%' ? ' pts' : '', decimals: 2, good: INDICATOR_META[key].good };

/**
 * Makes its children a button that opens "what caused this change". Renders the children
 * unchanged when there is no breakdown (e.g. years before cause tracking existed).
 */
export function WhyButton({ k, year, causes, from, to, children, className = '', style }: { k: WhyTarget['key']; year: number; causes?: Causes; from: number; to: number; children: ReactNode; className?: string; style?: CSSProperties }) {
  const open = useContext(WhyCtx);
  const list = causes?.[k];
  if (!list?.length)
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  const go = () => open({ key: k, year, causes: list, from, to });
  // a div with button semantics, so the host element keeps its own layout styles
  return (
    <div
      role="button"
      tabIndex={0}
      className={`why-btn ${className}`}
      style={style}
      onClick={go}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          go();
        }
      }}
      aria-label={`${metaFor(k).label}: ${to.toFixed(1)}. Show why it changed in ${year}`}
    >
      {children}
      <span className="why-hint" aria-hidden>
        Why?
      </span>
    </div>
  );
}

function WhyModal({ t, onClose }: { t: WhyTarget | null; onClose: () => void }) {
  if (!t) return null;
  const m = metaFor(t.key);
  const max = Math.max(...t.causes.map((c) => Math.abs(c.value)), 0.01);
  const change = t.to - t.from;
  return (
    <Modal open onClose={onClose} title={`Why ${m.label.toLowerCase()} moved in ${t.year}`} width={620}>
      <p className="muted why-sum">
        {m.label} went from <span className="num">{t.from.toFixed(1)}</span> to <span className="num">{t.to.toFixed(1)}</span> (
        <span className="num">
          {change >= 0 ? '+' : ''}
          {change.toFixed(m.decimals)}
          {m.unit}
        </span>
        ). Rough contributions, largest first. They add up to the total change.
      </p>
      <ul className="why-list" aria-label={`Contributions to the change in ${m.label}`}>
        {t.causes.map((c, i) => {
          const tone = m.good === 0 ? 'faint' : (c.value > 0 ? 1 : -1) === m.good ? 'pos' : 'neg';
          const w = (Math.abs(c.value) / max) * 50;
          return (
            <li key={i}>
              <div className="why-label">
                <span className="why-kind">{c.kind === 'delayed' && c.fromYear ? `Decided ${c.fromYear}` : CAUSE_KIND_LABEL[c.kind]}</span>
                <span>{c.label}</span>
              </div>
              <div className="why-bar" aria-hidden>
                <i className={tone} style={c.value >= 0 ? { left: '50%', width: `${w}%` } : { right: '50%', width: `${w}%` }} />
              </div>
              <span className={`num why-val ${tone}`}>
                {c.value >= 0 ? '+' : '−'}
                {Math.abs(c.value).toFixed(m.decimals)}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="faint why-note">
        Contributions come from re-running the year's economic model without each factor. "Knock-on effects" are the chain reactions between indicators, such as slower growth pushing up unemployment. Each estimate includes the model's random variation.
      </p>
    </Modal>
  );
}

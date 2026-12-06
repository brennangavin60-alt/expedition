import { useEffect } from 'react';
import { useGame, update } from '../../game/store';
import { isHead } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { effectChips, type Chip } from './diplomacy';
import type { IssueEffects, IssueKind } from './types';
import { needsPrepare, prepareWorldYear } from './system';
import './world.css';

export const inOffice = (g: GameState) => g.phase === 'government' && g.gov.inPower && isHead(g);

/** Opens a screen or panel on a year the world systems have not set up yet (new government, old save). */
export function useWorldReady() {
  const g = useGame();
  const need = needsPrepare(g) || (inOffice(g) && !g.partners.length);
  useEffect(() => {
    if (need) update((s) => prepareWorldYear(s));
  }, [need, g.year]);
}

export function Chips({ chips }: { chips: Chip[] }) {
  if (!chips.length) return <span className="faint" style={{ fontSize: 12 }}>No measurable effect</span>;
  return (
    <div className="wd-chips">
      {chips.map((c) => (
        <span key={c.text} className={`wd-chip ${c.good ? 'is-good' : 'is-bad'}`}>
          {c.text}
        </span>
      ))}
    </div>
  );
}

export const EffectChips = ({ e, partner }: { e: IssueEffects; partner: string }) => <Chips chips={effectChips(e, partner)} />;

export const KIND_LABEL: Record<IssueKind, string> = {
  trade_deal: 'Trade talks',
  tariff_dispute: 'Tariff dispute',
  migration: 'Migration',
  sanctions: 'Sanctions vote',
  investment: 'Investment',
  security: 'Defence',
  budget_row: 'Budget round',
};

/** Donation sums are in thousands of local currency. */
export const fmtK = (g: GameState, k: number) => `${g.country.currency}${k >= 1000 ? `${(k / 1000).toFixed(1)}m` : `${Math.round(k)}k`}`;

export const signed = (v: number, d = 1) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;

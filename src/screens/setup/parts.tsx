import type { ReactNode } from 'react';
import type { Background, Beliefs, Country, LogoSpec, Party, Politician } from '../../../shared/types';
import { colorDistance, type CustomSettings } from '../../game/custom';
import { clamp } from '../../engine/rng';
import type { StartMode } from '../../game/state';
import { Button } from '../../ui/kit';
import './setup.css';

export type Step = 'mode' | 'country' | 'you' | 'party' | 'confirm';

export interface NewPartyDraft {
  name: string;
  short: string;
  color: string;
  logo: LogoSpec;
  manifesto: string;
}

export interface Draft {
  mode: StartMode | null;
  country: Country | null;
  player: { name: string; gender: Politician['gender']; age: number; background: Background; regionId: string; beliefs: Beliefs };
  path: 'join' | 'found';
  partyId?: string;
  newParty: NewPartyDraft;
}

export interface CustomDraft {
  settings: CustomSettings;
  country: Country | null;
  offline: boolean;
}

/** Curated flat palette for flags: no neon, no purple. */
export const FLAG_PALETTE = ['#ffffff', '#f3efe4', '#111111', '#c8102e', '#e8664f', '#f08a24', '#f5b700', '#169b62', '#0b6e4f', '#1f5fa8', '#5b8dd6', '#012169', '#0a8ea0', '#8a5a3c', '#9a9a9a'];

export const PARTY_PALETTE = ['#d9545f', '#b8463a', '#e8883a', '#c9a24a', '#e0c341', '#8bbd4a', '#5cb85c', '#2f9e5b', '#0a8ea0', '#3aa6b9', '#5b8dd6', '#1f5fa8', '#8a5a3c', '#e86a92', '#6b7280'];
export const LOGO_FG = ['#ffffff', '#f3efe4', '#111111', '#f5b700'];

export const isJoinable = (p: Party) => p.id !== 'independents';

/** Maps a politician's beliefs onto the party compass. Same formula the world generator uses for a founded party. */
export function compass(b: Beliefs) {
  return { econ: b.economy, social: Math.round((b.social + b.immigration * 0.5) / 1.5) };
}

export function fitWith(b: Beliefs, p: Party): number {
  const c = compass(b);
  return clamp(Math.round(100 - Math.hypot(c.econ - p.econ, c.social - p.social) * 0.55), 0, 100);
}

export function rankParties(b: Beliefs, parties: Party[]) {
  return parties
    .filter(isJoinable)
    .map((p) => ({ party: p, fit: fitWith(b, p) }))
    .sort((a, c) => c.fit - a.fit);
}

export function freeColours(parties: Party[]): string[] {
  const free = PARTY_PALETTE.filter((c) => parties.every((p) => colorDistance(c, p.color) >= 55));
  return free.length ? free : PARTY_PALETTE;
}

export const fmt = (v: number, d: number, unit = '') => `${v.toFixed(d)}${unit}`;

export function StepFoot({ onBack, onNext, nextLabel = 'Continue', canNext = true, hint, loading }: { onBack?: () => void; onNext: () => void; nextLabel?: string; canNext?: boolean; hint?: ReactNode; loading?: boolean }) {
  return (
    <div className="sx-foot">
      <div className="sx-foot-in">
        {onBack ? (
          <Button variant="ghost" icon="back" onClick={onBack}>
            Back
          </Button>
        ) : (
          <span />
        )}
        <div className="sx-foot-hint">{hint}</div>
        <Button variant="primary" size="lg" iconRight="chevron" onClick={onNext} disabled={!canNext} loading={loading}>
          {nextLabel}
        </Button>
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="sx-seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id} className={value === o.id ? 'is-on' : ''} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Slider with a centre mark that fills outwards, for -100..100 scales with a pole at each end. */
export function Bipolar({ value, onChange, label, poles, format, min = -100, max = 100 }: { value: number; onChange: (v: number) => void; label: ReactNode; poles: [string, string]; format: (v: number) => string; min?: number; max?: number }) {
  const pct = ((value - min) / (max - min)) * 100;
  const left = Math.min(pct, 50);
  return (
    <label className="slider">
      <div className="spread slider-head">
        <span>{label}</span>
        <span className="num slider-value sx-bipolar-value">{format(value)}</span>
      </div>
      <div className="slider-track-wrap">
        <div className="slider-track">
          <div className="slider-fill" style={{ left: `${left}%`, width: `${Math.abs(pct - 50)}%`, background: 'var(--accent)' }} />
          <div className="slider-base" style={{ left: '50%' }} />
        </div>
        <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      </div>
      <div className="spread faint slider-hint">
        <span>{poles[0]}</span>
        <span>{poles[1]}</span>
      </div>
    </label>
  );
}

export function Swatches({ value, palette, onChange, label, custom = true }: { value: string; palette: string[]; onChange: (c: string) => void; label: string; custom?: boolean }) {
  return (
    <div className="sx-swatches" role="radiogroup" aria-label={label}>
      {palette.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={value.toLowerCase() === c.toLowerCase()} aria-label={c} className={`sx-sw ${value.toLowerCase() === c.toLowerCase() ? 'is-on' : ''}`} style={{ background: c }} onClick={() => onChange(c)} />
      ))}
      {custom && <input type="color" className="sx-color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#888888'} onChange={(e) => onChange(e.target.value)} aria-label={`${label}, custom colour`} />}
    </div>
  );
}

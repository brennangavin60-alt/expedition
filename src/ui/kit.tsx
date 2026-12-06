import { useEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { create } from 'zustand';
import { useSettings } from '../game/settings';
import { Icon, type IconName } from './Icon';
import { listen, supportsSpeech, type Listener } from './speech';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  iconRight,
  loading,
  children,
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; icon?: IconName; iconRight?: IconName; loading?: boolean }) {
  return (
    <button className={`btn btn-${variant} btn-${size} ${loading ? 'is-loading' : ''} ${className}`} disabled={rest.disabled || loading} {...rest}>
      {loading ? <Spinner size={14} /> : icon ? <Icon name={icon} size={size === 'sm' ? 15 : 17} /> : null}
      {children && <span>{children}</span>}
      {iconRight && !loading && <Icon name={iconRight} size={size === 'sm' ? 15 : 17} />}
    </button>
  );
}

export function Spinner({ size = 16 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-label="Loading" />;
}

export function Panel({ title, eyebrow, actions, children, className = '', pad = true, id }: { title?: ReactNode; eyebrow?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean; id?: string }) {
  return (
    <section className={`panel ${className}`} id={id}>
      {(title || eyebrow || actions) && (
        <header className="panel-head">
          <div className="col" style={{ gap: 2 }}>
            {eyebrow && <div className="eyebrow">{eyebrow}</div>}
            {title && <h3>{title}</h3>}
          </div>
          {actions && <div className="row">{actions}</div>}
        </header>
      )}
      <div className={pad ? 'panel-body' : ''}>{children}</div>
    </section>
  );
}

export function Tag({ children, tone = 'neutral', className = '' }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'pos' | 'neg' | 'party'; className?: string }) {
  return <span className={`tag tag-${tone} ${className}`}>{children}</span>;
}

export function Tabs<T extends string>({ tabs, value, onChange, size = 'md' }: { tabs: { id: T; label: ReactNode }[]; value: T; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return (
    <div className={`tabs tabs-${size}`} role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} className={`tab ${value === t.id ? 'is-active' : ''}`} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Slider({
  value,
  min,
  max,
  step = 0.1,
  onChange,
  baseline,
  label,
  format = (v: number) => v.toFixed(1),
  hint,
  color,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  baseline?: number;
  label?: ReactNode;
  format?: (v: number) => string;
  hint?: ReactNode;
  color?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  const basePct = baseline !== undefined ? ((baseline - min) / (max - min)) * 100 : undefined;
  const changed = baseline !== undefined && Math.abs(value - baseline) > step / 2;
  return (
    <label className="slider">
      {(label || hint) && (
        <div className="spread slider-head">
          <span>{label}</span>
          <span className="row" style={{ gap: 8 }}>
            {changed && (
              <span className={`num slider-delta ${value > baseline! ? 'up' : 'down'}`}>
                {value > baseline! ? '+' : ''}
                {format(value - baseline!).replace(/^\+/, '')}
              </span>
            )}
            <span className="num slider-value">{format(value)}</span>
          </span>
        </div>
      )}
      <div className="slider-track-wrap">
        <div className="slider-track">
          {basePct !== undefined && (
            <div
              className="slider-fill"
              style={{ left: `${Math.min(pct, basePct)}%`, width: `${Math.abs(pct - basePct)}%`, background: color ?? 'var(--accent)' }}
            />
          )}
          {basePct !== undefined && <div className="slider-base" style={{ left: `${basePct}%` }} />}
        </div>
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      </div>
      {hint && <div className="faint slider-hint">{hint}</div>}
    </label>
  );
}

export function Modal({ open, onClose, title, children, width = 640, footer }: { open: boolean; onClose?: () => void; title?: ReactNode; children: ReactNode; width?: number; footer?: ReactNode }) {
  useEffect(() => {
    if (!open || !onClose) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  // portalled: the shell's blurred dock is a containing block for fixed children
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal" style={{ maxWidth: width }} role="dialog" aria-modal>
        {(title || onClose) && (
          <header className="modal-head">
            <h2>{title}</h2>
            {onClose && <Button variant="ghost" size="sm" icon="x" onClick={onClose} aria-label="Close" />}
          </header>
        )}
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

/** Animates between numbers once, quickly, with an ease-out. */
export function Ticker({ value, decimals = 1, duration = 700, prefix = '', suffix = '', from, delay = 0 }: { value: number; decimals?: number; duration?: number; prefix?: string; suffix?: string; from?: number; delay?: number }) {
  const [shown, setShown] = useState(from ?? value);
  const prev = useRef(from ?? value);
  useEffect(() => {
    const start = prev.current;
    const end = value;
    // a cleanup (StrictMode re-run, or an interrupted animation) marks prev as done, so land on the value
    if (start === end) {
      setShown(end);
      return;
    }
    let raf = 0;
    const t0 = performance.now() + (matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : delay);
    const tick = (t: number) => {
      const k = Math.max(0, Math.min(1, (t - t0) / duration));
      const e = 1 - (1 - k) ** 3;
      setShown(start + (end - start) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
      else prev.current = end;
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      prev.current = end;
    };
  }, [value, duration]);
  return (
    <span className="num">
      {prefix}
      {shown.toFixed(decimals)}
      {suffix}
    </span>
  );
}

/** Signed change with an arrow; colour depends on whether up is good. */
export function Delta({ value, good = 1, decimals = 1, suffix = '', hideZero, size = 12 }: { value: number; good?: 1 | -1 | 0; decimals?: number; suffix?: string; hideZero?: boolean; size?: number }) {
  const v = Number(value.toFixed(decimals));
  if (v === 0) return hideZero ? null : <span className="delta num faint" style={{ fontSize: size }}>±0{suffix}</span>;
  const tone = good === 0 ? 'faint' : (v > 0 ? 1 : -1) === good ? 'pos' : 'neg';
  return (
    <span className={`delta num ${tone}`} style={{ fontSize: size }}>
      <Icon name={v > 0 ? 'up' : 'down'} size={size} />
      {Math.abs(v).toFixed(decimals)}
      {suffix}
    </span>
  );
}

/** Live meter for audience reaction / panel support: -100..100 centred at 0. */
export function Meter({ value, label, leftLabel = 'Against', rightLabel = 'With you' }: { value: number; label?: string; leftLabel?: string; rightLabel?: string }) {
  const v = Math.max(-100, Math.min(100, value));
  return (
    <div className="meter">
      {label && (
        <div className="spread">
          <span className="eyebrow">{label}</span>
          <span className={`num ${v > 2 ? 'pos' : v < -2 ? 'neg' : 'faint'}`}>
            {v > 0 ? '+' : ''}
            {Math.round(v)}
          </span>
        </div>
      )}
      <div className="meter-track">
        <div className="meter-mid" />
        <div className={`meter-fill ${v >= 0 ? 'is-pos' : 'is-neg'}`} style={v >= 0 ? { left: '50%', width: `${v / 2}%` } : { right: '50%', width: `${-v / 2}%` }} />
      </div>
      <div className="spread faint" style={{ fontSize: 11 }}>
        <span>{leftLabel}</span>
        <span>{rightLabel}</span>
      </div>
    </div>
  );
}

/** Progress copy that steps through stages while a long AI call runs. */
export function WorkingSteps({ steps, interval = 2600 }: { steps: string[]; interval?: number }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((x) => Math.min(steps.length - 1, x + 1)), interval);
    return () => clearInterval(id);
  }, [steps.length, interval]);
  return (
    <div className="working">
      <div className="working-bar">
        <div className="working-bar-fill" style={{ width: `${((i + 1) / steps.length) * 100}%` }} />
      </div>
      <ol className="working-steps">
        {steps.map((s, k) => (
          <li key={s} className={k < i ? 'is-done' : k === i ? 'is-active' : ''}>
            <span className="working-dot">{k < i ? <Icon name="check" size={12} /> : k === i ? <Spinner size={10} /> : null}</span>
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function KeyValue({ k, v }: { k: ReactNode; v: ReactNode }) {
  return (
    <div className="kv">
      <span className="faint">{k}</span>
      <span>{v}</span>
    </div>
  );
}

// ---- toasts
interface Toast {
  id: number;
  text: string;
  tone: 'neutral' | 'error' | 'good';
}
export const useToasts = create<{ list: Toast[]; push: (text: string, tone?: Toast['tone']) => void; drop: (id: number) => void }>((set) => ({
  list: [],
  push: (text, tone = 'neutral') => {
    const id = Date.now() + Math.random();
    set((s) => ({ list: [...s.list.slice(-3), { id, text, tone }] }));
    setTimeout(() => set((s) => ({ list: s.list.filter((t) => t.id !== id) })), 5200);
  },
  drop: (id) => set((s) => ({ list: s.list.filter((t) => t.id !== id) })),
}));
export const toast = (text: string, tone: Toast['tone'] = 'neutral') => useToasts.getState().push(text, tone);

export function Toasts() {
  const { list, drop } = useToasts();
  return (
    <div className="toasts">
      {list.map((t) => (
        <div key={t.id} className={`toast toast-${t.tone}`} onClick={() => drop(t.id)}>
          {t.text}
        </div>
      ))}
    </div>
  );
}

/** Loading placeholder: flat blocks that fade in and out. Use instead of spinners for content that is about to arrive. */
export function Skeleton({ w = '100%', h = 14, lines, style, label = 'Loading' }: { w?: number | string; h?: number; lines?: number; style?: CSSProperties; label?: string }) {
  if (lines && lines > 1) {
    return (
      <div className="skeleton-stack" role="status" aria-label={label} aria-busy="true" style={style}>
        {Array.from({ length: lines }, (_, i) => (
          <span key={i} className="skeleton" style={{ width: i === lines - 1 ? '62%' : '100%', height: h }} />
        ))}
      </div>
    );
  }
  return <span className="skeleton" role="status" aria-label={label} aria-busy="true" style={{ width: w, height: h, ...style }} />;
}

/** On/off switch with a visible label, for settings. */
export function Toggle({ checked, onChange, label, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean }) {
  return (
    <div className="toggle-row">
      <div className="col" style={{ gap: 2, minWidth: 0 }}>
        <span className="toggle-label" id={`tg-${String(label)}`}>
          {label}
        </span>
        {hint && <span className="faint toggle-hint">{hint}</span>}
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-label={typeof label === 'string' ? label : undefined} disabled={disabled} className={`toggle ${checked ? 'is-on' : ''}`} onClick={() => onChange(!checked)}>
        <i />
        <span className="toggle-state">{checked ? 'On' : 'Off'}</span>
      </button>
    </div>
  );
}

/**
 * Microphone button for speech-to-text. Appends spoken words to a text field through onText.
 * Hidden when Settings has voice input off or the browser has no speech recognition.
 * `value` is the field's current text; the transcript is added after it.
 */
export function MicButton({ value, onText, disabled }: { value: string; onText: (text: string) => void; disabled?: boolean }) {
  const enabled = useSettings((s) => s.voice);
  const [on, setOn] = useState(false);
  const [note, setNote] = useState('');
  const handle = useRef<Listener | null>(null);
  const base = useRef('');
  useEffect(() => () => handle.current?.stop(), []);
  if (!enabled || !supportsSpeech()) return null;
  const toggle = () => {
    if (on) {
      handle.current?.stop();
      return;
    }
    setNote('');
    base.current = value.trim();
    handle.current = listen(
      (text) => onText(base.current ? `${base.current} ${text}` : text),
      (err) => {
        setOn(false);
        handle.current = null;
        if (err === 'not-allowed' || err === 'service-not-allowed') setNote('Microphone blocked. Allow it in the browser to speak your answer.');
        else if (err && err !== 'aborted' && err !== 'no-speech') setNote('Could not hear you. Type the answer instead.');
      },
    );
    setOn(!!handle.current);
  };
  return (
    <span className="mic-wrap">
      <button type="button" className={`btn btn-ghost btn-sm mic ${on ? 'is-on' : ''}`} onClick={toggle} disabled={disabled} aria-pressed={on} aria-label={on ? 'Stop listening' : 'Speak your answer'}>
        <Icon name="mic" size={15} />
        <span>{on ? 'Listening… stop' : 'Speak'}</span>
      </button>
      {note && (
        <span className="faint mic-note" role="status">
          {note}
        </span>
      )}
    </span>
  );
}

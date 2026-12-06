import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

/** Client-side typewriter reveal for AI text that has already arrived. Respects prefers-reduced-motion. */

export const prefersReducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export type RevealState = 'wait' | 'run' | 'done';

/**
 * Plays a list of items one after another. `animate[i]` false means the item shows at once.
 * Pass a new `resetKey` to start over (for example a new conversation).
 */
export function useSequencer(animate: boolean[], resetKey: string) {
  const [finished, setFinished] = useState<{ key: string; set: Set<number>; all: boolean }>({ key: resetKey, set: new Set(), all: false });
  const cur = finished.key === resetKey ? finished : { key: resetKey, set: new Set<number>(), all: false };
  const stateOf = useCallback(
    (i: number): RevealState => {
      if (!animate[i] || cur.all || cur.set.has(i)) return 'done';
      for (let j = 0; j < i; j++) if (animate[j] && !cur.set.has(j)) return 'wait';
      return 'run';
    },
    [animate, cur],
  );
  const finish = useCallback(
    (i: number) =>
      setFinished((f) => {
        const base = f.key === resetKey ? f : { key: resetKey, set: new Set<number>(), all: false };
        if (base.set.has(i)) return base;
        return { ...base, set: new Set(base.set).add(i) };
      }),
    [resetKey],
  );
  const skipAll = useCallback(() => setFinished((f) => ({ key: resetKey, set: f.key === resetKey ? f.set : new Set(), all: true })), [resetKey]);
  const running = animate.some((a, i) => a && stateOf(i) !== 'done');
  return { stateOf, finish, skipAll, running };
}

/** Reveals `text` word by word while `state` is 'run'; shows nothing while waiting and everything when done. */
export function Reveal({ text, state, onDone, wps = 45, render }: { text: string; state: RevealState; onDone?: () => void; wps?: number; render?: (shown: string) => ReactNode }) {
  const tokens = useMemo(() => text.split(/(\s+)/), [text]);
  const [n, setN] = useState(0);
  const reduce = prefersReducedMotion();
  useEffect(() => {
    if (state !== 'run') return;
    if (reduce) {
      onDone?.();
      return;
    }
    setN(0);
    const step = Math.max(1, Math.round((wps * 2 * 0.03) / 1)); // tokens per tick: words and spaces alternate
    const id = window.setInterval(() => {
      setN((c) => {
        const next = c + step;
        if (next >= tokens.length) {
          window.clearInterval(id);
          window.setTimeout(() => onDone?.(), 0);
          return tokens.length;
        }
        return next;
      });
    }, 30);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, text]);
  if (state === 'wait') return null;
  const shown = state === 'done' || reduce ? text : tokens.slice(0, n).join('');
  return <>{render ? render(shown) : shown}</>;
}

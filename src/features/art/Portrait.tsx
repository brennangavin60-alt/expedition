import { useEffect, useRef, useState, type CSSProperties } from 'react';
import '@fontsource/big-shoulders-display/800.css';
import { api } from '../../game/api';
import { useSettings } from '../../game/settings';
import { useGame } from '../../game/store';
import './portrait.css';

export type PortraitKind = 'politician' | 'journalist' | 'citizen' | 'minister' | 'foreign_leader';

export interface PortraitProps {
  /** stable character id, so the same person always gets the same picture */
  id: string;
  /** used for the monogram only; never sent to the image model */
  name: string;
  kind: PortraitKind;
  seed?: string;
  /** party colour; defaults to the accent */
  color?: string;
  size?: number;
  role?: string;
  age?: number;
  gender?: string;
  className?: string;
}

const STORE = 'mandate.art.v1';
const MAX_REQUESTS = 40;
const MAX_PARALLEL = 2;

const urls: Record<string, string> = (() => {
  try {
    return JSON.parse(localStorage.getItem(STORE) ?? '{}');
  } catch {
    return {};
  }
})();
const failed = new Set<string>();
const inflight = new Map<string, Promise<string | null>>();
const queue: (() => void)[] = [];
let active = 0;
let used = 0;

function pump() {
  while (active < MAX_PARALLEL && queue.length) {
    active++;
    queue.shift()!();
  }
}

function fetchUrl(key: string, body: Record<string, unknown>): Promise<string | null> {
  if (urls[key]) return Promise.resolve(urls[key]);
  if (failed.has(key) || used >= MAX_REQUESTS) return Promise.resolve(null);
  let p = inflight.get(key);
  if (!p) {
    p = new Promise<string | null>((resolve) => {
      queue.push(() => {
        used++;
        api<{ url: string }>('/ext/art/portrait', body)
          .then((r) => {
            urls[key] = r.url;
            try {
              localStorage.setItem(STORE, JSON.stringify(urls));
            } catch {
              /* storage full: the server cache still holds it */
            }
            resolve(r.url);
          })
          .catch(() => {
            failed.add(key);
            resolve(null);
          })
          .finally(() => {
            inflight.delete(key);
            active--;
            pump();
          });
      });
      pump();
    });
    inflight.set(key, p);
  }
  return p;
}

const initials = (name: string) =>
  name
    .replace(/^(dr|mr|mrs|ms|prof|sir|dame)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

/** Fictional-person portrait: AI photo as navy-to-colour duotone with halftone dots, monogram until it loads or when it can't. */
export function Portrait({ id, name, kind, seed, color = 'var(--accent)', size = 48, role, age, gender, className }: PortraitProps) {
  const demo = useSettings((s) => s.demo);
  const country = useGame().country?.name;
  const key = `${kind}:${seed ?? id}`;
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | null>(urls[key] ?? null);
  const [seen, setSeen] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || demo || url) return;
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver((e) => {
      if (e.some((x) => x.isIntersecting)) {
        setSeen(true);
        io.disconnect();
      }
    }, { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, [demo, url]);

  useEffect(() => {
    if (demo || url || !seen) return;
    let live = true;
    void fetchUrl(key, { kind, seed: seed ?? id, role, age, gender, country }).then((u) => live && u && setUrl(u));
    return () => {
      live = false;
    };
  }, [demo, url, seen, key, kind, seed, id, role, age, gender, country]);

  const show = !demo && !!url;
  return (
    <span
      ref={ref}
      className={`portrait ${show && ready ? 'is-photo' : ''} ${className ?? ''}`}
      style={{ '--pt-size': `${size}px`, '--pt-color': color } as CSSProperties}
      role="img"
      aria-label={`Portrait of ${name}`}
    >
      <span className="portrait-mono" aria-hidden style={{ fontSize: size * 0.46 }}>
        {initials(name)}
      </span>
      {show && (
        <img
          src={url!}
          alt=""
          loading="lazy"
          draggable={false}
          className="portrait-img"
          onLoad={() => setReady(true)}
          onError={() => {
            failed.add(key);
            setUrl(null);
          }}
        />
      )}
      <span className="portrait-dots" aria-hidden />
    </span>
  );
}

/** Party colour for a character, amber for everyone without a party. */
export function partyColor(parties: { id: string; color: string }[], partyId?: string): string | undefined {
  return parties.find((p) => p.id === partyId)?.color;
}

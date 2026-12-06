import { useEffect, useRef, useState } from 'react';
import { go, useGame } from '../../game/store';
import { Button, Delta, Panel, Tag } from '../../ui/kit';
import { Portrait } from '../art/Portrait';
import { usePending } from './ai';
import { cashFormatter, moodLabel } from './citizens';
import { fallbackText } from './text';
import type { Citizen, CitizenLog, CitizensState, JobStatus, LifeEvent } from './types';
import './people.css';

export const JOB_LABEL: Record<JobStatus, string> = {
  employed: 'In work',
  unemployed: 'Out of work',
  self_employed: 'Self-employed',
  retired: 'Retired',
  student: 'Studying',
  closed: 'Business closed',
  abroad: 'Abroad',
};

const GOOD_LIFE = new Set(['bought_home', 'raise', 'found_job', 'new_business', 'backs_you', 'returned']);
const BAD_LIFE = new Set(['emigrated', 'lost_business', 'lost_job', 'turned_on_you']);
export const lifeTone = (l: LifeEvent) => (GOOD_LIFE.has(l.kind) ? 'pos' : BAD_LIFE.has(l.kind) ? 'neg' : 'accent');

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Words appear one after another when text arrives while the card is on screen. */
function useTyped(text: string | undefined, animate: boolean): string {
  const [n, setN] = useState(() => (text ? Infinity : 0));
  const was = useRef(text);
  useEffect(() => {
    if (!text) {
      setN(0);
      was.current = text;
      return;
    }
    if (!animate || reduced() || was.current) {
      setN(Infinity);
      was.current = text;
      return;
    }
    was.current = text;
    const words = text.split(' ').length;
    let i = 0;
    setN(0);
    const timer = setInterval(() => {
      i += 1;
      setN(i);
      if (i >= words) clearInterval(timer);
    }, 38);
    return () => clearInterval(timer);
  }, [text, animate]);
  if (!text || n === Infinity) return text ?? '';
  return text.split(' ').slice(0, n).join(' ');
}

export function MoodBar({ value }: { value: number }) {
  const v = Math.max(-100, Math.min(100, value));
  return (
    <div className="pp-mood" role="img" aria-label={`Attitude to you: ${moodLabel(value)}`}>
      <div className="pp-mood-track">
        <div className="pp-mood-mid" />
        <div className={`pp-mood-fill ${v >= 0 ? 'is-pos' : 'is-neg'}`} style={{ left: v >= 0 ? '50%' : `${50 + v / 2}%`, width: `${Math.abs(v) / 2}%` }} />
      </div>
      <div className="pp-mood-label">
        <span>{moodLabel(value)}</span>
        <span>toward you</span>
      </div>
    </div>
  );
}

function Stats({ c, log, fmt }: { c: Citizen; log: CitizenLog; fmt: (n: number) => string }) {
  const n = log.snap;
  const p = log.prev;
  const abroad = n.job === 'abroad';
  const pct = (a: number, b: number) => (b ? ((a - b) / b) * 100 : 0);
  return (
    <dl className="pp-stats">
      <dt>Status</dt>
      <dd>{JOB_LABEL[n.job]}</dd>
      {!abroad && (
        <>
          <dt>Income</dt>
          <dd>
            <span className="num">{fmt(n.income)}</span>
            <Delta value={pct(n.income, p.income)} decimals={0} suffix="%" hideZero />
          </dd>
          <dt>{n.tenure === 'renting' ? 'Rent' : n.tenure === 'mortgage' ? 'Mortgage' : 'Upkeep'}</dt>
          <dd>
            <span className="num">{fmt(n.housing)}/mo</span>
            <Delta value={pct(n.housing, p.housing)} good={-1} decimals={0} suffix="%" hideZero />
          </dd>
          <dt title="Hospital waiting time">Wait</dt>
          <dd>
            <span className="num">{n.wait} wks</span>
            <Delta value={n.wait - p.wait} good={-1} decimals={0} hideZero />
          </dd>
        </>
      )}
    </dl>
  );
}

export function CitizenCard({ c, log, year, delay = 0, animate }: { c: Citizen; log: CitizenLog; year: number; delay?: number; animate: boolean }) {
  const g = useGame();
  const fmt = cashFormatter(g.country);
  const pending = usePending((s) => s.years.includes(year));
  const waiting = !log.text && (pending || (animate && !log.brief));
  const text = log.text ?? (waiting ? undefined : fallbackText(c, log, fmt));
  const shown = useTyped(text, animate && !log.brief);
  const gone = log.snap.job === 'abroad';
  return (
    <article className={`pp-card ${animate ? 'pp-in' : ''} ${gone ? 'is-gone' : ''} ${c.hostile ? 'is-hostile' : log.snap.mood > 40 ? 'is-backing' : ''}`} style={animate ? { animationDelay: `${delay}ms` } : undefined} aria-label={`${c.name}, ${c.occupation}, ${c.place}`}>
      <div className="pp-head">
        <Portrait id={c.id} name={c.name} kind="citizen" role={c.occupation} age={c.age} size={44} />
        <div>
          <div className="pp-name">{c.name}</div>
          <div className="pp-role">
            {c.occupation[0].toUpperCase() + c.occupation.slice(1)}, {c.place}
          </div>
        </div>
      </div>
      {log.life.length > 0 && (
        <div className="pp-tags">
          {log.life.map((l) => (
            <Tag key={l.kind + l.label} tone={lifeTone(l)}>
              {l.label}
            </Tag>
          ))}
        </div>
      )}
      <Stats c={c} log={log} fmt={fmt} />
      <MoodBar value={log.snap.mood} />
      {waiting ? (
        <div className="pp-skel" aria-label="Writing an update">
          <span />
          <span />
          <span />
        </div>
      ) : (
        <blockquote className={`pp-quote ${log.brief ? 'is-brief' : ''}`}>{shown}</blockquote>
      )}
    </article>
  );
}

/** Results screen: the five people, with this year's update arriving as the AI writes it. */
export function CitizensRow() {
  const g = useGame();
  const st = g.sys.citizens as CitizensState | undefined;
  const r = g.gov.lastResults;
  if (!st || !r) return null;
  const rows = st.list.map((c) => ({ c, log: c.log.find((l) => l.year === r.year) })).filter((x): x is { c: Citizen; log: CitizenLog } => !!x.log);
  if (!rows.length) return null;
  const fresh = g.gov.step === 'results' && r.year === g.year;
  const moved = rows.reduce((t, x) => t + x.log.life.length, 0);
  return (
    <Panel
      eyebrow="Five lives"
      title={`How ${r.year} landed for ordinary people`}
      actions={
        <Button variant="ghost" size="sm" iconRight="chevron" onClick={() => go('citizens')}>
          Follow their stories
        </Button>
      }
    >
      <div className="col" style={{ gap: 12 }}>
        <div className="pp-row" role="group" tabIndex={0} aria-label="Five citizens, scroll sideways on a small screen">
          {rows.map((x, i) => (
            <CitizenCard key={x.c.id} c={x.c} log={x.log} year={r.year} delay={600 + i * 120} animate={fresh} />
          ))}
        </div>
        <p className="pp-foot">
          {moved ? `${moved} life change${moved === 1 ? '' : 's'} this year. ` : ''}These five fictional people follow you through the game. Their money, jobs and waits are calculated from the same indicators as everything else; the words are written by the AI from those numbers.
        </p>
      </div>
    </Panel>
  );
}

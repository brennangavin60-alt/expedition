import { useEffect, useMemo, useRef, useState } from 'react';
import type { Referendum } from '../../../shared/types';
import { go, update, useGame } from '../../game/store';
import { Button, Panel, Tag } from '../../ui/kit';
import { frameReferendum } from './ai';
import { signed, useWorldReady } from './common';
import { activeReferendum, callReferendum, groupSides, INTENSITY, outletSides, referendumBlock, setCampaign, type Side } from './referendum';

const SIDE_LABEL: Record<Side, string> = { yes: 'Backs yes', no: 'Backs no', neutral: 'Neutral' };
const sideTone = (s: Side) => (s === 'yes' ? 'pos' : s === 'no' ? 'neg' : 'neutral');

function SideSeg({ value, onChange, label }: { value: Side; onChange: (s: Side) => void; label: string }) {
  return (
    <div className="wd-seg" role="group" aria-label={label}>
      {(['yes', 'no', 'neutral'] as Side[]).map((s) => (
        <button key={s} aria-pressed={value === s} onClick={() => onChange(s)}>
          {s === 'yes' ? 'Campaign for yes' : s === 'no' ? 'Campaign for no' : 'Stay neutral'}
        </button>
      ))}
    </div>
  );
}

function CallForm() {
  const g = useGame();
  const [q, setQ] = useState('');
  const [side, setSide] = useState<Side>('yes');
  const [busy, setBusy] = useState(false);
  const block = referendumBlock(g);
  const submit = async () => {
    const question = q.trim();
    if (!question || busy || block) return;
    setBusy(true);
    const f = await frameReferendum(g, question);
    update((s) => void callReferendum(s, question, side, f));
    setBusy(false);
  };
  return (
    <Panel eyebrow="Government only" title="Put a question to the people">
      <div className="col" style={{ gap: 14 }}>
        <p className="muted" style={{ fontSize: 14, lineHeight: 1.55 }}>
          Write a yes or no question. You campaign for a side over the year, the vote is held when you sign the year's package, and the result sets the mood for your term. A win is worth political capital and approval; a loss costs more than a win earns.
        </p>
        {block ? (
          <div className="wd-outcome is-bad">
            <strong>Not this year</strong>
            <span className="muted" style={{ fontSize: 13.5 }}>{block}</span>
          </div>
        ) : (
          <>
            <label className="field">
              <span>The question, as it would appear on the ballot</span>
              <textarea className="textarea" rows={3} maxLength={220} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Should the State ... ?" disabled={busy} />
            </label>
            <div className="col" style={{ gap: 6 }}>
              <span className="eyebrow">Your side</span>
              <SideSeg value={side} onChange={setSide} label="Your side" />
            </div>
            {busy && (
              <div className="wd-skel" aria-label="Preparing the campaign">
                <span />
                <span />
                <span />
              </div>
            )}
            <div className="row">
              <Button variant="primary" onClick={submit} disabled={!q.trim() || busy}>
                Call the referendum
              </Button>
              <span className="wd-note">Calling one does not cost capital. Campaigning hard does.</span>
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}

function PollBar({ yes }: { yes: number }) {
  return (
    <div className="wd-poll">
      <div className="wd-pollbar" role="img" aria-label={`Poll: yes ${yes.toFixed(0)} per cent, no ${(100 - yes).toFixed(0)} per cent, give or take 4 points`}>
        <div className="wd-yes" style={{ width: `${yes}%` }} />
        <div className="wd-no" />
        <div className="wd-band" style={{ left: `${yes - 4}%`, width: '8%' }} />
        <div className="wd-mid" />
      </div>
      <div className="wd-pollnums">
        <span className="pos">Yes {yes.toFixed(0)}%</span>
        <span className="faint">give or take 4</span>
        <span className="neg">No {(100 - yes).toFixed(0)}%</span>
      </div>
    </div>
  );
}

function Campaign({ r }: { r: Referendum }) {
  const g = useGame();
  const [err, setErr] = useState('');
  const groups = groupSides(g, r);
  const outlets = outletSides(g, r);
  const set = (patch: Parameters<typeof setCampaign>[1]) =>
    update((s) => {
      const e = setCampaign(s, patch);
      setErr(e ?? '');
    });
  return (
    <div className="wd-col">
      <Panel eyebrow={r.calledBy === 'required' ? 'Required by the constitution' : `Called ${r.year}`} title={r.question}>
        <div className="col" style={{ gap: 16 }}>
          {r.framing && <p className="muted" style={{ fontSize: 14, lineHeight: 1.55 }}>{r.framing}</p>}
          <PollBar yes={r.yesPoll} />
          <p className="wd-note">The vote is held when you sign this year's package. A poll is a snapshot with an error: the result can land outside the band.</p>
        </div>
      </Panel>

      <Panel eyebrow="Your campaign" title="Side, effort and message">
        <div className="col" style={{ gap: 16 }}>
          <div className="col" style={{ gap: 6 }}>
            <span className="eyebrow">Side</span>
            <SideSeg value={r.playerSide} onChange={(side) => set({ side })} label="Your side" />
          </div>
          <div className="col" style={{ gap: 6 }}>
            <span className="eyebrow">Effort</span>
            <div className="wd-choices" role="group" aria-label="Campaign effort">
              {INTENSITY.map((i) => (
                <button key={i.id} className={`choice ${r.intensity === i.id ? 'is-selected' : ''}`} aria-pressed={r.intensity === i.id} onClick={() => set({ intensity: i.id })} disabled={r.playerSide === 'neutral'}>
                  <strong>{i.label}</strong>
                  <span className="wd-detail muted" style={{ fontSize: 12.5 }}>{i.detail}</span>
                  <span className="num faint" style={{ fontSize: 12 }}>{i.cost ? `${i.cost} political capital` : 'Free'}</span>
                </button>
              ))}
            </div>
            {err && <span className="neg" style={{ fontSize: 12.5 }}>{err}</span>}
          </div>
          <div className="col" style={{ gap: 6 }}>
            <span className="eyebrow">Message</span>
            <div className="wd-choices" role="group" aria-label="Campaign message">
              {(r.model?.messages ?? []).map((m) => (
                <button key={m.id} className={`choice ${r.message === m.id ? 'is-selected' : ''}`} aria-pressed={r.message === m.id} onClick={() => set({ message: m.id })} disabled={r.playerSide === 'neutral'}>
                  <strong>{m.label}</strong>
                  <span className="muted" style={{ fontSize: 12.5 }}>{m.line}</span>
                  <span className="faint" style={{ fontSize: 12 }}>Speaks to {m.appeals.map((a) => a.replace('_', ' ')).join(', ')}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </Panel>

      <Panel eyebrow="The case each side makes" title="Arguments">
        <div className="wd-args">
          <div>
            <h5>For a yes</h5>
            <ul>{(r.arguments?.yes ?? []).map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
          <div>
            <h5>For a no</h5>
            <ul>{(r.arguments?.no ?? []).map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
        </div>
      </Panel>

      <Panel eyebrow="Who is taking sides" title="Groups and press">
        <div className="wd-sides">
          {(['yes', 'neutral', 'no'] as Side[]).map((side) => (
            <div key={side}>
              <h5>{side === 'yes' ? 'Backing yes' : side === 'no' ? 'Backing no' : 'Staying out'}</h5>
              <ul>
                {[...groups.filter((x) => x.side === side).map((x) => x.name), ...outlets.filter((x) => x.side === side).map((x) => x.name)].map((n) => (
                  <li key={n}>{n}</li>
                ))}
                {![...groups, ...outlets].some((x) => x.side === side) && <li className="faint">Nobody</li>}
              </ul>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  );
}

/** Referendum night: regions declare one by one and the national tally builds. */
export function NightView({ r }: { r: Referendum }) {
  const g = useGame();
  const regions = useMemo(() => [...g.country.regions].sort((a, b) => a.pop - b.pop), [g.country.regions]);
  const [shown, setShown] = useState(0);
  const [runs, setRuns] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  useEffect(() => {
    setShown(0);
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return setShown(regions.length);
    timer.current = setInterval(() => setShown((n) => (n >= regions.length ? n : n + 1)), 750);
    return () => clearInterval(timer.current);
  }, [r.id, runs, regions.length]);
  if (!r.result || !r.byRegion) return null;
  const done = shown >= regions.length;
  const counted = regions.slice(0, shown);
  const pop = counted.reduce((t, x) => t + x.pop, 0) || 1;
  const yes = counted.reduce((t, x) => t + (r.byRegion![x.id] ?? 50) * x.pop, 0) / pop;
  const side = r.playerSide;
  const won = side === 'neutral' ? undefined : r.result.passed === (side === 'yes');
  const shownYes = done ? r.result.yes : yes;
  return (
    <Panel eyebrow={`Referendum night, ${r.year}`} title={r.question} actions={<Button variant="ghost" size="sm" onClick={() => setRuns((x) => x + 1)}>Replay</Button>}>
      <div className="wd-night">
        <div className="wd-tally" aria-live="polite">
          <div className="wd-tally-nums">
            <span className="big pos">{shown ? shownYes.toFixed(1) : '0.0'}%</span>
            <span className="faint" style={{ fontSize: 12.5 }}>
              {shown} of {regions.length} regions declared
            </span>
            <span className="big neg">{shown ? (100 - shownYes).toFixed(1) : '0.0'}%</span>
          </div>
          <div className="wd-pollbar" role="img" aria-label={`Yes ${shownYes.toFixed(1)} per cent, no ${(100 - shownYes).toFixed(1)} per cent`}>
            <div className="wd-yes" style={{ width: `${shown ? shownYes : 50}%`, opacity: shown ? 1 : 0.3 }} />
            <div className="wd-no" />
            <div className="wd-mid" />
          </div>
          <div className="spread faint" style={{ fontSize: 12 }}>
            <span>Yes</span>
            <span>No</span>
          </div>
        </div>
        <div className="wd-regions">
          {regions.map((x, i) => {
            const v = r.byRegion![x.id];
            const on = i < shown;
            return (
              <div key={x.id} className={`wd-reg ${on ? '' : 'is-wait'}`}>
                <span>{x.name}</span>
                <div className="wd-reg-bar" role="img" aria-label={on ? `${x.name}: yes ${v.toFixed(1)} per cent` : `${x.name}: not yet declared`}>
                  <div className="wd-yes" style={{ width: on ? `${v}%` : '0%' }} />
                  <div className="wd-mid" />
                </div>
                <span className={`num ${on ? (v > 50 ? 'pos' : 'neg') : 'faint'}`}>{on ? `${v.toFixed(1)}% yes` : 'counting'}</span>
              </div>
            );
          })}
        </div>
        {done && (
          <div className={`wd-verdict ${won === undefined ? '' : won ? 'is-good' : 'is-bad'}`}>
            <strong style={{ fontSize: 16 }}>
              {r.result.passed ? 'Yes' : 'No'} wins with {Math.max(r.result.yes, 100 - r.result.yes).toFixed(1)}% on a {r.result.turnout}% turnout
            </strong>
            <span className="muted" style={{ fontSize: 13.5 }}>
              {won === undefined ? 'The government stayed neutral.' : won ? 'The government\'s side won. Approval and political capital rise.' : 'The government\'s side lost. Approval, political capital and party unity take the hit.'}
            </span>
          </div>
        )}
        {done && r.drivers && (
          <div className="col" style={{ gap: 6 }}>
            <span className="eyebrow">What moved the vote (yes share, points)</span>
            <ul className="wd-reasons">
              {r.drivers.map((d) => (
                <li key={d.label}>
                  <span>{d.label}</span>
                  <span className={`num ${d.value > 0 ? 'pos' : 'neg'}`}>{signed(d.value)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}

export function ReferendumScreen() {
  const g = useGame();
  useWorldReady();
  const active = activeReferendum(g);
  const last = [...g.referendums].reverse().find((r) => r.phase === 'done');
  const past = g.referendums.filter((r) => r.phase === 'done').reverse();
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="eyebrow">Direct democracy</div>
          <h1>Referendum</h1>
          <p className="sub">Ask the people directly. Some changes, such as amending the constitution or ratifying a treaty in some countries, must go to a vote.</p>
        </div>
        {active && <Button variant="primary" onClick={() => go('decisions')}>Back to the year</Button>}
      </div>
      {active ? <Campaign r={active} /> : <CallForm />}
      {last && !active && <NightView r={last} />}
      {past.length > 1 && (
        <Panel eyebrow="Record" title="Earlier referendums">
          <div className="col" style={{ gap: 10 }}>
            {past.slice(1).map((r) => (
              <div key={r.id} className="wd-brief-row">
                <span>
                  <span className="faint num">{r.year}</span> {r.question}
                </span>
                <Tag tone={r.result?.passed ? 'pos' : 'neg'}>{r.result?.passed ? 'Passed' : 'Rejected'} {r.result?.yes.toFixed(0)}%</Tag>
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}

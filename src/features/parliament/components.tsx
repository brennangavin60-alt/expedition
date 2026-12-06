import { useState, type ReactNode } from 'react';
import type { GroupKey, IndicatorKey } from '../../../shared/types';
import { GROUP_LABELS, INDICATOR_META } from '../../../shared/types';
import { majorityNeeded, partyById } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { useGame } from '../../game/store';
import { Bar, SeatBar } from '../../ui/charts';
import { Button, Panel, Tag } from '../../ui/kit';
import { COST, DEAL_TEXT, capitalBand, capitalCost, factionName, favourTargets, oddsOf, rebelRoster, votePasses, type Rebel } from './engine';
import { favour, forceVote, honour, persuadeRebel, restore } from './actions';
import { parliament, type DealKind, type WhatIfResult } from './state';
import './parliament.css';
import { packageKey, requestWhatIf, whatIfStatus } from './whatif';


const STATUS: Record<Rebel['status'], { label: string; tone: 'neutral' | 'pos' | 'neg' | 'accent' }> = {
  against: { label: 'Will vote against', tone: 'neg' },
  wavering: { label: 'Wavering', tone: 'accent' },
  loyal: { label: 'With you', tone: 'pos' },
  won: { label: 'Won over', tone: 'pos' },
  removed: { label: 'Whip removed', tone: 'neg' },
};

const odds = (p: number) => (p >= 0.65 ? 'good chance' : p >= 0.4 ? 'even odds' : 'long shot');

// ------------------------------------------------------------------ capital

export function CapitalMeter({ compact = false }: { compact?: boolean }) {
  const g = useGame();
  return (
    <div className="pl-capital">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="eyebrow">Political capital</span>
        <span className="muted pl-small">{capitalBand(g.capital)}</span>
      </div>
      <div className="row" style={{ gap: 12 }}>
        <span className="num pl-big">{Math.round(g.capital)}</span>
        <div className="grow">
          <Bar value={g.capital} max={100} color="var(--accent)" height={8} />
        </div>
      </div>
      {!compact && <p className="faint pl-small">Earned by winning votes, strong interviews and good approval. Spent on whipping, favours, overruling partners and reshuffles.</p>}
    </div>
  );
}

export function CapitalPanel() {
  const g = useGame();
  return (
    <Panel eyebrow="Standing in the party and the house" title="Political capital">
      <CapitalMeter />
      <div className="divider" />
      <div className="pl-costs">
        <span>Whip a vote through</span>
        <span className="num">{COST.force}</span>
        <span>Overrule a partner</span>
        <span className="num">{COST.overrule}</span>
        <span>Call in favours</span>
        <span className="num">{COST.favour}</span>
        <span>Reshuffle / sack</span>
        <span className="num">
          {COST.reshuffle} / {COST.sack}
        </span>
      </div>
      <div className="divider" />
      {g.capitalLog.length === 0 ? (
        <p className="faint pl-small">Nothing yet. Win a vote or keep approval above 45 and it builds.</p>
      ) : (
        <ul className="pl-log">
          {g.capitalLog.slice(0, 7).map((l, i) => (
            <li key={i}>
              <span className={`num ${l.delta >= 0 ? 'pos' : 'neg'}`}>
                {l.delta >= 0 ? '+' : '−'}
                {Math.abs(l.delta)}
              </span>
              <span className="grow">{l.reason}</span>
              <span className="faint pl-small">{l.label}</span>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ------------------------------------------------------------------ the count

function Split({ b }: { b: { seats: number; yes: number; no: number; abstain: number } }) {
  const t = b.seats || 1;
  return (
    <div className="pl-split" aria-hidden>
      <i className="y" style={{ width: `${(b.yes / t) * 100}%` }} />
      <i className="a" style={{ width: `${(b.abstain / t) * 100}%` }} />
      <i className="n" style={{ width: `${(b.no / t) * 100}%` }} />
    </div>
  );
}

export function VoteCount({ g, after }: { g: GameState; after?: ReactNode }) {
  const pf = g.gov.preflight!;
  const v = pf.vote;
  const need = majorityNeeded(g);
  const total = g.country.seats;
  const passes = votePasses(v);
  const margin = Math.abs(v.yes - v.no);
  const rows: { key: 'gov' | 'opp' | 'ind'; label: string }[] = [
    { key: 'gov', label: 'Government' },
    { key: 'opp', label: 'Opposition' },
    { key: 'ind', label: 'Independents and small parties' },
  ];
  return (
    <div className="col" style={{ gap: 10 }}>
      <SeatBar
        total={total}
        majority={need}
        height={14}
        showLabels={false}
        parts={[
          { id: 'yes', label: 'Yes', color: 'var(--pos)', seats: v.yes },
          { id: 'abs', label: 'Abstain', color: 'var(--line-2)', seats: v.abstain },
          { id: 'no', label: 'No', color: 'var(--neg)', seats: v.no },
        ]}
      />
      <div className="pl-tally">
        <div>
          <div className="eyebrow">Yes</div>
          <div className="num pl-big pos">{v.yes}</div>
        </div>
        <div>
          <div className="eyebrow">No</div>
          <div className="num pl-big neg">{v.no}</div>
        </div>
        <div>
          <div className="eyebrow">Abstain</div>
          <div className="num pl-big faint">{v.abstain}</div>
        </div>
      </div>
      <p className="faint pl-small">
        {need} seats make a majority of {total}. A vote passes when yes beats no, so abstentions help a minority government.
        {v.yes >= need ? '' : v.yes > v.no ? ` You are ${need - v.yes} short of a majority and survive on abstentions.` : ''}
      </p>
      <div className={`pl-verdict ${passes ? 'is-pos' : 'is-neg'}`} role="status">
        {passes ? `Passes by ${margin}.` : v.yes === v.no ? 'Tied, which counts as defeat.' : `Falls by ${margin}.`}
      </div>
      {after}
      <ul className="pl-blocs">
        {rows.map((r) => {
          const b = v.blocs?.[r.key];
          if (!b || !b.seats) return null;
          return (
            <li key={r.key}>
              <div className="row">
                <strong className="grow">{r.label}</strong>
                <span className="num">{b.seats}</span>
              </div>
              <Split b={b} />
              <div className="faint pl-small num">
                {b.yes} yes · {b.no} no · {b.abstain} abstain
              </div>
            </li>
          );
        })}
      </ul>
      <ul className="gv-byparty">
        {Object.entries(v.byParty).map(([id, st]) => {
          const p = partyById(g, id);
          return (
            <li key={id}>
              <span className="gv-dot" style={{ background: p?.color ?? 'var(--text-3)' }} />
              <span className="grow">{p?.name ?? id}</span>
              <span className="num faint">{g.gov.seats[id] ?? 0}</span>
              <span className={`gv-stance ${st}`}>{st}</span>
            </li>
          );
        })}
      </ul>
      {g.gov.governing.length > 1 && v.rebels > 0 && <p className="faint pl-small">{v.rebels} of your own MPs are not voting yes.</p>}
    </div>
  );
}

export function VoteActions() {
  const g = useGame();
  const pf = g.gov.preflight;
  if (!pf) return null;
  const targets = favourTargets(g);
  const passes = votePasses(pf.vote);
  return (
    <div className="col" style={{ gap: 8 }}>
      {pf.forced ? (
        <p className="faint pl-small">Whipped through. Rebels vote with you, and the backbenches will remember.</p>
      ) : (
        <Button variant="secondary" icon="vote" className="pl-wrap" onClick={() => forceVote()} disabled={g.capital < COST.force} title="Rebels and abstainers on your side vote yes">
          Whip it through · {COST.force} capital
        </Button>
      )}
      {targets.map((t) => (
        <Button key={t.id} variant="ghost" icon="handshake" className="pl-wrap" onClick={() => favour(t.id)} disabled={g.capital < COST.favour} title="Win their votes with a favour">
          Call in favours: {t.label} ({t.seats}) · {COST.favour}
        </Button>
      ))}
      {!passes && g.capital < COST.force && <p className="neg pl-small">Not enough capital to force it. Persuade rebels one by one, or rewrite the package.</p>}
    </div>
  );
}

// ------------------------------------------------------------------ whips and rebels

export function WhipPanel() {
  const g = useGame();
  const pf = g.gov.preflight;
  const [open, setOpen] = useState<string | null>(null);
  if (!pf) return null;
  const roster = rebelRoster(g);
  if (!roster.length) return null;
  const active = roster.filter((r) => r.status !== 'loyal');
  const loyal = roster.filter((r) => r.status === 'loyal');
  const mps = roster.filter((r) => r.status === 'against' || r.status === 'wavering').reduce((t, r) => t + r.weight, 0);
  const deals = parliament(g).deals.filter((d) => d.status === 'open');
  return (
    <Panel eyebrow="Your own benches" title={mps ? `${mps} MPs are wavering` : 'The party is behind you'}>
      <p className="muted pl-small" style={{ marginBottom: 10 }}>
        These are the colleagues the whips are worried about. Each can be won over once per vote. Votes recount as you go.
      </p>
      <div className="col" style={{ gap: 10 }}>
        {active.map((r) => (
          <RebelRow key={r.char.id} r={r} g={g} open={open === r.char.id} onToggle={() => setOpen(open === r.char.id ? null : r.char.id)} />
        ))}
        {loyal.length > 0 && (
          <details className="pl-loyal">
            <summary className="faint pl-small">{loyal.length} firmly with you</summary>
            <ul className="pl-plain">
              {loyal.map((r) => (
                <li key={r.char.id}>
                  <strong>{r.char.name}</strong> <span className="faint">{factionName(g, r.char.factionId) ?? 'No faction'}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
      {deals.length > 0 && <DealsList />}
    </Panel>
  );
}

function RebelRow({ r, g, open, onToggle }: { r: Rebel; g: GameState; open: boolean; onToggle: () => void }) {
  const st = STATUS[r.status];
  const settled = r.status === 'won' || r.status === 'removed';
  const tried = (a: string) => r.handled.some((h) => h.action === a);
  const cost = capitalCost(r);
  const f = factionName(g, r.char.factionId);
  return (
    <div className={`pl-rebel is-${r.status}`}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 10 }}>
        <div className="grow">
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <strong>{r.char.name}</strong>
            <Tag tone={st.tone}>{st.label}</Tag>
            {f && <span className="faint pl-small">{f}</span>}
            <span className="faint pl-small">carries {r.weight} {r.weight === 1 ? 'vote' : 'votes'}</span>
          </div>
          <p className="muted pl-small">{r.reasons.slice(0, 2).join('. ')}.</p>
        </div>
        {!settled && (
          <Button size="sm" variant="secondary" onClick={onToggle} aria-expanded={open}>
            {open ? 'Close' : 'Persuade'}
          </Button>
        )}
      </div>
      {r.handled.map((h, i) => (
        <p key={i} className="pl-quote">
          “{h.text}” <span className="faint pl-small">{h.action === 'deal' ? 'Deal' : h.action === 'concession' ? 'Concession' : h.action === 'capital' ? 'Favour' : 'Whip'}</span>
        </p>
      ))}
      {open && !settled && (
        <div className="pl-actions">
          <DealMenu r={r} g={g} disabled={tried('deal')} />
          <Button size="sm" variant="secondary" disabled={tried('concession')} onClick={() => persuadeRebel(r.char.id, 'concession')} title="Soften the package. Costs approval with a group this year.">
            Concede
          </Button>
          <Button size="sm" variant="secondary" disabled={tried('capital') || g.capital < cost} onClick={() => persuadeRebel(r.char.id, 'capital')} title="Spend capital. Wins them if the doubt is not too deep.">
            Spend capital · {cost}
          </Button>
          <Button size="sm" variant="danger" disabled={tried('whip')} onClick={() => persuadeRebel(r.char.id, 'whip')} title="Threaten to remove the whip. Angers their faction. If they call it, they leave the government benches.">
            Threaten the whip · {odds(oddsOf(g, r, 'whip'))}
          </Button>
        </div>
      )}
    </div>
  );
}

function DealMenu({ r, g, disabled }: { r: Rebel; g: GameState; disabled: boolean }) {
  const [pick, setPick] = useState(false);
  const p = odds(oddsOf(g, r, 'deal'));
  if (!pick)
    return (
      <Button size="sm" variant="secondary" disabled={disabled} onClick={() => setPick(true)} title="Promise something now, deliver by next year">
        Offer a deal · {p}
      </Button>
    );
  return (
    <div className="pl-deal">
      {(Object.keys(DEAL_TEXT) as DealKind[]).map((k) => (
        <Button
          key={k}
          size="sm"
          variant="ghost"
          onClick={() => {
            setPick(false);
            persuadeRebel(r.char.id, 'deal', k);
          }}
        >
          {DEAL_TEXT[k]}
        </Button>
      ))}
    </div>
  );
}

export function DealsList() {
  const g = useGame();
  const deals = parliament(g).deals.filter((d) => d.status === 'open');
  if (!deals.length) return null;
  return (
    <div className="pl-deals">
      <div className="eyebrow">Promises you have made</div>
      <ul className="pl-plain">
        {deals.map((d) => {
          const c = g.characters.find((x) => x.id === d.charId);
          return (
            <li key={d.id}>
              <div className="grow">
                <strong>{c?.name ?? 'A colleague'}</strong>: {d.text.toLowerCase()}
                <span className="faint pl-small"> · due by the end of {d.dueYear}</span>
              </div>
              <Button size="sm" variant="secondary" onClick={() => honour(d.id)} disabled={g.capital < COST.honour}>
                Keep it · {COST.honour}
              </Button>
            </li>
          );
        })}
      </ul>
      <p className="faint pl-small">A promise left open past its date counts as broken: the MP turns on you and their faction hears about it.</p>
    </div>
  );
}

export function OutsideWhip() {
  const g = useGame();
  const p = parliament(g);
  if (!p.removed.length) return null;
  return (
    <div className="pl-deals">
      <div className="eyebrow">Outside the whip</div>
      <ul className="pl-plain">
        {p.removed.map((id) => {
          const c = g.characters.find((x) => x.id === id);
          return (
            <li key={id}>
              <div className="grow">
                <strong>{c?.name ?? id}</strong> <span className="faint pl-small">sits as an independent and votes against you</span>
              </div>
              <Button size="sm" variant="ghost" onClick={() => restore(id)}>
                Restore the whip
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------ what if

const WORD: Record<'up' | 'down' | 'flat', string> = { up: 'Rises', down: 'Falls', flat: 'Little change' };

function goodTone(indicator: string, dir: 'up' | 'down' | 'flat'): string {
  const meta = INDICATOR_META[indicator as IndicatorKey];
  if (!meta || dir === 'flat' || meta.good === 0) return '';
  return (dir === 'up' ? 1 : -1) * meta.good > 0 ? 'pos' : 'neg';
}

function WhatIfBody({ r }: { r: WhatIfResult }) {
  const rows = r.indicators.filter((i) => i.direction !== 'flat' || r.source === 'ai');
  return (
    <div className="col" style={{ gap: 12 }}>
      <p>{r.summary}</p>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <Tag tone={r.source === 'ai' ? 'accent' : 'neutral'}>{r.source === 'ai' ? 'Treasury estimate with engine numbers' : 'Engine projection only'}</Tag>
        <Tag>Confidence: {r.confidence}</Tag>
        <span className="faint pl-small">Three-year view against carrying on as now.</span>
      </div>
      {rows.length > 0 && (
        <table className="pl-table">
          <thead>
            <tr>
              <th>Indicator</th>
              <th>Versus current policy</th>
              <th className="num">Now → 3 yrs</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((i) => {
              const m = INDICATOR_META[i.indicator as IndicatorKey];
              return (
                <tr key={i.indicator}>
                  <td>
                    <strong>{m?.label ?? i.indicator}</strong>
                    <div className="faint pl-small">{i.note}</div>
                  </td>
                  <td className={goodTone(i.indicator, i.direction)}>
                    {WORD[i.direction]}
                    {i.direction !== 'flat' ? `, ${i.size}` : ''}
                  </td>
                  <td className="num">{i.now !== undefined && i.in3 !== undefined ? `${i.now.toFixed(m.decimals)} → ${i.in3.toFixed(m.decimals)}` : '–'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {r.groups.length > 0 && (
        <div>
          <div className="eyebrow">Who notices</div>
          <ul className="pl-plain">
            {r.groups.map((x) => (
              <li key={x.group}>
                <strong>{GROUP_LABELS[x.group as GroupKey] ?? x.group}</strong>
                <span className={x.direction === 'up' ? 'pos' : x.direction === 'down' ? 'neg' : 'faint'}>
                  {' '}
                  {x.direction === 'up' ? 'gain' : x.direction === 'down' ? 'lose' : 'unmoved'}, {x.size}
                </span>
                <span className="faint pl-small"> · {x.note}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {r.risks.length > 0 && (
        <div>
          <div className="eyebrow">Risks</div>
          <ul className="pl-plain">
            {r.risks.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function WhatIfPanel() {
  const g = useGame();
  const [busy, setBusy] = useState(false);
  const st = whatIfStatus(g);
  const result = parliament(g).whatIf;
  const shown = result && result.key === packageKey(g) ? result.result : null;
  const run = async () => {
    setBusy(true);
    try {
      await requestWhatIf();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel eyebrow="Before you sign" title="What if?">
      <p className="muted pl-small" style={{ marginBottom: 10 }}>
        Ask for a preview of what this package is likely to do. {st.left > 0 ? `You have ${st.left} of ${COST.whatIfFree} free previews left this term.` : `Your ${COST.whatIfFree} free previews this term are used. Each further preview costs ${COST.whatIf} political capital.`} Asking again about the same package is free.
      </p>
      {!shown && (
        <Button variant="secondary" icon="scales" onClick={run} loading={busy} disabled={!st.canAfford}>
          {st.free ? 'Preview effects' : `Preview effects · ${COST.whatIf} capital`}
        </Button>
      )}
      {!shown && !st.canAfford && <p className="neg pl-small">Not enough political capital.</p>}
      {shown && <WhatIfBody r={shown} />}
      {shown && busy && <p className="faint pl-small">The Treasury is adding its own estimate.</p>}
    </Panel>
  );
}

// ------------------------------------------------------------------ record

export function VotingRecord() {
  const g = useGame();
  const p = parliament(g);
  return (
    <Panel eyebrow="Your term so far" title="Voting record">
      {p.history.length === 0 ? (
        <p className="faint pl-small">No votes yet. Each year’s programme is put to the house and recorded here.</p>
      ) : (
        <table className="pl-record">
          <thead>
            <tr>
              <th>Year</th>
              <th className="num">Yes–No</th>
              <th>Result</th>
              <th className="num">Rebels</th>
            </tr>
          </thead>
          <tbody>
            {p.history.slice(0, 6).map((h) => (
              <tr key={h.year}>
                <td className="num">{h.year}</td>
                <td className="num">
                  {h.yes}–{h.no}
                </td>
                <td className={h.passed ? 'pos' : 'neg'}>
                  {h.passed ? 'Passed' : 'Defeated'}
                  {h.forced ? ', whipped' : ''}
                </td>
                <td className="num">{h.rebels}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <DealsList />
      <OutsideWhip />
    </Panel>
  );
}

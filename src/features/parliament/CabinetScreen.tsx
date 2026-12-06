import { useEffect, useState } from 'react';
import type { Character } from '../../../shared/types';
import { go, update, useGame } from '../../game/store';
import { Bar } from '../../ui/charts';
import { Button, Empty, Panel, Tag } from '../../ui/kit';
import { Portrait } from '../art/Portrait';
import { reshuffleTo } from './actions';
import { CapitalMeter, DealsList, OutsideWhip } from './components';
import { COST, PORTFOLIOS, factionName, isMinister, loyaltyOf, ministerFor, partyMembers, portfolioTitle, profile, ensureGovernment, type PortfolioKey } from './engine';
import './parliament.css';

const tone = (n: number): 'pos' | 'neg' | 'neutral' => (n >= 60 ? 'pos' : n < 35 ? 'neg' : 'neutral');
const perfWord = (n: number) => (n >= 35 ? 'Strong' : n >= 12 ? 'Good' : n > -12 ? 'Steady' : n > -35 ? 'Poor' : 'Failing');

export function CabinetScreen() {
  const g = useGame();
  const [target, setTarget] = useState<PortfolioKey | null>(null);
  const t = g.country.titles;

  useEffect(() => {
    if (g.gov.inPower && !g.cabinet.length) update((s) => ensureGovernment(s));
  }, []);

  if (!g.gov.inPower || g.rung !== 'head') {
    return (
      <div className="page">
        <Empty>You do not run a cabinet. When you govern, the people you appoint appear here.</Empty>
      </div>
    );
  }
  const candidates = partyMembers(g)
    .filter((c) => !isMinister(g, c.id))
    .sort((a, b) => profile(g, b).competence - profile(g, a).competence);
  return (
    <div className="page pl">
      <div className="page-head">
        <div>
          <div className="eyebrow">{t.headOfGov}’s office</div>
          <h1>{t.cabinet}</h1>
          <p className="sub">Ministers deliver or fail quietly in the background. A weak minister costs you in their department's numbers, a disloyal one leaks, and a sacked one remembers.</p>
        </div>
        <Button variant="ghost" icon="back" onClick={() => go('decisions')}>
          Back to decisions
        </Button>
      </div>
      <div className="grid g-main">
        <div className="col" style={{ gap: 'var(--gap)' }}>
          {PORTFOLIOS.map((p) => {
            const m = ministerFor(g, p.key);
            const c = m && g.characters.find((x) => x.id === m.characterId);
            const open = target === p.key;
            return (
              <Panel key={p.key} eyebrow={`Matters for ${p.area}`} title={portfolioTitle(g, p.key)}>
                {m && c ? (
                  <div className="col" style={{ gap: 10 }}>
                    <div className="row" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                      <Portrait id={c.id} name={c.name} kind="minister" role={p.area} color={g.parties.find((x) => x.id === c.partyId)?.color} size={44} />
                      <strong>{c.name}</strong>
                      {factionName(g, c.factionId) && <span className="faint pl-small">{factionName(g, c.factionId)}</span>}
                      <Tag tone={m.performance >= 12 ? 'pos' : m.performance <= -12 ? 'neg' : 'neutral'}>Delivery: {perfWord(m.performance)}</Tag>
                      <span className="faint pl-small">in post since {m.appointedYear}</span>
                    </div>
                    <div className="pl-stats">
                      <Stat label="Competence" value={m.competence} />
                      <Stat label="Loyalty" value={loyaltyOf(c)} />
                      <Stat label="Ambition" value={c.ambition} invert />
                    </div>
                    <p className="muted pl-small">
                      {m.strength}. {m.weakness}.
                    </p>
                  </div>
                ) : (
                  <p className="neg">No minister in post. The department is drifting and it shows in the numbers.</p>
                )}
                <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
                  <Button size="sm" variant="secondary" onClick={() => setTarget(open ? null : p.key)} aria-expanded={open}>
                    {open ? 'Close' : m ? 'Reshuffle' : 'Appoint'}
                  </Button>
                  {m && (
                    <Button size="sm" variant="danger" disabled={g.capital < COST.sack} onClick={() => reshuffleTo(p.key, null)}>
                      Sack · {COST.sack} capital
                    </Button>
                  )}
                </div>
                {open && (
                  <div className="pl-candidates">
                    <p className="faint pl-small">{m ? `Replacing ${c?.name} costs ${COST.reshuffle} political capital and they will not forget it.` : 'Filling an empty post is free.'}</p>
                    {candidates.length === 0 && <p className="faint">Nobody is left on the backbenches.</p>}
                    {candidates.map((x) => (
                      <Candidate key={x.id} c={x} cost={m ? COST.reshuffle : 0} onPick={() => { reshuffleTo(p.key, x.id); setTarget(null); }} />
                    ))}
                  </div>
                )}
              </Panel>
            );
          })}
        </div>
        <div className="col gv-sticky" style={{ gap: 'var(--gap)' }}>
          <Panel eyebrow="Your standing" title="What you can spend">
            <CapitalMeter />
          </Panel>
          <Panel eyebrow="Backroom" title="Promises and rebels">
            <DealsList />
            <OutsideWhip />
            {g.gov.partyUnity < 50 && <p className="muted pl-small">Party unity is {Math.round(g.gov.partyUnity)}. Below 45, rebellions grow.</p>}
            <p className="faint pl-small">Open promises and rebels show up in the vote review before each signing.</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, invert }: { label: string; value: number; invert?: boolean }) {
  const colour = invert ? (value > 70 ? 'var(--neg)' : 'var(--text-2)') : tone(value) === 'pos' ? 'var(--pos)' : tone(value) === 'neg' ? 'var(--neg)' : 'var(--text-2)';
  return (
    <div className="pl-stat">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="eyebrow">{label}</span>
        <span className="num pl-small">{Math.round(value)}</span>
      </div>
      <Bar value={value} max={100} color={colour} height={6} />
    </div>
  );
}

function Candidate({ c, cost, onPick }: { c: Character; cost: number; onPick: () => void }) {
  const g = useGame();
  const pr = profile(g, c);
  return (
    <div className="pl-candidate">
      <Portrait id={c.id} name={c.name} kind="politician" role={c.title} color={g.parties.find((x) => x.id === c.partyId)?.color} size={40} />
      <div className="grow">
        <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
          <strong>{c.name}</strong>
          <span className="faint pl-small">{factionName(g, c.factionId) ?? 'No faction'}</span>
        </div>
        <div className="faint pl-small num">
          Competence {pr.competence} · Loyalty {loyaltyOf(c)} · Ambition {c.ambition}
        </div>
        <div className="muted pl-small">
          {pr.strength}. {pr.weakness}.
        </div>
      </div>
      <Button size="sm" variant="primary" onClick={onPick} disabled={g.capital < cost}>
        {cost ? `Appoint · ${cost}` : 'Appoint'}
      </Button>
    </div>
  );
}

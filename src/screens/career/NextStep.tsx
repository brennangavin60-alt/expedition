import { acknowledgeByElection, careerGoal } from '../../game/career';
import { core } from '../../game/coreState';
import { partyById } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { useGame } from '../../game/store';
import { Bar } from '../../ui/charts';
import { Button, Modal, Tag } from '../../ui/kit';
import './career.css';

/** The one thing to work on now, one number to watch, and the way forward once the actions are spent. */
export function NextStep({ g, busy, onEnd }: { g: GameState; busy: boolean; onEnd: () => void }) {
  const goal = careerGoal(g);
  const m = goal.meter;
  const left = g.career.ap;
  const pct = m ? Math.min(100, (m.value / Math.max(1, m.target)) * 100) : 0;
  const decimals = m?.decimals ?? 0;
  return (
    <section className="cr-next" aria-label="Next step">
      <div className="cr-next-main">
        <div className="eyebrow">Next step{goal.seasons !== undefined ? ` · ${goal.seasons === 0 ? 'this season' : `${goal.seasons} season${goal.seasons === 1 ? '' : 's'} to go`}` : ''}</div>
        <h2 className="cr-next-title">{goal.title}</h2>
        <p className="muted cr-next-detail">{goal.detail}</p>
      </div>
      {m && (
        <div className="cr-next-meter" aria-label={`${m.label}: ${m.value.toFixed(decimals)} of ${m.target}`}>
          <div className="spread">
            <span className="faint">{m.label}</span>
            <span className="num">
              {m.value.toFixed(decimals)} <span className="faint">/ {m.target}</span>
            </span>
          </div>
          <Bar value={pct} height={8} color={pct >= 100 ? 'var(--pos)' : 'var(--accent)'} />
        </div>
      )}
      <div className="cr-next-cta">
        {left > 0 ? (
          <span className="muted">
            <span className="num">{left}</span> action point{left === 1 ? '' : 's'} left. Spend them, then end the season.
          </span>
        ) : (
          <>
            <span className="muted">No action points left.</span>
            <Button variant="primary" iconRight="chevron" onClick={onEnd} disabled={busy}>
              End season
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

/** Result of a by-election the player contested, kept in the save until closed. */
export function ByElectionModal() {
  const g = useGame();
  const r = g ? core(g).byElection : undefined;
  if (!r || !g) return null;
  const top = r.shares[0]?.share ?? 1;
  return (
    <Modal
      open
      onClose={acknowledgeByElection}
      title={r.seat}
      width={560}
      footer={
        <Button variant="primary" iconRight="chevron" onClick={acknowledgeByElection}>
          Continue
        </Button>
      }
    >
      <div className="col" style={{ gap: 16 }}>
        <p className={`cr-verdict ${r.won ? 'is-won' : 'is-lost'}`}>{!r.selected ? 'The party chose someone else.' : r.won ? 'You are elected.' : 'You were not elected.'}</p>
        <p className="muted" style={{ margin: 0 }}>
          {r.detail}
        </p>
        {r.shares.length > 0 && (
          <ul className="cr-blocs" aria-label="Vote shares in the by-election">
            {r.shares.map((s, i) => {
              const p = partyById(g, s.partyId);
              return (
                <li key={s.partyId}>
                  <span className="grow">
                    <strong>{p?.name ?? s.partyId}</strong> {s.partyId === g.playerPartyId && <Tag tone="party">You</Tag>} {i === 0 && <Tag tone="accent">Won</Tag>}
                  </span>
                  <span className="num">{s.share.toFixed(1)}%</span>
                  <Bar value={(s.share / top) * 100} height={6} color={s.partyId === g.playerPartyId ? 'var(--party)' : 'var(--text-3)'} />
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Modal>
  );
}

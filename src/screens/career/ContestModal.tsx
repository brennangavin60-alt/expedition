import { useEffect, useState } from 'react';
import { routeAfterContest } from '../../game/career';
import { core } from '../../game/coreState';
import { useHoldConfidence } from '../../features/scenes/chamber/division';
import { acknowledgeConfidence } from '../../game/flow';
import { playerParty } from '../../game/selectors';
import { update, useGame } from '../../game/store';
import { Bar } from '../../ui/charts';
import { Button, Modal, Tag } from '../../ui/kit';
import '../gov/gov.css';
import './career.css';

const TITLES = {
  challenge: 'Leadership challenge',
  defence: 'Leadership challenge against you',
  vacancy: 'Leadership election',
} as const;

/**
 * Leadership result. It reads the result from the save (core(g).contest), so it appears on whichever screen the
 * game lands on and stays until the player closes it.
 */
export function ContestModal() {
  const g = useGame();
  const result = g ? core(g).contest : undefined;
  const [shown, setShown] = useState(false);

  useEffect(() => {
    setShown(false);
    if (!result) return;
    const id = setTimeout(() => setShown(true), 80);
    return () => clearTimeout(id);
  }, [result]);

  if (!result || !g) return null;
  const party = playerParty(g);
  const winner = result.candidates.find((c) => c.id === result.winnerId);
  const verdict = result.playerWon
    ? result.kind === 'defence'
      ? 'You have seen off the challenge.'
      : `You are the new leader of ${party.name}.`
    : result.kind === 'defence'
      ? `${winner?.name ?? 'The challenger'} has taken the leadership of ${party.name}.`
      : `${winner?.name ?? 'The leader'} wins. Your bid has failed.`;

  const close = () => {
    update((s) => {
      delete core(s).contest;
    });
    routeAfterContest();
  };

  return (
    <Modal
      open
      onClose={close}
      title={TITLES[result.kind]}
      width={640}
      footer={
        <Button variant="primary" iconRight="chevron" onClick={close}>
          Continue
        </Button>
      }
    >
      <div className="col" style={{ gap: 18 }}>
        <p className={`cr-verdict ${result.playerWon ? 'is-won' : 'is-lost'}`}>{verdict}</p>
        <p className="muted cr-contest-note">The vote is weighted equally between elected members and the party membership.</p>
        <div className="col" style={{ gap: 18 }}>
          {result.candidates.map((c) => {
            const won = c.id === result.winnerId;
            return (
              <article key={c.id} className={`cr-cand ${won ? 'is-winner' : ''}`}>
                <div className="spread">
                  <div className="row" style={{ gap: 8 }}>
                    <strong>{c.name}</strong>
                    {c.isPlayer && <Tag tone="party">You</Tag>}
                    {won && <Tag tone="accent">Winner</Tag>}
                  </div>
                  <span className="num cr-cand-total">{shown ? c.total.toFixed(1) : '0.0'}%</span>
                </div>
                <div className="cr-cand-row">
                  <span className="faint">{g.country.titles.member}s</span>
                  <Bar value={shown ? c.mps : 0} color={won ? 'var(--party)' : 'var(--text-3)'} height={8} marker={50} />
                  <span className="num">{c.mps.toFixed(1)}%</span>
                </div>
                <div className="cr-cand-row">
                  <span className="faint">Members</span>
                  <Bar value={shown ? c.members : 0} color={won ? 'var(--party)' : 'var(--text-3)'} height={8} marker={50} />
                  <span className="num">{c.members.toFixed(1)}%</span>
                </div>
              </article>
            );
          })}
        </div>
        {!!result.consequences?.length && (
          <div className="cr-conseq">
            <div className="eyebrow">What changes</div>
            <ul>
              {result.consequences.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Modal>
  );
}

/** Motion of no confidence result, kept in the save until the player has seen it. */
export function ConfidenceModal() {
  const g = useGame();
  const r = g ? core(g).confidence : undefined;
  // the chamber counts the vote first; the result follows once it has landed
  const hold = useHoldConfidence(g);
  if (!r || !g || hold) return null;
  const margin = Math.abs(r.yes - r.no);
  return (
    <Modal
      open
      onClose={acknowledgeConfidence}
      title="Motion of no confidence"
      width={620}
      footer={
        <Button variant="primary" iconRight="chevron" onClick={acknowledgeConfidence}>
          {r.survived ? 'Back to work' : 'To the election'}
        </Button>
      }
    >
      <div className="col" style={{ gap: 16 }}>
        <p className={`cr-verdict ${r.survived ? 'is-won' : 'is-lost'}`}>{r.survived ? 'The government survives.' : 'The government has fallen.'}</p>
        <div className="gv-vote">
          <div>
            <div className="eyebrow">For the government</div>
            <div className="num gv-big pos">{r.yes}</div>
          </div>
          <div>
            <div className="eyebrow">Against</div>
            <div className="num gv-big neg">{r.no}</div>
          </div>
          <div>
            <div className="eyebrow">Margin</div>
            <div className="num gv-big">{margin}</div>
          </div>
        </div>
        <ul className="cr-blocs" aria-label="Where the government's votes came from">
          {r.blocs.map((b) => (
            <li key={b.label}>
              <span className="grow">
                <strong>{b.label}</strong>
                {b.note && <span className="faint cr-small"> {b.note}</span>}
              </span>
              <span className="num">
                {b.yes} of {b.seats}
              </span>
              <Bar value={b.seats ? (b.yes / b.seats) * 100 : 0} height={6} color={b.yes < b.seats ? 'var(--neg)' : 'var(--pos)'} />
            </li>
          ))}
        </ul>
        <div className="cr-conseq">
          <div className="eyebrow">What changes</div>
          <ul>
            {r.consequences.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}

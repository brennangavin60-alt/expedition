import { useEffect, useState } from 'react';
import { routeAfterContest } from '../../game/career';
import type { ContestResult } from '../../game/flow';
import { playerParty } from '../../game/selectors';
import { useGame } from '../../game/store';
import { Bar } from '../../ui/charts';
import { Button, Modal, Tag } from '../../ui/kit';
import './career.css';

const TITLES: Record<ContestResult['kind'], string> = {
  challenge: 'Leadership challenge',
  defence: 'Leadership challenge against you',
  vacancy: 'Leadership election',
};

export function ContestModal({ result, onClose }: { result: ContestResult | null; onClose: () => void }) {
  const g = useGame();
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
    onClose();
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
      </div>
    </Modal>
  );
}

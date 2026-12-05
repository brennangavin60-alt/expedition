import { useState } from 'react';
import {
  CHALLENGE_MIN,
  challengeLeader,
  challengeStatus,
  defendLeadership,
  joinFaction,
  leaderPurpose,
  meetCharacter,
} from '../../game/career';
import type { ContestResult } from '../../game/flow';
import { pollX } from '../../game/polls';
import { latestPoll, leaderOf, playerParty, rivals, tickLabel } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { useGame } from '../../game/store';
import { Bar, LineChart } from '../../ui/charts';
import { PartyChip, PartyLogo } from '../../ui/emblems';
import { Icon } from '../../ui/Icon';
import { Button, Delta, Empty, Modal, Panel, Tag } from '../../ui/kit';
import type { Character } from '../../../shared/types';
import { ContestModal } from './ContestModal';
import './career.css';

const pct = (v: number) => `${Math.round(v)}%`;

const relWord = (v: number) => (v >= 40 ? 'Close' : v >= 15 ? 'Warm' : v > -15 ? 'Neutral' : v > -40 ? 'Cool' : 'Hostile');

export function PartyScreen() {
  const g = useGame();
  const pp = playerParty(g);
  const [contest, setContest] = useState<ContestResult | null>(null);
  const [confirm, setConfirm] = useState(false);
  const leader = leaderOf(g, g.playerPartyId);
  const isLeader = g.rung === 'leader' || g.rung === 'head';
  const poll = latestPoll(g)[g.playerPartyId] ?? 0;
  const seats = g.gov.seats[g.playerPartyId] ?? pp.seats;
  const ally = g.characters.find((c) => c.id === 'ally-1' && c.active);
  const rivalList = rivals(g).sort((a, b) => b.ambition - a.ambition);

  return (
    <div className="page cr">
      <div className="page-head">
        <div className="row" style={{ gap: 14 }}>
          {pp.logo ? <PartyLogo spec={pp.logo} size={48} /> : <PartyChip color={pp.color} short={pp.short} size="md" />}
          <div>
            <div className="eyebrow">{isLeader ? 'You lead' : 'Your party'}</div>
            <h1>{pp.name}</h1>
            <p className="sub">{pp.manifesto ?? pp.blurb}</p>
          </div>
        </div>
        <div className="cr-party-stats">
          <div className="cr-party-stat">
            <span className="eyebrow">Poll</span>
            <span className="num cr-party-v">{poll.toFixed(1)}%</span>
          </div>
          <div className="cr-party-stat">
            <span className="eyebrow">Seats</span>
            <span className="num cr-party-v">{seats}</span>
          </div>
          <div className="cr-party-stat">
            <span className="eyebrow">Leader</span>
            <span className="cr-party-v cr-party-name">{isLeader ? g.player.name : leader?.name ?? 'Vacant'}</span>
          </div>
          <div className="cr-party-stat">
            <span className="eyebrow">Now</span>
            <span className="num cr-party-v">{tickLabel(g)}</span>
          </div>
        </div>
      </div>

      <div className="grid g-main">
        <div className="col" style={{ gap: 'var(--gap)', minWidth: 0 }}>
          <StandingPanel g={g} />
          <FactionsPanel g={g} />
          <Panel eyebrow="Ambitious and watching" title="Rivals and allies">
            <div className="col" style={{ gap: 0 }}>
              {rivalList.length === 0 && !ally && <Empty>No one in the party is watching you yet.</Empty>}
              {rivalList.map((c) => (
                <CharacterRow key={c.id} g={g} c={c} purpose="Find out whether they will back you, stand against you or stay out of it, and what it would cost" showAmbition />
              ))}
              {ally && <CharacterRow g={g} c={ally} purpose="Ask for their help and find out what the parliamentary party is really saying" />}
            </div>
          </Panel>
        </div>

        <div className="col" style={{ gap: 'var(--gap)', minWidth: 0 }}>
          {!isLeader && leader && <LeaderCard g={g} c={leader} />}
          <LeadershipPanel g={g} isLeader={isLeader} onChallenge={() => setConfirm(true)} onDefend={() => setContest(defendLeadership())} />
        </div>
      </div>

      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`Challenge ${leader?.name ?? 'the leader'}?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(false)}>
              Not yet
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirm(false);
                setContest(challengeLeader());
              }}
            >
              Launch the challenge
            </Button>
          </>
        }
      >
        <div className="col" style={{ gap: 10 }}>
          <p className="muted" style={{ margin: 0 }}>
            Half the vote is elected members, half is the membership. A failed bid costs 20 points of party favour and some support among elected members.
          </p>
          <div className="spread">
            <span>Estimated share of the vote</span>
            <span className="num">{challengeStatus(g).odds}%</span>
          </div>
        </div>
      </Modal>

      <ContestModal result={contest} onClose={() => setContest(null)} />
    </div>
  );
}

// ------------------------------------------------------------------ standing

function StandingPanel({ g }: { g: GameState }) {
  const c = g.career;
  const hist = g.memberSupportHistory;
  const mp = g.rung === 'leader' || g.rung === 'head' || c.parliamentSeat;
  const rows = [
    { label: 'Party members', v: c.memberSupport, prev: hist.length > 1 ? hist[hist.length - 2].members : undefined, show: true },
    { label: `Elected members (${g.country.titles.member}s)`, v: c.mpSupport, prev: hist.length > 1 ? hist[hist.length - 2].mps : undefined, show: mp },
  ];
  const x = (t: number) => Math.round(pollX(g, t) * 2) / 2;
  const points = (k: 'members' | 'mps') => {
    const m = new Map<number, number>();
    for (const h of hist) m.set(x(h.t), h[k]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([px, y]) => ({ x: px, y }));
  };
  const mSeries = points('members');
  return (
    <Panel eyebrow="Support for you" title="Your standing in the party">
      <div className="col" style={{ gap: 14 }}>
        {rows.map((r) => (
          <div key={r.label} className="cr-stand">
            <div className="spread">
              <span className={r.show ? '' : 'faint'}>{r.label}</span>
              {r.show ? (
                <span className="row" style={{ gap: 8 }}>
                  {r.prev !== undefined && <Delta value={r.v - r.prev} hideZero />}
                  <span className="num">{pct(r.v)}</span>
                </span>
              ) : (
                <span className="faint cr-small">Not elected yet</span>
              )}
            </div>
            <Bar value={r.show ? r.v : 0} color="var(--party)" marker={50} height={8} />
          </div>
        ))}
        <div className="cr-stand">
          <div className="spread">
            <span>Standing with the leadership</span>
            <span className="num">{Math.round(c.partyFavour)}</span>
          </div>
          <Bar value={c.partyFavour} color="var(--accent)" height={8} />
        </div>
        {mSeries.length > 1 && (
          <LineChart
            series={[
              { id: 'members', label: 'Members', color: 'var(--party)', points: mSeries },
              ...(mp ? [{ id: 'mps', label: `${g.country.titles.member}s`, color: 'var(--accent)', points: points('mps') }] : []),
            ]}
            height={140}
            yFormat={pct}
            xFormat={(v) => String(Math.floor(v)) + (v % 1 ? 'b' : '')}
            yDomain={[0, 100]}
            refLine={{ y: 50, label: 'Majority' }}
          />
        )}
        <p className="faint cr-small" style={{ margin: 0, maxWidth: '70ch' }}>
          Leadership contests are decided half by members and half by elected members. Both need to be above {CHALLENGE_MIN}% before a challenge is credible, and above half to win it.
        </p>
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ factions

function FactionsPanel({ g }: { g: GameState }) {
  const c = g.career;
  if (c.path === 'found') {
    return (
      <Panel eyebrow="Blocs" title="Factions">
        <Empty>A new party has no factions yet. They will form around you and your first rivals.</Empty>
      </Panel>
    );
  }
  return (
    <Panel eyebrow="Blocs" title="Factions">
      <div className="col" style={{ gap: 14 }}>
        {g.factions.map((f) => {
          const lead = g.characters.find((x) => x.id === f.leaderId);
          const mine = c.factionId === f.id;
          return (
            <div key={f.id} className="cr-faction">
              <div className="spread">
                <div className="row" style={{ gap: 8 }}>
                  <strong>{f.name}</strong>
                  {mine && <Tag tone="party">Your faction</Tag>}
                </div>
                {!mine && (
                  <Button size="sm" variant="secondary" disabled={c.ap < 1 || g.phase !== 'career'} onClick={() => joinFaction(f.id)}>
                    {c.factionId ? 'Switch' : 'Join'} (1 AP)
                  </Button>
                )}
              </div>
              <span className="muted cr-small">{f.stance}</span>
              <div className="cr-faction-row">
                <span className="faint cr-small">Share</span>
                <Bar value={f.strength * 100} color="var(--party)" height={5} />
                <span className="num cr-small">{Math.round(f.strength * 100)}%</span>
              </div>
              {lead && (
                <span className="faint cr-small">
                  Led by {lead.name}. {relWord(lead.relationship)} towards you.
                </span>
              )}
            </div>
          );
        })}
        {g.phase !== 'career' && <span className="faint cr-small">Joining a faction is a career-phase action.</span>}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ characters

function CharacterRow({ g, c, purpose, showAmbition }: { g: GameState; c: Character; purpose: string; showAmbition?: boolean }) {
  const memo = c.memory.slice(-2);
  return (
    <article className="cr-char">
      <div className="spread">
        <div className="col" style={{ gap: 1 }}>
          <strong>{c.name}</strong>
          <span className="faint cr-small">{c.title}</span>
        </div>
        <Button size="sm" variant="secondary" icon="handshake" disabled={g.career.ap < 1} onClick={() => meetCharacter(c.id, purpose, 'party')}>
          Meet (1 AP)
        </Button>
      </div>
      <p className="muted cr-small" style={{ margin: 0 }}>
        {c.personality}
      </p>
      <div className="cr-char-bars">
        <div className="cr-faction-row">
          <span className="faint cr-small">Towards you</span>
          <Bar value={c.relationship + 100} max={200} color="var(--party)" height={5} marker={100} />
          <span className="cr-small">{relWord(c.relationship)}</span>
        </div>
        {showAmbition && (
          <div className="cr-faction-row">
            <span className="faint cr-small">Ambition</span>
            <Bar value={c.ambition} color={c.ambition > 70 ? 'var(--neg)' : 'var(--text-2)'} height={5} />
            <span className="num cr-small">{Math.round(c.ambition)}</span>
          </div>
        )}
      </div>
      {memo.length > 0 && (
        <ul className="cr-memory">
          {memo.map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

function LeaderCard({ g, c }: { g: GameState; c: Character }) {
  return (
    <Panel eyebrow="The leader" title={c.name}>
      <div className="col" style={{ gap: 12 }}>
        <span className="faint cr-small">{c.title}</span>
        <p className="muted" style={{ margin: 0 }}>
          {c.personality}
        </p>
        <div className="cr-faction-row">
          <span className="faint cr-small">Towards you</span>
          <Bar value={c.relationship + 100} max={200} color="var(--party)" height={5} marker={100} />
          <span className="cr-small">{relWord(c.relationship)}</span>
        </div>
        {c.memory.length > 0 && (
          <div className="col" style={{ gap: 4 }}>
            <span className="eyebrow">What they remember</span>
            <ul className="cr-memory">
              {c.memory.slice(-3).map((m, i) => (
                <li key={i}>{m}</li>
              ))}
            </ul>
          </div>
        )}
        <div className="row">
          <Button variant="secondary" icon="users" disabled={g.career.ap < 1} onClick={() => meetCharacter(c.id, leaderPurpose(g), 'party')}>
            Request a meeting (1 AP)
          </Button>
        </div>
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ leadership

function LeadershipPanel({ g, isLeader, onChallenge, onDefend }: { g: GameState; isLeader: boolean; onChallenge: () => void; onDefend: () => void }) {
  const st = challengeStatus(g);
  const top = rivals(g).sort((a, b) => b.ambition - a.ambition)[0];

  if (isLeader) {
    return (
      <Panel eyebrow="Leadership" title="Holding the leadership">
        <div className="col" style={{ gap: 12 }}>
          {g.gov.challengeDue ? (
            <div className="cr-callout is-neg">
              <Icon name="alert" size={18} />
              <div className="grow">
                <strong>{top?.name ?? 'A senior colleague'} has the signatures.</strong>
                <div className="muted cr-small">A challenge is formally tabled. Defend your record to members and elected members.</div>
              </div>
            </div>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              No challenge has been tabled. {top ? `${top.name} is the most ambitious figure in the party (${Math.round(top.ambition)} out of 100) and will move if you look weak.` : ''}
            </p>
          )}
          <div className="spread cr-small">
            <span className="faint">Members</span>
            <span className="num">{pct(g.career.memberSupport)}</span>
          </div>
          <div className="spread cr-small">
            <span className="faint">Elected members</span>
            <span className="num">{pct(g.career.mpSupport)}</span>
          </div>
          {g.gov.challengeDue && (
            <Button variant="primary" onClick={onDefend}>
              Defend the leadership
            </Button>
          )}
        </div>
      </Panel>
    );
  }

  const checks = [
    { ok: g.career.parliamentSeat && ['backbencher', 'frontbench', 'minister'].includes(g.rung), text: `A seat in ${g.country.titles.legislatureShort}` },
    { ok: g.career.mpSupport >= CHALLENGE_MIN, text: `${CHALLENGE_MIN}% of elected members (now ${Math.round(g.career.mpSupport)}%)` },
    { ok: g.career.memberSupport >= CHALLENGE_MIN, text: `${CHALLENGE_MIN}% of members (now ${Math.round(g.career.memberSupport)}%)` },
  ];
  return (
    <Panel eyebrow="Leadership" title="Challenge for the leadership">
      <div className="col" style={{ gap: 12 }}>
        <ul className="cr-checks">
          {checks.map((c) => (
            <li key={c.text} className={c.ok ? 'is-ok' : ''}>
              <Icon name={c.ok ? 'check' : 'minus'} size={14} />
              <span>{c.text}</span>
            </li>
          ))}
        </ul>
        <div className="spread cr-small">
          <span className="faint">Estimated share of the vote</span>
          <span className="row" style={{ gap: 8 }}>
            <span className="num">{st.odds}%</span>
            <Tag tone={st.odds >= 52 ? 'pos' : st.odds < 34 ? 'neg' : 'neutral'}>{st.label}</Tag>
          </span>
        </div>
        <Button variant="danger" icon="trophy" disabled={!st.ok} onClick={onChallenge}>
          Challenge for the leadership (2 AP)
        </Button>
        {!st.ok && st.reason && <span className="faint cr-small">{st.reason}.</span>}
        <p className="faint cr-small" style={{ margin: 0 }}>
          A failed challenge costs 20 points of party favour. Build support among members and elected members first.
        </p>
      </div>
    </Panel>
  );
}

import type { Party } from '../../../shared/types';
import { startQuestions } from '../../game/conv';
import { latestPoll, leaderOf, majorityNeeded, partyById, playerParty } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { go, useGame } from '../../game/store';
import { Bar, Hemicycle, SeatBar } from '../../ui/charts';
import { PartyChip, PartyLogo } from '../../ui/emblems';
import { Button, Empty, Panel, Tag } from '../../ui/kit';
import { VotingRecord } from '../../features/parliament/components';
import { independentSeats } from '../../features/parliament/engine';
import './house.css';

const OTHERS_COLOUR = 'var(--text-3)';

function PartyMark({ p, size = 28 }: { p: Party; size?: number }) {
  return p.logo ? <PartyLogo spec={p.logo} size={size} /> : <PartyChip color={p.color} short={p.short} size="sm" />;
}

export function ParliamentScreen() {
  const g = useGame();
  const t = g.country.titles;
  const total = g.country.seats;
  const maj = majorityNeeded(g);
  const polls = latestPoll(g);
  const ordered = [...g.parties].sort((a, b) => a.econ - b.econ);

  const parts = ordered.map((p) => ({ id: p.id, label: p.short, color: p.color, seats: g.gov.seats[p.id] ?? 0 }));
  const known = new Set(g.parties.map((p) => p.id));
  const others = Object.entries(g.gov.seats)
    .filter(([id]) => !known.has(id))
    .reduce((a, [, n]) => a + n, 0);
  if (others > 0) parts.push({ id: 'others', label: 'Others', color: OTHERS_COLOUR, seats: others });

  const govSeats = g.gov.governing.reduce((n, id) => n + (g.gov.seats[id] ?? 0), 0);
  const oppSeats = total - govSeats;
  const govParties = g.gov.governing.map((id) => partyById(g, id)).filter((p): p is Party => !!p);
  const partners = g.characters.filter((c) => c.active && c.role === 'coalition_partner');
  const questionsDue = g.gov.inPower && g.gov.questionsDoneYear !== g.year;
  const yearsToElection = g.gov.nextElectionYear - g.year;

  return (
    <div className="page house">
      <div className="page-head">
        <div>
          <h1>{t.legislature}</h1>
          <div className="sub">
            <span className="num">{total}</span> seats, <span className="num">{maj}</span> needed for a majority.{' '}
            {yearsToElection > 0 ? (
              <>
                Next election in <span className="num">{yearsToElection}</span> {yearsToElection === 1 ? 'year' : 'years'} ({g.gov.nextElectionYear}).
              </>
            ) : (
              <>An election is due now ({g.gov.nextElectionYear}).</>
            )}
          </div>
        </div>
      </div>

      {questionsDue && (
        <div className="house-cta">
          <div className="col" style={{ gap: 2 }}>
            <strong>{t.questions} is sitting</strong>
            <span className="muted">The opposition has questions on your record this year. Answer well and the press notices; dodge and it notices that too.</span>
          </div>
          <Button variant="primary" icon="mic" onClick={() => startQuestions({ returnTo: 'parliament' })}>
            Take {t.questions}
          </Button>
        </div>
      )}

      <div className="grid g-main">
        <Panel title="Seats in the house" eyebrow={g.country.system === 'presidential' ? 'Legislature' : 'Chamber, left to right'}>
          <Hemicycle parts={parts} total={total} size={460} />
          <div className="house-seatbar">
            <SeatBar parts={parts} total={total} majority={maj} height={16} />
          </div>
          <div className="house-tally">
            <div className="house-tally-box">
              <span className="eyebrow">Government</span>
              <span className="num house-tally-n">{govSeats}</span>
              <span className="muted">{govParties.map((p) => p.short).join(' + ') || 'None'}</span>
              <Tag tone={govSeats >= maj ? 'pos' : 'neg'}>{govSeats >= maj ? `Majority of ${govSeats - maj + 1}` : `${maj - govSeats} short of majority`}</Tag>
            </div>
            <div className="house-tally-box">
              <span className="eyebrow">Opposition</span>
              <span className="num house-tally-n">{oppSeats}</span>
              <span className="muted">{ordered.filter((p) => !g.gov.governing.includes(p.id) && (g.gov.seats[p.id] ?? 0) > 0).length} parties</span>
              <Tag>{oppSeats >= maj ? 'Could bring the house down' : 'Cannot win a vote alone'}</Tag>
            </div>
          </div>
          {independentSeats(g) > 0 && (
            <p className="faint house-note">
              Of the opposition, <span className="num">{independentSeats(g)}</span> seats belong to independents and small parties. They vote one by one, which is where a minority government finds its votes.
            </p>
          )}
        </Panel>

        <div className="col house-stack">
          {g.gov.inPower ? (
            <Panel title="Holding the government together" eyebrow="Stability">
              <div className="col" style={{ gap: 16 }}>
                <MeterRow label="Coalition stability" value={g.gov.coalitionStability} marker={30} note={g.gov.governing.length > 1 ? 'Below 30, partners start to walk.' : 'You govern without partners.'} />
                <MeterRow label="Party unity" value={g.gov.partyUnity} marker={45} note="Below 45, backbench rebellions grow." />
              </div>
            </Panel>
          ) : (
            <Panel title="Who runs the country" eyebrow="Government">
              <div className="col" style={{ gap: 6 }}>
                <div>
                  <strong>{g.gov.headName}</strong> <span className="muted">leads the government</span>
                </div>
                <div className="faint">{govParties.map((p) => p.name).join(', ')}</div>
              </div>
            </Panel>
          )}
          {g.gov.inPower && g.rung === 'head' && <VotingRecord />}
          <Panel title="Coalition partners" eyebrow="Red lines">
            {partners.length === 0 ? (
              <Empty>{g.gov.governing.length > 1 ? 'No partner profiles on file.' : 'No coalition partners.'}</Empty>
            ) : (
              <div className="col" style={{ gap: 14 }}>
                {partners.map((c) => {
                  const party = c.partyId ? partyById(g, c.partyId) : undefined;
                  return (
                    <div key={c.id} className="house-partner">
                      <div className="spread">
                        <span className="row" style={{ gap: 8 }}>
                          {party && <PartyMark p={party} />}
                          <span className="col" style={{ gap: 0 }}>
                            <strong>{c.name}</strong>
                            <span className="faint">{c.title}</span>
                          </span>
                        </span>
                        <span className={`num ${c.relationship > 10 ? 'pos' : c.relationship < -10 ? 'neg' : 'faint'}`}>{c.relationship > 0 ? '+' : ''}{c.relationship}</span>
                      </div>
                      {c.redLines && c.redLines.length > 0 ? (
                        <ul className="house-redlines">
                          {c.redLines.map((r) => (
                            <li key={r}>{r}</li>
                          ))}
                        </ul>
                      ) : (
                        <div className="faint">No stated red lines.</div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>
      </div>

      <div className="grid g-main">
        <Panel title="The parties" eyebrow="Seats and latest poll" pad={false}>
          <div className="house-table-wrap">
            <table className="house-table">
              <thead>
                <tr>
                  <th>Party</th>
                  <th>Leader</th>
                  <th className="r">Seats</th>
                  <th className="r">Poll</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {ordered.map((p) => {
                  const lead = leaderOf(g, p.id);
                  const isPlayer = p.id === g.playerPartyId;
                  const leaderName = isPlayer && (g.rung === 'leader' || g.rung === 'head') ? `${g.player.name} (you)` : lead?.name ?? '';
                  return (
                    <tr key={p.id} className={isPlayer ? 'is-player' : ''}>
                      <td>
                        <span className="row" style={{ gap: 10 }}>
                          <PartyMark p={p} />
                          <span>{p.name}</span>
                        </span>
                      </td>
                      <td className="muted">{leaderName || '\u2014'}</td>
                      <td className="r num">{g.gov.seats[p.id] ?? 0}</td>
                      <td className="r num">{polls[p.id] !== undefined ? `${polls[p.id].toFixed(1)}%` : '\u2014'}</td>
                      <td className="r">{g.gov.governing.includes(p.id) && <Tag tone="accent">Government</Tag>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
        <Compass g={g} />
      </div>

      <PastElections g={g} />
    </div>
  );
}

function MeterRow({ label, value, marker, note }: { label: string; value: number; marker: number; note: string }) {
  const tone = value < marker ? 'neg' : value < marker + 20 ? 'accent' : 'pos';
  return (
    <div className="col" style={{ gap: 6 }}>
      <div className="spread">
        <span>{label}</span>
        <span className={`num ${tone}`}>{Math.round(value)}</span>
      </div>
      <Bar value={value} color={value < marker ? 'var(--neg)' : 'var(--party)'} marker={marker} height={8} />
      <span className="faint house-note">{note}</span>
    </div>
  );
}

function Compass({ g }: { g: GameState }) {
  const S = 220;
  const pad = 14;
  const sx = (v: number) => pad + ((v + 100) / 200) * (S - pad * 2);
  const sy = (v: number) => pad + ((100 - v) / 200) * (S - pad * 2);
  const me = { x: sx(g.player.beliefs.economy), y: sy(g.player.beliefs.social) };
  return (
    <Panel title="Where they stand" eyebrow="Economy and social">
      <svg viewBox={`0 0 ${S} ${S}`} width="100%" style={{ display: 'block', maxWidth: 360, margin: '0 auto' }} role="img" aria-label="Party positions on economic and social axes">
        <rect x={pad} y={pad} width={S - pad * 2} height={S - pad * 2} fill="var(--bg-3)" stroke="var(--line-2)" />
        <line x1={S / 2} x2={S / 2} y1={pad} y2={S - pad} stroke="var(--line-2)" />
        <line x1={pad} x2={S - pad} y1={S / 2} y2={S / 2} stroke="var(--line-2)" />
        <text x={pad + 3} y={S / 2 - 3} className="chart-label">Left</text>
        <text x={S - pad - 3} y={S / 2 - 3} textAnchor="end" className="chart-label">Right</text>
        <text x={S / 2 + 4} y={pad + 10} className="chart-label">Conservative</text>
        <text x={S / 2 + 4} y={S - pad - 4} className="chart-label">Progressive</text>
        {g.parties.map((p) => {
          const seats = g.gov.seats[p.id] ?? 0;
          const r = 3.5 + Math.sqrt(seats / Math.max(1, g.country.seats)) * 12;
          const gov = g.gov.governing.includes(p.id);
          return (
            <g key={p.id}>
              <circle cx={sx(p.econ)} cy={sy(p.social)} r={r} fill={p.color} stroke={gov ? 'var(--text)' : 'var(--bg-3)'} strokeWidth={gov ? 1.5 : 1} />
              <text x={sx(p.econ)} y={sy(p.social) - r - 3} textAnchor="middle" className="chart-label" style={{ fill: 'var(--text)' }}>
                {p.short}
              </text>
            </g>
          );
        })}
        <rect x={me.x - 3.5} y={me.y - 3.5} width={7} height={7} transform={`rotate(45 ${me.x} ${me.y})`} fill="none" stroke="var(--accent)" strokeWidth={1.75} />
        <text x={me.x + 8} y={me.y + 3} className="chart-label" style={{ fill: 'var(--accent-text)' }}>
          You
        </text>
      </svg>
      <div className="faint house-note" style={{ marginTop: 8 }}>
        Circle size is seats. Outlined circles are in government. The diamond is your own record of beliefs.
      </div>
    </Panel>
  );
}

function PastElections({ g }: { g: GameState }) {
  const pp = playerParty(g);
  const rows = [...g.elections].filter((e) => e.kind !== 'confidence').reverse();
  return (
    <Panel title="Past elections" eyebrow="Your record">
      {rows.length === 0 ? (
        <Empty>No elections yet. The first result will be recorded here.</Empty>
      ) : (
        <div className="house-table-wrap">
          <table className="house-table">
            <thead>
              <tr>
                <th>Election</th>
                <th>Outcome</th>
                <th className="r">{pp.short} seats</th>
                <th className="r">{pp.short} share</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td>
                    <span className="col" style={{ gap: 2 }}>
                      <span>{e.label}</span>
                      <span className="faint">{e.kind === 'general' ? 'General' : e.kind === 'local' ? 'Local' : 'Leadership'}</span>
                    </span>
                  </td>
                  <td className="muted">{e.outcome}</td>
                  <td className="r num">{e.totalSeats ? `${e.seats[g.playerPartyId] ?? 0} / ${e.totalSeats}` : '\u2014'}</td>
                  <td className="r num">{e.shares[g.playerPartyId] !== undefined ? `${e.shares[g.playerPartyId].toFixed(1)}%` : '\u2014'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="row house-foot">
        <Button size="sm" variant="ghost" onClick={() => go('timeline')}>
          Full timeline
        </Button>
      </div>
    </Panel>
  );
}

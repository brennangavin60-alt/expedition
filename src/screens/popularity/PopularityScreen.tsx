import { useState } from 'react';
import { GROUP_KEYS, GROUP_LABELS } from '../../../shared/types';
import { startFocusGroup } from '../../game/conv';
import {
  approvalSeries,
  electionX,
  groupChange,
  groupHistory,
  mediaSentiment,
  partySeries,
  projectParty,
  projectSeats,
  projectedShares,
  refreshFeed,
} from '../../game/polls';
import { latestPoll, majorityNeeded, partyById, playerParty, tickLabel } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { update, useGame } from '../../game/store';
import { Bar, LineChart, SeatBar, Sparkline } from '../../ui/charts';
import { Button, Delta, Empty, Meter, Panel, Tag, Ticker, toast } from '../../ui/kit';
import { Slot } from '../../ui/slots';
import { WhyButton, WhyProvider } from '../../ui/why';
import './popularity.css';

const pct = (v: number) => `${v.toFixed(0)}%`;
const FOCUS_COST = 2;

export function PopularityScreen() {
  const g = useGame();
  const pp = playerParty(g);
  const governing = g.gov.inPower;
  return (
    <WhyProvider>
    <div className="page pop">
      <div className="page-head">
        <div>
          <h1>Popularity</h1>
          <div className="sub">
            Where {governing ? 'your government' : pp.name} stands with voters, your own party and the press. Polls are estimates with error bars, not results.
          </div>
        </div>
        <div className="row pop-head-meta">
          <span className="faint">{tickLabel(g)}</span>
          <Tag tone="party">{pp.short}</Tag>
        </div>
      </div>

      <div className="grid g-main">
        <div className="col pop-stack">
          <VotingIntention g={g} />
          <SeatProjection g={g} />
        </div>
        <div className="col pop-stack">
          <ApprovalPanel g={g} />
          <RatingsPanel g={g} />
        </div>
      </div>

      <div className="grid g-2">
        <GroupsPanel g={g} />
        <RegionsPanel g={g} />
      </div>

      <div className="grid g-2">
        <PartyStanding g={g} />
        <MediaPanel g={g} />
      </div>

      <div className="grid g-main">
        <FeedPanel g={g} />
        <FocusGroupPanel g={g} />
      </div>
      <Slot name="popularity.main" g={g} />
    </div>
    </WhyProvider>
  );
}

// ------------------------------------------------------------------ voting intention

function VotingIntention({ g }: { g: GameState }) {
  const latest = latestPoll(g);
  const shown = g.parties
    .filter((p) => p.id === g.playerPartyId || (latest[p.id] ?? 0) >= 2)
    .sort((a, b) => (latest[b.id] ?? 0) - (latest[a.id] ?? 0));
  const series = shown.map((p) => ({ id: p.id, label: p.short, color: p.color, points: partySeries(g, p.id), width: p.id === g.playerPartyId ? 2.5 : 1.75 })).filter((s) => s.points.length > 0);
  const top = [...shown].slice(0, 3);
  const bands = series.length ? top.map((p) => ({ color: p.color, points: projectParty(g, p.id).points })) : [];
  const enough = series.some((s) => s.points.length > 1);
  const xEnd = electionX(g);

  return (
    <Panel title="Voting intention" eyebrow="National poll, first preference" actions={<span className="faint">Election {g.gov.nextElectionYear}</span>}>
      {enough ? (
        <LineChart
          series={series}
          bands={bands}
          height={240}
          yFormat={pct}
          xFormat={(v) => String(v)}
          markers={[{ x: xEnd, label: 'Election' }]}
        />
      ) : (
        <div className="col" style={{ gap: 10 }}>
          <Empty>Only one poll so far. Trend lines appear after the next one.</Empty>
        </div>
      )}
      <div className="pop-legend">
        {shown.map((p) => {
          const pts = partySeries(g, p.id);
          const now = latest[p.id] ?? 0;
          const prev = pts.length > 1 ? pts[pts.length - 2].y : now;
          return (
            <div key={p.id} className={`pop-legend-row ${p.id === g.playerPartyId ? 'is-player' : ''}`}>
              <span className="swatch" style={{ background: p.color }} />
              <span className="grow">{p.short}</span>
              <span className="num">{now.toFixed(1)}%</span>
              <span className="pop-legend-delta">
                <Delta value={now - prev} good={p.id === g.playerPartyId ? 1 : 0} hideZero />
              </span>
            </div>
          );
        })}
      </div>
      <p className="faint pop-note">
        Shaded bands show the likely range for the three leading parties up to election day. They widen the further ahead we look, by about 1.2 points a year on top of a 1.5 point polling error.
      </p>
    </Panel>
  );
}

function SeatProjection({ g }: { g: GameState }) {
  const shares = projectedShares(g);
  const seats = projectSeats(g, shares);
  const total = g.country.seats;
  const maj = majorityNeeded(g);
  const mkParts = (m: Record<string, number>) =>
    g.parties
      .map((p) => ({ id: p.id, label: p.short, color: p.color, seats: m[p.id] ?? 0 }))
      .filter((p) => p.seats > 0)
      .sort((a, b) => b.seats - a.seats);
  const projected = mkParts(seats);
  const now = mkParts(g.gov.seats);
  const lead = projected[0];
  const leadParty = lead ? partyById(g, lead.id) : undefined;
  const hasMajority = lead && lead.seats >= maj;
  const method = g.country.electoral === 'pr' ? 'proportional (D\u2019Hondt)' : 'first past the post, with a winner\u2019s bonus';
  return (
    <Panel title="If the election were held on the trend" eyebrow={`Seat projection, ${g.gov.nextElectionYear}`}>
      <div className="col" style={{ gap: 16 }}>
        <div>
          <div className="eyebrow pop-sub">Projected</div>
          <SeatBar parts={projected} total={total} majority={maj} height={18} />
        </div>
        <div>
          <div className="eyebrow pop-sub">Current {g.country.titles.legislatureShort}</div>
          <SeatBar parts={now} total={total} majority={maj} height={10} showLabels={false} />
        </div>
        <p className="muted pop-note" style={{ marginTop: 0 }}>
          {leadParty ? (
            <>
              {leadParty.name} would be the largest party on about <span className="num">{lead.seats}</span> of <span className="num">{total}</span> seats
              {hasMajority ? ', enough to govern alone.' : `, short of the ${maj} needed. Expect coalition talks.`} Seats are modelled as {method}; real results depend on local contests, so treat this as a range of plus or minus a dozen seats.
            </>
          ) : (
            'No seats projected yet.'
          )}
        </p>
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ approval and ratings

function ApprovalPanel({ g }: { g: GameState }) {
  const series = approvalSeries(g);
  const last = g.history[g.history.length - 1];
  const before = g.history.length > 1 ? g.history[g.history.length - 2].approval : undefined;
  const prev = before ?? g.approval;
  const label = g.gov.inPower ? 'Government approval' : 'Your approval';
  return (
    <Panel title={label} eyebrow="Share approving">
      <WhyButton k="approval" year={last?.year ?? g.year} causes={last?.causes} from={prev} to={last?.approval ?? g.approval} className="pop-why">
        <div className="spread" style={{ alignItems: 'flex-end' }}>
          <div className="pop-big num">
            <Ticker value={g.approval} decimals={1} suffix="%" />
          </div>
          <Delta value={g.approval - prev} size={13} />
        </div>
      </WhyButton>
      {series.length > 1 ? (
        <LineChart
          series={[{ id: 'approval', label: 'Approval', color: 'var(--party)', points: series }]}
          height={170}
          yFormat={pct}
          yDomain={[Math.max(0, Math.floor(Math.min(...series.map((s) => s.y), 40) / 10) * 10 - 5), Math.min(100, Math.ceil(Math.max(...series.map((s) => s.y), 60) / 10) * 10 + 5)]}
          refLine={{ y: 50, label: '50%' }}
        />
      ) : (
        <Empty>The trend appears after your first full year.</Empty>
      )}
    </Panel>
  );
}

const RATING_ROWS: { key: 'trust' | 'competence' | 'likeability' | 'recognition'; label: string; hint: string }[] = [
  { key: 'trust', label: 'Trust', hint: 'Do voters believe you?' },
  { key: 'competence', label: 'Competence', hint: 'Can you run things?' },
  { key: 'likeability', label: 'Likeability', hint: 'Would they have a pint with you?' },
  { key: 'recognition', label: 'Name recognition', hint: 'Know who you are' },
];

function RatingsPanel({ g }: { g: GameState }) {
  const prev = g.history.length ? (g.history[g.history.length - 1].year === g.year && g.history.length > 1 ? g.history[g.history.length - 2] : g.history[g.history.length - 1]).ratings : g.player.ratings;
  return (
    <Panel title="Personal ratings" eyebrow="You, not your party">
      <div className="col" style={{ gap: 14 }}>
        {RATING_ROWS.map((r) => {
          const v = g.player.ratings[r.key];
          const hist = [...g.history.map((h) => h.ratings?.[r.key]), v].filter((x): x is number => typeof x === 'number');
          return (
            <div key={r.key} className="pop-rating">
              <div className="spread">
                <span>{r.label}</span>
                <span className="row" style={{ gap: 8 }}>
                  <Delta value={v - (prev?.[r.key] ?? v)} hideZero />
                  <span className="num">{Math.round(v)}</span>
                </span>
              </div>
              <div className="row" style={{ gap: 12 }}>
                <div className="grow">
                  <Bar value={v} color="var(--party)" marker={50} />
                </div>
                {hist.length > 1 && <Sparkline data={hist} width={64} height={18} />}
              </div>
              <div className="faint pop-hint">{r.hint}</div>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ groups and regions

function GroupsPanel({ g }: { g: GameState }) {
  const rows = [...GROUP_KEYS].sort((a, b) => g.groups[b] - g.groups[a]);
  return (
    <Panel title="Approval by group" eyebrow="Change since last year">
      <div className="pop-table">
        {rows.map((k) => {
          const v = g.groups[k];
          const hist = groupHistory(g, k);
          return (
            <div key={k} className="pop-row">
              <span className="pop-row-label">{GROUP_LABELS[k]}</span>
              <div className="pop-row-bar">
                <Bar value={v} color={v < 40 ? 'var(--neg)' : 'var(--party)'} marker={50} height={8} />
              </div>
              <span className="num pop-row-val">{Math.round(v)}%</span>
              <span className="pop-row-delta">
                <Delta value={groupChange(g, k)} hideZero />
              </span>
              <span className="pop-row-spark">{hist.length > 1 && <Sparkline data={hist} width={56} height={18} />}</span>
            </div>
          );
        })}
      </div>
    </Panel>
  );
}

function tileColour(v: number): string {
  const strength = Math.min(85, Math.round((Math.abs(v - 50) / 25) * 85) + 10);
  return `color-mix(in srgb, var(${v >= 50 ? '--pos' : '--neg'}) ${strength}%, var(--bg-3))`;
}

function RegionsPanel({ g }: { g: GameState }) {
  const regions = g.country.regions
    .map((r) => ({ ...r, v: g.regions[r.id] ?? g.approval }))
    .sort((a, b) => b.v - a.v);
  const byPop = [...regions].sort((a, b) => b.pop - a.pop);
  return (
    <Panel title="Approval by region" eyebrow="Tile size shows population">
      <div className="pop-tiles">
        {byPop.map((r) => {
          const side = Math.round(52 + 130 * Math.sqrt(r.pop));
          return (
            <div key={r.id} className="pop-tile" style={{ width: side, height: side, background: tileColour(r.v) }} title={`${r.name}: ${r.v.toFixed(0)}%`}>
              <span className="pop-tile-name">{r.name}</span>
              <span className="num pop-tile-val">{Math.round(r.v)}</span>
            </div>
          );
        })}
      </div>
      <div className="pop-table" style={{ marginTop: 14 }}>
        {regions.map((r) => (
          <div key={r.id} className="pop-row pop-row-region">
            <span className="pop-row-label">{r.name}</span>
            <div className="pop-row-bar">
              <Bar value={r.v} color={r.v < 40 ? 'var(--neg)' : 'var(--party)'} marker={50} height={8} />
            </div>
            <span className="num pop-row-val">{Math.round(r.v)}%</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ party standing and media

function PartyStanding({ g }: { g: GameState }) {
  const pp = playerParty(g);
  const hist = g.memberSupportHistory;
  const rows = [
    { label: 'Party members', v: g.career.memberSupport, h: hist.map((x) => x.members) },
    { label: `Elected members (${g.country.titles.member}s)`, v: g.career.mpSupport, h: hist.map((x) => x.mps) },
  ];
  const x = (t: number) => Math.round(g.year - (g.t - t) / 2);
  const points = (k: 'members' | 'mps') => {
    const m = new Map<number, number>();
    for (const h of hist) m.set(x(h.t), h[k]);
    return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([px, y]) => ({ x: px, y }));
  };
  const mSeries = points('members');
  return (
    <Panel title={`Standing in ${pp.name}`} eyebrow="Support for you as leader">
      <div className="col" style={{ gap: 14 }}>
        {rows.map((r) => (
          <div key={r.label} className="pop-rating">
            <div className="spread">
              <span>{r.label}</span>
              <span className="row" style={{ gap: 8 }}>
                {r.h.length > 1 && <Delta value={r.v - r.h[r.h.length - 2]} hideZero />}
                <span className="num">{Math.round(r.v)}%</span>
              </span>
            </div>
            <Bar value={r.v} color="var(--party)" marker={50} height={8} />
          </div>
        ))}
        <div className="spread pop-meta">
          <span className="faint">Standing with leadership</span>
          <span className="num">{Math.round(g.career.partyFavour)}</span>
        </div>
        {mSeries.length > 1 && (
          <LineChart
            series={[
              { id: 'members', label: 'Members', color: 'var(--party)', points: mSeries },
              { id: 'mps', label: `${g.country.titles.member}s`, color: 'var(--accent)', points: points('mps') },
            ]}
            height={130}
            yFormat={pct}
            yDomain={[0, 100]}
            refLine={{ y: 50, label: 'Majority' }}
          />
        )}
        <p className="faint pop-note" style={{ margin: 0 }}>
          A leadership contest is decided half by members and half by elected members. Below 50% in either group, challengers start to count heads.
        </p>
      </div>
    </Panel>
  );
}

function MediaPanel({ g }: { g: GameState }) {
  const m = mediaSentiment(g);
  const recent = g.news.slice(0, 5);
  return (
    <Panel title="Media sentiment" eyebrow={`${m.sample} recent items`}>
      <div className="col" style={{ gap: 14 }}>
        <Meter value={m.overall} label="Press mood towards you" leftLabel="Hostile" rightLabel="Friendly" />
        {m.papers.length ? (
          <div className="pop-papers">
            {m.papers.map((p) => (
              <div key={p.id} className="pop-paper">
                <div className="spread">
                  <span className="row" style={{ gap: 8 }}>
                    <strong>{p.name}</strong>
                    <Tag>{p.slant}</Tag>
                  </span>
                  <span className={`num pop-tone ${p.tone > 0 ? 'pos' : p.tone < 0 ? 'neg' : 'faint'}`}>{p.tone > 0 ? '+' : p.tone < 0 ? '\u2212' : '\u00b10'}</span>
                </div>
                <div className="muted pop-paper-head">{p.headline}</div>
              </div>
            ))}
          </div>
        ) : (
          <Empty>The papers have not run a front page yet.</Empty>
        )}
        {recent.length > 0 && (
          <div className="pop-news">
            <div className="eyebrow">Latest</div>
            {recent.map((n) => (
              <div key={n.id} className="pop-news-row">
                <span className="pop-dot" style={{ background: n.tone === 'good' ? 'var(--pos)' : n.tone === 'bad' ? 'var(--neg)' : 'var(--text-3)' }} />
                <span className="grow">{n.text}</span>
                <span className="faint">{n.source}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ feed and focus group

function FeedPanel({ g }: { g: GameState }) {
  const [loading, setLoading] = useState(false);
  const refresh = async () => {
    setLoading(true);
    try {
      const r = await refreshFeed(8);
      if (r.offline) toast('Could not reach the voter feed. Showing locally drafted posts.', 'neutral');
    } finally {
      setLoading(false);
    }
  };
  return (
    <Panel
      title="Voter feed"
      eyebrow="What people are saying"
      actions={
        <Button size="sm" variant="secondary" icon="megaphone" loading={loading} onClick={refresh}>
          Refresh feed
        </Button>
      }
    >
      {g.feed.length === 0 ? (
        <Empty>Nothing yet. Refresh to hear from voters.</Empty>
      ) : (
        <div className="pop-feed">
          {g.feed.slice(0, 30).map((p) => (
            <article key={p.id} className="pop-post">
              <header className="row wrap" style={{ gap: 8 }}>
                <strong>{p.name}</strong>
                <span className="faint">{p.handle}</span>
                <span className="grow" />
                <Tag tone={p.stance === 'for' ? 'pos' : p.stance === 'against' ? 'neg' : 'neutral'}>{p.stance === 'for' ? 'Supportive' : p.stance === 'against' ? 'Critical' : 'Mixed'}</Tag>
              </header>
              {p.persona && <div className="faint pop-persona">{p.persona}</div>}
              <p>{p.text}</p>
              <footer className="faint">
                <span className="num">{p.likes.toLocaleString()}</span> likes
              </footer>
            </article>
          ))}
        </div>
      )}
    </Panel>
  );
}

function FocusGroupPanel({ g }: { g: GameState }) {
  const [proposal, setProposal] = useState('');
  const ap = g.career.ap;
  const canRun = ap >= FOCUS_COST;
  const past = g.conversations.filter((c) => c.mode === 'focus_group').slice(-5).reverse();
  const run = () => {
    if (!canRun) return;
    update((s) => {
      s.career.ap -= FOCUS_COST;
    });
    startFocusGroup({ returnTo: 'popularity', proposal: proposal.trim() || undefined });
  };
  return (
    <div className="col pop-stack">
      <Panel title="Focus group" eyebrow="Six voters, no spin">
        <div className="col" style={{ gap: 12 }}>
          {g.personas.length === 0 ? (
            <Empty>No panel assembled yet.</Empty>
          ) : (
            <ul className="pop-personas">
              {g.personas.map((p) => (
                <li key={p.id}>
                  <div className="spread">
                    <strong>{p.name}</strong>
                    <span className="faint num">{p.age}</span>
                  </div>
                  <div className="muted">
                    {p.occupation}, {g.country.regions.find((r) => r.id === p.regionId)?.name ?? p.regionId}
                  </div>
                  <div className="faint">Votes {partyById(g, p.vote)?.short ?? p.vote}</div>
                </li>
              ))}
            </ul>
          )}
          <label className="field">
            <span className="eyebrow">Policy to test (optional)</span>
            <textarea className="textarea" rows={3} value={proposal} onChange={(e) => setProposal(e.target.value)} placeholder="e.g. Scrap the property tax and fund the gap with a levy on banks" />
          </label>
          <div className="spread">
            <span className="faint">
              Costs <span className="num">{FOCUS_COST}</span> actions. You have <span className="num">{ap}</span>.
            </span>
            <Button variant="primary" icon="users" disabled={!canRun} onClick={run}>
              Run a focus group ({FOCUS_COST} actions)
            </Button>
          </div>
        </div>
      </Panel>
      {past.length > 0 && (
        <Panel title="Past focus groups">
          <div className="col" style={{ gap: 10 }}>
            {past.map((c) => (
              <div key={c.id} className="pop-past">
                <div className="spread">
                  <span>{c.title}</span>
                  {c.score && <span className="num">{Math.round(c.score.overall)}</span>}
                </div>
                {c.score?.verdict && <div className="muted">{c.score.verdict}</div>}
              </div>
            ))}
          </div>
        </Panel>
      )}
    </div>
  );
}

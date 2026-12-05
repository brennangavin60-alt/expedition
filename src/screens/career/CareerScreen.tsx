import { useState } from 'react';
import {
  ACTIONS,
  PLATFORMS,
  availableActions,
  challengeLeader,
  challengeStatus,
  dealPartners,
  fmtK,
  generateLocalIssue,
  joinFaction,
  ladder,
  meetCharacter,
  endSeason,
  openIssue,
  pendingCareerEvent,
  postToSocial,
  resolveCareerEvent,
  resolveLocalIssue,
  currentMotion,
  runAction,
  slateTarget,
  startConvAction,
  takePosition,
  upcoming,
  SERIOUS_POLL,
  type ActionId,
  type ActionResult,
  type PostOutcome,
} from '../../game/career';
import type { ContestResult } from '../../game/flow';
import { latestPoll, leaderOf, playerParty, tickLabel } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { go, useGame, useStore } from '../../game/store';
import { BACKGROUNDS } from '../../game/world';
import { Bar } from '../../ui/charts';
import { PartyChip, PartyLogo } from '../../ui/emblems';
import { Icon } from '../../ui/Icon';
import { Button, Delta, Empty, Modal, Panel, Spinner, Tag, Ticker, WorkingSteps } from '../../ui/kit';
import { ContestModal } from './ContestModal';
import './career.css';

type PanelId = 'post' | 'faction' | 'motion' | 'deal' | null;

export function CareerScreen() {
  const g = useGame();
  const busy = useStore((s) => s.busy);
  const [panel, setPanel] = useState<PanelId>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [contest, setContest] = useState<ContestResult | null>(null);
  const [confirm, setConfirm] = useState<'end' | 'challenge' | null>(null);

  const pp = playerParty(g);
  const event = pendingCareerEvent(g);
  const issue = openIssue(g);
  const working = busy === 'season';
  const actions = availableActions(g);
  const bg = BACKGROUNDS[g.player.background];
  const region = g.country.regions.find((r) => r.id === g.player.regionId)?.name ?? '';

  if (g.phase !== 'career') {
    return (
      <div className="page cr">
        <div className="page-head">
          <div>
            <h1>{g.player.name}</h1>
            <p className="sub">{g.office}</p>
          </div>
        </div>
        <Empty>
          Your career has moved on.{' '}
          <Button variant="primary" onClick={() => go(g.phase === 'government' ? 'briefing' : g.phase === 'opposition' ? 'opposition' : 'party')}>
            Continue
          </Button>
        </Empty>
      </div>
    );
  }

  const show = (r: ActionResult | null) => {
    if (r) setResult(r);
  };

  const act = (id: ActionId) => {
    const spec = ACTIONS[id];
    setResult(null);
    if (spec.kind === 'instant') {
      setPanel(null);
      show(runAction(id));
    } else if (spec.kind === 'conv') {
      startConvAction(id as 'interview' | 'debate' | 'leader_meet');
    } else if (spec.kind === 'contest') {
      setConfirm('challenge');
    } else if (id === 'issue') {
      setPanel(null);
      generateLocalIssue();
    } else setPanel((p) => (p === id ? null : (id as PanelId)));
  };

  const requestEnd = () => (g.career.ap > 0 ? setConfirm('end') : doEnd());
  const doEnd = () => {
    setConfirm(null);
    setPanel(null);
    setResult(null);
    endSeason();
  };

  const st = challengeStatus(g);
  const leader = leaderOf(g, g.playerPartyId);

  return (
    <div className="page cr">
      <div className="page-head">
        <div>
          <div className="eyebrow">{g.office}</div>
          <h1>{g.player.name}</h1>
          <p className="sub">
            {bg.label} from {region}. {g.career.path === 'found' ? `Founder of ${pp.name}.` : `Member of ${pp.name}.`}
          </p>
        </div>
        <div className="row cr-head-meta">
          {pp.logo ? <PartyLogo spec={pp.logo} size={32} /> : <PartyChip color={pp.color} short={pp.short} />}
          <span className="faint num">{tickLabel(g)}</span>
          <div className="row" style={{ gap: 8 }} title="Action points left this season">
            <div className="ap-pips">
              {Array.from({ length: g.career.maxAp }, (_, i) => (
                <i key={i} className={i < g.career.ap ? 'on' : ''} />
              ))}
            </div>
            <span className="faint num">
              {g.career.ap}/{g.career.maxAp}
            </span>
          </div>
          <Button variant="primary" iconRight="chevron" onClick={requestEnd} loading={working} disabled={!!event || !!busy}>
            End season
          </Button>
        </div>
      </div>

      {working && (
        <Panel>
          <WorkingSteps steps={['Counting the season’s polls', 'Reading the papers', 'Checking messages from the whips']} interval={2200} />
        </Panel>
      )}

      {event && <EventCard g={g} onChoose={(i) => show(resolveCareerEvent(i))} />}

      {result && <ResultStrip g={g} r={result} onClose={() => setResult(null)} />}

      <div className="cr-layout">
        <aside className="cr-side">
          <Panel eyebrow={g.career.path === 'found' ? 'Your party' : 'Career'} title="The ladder">
            <Ladder g={g} />
          </Panel>
        </aside>

        <div className="cr-main">
          {busy === 'issue' && !issue && (
            <Panel>
              <div className="row muted">
                <Spinner /> Constituents are writing to you…
              </div>
            </Panel>
          )}
          {issue && <IssuePanel g={g} issue={issue} busy={busy === 'issue'} onResult={show} />}
          {panel === 'post' && <PostPanel busy={busy === 'post'} onClose={() => setPanel(null)} onResult={show} />}
          {panel === 'faction' && <FactionPanel g={g} onDone={(r) => { show(r); setPanel(null); }} onClose={() => setPanel(null)} />}
          {panel === 'motion' && <MotionPanel g={g} onDone={(r) => { show(r); setPanel(null); }} onClose={() => setPanel(null)} />}
          {panel === 'deal' && <DealPanel g={g} onClose={() => setPanel(null)} />}

          <Panel eyebrow={`${g.career.ap} of ${g.career.maxAp} action points left`} title="This season">
            <div className="cr-actions">
              {actions.map(({ spec, blocked }) => (
                <button key={spec.id} type="button" className={`cr-action ${blocked ? 'is-blocked' : ''} ${panel === spec.id ? 'is-open' : ''}`} disabled={!!blocked || !!busy} onClick={() => act(spec.id)}>
                  <span className="cr-action-top">
                    <Icon name={spec.icon} size={18} />
                    <span className="cr-action-name">{spec.name}</span>
                    <span className="cr-pips" aria-label={`${spec.cost} action point${spec.cost > 1 ? 's' : ''}`}>
                      {Array.from({ length: spec.cost }, (_, i) => (
                        <i key={i} />
                      ))}
                    </span>
                  </span>
                  <span className={`cr-action-hint ${blocked ? 'is-block' : ''}`}>{blocked ?? hintFor(g, spec.id, spec.hint)}</span>
                </button>
              ))}
            </div>
          </Panel>
        </div>

        <aside className="cr-aside">
          <StatsPanel g={g} />
          <Panel eyebrow="Calendar" title="Coming up">
            <div className="col" style={{ gap: 0 }}>
              {upcoming(g).map((u) => (
                <div key={u.id} className="cr-up">
                  <div className="spread">
                    <span>{u.label}</span>
                    <span className="num">{u.when}</span>
                  </div>
                  {u.note && <span className="faint cr-small">{u.note}</span>}
                </div>
              ))}
            </div>
          </Panel>
          <Panel eyebrow="Notebook" title="Recent">
            {g.career.log.length === 0 ? (
              <Empty>Nothing yet. Pick an action.</Empty>
            ) : (
              <ul className="cr-log">
                {g.career.log.slice(0, 8).map((l, i) => (
                  <li key={i} className={`tone-${l.tone}`}>
                    <span className="cr-log-dot" />
                    <span>{l.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </aside>
      </div>

      <Modal
        open={confirm === 'end'}
        onClose={() => setConfirm(null)}
        title="End the season?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Keep working
            </Button>
            <Button variant="primary" onClick={doEnd}>
              End season
            </Button>
          </>
        }
      >
        <p className="muted">
          You still have {g.career.ap} action point{g.career.ap === 1 ? '' : 's'} left. They do not carry over.
        </p>
      </Modal>

      <Modal
        open={confirm === 'challenge'}
        onClose={() => setConfirm(null)}
        title={`Challenge ${leader?.name ?? 'the leader'}?`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirm(null)}>
              Not yet
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirm(null);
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
            The contest is decided half by elected members and half by members. You would start with <span className="num">{Math.round(g.career.mpSupport)}%</span> and <span className="num">{Math.round(g.career.memberSupport)}%</span> support.
          </p>
          <div className="spread">
            <span>Estimated share of the vote</span>
            <span className="num">{st.odds}%</span>
          </div>
          <div className="spread">
            <span>Assessment</span>
            <Tag tone={st.odds >= 52 ? 'pos' : st.odds < 34 ? 'neg' : 'neutral'}>{st.label}</Tag>
          </div>
          <p className="faint cr-small" style={{ margin: 0 }}>
            A failed bid costs 20 points of party favour and some support among elected members.
          </p>
        </div>
      </Modal>

      <ContestModal result={contest} onClose={() => setContest(null)} />
    </div>
  );
}

function hintFor(g: GameState, id: ActionId, fallback: string): string {
  if (id === 'rally') return `Costs ${fmtK(g, 3)}. Big local and media bump`;
  if (id === 'recruit') return `Costs ${fmtK(g, 5)}. ${g.career.candidates} of ${slateTarget(g)} on the slate`;
  if (id === 'launch') return `Costs ${fmtK(g, 4)}. Once a year`;
  if (id === 'challenge') return `${challengeStatus(g).label}. ${fallback}`;
  return fallback;
}

// ------------------------------------------------------------------ ladder

function Ladder({ g }: { g: GameState }) {
  const steps = ladder(g);
  return (
    <ol className="cr-ladder">
      {steps
        .slice()
        .reverse()
        .map((s) => (
          <li key={s.id} className={`cr-rung is-${s.state}`}>
            <span className="cr-rung-dot" />
            <div className="col" style={{ gap: 3 }}>
              <span className="cr-rung-label">{s.label}</span>
              {s.note && <span className="cr-rung-note">{s.note}</span>}
            </div>
          </li>
        ))}
    </ol>
  );
}

// ------------------------------------------------------------------ stats

function StatsPanel({ g }: { g: GameState }) {
  const c = g.career;
  const r = g.player.ratings;
  const poll = latestPoll(g)[g.playerPartyId] ?? 0;
  const rows: { label: string; v: number; color?: string }[] = [
    { label: 'Local support', v: c.localSupport, color: 'var(--party)' },
    { label: 'Party favour', v: c.partyFavour, color: 'var(--party)' },
    { label: 'Media attention', v: c.mediaAttention, color: 'var(--accent)' },
    { label: 'Name recognition', v: r.recognition },
    { label: 'Trust', v: r.trust },
    { label: 'Competence', v: r.competence },
    { label: 'Likeability', v: r.likeability },
  ];
  return (
    <Panel eyebrow="Standing" title="Your numbers">
      <div className="col" style={{ gap: 11 }}>
        <div className="spread cr-stat-funds">
          <span>Funds</span>
          <span className="num cr-funds">
            {g.country.currency}
            <Ticker value={c.funds} decimals={0} suffix="k" />
          </span>
        </div>
        {rows.map((x) => (
          <div key={x.label} className="cr-stat">
            <div className="spread">
              <span className="cr-stat-label">{x.label}</span>
              <Ticker value={x.v} decimals={0} />
            </div>
            <Bar value={x.v} color={x.color ?? 'var(--text-2)'} height={5} />
          </div>
        ))}
        <div className="divider" style={{ margin: '2px 0' }} />
        <div className="spread cr-small">
          <span className="faint">{playerParty(g).short} in the polls</span>
          <span className="num">{poll.toFixed(1)}%</span>
        </div>
        {c.path === 'found' && (
          <>
            <div className="spread cr-small">
              <span className="faint">Candidates recruited</span>
              <span className="num">
                {c.candidates} / {slateTarget(g)}
              </span>
            </div>
            <div className="spread cr-small">
              <span className="faint">Taken seriously at</span>
              <span className={`num ${poll >= SERIOUS_POLL ? 'pos' : ''}`}>{SERIOUS_POLL}%</span>
            </div>
          </>
        )}
        {c.endorsements.length > 0 && (
          <div className="col" style={{ gap: 4 }}>
            <span className="eyebrow">Endorsements</span>
            {c.endorsements.map((e) => (
              <span key={e} className="cr-small">
                {e}
              </span>
            ))}
          </div>
        )}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ result strip and event

function ResultStrip({ g, r, onClose }: { g: GameState; r: ActionResult; onClose: () => void }) {
  return (
    <div className={`cr-result tone-${r.tone}`}>
      <div className="grow col" style={{ gap: 6 }}>
        <div className="row" style={{ gap: 8 }}>
          <strong>{r.title}</strong>
          {r.offline && <Tag>Scored offline</Tag>}
        </div>
        <span className="muted">{r.text}</span>
        {r.deltas.length > 0 && (
          <div className="cr-deltas">
            {r.deltas.map((d) => (
              <span key={d.key} className="cr-delta">
                <span className="faint">{d.label}</span>
                {d.key === 'funds' ? (
                  <span className={`num ${d.value > 0 ? 'pos' : 'neg'}`}>
                    {d.value > 0 ? '+' : '-'}
                    {g.country.currency}
                    {Math.abs(d.value).toFixed(1)}k
                  </span>
                ) : (
                  <Delta value={d.value} decimals={1} />
                )}
              </span>
            ))}
          </div>
        )}
      </div>
      <Button variant="ghost" size="sm" icon="x" onClick={onClose} aria-label="Dismiss" />
    </div>
  );
}

function EventCard({ g, onChoose }: { g: GameState; onChoose: (i: number) => void }) {
  const ev = pendingCareerEvent(g);
  if (!ev) return null;
  return (
    <section className="cr-event">
      <div className="row" style={{ gap: 8 }}>
        <Icon name="alert" size={16} />
        <span className="eyebrow">Something has come up</span>
      </div>
      <h3>{ev.title}</h3>
      <p className="muted" style={{ margin: 0 }}>
        {ev.description}
      </p>
      <div className="cr-choices">
        {ev.choices.map((c, i) => (
          <button key={i} type="button" className="choice" onClick={() => onChoose(i)}>
            <strong>{c.label}</strong>
            <span className="faint cr-small">{c.detail}</span>
          </button>
        ))}
      </div>
      <span className="faint cr-small">Choose before you end the season. This does not cost an action point.</span>
    </section>
  );
}

// ------------------------------------------------------------------ resolution panels

function PostPanel({ busy, onClose, onResult }: { busy: boolean; onClose: () => void; onResult: (r: ActionResult) => void }) {
  const [text, setText] = useState('');
  const [platform, setPlatform] = useState(PLATFORMS[0].id);
  const [out, setOut] = useState<PostOutcome | null>(null);
  const ap = useGame().career.ap;

  const send = async () => {
    const o = await postToSocial(text, platform);
    if (o) {
      setOut(o);
      onResult(o.result);
      setText('');
    }
  };

  return (
    <Panel eyebrow="1 action point" title="Write a post" actions={<Button variant="ghost" size="sm" icon="x" onClick={onClose} aria-label="Close" />}>
      <div className="cr-post">
        {!out && (
          <>
            <label className="field">
              <span>What do you want to say?</span>
              <textarea className="textarea" rows={4} maxLength={400} value={text} placeholder="Say something specific about a place, a number or a promise." onChange={(e) => setText(e.target.value)} disabled={busy} />
            </label>
            <div className="spread">
              <div className="row" style={{ gap: 10 }}>
                <select className="select" value={platform} onChange={(e) => setPlatform(e.target.value)} disabled={busy} aria-label="Format">
                  {PLATFORMS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <span className="faint num cr-small">{text.length}/400</span>
              </div>
              <Button variant="primary" icon="phone" onClick={send} loading={busy} disabled={text.trim().length < 8 || ap < 1}>
                Post
              </Button>
            </div>
            {busy && <span className="muted cr-small">A digital strategist is reading it. Replies are coming in.</span>}
          </>
        )}
        {out && (
          <div className="col" style={{ gap: 14 }}>
            <div className="cr-scores">
              <div className="cr-score">
                <span className="eyebrow">Reach</span>
                <span className="num cr-score-v">{Math.round(out.reach)}</span>
                <Bar value={out.reach} color="var(--accent)" height={5} />
              </div>
              <div className="cr-score">
                <span className="eyebrow">Reception</span>
                <span className={`num cr-score-v ${out.reception > 1 ? 'pos' : out.reception < -1 ? 'neg' : ''}`}>
                  {out.reception > 0 ? '+' : ''}
                  {out.reception}
                </span>
                <Bar value={out.reception + 10} max={20} color={out.reception >= 0 ? 'var(--pos)' : 'var(--neg)'} height={5} marker={10} />
              </div>
            </div>
            <p className="cr-verdict-line">{out.verdict}</p>
            <div className="cr-replies">
              {out.replies.map((r, i) => (
                <div key={i} className="cr-reply">
                  <div className="row" style={{ gap: 8 }}>
                    <strong>{r.name}</strong>
                    <span className="faint cr-small">{r.handle}</span>
                    <Tag tone={r.stance === 'for' ? 'pos' : r.stance === 'against' ? 'neg' : 'neutral'}>{r.stance === 'for' ? 'Supportive' : r.stance === 'against' ? 'Critical' : 'Mixed'}</Tag>
                  </div>
                  <p>{r.text}</p>
                </div>
              ))}
            </div>
            <div className="row">
              <Button variant="secondary" onClick={() => setOut(null)} disabled={ap < 1}>
                Write another
              </Button>
              <Button variant="ghost" onClick={onClose}>
                Done
              </Button>
            </div>
          </div>
        )}
      </div>
    </Panel>
  );
}

function IssuePanel({ g, issue, busy, onResult }: { g: GameState; issue: NonNullable<ReturnType<typeof openIssue>>; busy: boolean; onResult: (r: ActionResult | null) => void }) {
  const [own, setOwn] = useState('');
  const pick = async (optionId?: string) => {
    const r = await resolveLocalIssue(issue.id, optionId ? { optionId } : { text: own });
    onResult(r);
    setOwn('');
  };
  return (
    <Panel eyebrow={`Local issue · ${g.country.regions.find((r) => r.id === g.player.regionId)?.name ?? ''}`} title={issue.title}>
      <div className="cr-issue">
        <p className="muted" style={{ margin: 0 }}>
          {issue.description}
        </p>
        <div className="cr-choices">
          {issue.options.map((o) => (
            <button key={o.id} type="button" className="choice" disabled={busy} onClick={() => pick(o.id)}>
              <strong>{o.label}</strong>
              <span className="faint cr-small">{o.detail}</span>
            </button>
          ))}
        </div>
        <div className="col" style={{ gap: 8 }}>
          <label className="field">
            <span>Or write your own position</span>
            <textarea className="textarea" rows={2} value={own} onChange={(e) => setOwn(e.target.value)} placeholder="Where do you stand, and what would you do?" disabled={busy} />
          </label>
          <div className="row">
            <Button variant="secondary" onClick={() => pick()} disabled={own.trim().length < 8} loading={busy}>
              Take this position
            </Button>
            {busy && <span className="muted cr-small">The local papers are weighing in.</span>}
          </div>
        </div>
      </div>
    </Panel>
  );
}

function FactionPanel({ g, onDone, onClose }: { g: GameState; onDone: (r: ActionResult | null) => void; onClose: () => void }) {
  return (
    <Panel eyebrow="1 action point" title="Join a faction" actions={<Button variant="ghost" size="sm" icon="x" onClick={onClose} aria-label="Close" />}>
      <div className="col" style={{ gap: 12 }}>
        {g.factions.map((f) => {
          const lead = g.characters.find((c) => c.id === f.leaderId);
          const mine = g.career.factionId === f.id;
          return (
            <div key={f.id} className="cr-faction">
              <div className="spread">
                <strong>{f.name}</strong>
                {mine ? <Tag tone="party">Your faction</Tag> : <Button size="sm" variant="secondary" onClick={() => onDone(joinFaction(f.id))}>{g.career.factionId ? 'Switch' : 'Join'}</Button>}
              </div>
              <span className="muted cr-small">{f.stance}</span>
              <div className="cr-faction-row">
                <span className="faint cr-small">Share of the party</span>
                <Bar value={f.strength * 100} color="var(--party)" height={5} />
                <span className="num cr-small">{Math.round(f.strength * 100)}%</span>
              </div>
              {lead && (
                <span className="faint cr-small">
                  Led by {lead.name}. Relationship {lead.relationship > 20 ? 'warm' : lead.relationship < -20 ? 'cold' : 'neutral'}.
                </span>
              )}
            </div>
          );
        })}
        <span className="faint cr-small">Joining pleases that faction’s leader and quietly annoys the other. Switching later costs favour.</span>
      </div>
    </Panel>
  );
}

function MotionPanel({ g, onDone, onClose }: { g: GameState; onDone: (r: ActionResult | null) => void; onClose: () => void }) {
  const m = currentMotion(g);
  return (
    <Panel eyebrow={m.where} title={m.title} actions={<Button variant="ghost" size="sm" icon="x" onClick={onClose} aria-label="Close" />}>
      <div className="col" style={{ gap: 12 }}>
        <p className="muted" style={{ margin: 0 }}>
          {m.detail}
        </p>
        <div className="row" style={{ gap: 8 }}>
          <span className="faint cr-small">The leadership wants you to</span>
          <Tag tone="accent">{m.line === 'support' ? 'Support it' : 'Oppose it'}</Tag>
        </div>
        <div className="cr-choices cr-choices-2">
          <button type="button" className="choice" onClick={() => onDone(takePosition('follow'))}>
            <strong>Follow the party line</strong>
            <span className="faint cr-small">Leadership favour goes up. The grassroots shrug.</span>
          </button>
          <button type="button" className="choice" onClick={() => onDone(takePosition('break'))}>
            <strong>Break with the leadership</strong>
            <span className="faint cr-small">Members and the press notice. The whips will remember.</span>
          </button>
        </div>
      </div>
    </Panel>
  );
}

function DealPanel({ g, onClose }: { g: GameState; onClose: () => void }) {
  const partners = dealPartners(g);
  return (
    <Panel eyebrow="1 action point" title="Deal with a colleague" actions={<Button variant="ghost" size="sm" icon="x" onClick={onClose} aria-label="Close" />}>
      <div className="col" style={{ gap: 12 }}>
        {partners.length === 0 && <Empty>Nobody to talk to yet.</Empty>}
        {partners.map(({ character: c, purpose }) => (
          <div key={c.id} className="cr-faction">
            <div className="spread">
              <div className="col" style={{ gap: 1 }}>
                <strong>{c.name}</strong>
                <span className="faint cr-small">{c.title}</span>
              </div>
              <Button size="sm" variant="secondary" icon="handshake" onClick={() => meetCharacter(c.id, purpose, 'career')}>
                Meet
              </Button>
            </div>
            <div className="cr-faction-row">
              <span className="faint cr-small">Relationship</span>
              <Bar value={c.relationship + 100} max={200} color="var(--party)" height={5} marker={100} />
              <span className="num cr-small">{c.relationship > 0 ? '+' : ''}{Math.round(c.relationship)}</span>
            </div>
            <span className="muted cr-small">{purpose}.</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}

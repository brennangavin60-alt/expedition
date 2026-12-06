import { useEffect, useMemo, useRef, useState } from 'react';
import type { ElectionResult, ElectionSeatResult, Party } from '../../../shared/types';
import { majority } from '../../engine/politics';
import { api, withFallback } from '../../game/api';
import { concludeLocalElection } from '../../game/career';
import { concludeGeneralElection, playerCoalitionOptions } from '../../game/flow';
import { isLeader, partyById, playerParty } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { go, useGame } from '../../game/store';
import { Bar, Hemicycle, SeatBar } from '../../ui/charts';
import { Flag, PartyChip } from '../../ui/emblems';
import { Icon } from '../../ui/Icon';
import { Button, Empty, Spinner, Tag, Ticker } from '../../ui/kit';
import { StvCountView } from '../../features/elections/StvCount';
import { systemContext } from '../../game/systems';
import type { ElectionResultX } from '../../engine/elections';
import { useMapUi } from '../../features/map/store';
import './election.css';

interface Flavour {
  headline: string;
  commentary: string[];
  analysis: string;
}

interface Tally {
  seats: Record<string, number>;
  seatCount: number;
  votes: Record<string, number>;
  weight: number;
}

const PRESENTERS = ['Helen Marsh', 'Daniel Osei', 'Priya Nair', 'Tom Keane'];
/** Wall-clock target for the whole count at 1x. */
const COUNT_MS = 25000;
const MAX_TICKS = 42;

const plural = (w: string) => (w.endsWith('y') ? `${w.slice(0, -1)}ies` : `${w}s`);

function tallyOf(list: ElectionSeatResult[], n: number): Tally {
  const t: Tally = { seats: {}, seatCount: 0, votes: {}, weight: 0 };
  for (let i = 0; i < n; i++) {
    const c = list[i];
    for (const w of c.winners) t.seats[w] = (t.seats[w] ?? 0) + 1;
    for (const [k, v] of Object.entries(c.shares)) t.votes[k] = (t.votes[k] ?? 0) + v * c.seats;
    t.weight += c.seats;
    t.seatCount += c.winners.length;
  }
  return t;
}

const margin = (c: ElectionSeatResult) => {
  const v = Object.values(c.shares).sort((a, b) => b - a);
  return v[0] - (v[1] ?? 0);
};

interface Projection {
  id: string;
  mid: number;
  lo: number;
  hi: number;
  final: boolean;
  early: boolean;
}

/** Blends seats won and vote share to a final tally; the range tightens as seats are declared. */
function project(t: Tally, total: number, ids: string[], declared: number, n: number, fptp: boolean): Projection | null {
  const remaining = Math.max(0, total - t.seatCount);
  const early = declared < Math.max(3, Math.round(n * 0.08));
  let best: Projection | null = null;
  for (const id of ids) {
    const won = t.seats[id] ?? 0;
    const sShare = t.seatCount ? won / t.seatCount : 0;
    const vShare = t.weight ? (t.votes[id] ?? 0) / t.weight / 100 : 0;
    const q = fptp ? 0.7 * sShare + 0.3 * vShare : 0.3 * sShare + 0.7 * vShare;
    const sd = Math.sqrt(remaining * q * (1 - q) + (remaining * Math.sqrt((q * (1 - q)) / Math.max(1, declared))) ** 2);
    const mid = won + remaining * q;
    const p: Projection = {
      id,
      mid: Math.round(mid),
      lo: Math.round(Math.max(won, mid - 1.64 * sd)),
      hi: Math.round(Math.min(won + remaining, mid + 1.64 * sd)),
      final: remaining === 0,
      early,
    };
    if (!best || p.mid > best.mid) best = p;
  }
  return best;
}

function fallbackFlavour(g: GameState, r: ElectionResult): Flavour {
  const name = (id: string) => partyById(g, id)?.name ?? id;
  const order = Object.entries(r.seats).sort((a, b) => b[1] - a[1]);
  const [leadId, leadSeats] = order[0];
  const need = majority(r.totalSeats);
  const local = r.kind === 'local';
  const word = local ? 'ward' : g.country.titles.constituency;
  const first = r.constituencies[0];
  const tight = [...r.constituencies].sort((a, b) => margin(a) - margin(b))[0];
  const prior = (id: string) => g.gov.seats[id] ?? partyById(g, id)?.seats ?? 0;
  const moves = order.map(([id, s]) => ({ id, d: s - prior(id) })).sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  const pp = playerParty(g);
  const pDelta = (r.seats[pp.id] ?? 0) - prior(pp.id);
  const gap = need - leadSeats;
  const lines = [
    `Good evening. Counting is under way across ${r.constituencies.length} ${plural(word)}, with ${r.totalSeats} seats at stake.`,
    first ? `The first declaration is in from ${first.name}: ${first.winners.map(name).filter((x, i, a) => a.indexOf(x) === i).join(' and ')}. Too early to read much into one result.` : 'The first declarations are expected shortly.',
    tight ? `${tight.name} is one to watch, with the top two separated by ${margin(tight).toFixed(1)} points.` : 'Several races look close.',
    `${name(leadId)} are on ${(r.shares[leadId] ?? 0).toFixed(1)}% of the first preference vote as it stands.`,
    `${pp.name} are on ${r.seats[pp.id] ?? 0} seats, ${pDelta >= 0 ? 'up' : 'down'} ${Math.abs(pDelta)} on last time.`,
    moves[0] ? `The biggest movement of the night is ${name(moves[0].id)}, ${moves[0].d >= 0 ? 'up' : 'down'} ${Math.abs(moves[0].d)} seats.` : 'No party has moved dramatically.',
    gap > 0 ? `${name(leadId)} lead on ${leadSeats} seats, ${gap} short of the ${need} needed for a majority.` : `${name(leadId)} have passed the ${need} seats needed for a majority.`,
    local ? 'That completes the count.' : 'That is the picture as the final declarations come in. Talks on forming a government begin in the morning.',
  ];
  const headline = gap <= 0 ? `${name(leadId)} wins a majority` : `${name(leadId)} finish first, short of a majority`;
  const second = order[1];
  const analysis = `${name(leadId)} took ${leadSeats} of ${r.totalSeats} seats on ${(r.shares[leadId] ?? 0).toFixed(1)}% of the vote. ${second ? `${name(second[0])} were next with ${second[1]} seats. ` : ''}${gap > 0 ? `Nobody reached ${need}, so ${local ? 'control of the council' : 'the next government'} will depend on deals between parties.` : 'That is enough to govern without relying on anyone else.'}`;
  return { headline, commentary: lines, analysis };
}

const flavourCache = new Map<string, Promise<Flavour>>();

function loadFlavour(g: GameState, r: ElectionResult): Promise<Flavour> {
  const hit = flavourCache.get(r.id);
  if (hit) return hit;
  const name = (id: string) => partyById(g, id)?.name ?? id;
  const named = (rec: Record<string, number>) => Object.fromEntries(Object.entries(rec).map(([k, v]) => [name(k), v]));
  const notable = [
    ...r.constituencies.filter((c) => c.isPlayer),
    ...[...r.constituencies].sort((a, b) => margin(a) - margin(b)).slice(0, 7),
    ...[...r.constituencies].sort((a, b) => margin(b) - margin(a)).slice(0, 4),
  ]
    .filter((c, i, a) => a.findIndex((x) => x.id === c.id) === i)
    .slice(0, 12)
    .map((c) => ({
      name: c.name,
      seats: c.seats,
      winners: c.winners.map(name),
      top: Object.entries(c.shares)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id, v]) => ({ party: name(id), share: Math.round(v * 10) / 10 })),
    }));
  const seat = r.constituencies.find((c) => c.isPlayer);
  const body = {
    country: g.country.name,
    label: r.label,
    kind: r.kind,
    shares: Object.fromEntries(Object.entries(named(r.shares)).map(([k, v]) => [k, Math.round(v * 10) / 10])),
    seats: named(r.seats),
    total_seats: r.totalSeats,
    majority: majority(r.totalSeats),
    player_party: playerParty(g).name,
    player_seat: seat ? { name: seat.name, won: r.playerWonSeat } : null,
    constituencies: notable,
    ...campaignFacts(g, r),
  };
  const p = withFallback(
    () => api<Flavour>('/flavour/election', body),
    () => fallbackFlavour(g, r),
  ).then(({ data }) => {
    const fb = fallbackFlavour(g, r);
    return {
      headline: data.headline || fb.headline,
      commentary: Array.isArray(data.commentary) && data.commentary.length ? data.commentary.slice(0, 10) : fb.commentary,
      analysis: data.analysis || fb.analysis,
    };
  });
  flavourCache.set(r.id, p);
  return p;
}

export function ElectionNightScreen() {
  const g = useGame();
  const r = g.pendingElection;
  if (!r) {
    return (
      <div className="page">
        <Empty>
          There is no election to cover right now.{' '}
          <Button onClick={() => go(g.phase === 'government' ? 'briefing' : g.phase === 'opposition' ? 'opposition' : 'career')}>Back to the game</Button>
        </Empty>
      </div>
    );
  }
  return <Night key={r.id} g={g} r={r} />;
}

function Night({ g, r }: { g: GameState; r: ElectionResult }) {
  const local = r.kind === 'local';
  const pp = playerParty(g);
  const n = r.constituencies.length;
  const need = majority(r.totalSeats);
  const word = local ? 'ward' : g.country.titles.constituency;

  // the player's own seat is declared about 60% of the way through, so it lands as the highlight
  const order = useMemo(() => {
    const list = [...r.constituencies];
    const i = list.findIndex((c) => c.isPlayer);
    if (i >= 0 && n >= 5) {
      const [mine] = list.splice(i, 1);
      list.splice(Math.floor(n * 0.6), 0, mine);
    }
    return list;
  }, [r, n]);
  const playerIdx = order.findIndex((c) => c.isPlayer);

  const ticks = Math.min(n, MAX_TICKS);
  const batch = Math.max(1, Math.ceil(n / ticks));
  const tickMs = Math.max(350, Math.min(800, COUNT_MS / Math.ceil(n / batch)));

  const [declared, setDeclared] = useState(0);
  const [speed, setSpeed] = useState(1);

  // light up each seat on the map as it declares (general elections share the map's constituency ids)
  useEffect(() => {
    if (local) return;
    const out: Record<string, string> = {};
    for (const c of order.slice(0, declared)) {
      const count: Record<string, number> = {};
      for (const w of c.winners) count[w] = (count[w] ?? 0) + 1;
      const top = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
      if (top) out[c.id] = top[0];
    }
    useMapUi.getState().setDeclared(out);
  }, [declared, order, local]);
  useEffect(() => () => useMapUi.getState().setDeclared(null), []);
  const done = declared >= n;

  useEffect(() => {
    if (done) return;
    const landed = playerIdx >= 0 && declared > playerIdx && declared - batch <= playerIdx;
    const id = setTimeout(() => setDeclared((d) => Math.min(n, d + batch)), (declared === 0 ? 900 : landed ? tickMs * 2.4 : tickMs) / speed);
    return () => clearTimeout(id);
  }, [declared, speed, done, n, batch, tickMs, playerIdx]);

  const [flavour, setFlavour] = useState<Flavour | null>(null);
  useEffect(() => {
    let alive = true;
    loadFlavour(g, r).then((f) => alive && setFlavour(f));
    return () => {
      alive = false;
    };
    // the commentary is written once per night, from the final result
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r.id]);

  const tally = useMemo(() => tallyOf(order, declared), [order, declared]);
  const shown = useMemo(
    () => [...g.parties].filter((p) => (r.seats[p.id] ?? 0) > 0 || (r.shares[p.id] ?? 0) >= 2).sort((a, b) => b.share - a.share),
    [g.parties, r],
  );
  const proj = useMemo(() => project(tally, r.totalSeats, shown.map((p) => p.id), declared, n, g.country.electoral === 'fptp'), [tally, r.totalSeats, shown, declared, n, g.country.electoral]);

  const prior = (p: Party) => g.gov.seats[p.id] ?? p.seats ?? 0;
  const liveSeats = (id: string) => tally.seats[id] ?? 0;
  const liveShare = (id: string) => (tally.weight ? (tally.votes[id] ?? 0) / tally.weight : 0);
  const spectrum = [...shown].sort((a, b) => a.econ - b.econ);
  const parts = spectrum.map((p) => ({ id: p.id, label: p.short, color: p.color, seats: liveSeats(p.id) }));
  const ranking = [...shown].sort((a, b) => liveSeats(b.id) - liveSeats(a.id) || b.share - a.share);
  const leader = done ? ranking[0] : proj ? partyById(g, proj.id) : undefined;

  const feed = useMemo(() => order.slice(0, declared).reverse().slice(0, 30), [order, declared]);
  const mine = playerIdx >= 0 && declared > playerIdx ? order[playerIdx] : undefined;

  const presenter = PRESENTERS[Math.abs(g.seed) % PRESENTERS.length];
  const lines = flavour?.commentary ?? [];
  const revealed = done ? lines.length : Math.min(lines.length, Math.ceil((lines.length * declared) / n));
  const deskRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = deskRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [revealed]);

  const leaderSeats = leader ? liveSeats(leader.id) : 0;
  let callHead = 'Counting has begun';
  let callSub = 'Too early to call.';
  if (leader && proj && (done || !proj.early)) {
    const gap = need - (done ? leaderSeats : proj.mid);
    if (done) {
      callHead = gap <= 0 ? `${leader.name} win a majority` : `${leader.name} largest party`;
      callSub = gap <= 0 ? `${leaderSeats} seats, ${leaderSeats - need} clear of the ${need} needed.` : `${leaderSeats} seats, ${gap} short of a majority of ${need}.`;
    } else if (proj.lo >= need) {
      callHead = `${leader.name} heading for a majority`;
      callSub = `Projected ${proj.mid} seats, range ${proj.lo} to ${proj.hi}.`;
    } else {
      callHead = `${leader.name} largest party`;
      callSub = `Projected ${proj.mid} seats, range ${proj.lo} to ${proj.hi}. ${gap > 0 ? `${gap} short of a majority.` : 'A majority is within the range.'}`;
    }
  }

  return (
    <div className="en" style={{ ['--party' as string]: pp.color }}>
      <header className="en-top">
        <div className="en-top-id">
          <span className="brand-mark" aria-hidden>
            <i style={{ height: 8 }} />
            <i style={{ height: 14 }} />
            <i style={{ height: 11 }} />
          </span>
          <div className="col" style={{ gap: 0 }}>
            <span className="eyebrow">{local ? 'Local election night' : 'Election night'}</span>
            <h1 className="en-title">{r.label}</h1>
          </div>
        </div>
        <div className="en-top-country">
          <Flag spec={g.country.flag} width={34} />
          <span className="en-country">{g.country.name}</span>
        </div>
        <div className="en-counter">
          <span className="eyebrow">Declared</span>
          <span className="en-counter-num num">
            {declared}
            <span className="faint"> / {n}</span>
          </span>
        </div>
        <div className="en-controls" role="group" aria-label="Count speed">
          {done ? (
            <Tag tone="pos">Count complete</Tag>
          ) : (
            <>
              <button className={`en-speed ${speed === 1 ? 'is-on' : ''}`} onClick={() => setSpeed(1)}>1x</button>
              <button className={`en-speed ${speed === 4 ? 'is-on' : ''}`} onClick={() => setSpeed(4)}>4x</button>
              <button className="en-speed" onClick={() => setDeclared(n)}>Skip to end</button>
            </>
          )}
        </div>
      </header>
      <div className="en-progress" aria-hidden>
        <div style={{ width: `${(declared / n) * 100}%` }} />
      </div>

      <div className="en-body">
        <section className="en-feed-col">
          {mine && (
            <div className={`en-you ${r.playerWonSeat ? 'is-won' : 'is-lost'}`}>
              <div className="eyebrow">Your {word}</div>
              <div className="en-you-name">{mine.name}</div>
              <div className="en-you-result">
                {r.playerWonSeat
                  ? local
                    ? `You are elected ${g.country.titles.councillor}.`
                    : `You hold a seat as ${g.country.titles.member}.`
                  : 'You have lost your seat.'}
              </div>
              <Shares g={g} c={mine} />
            </div>
          )}
          <div className="en-col-head">
            <span className="eyebrow">Declarations</span>
            <span className="faint num">{declared}</span>
          </div>
          <ol className="en-feed">
            {feed.length === 0 && <li className="en-feed-empty faint">The first result is expected shortly.</li>}
            {feed.map((c) => {
              const wins = c.winners.reduce<Record<string, number>>((m, w) => ({ ...m, [w]: (m[w] ?? 0) + 1 }), {});
              return (
                <li key={c.id} className={`en-decl ${c.isPlayer ? 'is-player' : ''}`}>
                  <div className="spread">
                    <span className="en-decl-name">{c.name}</span>
                    {c.seats > 1 && <span className="faint num en-decl-seats">{c.seats} seats</span>}
                  </div>
                  <div className="row en-decl-wins">
                    {Object.entries(wins).map(([id, k]) => {
                      const p = partyById(g, id);
                      return (
                        <span key={id} className="row" style={{ gap: 4 }}>
                          <PartyChip color={p?.color ?? 'var(--text-3)'} short={p?.short ?? id} size="sm" />
                          {k > 1 && <span className="num faint">x{k}</span>}
                        </span>
                      );
                    })}
                  </div>
                  <Shares g={g} c={c} />
                </li>
              );
            })}
          </ol>
        </section>

        <section className="en-centre">
          <div className="en-tiles">
            {ranking.map((p) => {
              const s = liveSeats(p.id);
              const isPlayer = p.id === g.playerPartyId;
              return (
                <div key={p.id} className={`en-tile ${isPlayer ? 'is-player' : ''} ${s >= need ? 'is-majority' : ''}`} style={{ ['--pc' as string]: p.color }}>
                  <div className="spread">
                    <span className="en-tile-name">{p.short}</span>
                    {isPlayer && <span className="eyebrow">You</span>}
                  </div>
                  <div className="en-tile-seats num">
                    <Ticker value={s} decimals={0} duration={320} />
                  </div>
                  <div className="spread en-tile-foot">
                    <span className="faint">was <span className="num">{prior(p)}</span></span>
                    <span className="num faint">{liveShare(p.id).toFixed(1)}%</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="en-hemi">
            <Hemicycle parts={parts} total={r.totalSeats} size={520} filled={tally.seatCount} />
            <div className="en-hemi-label">
              <span className="num en-hemi-n">{tally.seatCount}</span>
              <span className="faint">of {r.totalSeats} seats filled</span>
            </div>
          </div>
          <SeatBar parts={parts} total={r.totalSeats} majority={need} height={16} />

          <div className="en-call">
            <div className="eyebrow">{done ? 'Result' : 'Live projection'}</div>
            <div className="en-call-head">{callHead}</div>
            <div className="muted">{callSub}</div>
            {proj && (
              <div className="en-range" aria-hidden>
                <div className="en-range-track">
                  <div
                    className="en-range-band"
                    style={{ left: `${(proj.lo / r.totalSeats) * 100}%`, width: `${Math.max(0.6, ((proj.hi - proj.lo) / r.totalSeats) * 100)}%`, background: leader?.color }}
                  />
                  <div className="en-range-mid" style={{ left: `${(proj.mid / r.totalSeats) * 100}%` }} />
                  <div className="en-range-maj" style={{ left: `${(need / r.totalSeats) * 100}%` }} />
                </div>
                <div className="spread faint en-range-foot">
                  <span className="num">0</span>
                  <span>
                    Majority <span className="num">{need}</span>
                  </span>
                  <span className="num">{r.totalSeats}</span>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className="en-side">
          <div className="en-col-head">
            <span className="eyebrow">Share of the vote</span>
            <span className="faint">{done ? 'Final' : 'So far'}</span>
          </div>
          <div className="en-shares">
            {[...shown].sort((a, b) => liveShare(b.id) - liveShare(a.id)).map((p) => (
              <div key={p.id} className="en-share">
                <PartyChip color={p.color} short={p.short} size="sm" />
                <Bar value={liveShare(p.id)} max={60} color={p.color} height={8} />
                <span className="num en-share-n">{liveShare(p.id).toFixed(1)}</span>
              </div>
            ))}
          </div>

          <div className="en-col-head" style={{ marginTop: 22 }}>
            <span className="eyebrow">Results desk</span>
            {!flavour && <Spinner size={12} />}
          </div>
          <div className="en-desk" ref={deskRef}>
            {lines.slice(0, revealed).map((t, i) => (
              <div key={i} className="en-line">
                <div className="en-line-who">
                  <span className="en-line-name">{presenter}</span>
                  <span className="faint">Results desk</span>
                </div>
                <p>{t}</p>
              </div>
            ))}
            {revealed === 0 && <p className="faint en-desk-wait">{flavour ? 'Waiting for the first declarations.' : 'The desk is getting ready.'}</p>}
          </div>
        </section>
      </div>

      {!local && (r as ElectionResultX).stv && <StvSection g={g} r={r as ElectionResultX} declared={order.slice(0, declared)} />}

      {done && <Final g={g} r={r} flavour={flavour} leaderId={ranking[0]?.id} local={local} />}
    </div>
  );
}

function Shares({ g, c }: { g: GameState; c: ElectionSeatResult }) {
  const top = Object.entries(c.shares)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3);
  return (
    <div className="en-mini">
      {top.map(([id, v]) => {
        const p = partyById(g, id);
        return (
          <div key={id} className="en-mini-row">
            <span className="en-mini-name">{p?.short ?? id}</span>
            <Bar value={v} max={60} color={p?.color ?? 'var(--text-3)'} height={4} />
            <span className="num en-mini-n">{v.toFixed(1)}</span>
          </div>
        );
      })}
    </div>
  );
}

function Final({ g, r, flavour, leaderId, local }: { g: GameState; r: ElectionResult; flavour: Flavour | null; leaderId?: string; local: boolean }) {
  const need = majority(r.totalSeats);
  const pp = playerParty(g);
  const mySeats = r.seats[pp.id] ?? 0;
  const largest = leaderId === pp.id || mySeats >= Math.max(...Object.values(r.seats));
  const leads = !local && isLeader(g);
  const opts = leads ? playerCoalitionOptions(g, r.seats) : [];
  const showGovern = leads && (opts.length > 0 || largest);
  const seatLine =
    r.playerWonSeat === undefined
      ? null
      : r.playerWonSeat
        ? local
          ? `You were elected ${g.country.titles.councillor}.`
          : `You held your seat in the ${g.country.titles.legislatureShort.replace(/^the /i, '')}.`
        : 'You lost your own seat.';

  return (
    <section className="en-final">
      <div className="en-final-main">
        <div className="eyebrow">The verdict of the count</div>
        {flavour ? (
          <>
            <h2 className="en-final-head">{flavour.headline}</h2>
            <p className="en-final-text">{flavour.analysis}</p>
          </>
        ) : (
          <p className="faint row">
            <Spinner size={14} /> The desk is writing up the result.
          </p>
        )}
        <div className="en-final-facts">
          <span>
            {pp.name}: <span className="num">{mySeats}</span> seats
            <span className="faint"> ({mySeats - (g.gov.seats[pp.id] ?? pp.seats ?? 0) >= 0 ? '+' : ''}{mySeats - (g.gov.seats[pp.id] ?? pp.seats ?? 0)})</span>, <span className="num">{(r.shares[pp.id] ?? 0).toFixed(1)}%</span> of the vote
          </span>
          {seatLine && <span className={r.playerWonSeat ? 'pos' : 'neg'}>{seatLine}</span>}
        </div>
      </div>

      <div className="en-final-act">
        {showGovern ? (
          <>
            <div className="eyebrow">Forming a government</div>
            {opts.length === 0 && <p className="muted">No combination of partners reaches {need} seats.</p>}
            {opts.map((o, i) => (
              <div key={o.partners.join('+') || 'alone'} className="en-opt">
                <div className="spread">
                  <div className="row" style={{ flexWrap: 'wrap' }}>
                    <PartyChip color={pp.color} short={pp.short} size="sm" />
                    {o.parties.map((p) => (
                      <span key={p.id} className="row" style={{ gap: 6 }}>
                        <Icon name="plus" size={12} />
                        <PartyChip color={p.color} short={p.short} size="sm" />
                      </span>
                    ))}
                    {i === 0 && <Tag tone="accent">Closest fit</Tag>}
                  </div>
                  <span className="num">
                    {o.seats} <span className="faint">/ {need}</span>
                  </span>
                </div>
                {o.redLines.length > 0 && (
                  <ul className="en-redlines faint">
                    {o.redLines.slice(0, 3).map((l) => (
                      <li key={l}>{l}</li>
                    ))}
                  </ul>
                )}
                <Button variant={i === 0 ? 'primary' : 'secondary'} size="sm" onClick={() => concludeGeneralElection({ partners: o.partners })}>
                  {o.partners.length ? `Govern with ${o.parties.map((p) => p.short).join(' and ')}` : 'Govern alone'}
                </Button>
              </div>
            ))}
            {largest && mySeats < need && (
              <Button variant="secondary" onClick={() => concludeGeneralElection({ partners: [] })}>
                Govern as a minority
              </Button>
            )}
          </>
        ) : (
          <Button variant="primary" size="lg" iconRight="chevron" onClick={() => (local ? concludeLocalElection() : concludeGeneralElection())}>
            Continue
          </Button>
        )}
      </div>
    </section>
  );
}

/** Counts for the player's own constituency and the longest, closest ones, shown as soon as they are declared. */
function StvSection({ g, r, declared }: { g: GameState; r: ElectionResultX; declared: ElectionSeatResult[] }) {
  const counts = r.stv ?? {};
  const open = declared.filter((c) => counts[c.id]);
  const mine = open.find((c) => c.isPlayer);
  const headline = useMemo(
    () =>
      open
        .filter((c) => !c.isPlayer)
        .map((c) => ({ c, n: counts[c.id].stages.length }))
        .sort((a, b) => b.n - a.n)
        .slice(0, 4)
        .map((x) => x.c),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open.length],
  );
  const [pick, setPick] = useState<string | null>(null);
  const shownId = pick && counts[pick] ? pick : mine?.id ?? headline[0]?.id;
  const shown = shownId ? open.find((c) => c.id === shownId) : undefined;
  if (!shown || !counts[shown.id]) return null;
  const chips = [...(mine ? [mine] : []), ...headline];
  return (
    <section className="en-count" aria-label="The count">
      <div className="en-count-head">
        <div className="col" style={{ gap: 2 }}>
          <span className="eyebrow">Proportional representation, single transferable vote</span>
          <h2 className="en-count-title">Inside the count: {shown.name}</h2>
        </div>
        <div className="en-count-chips" role="group" aria-label="Choose a constituency">
          {chips.map((c) => (
            <button key={c.id} className={`en-chip ${c.id === shown.id ? 'is-on' : ''}`} onClick={() => setPick(c.id)}>
              {c.isPlayer ? 'Your seat' : c.name}
            </button>
          ))}
          {open.length > chips.length && (
            <select className="select en-chip-select" aria-label="Any other constituency" value="" onChange={(e) => setPick(e.target.value)}>
              <option value="">Other constituencies</option>
              {open.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>
      <StvCountView key={shown.id} count={counts[shown.id]} parties={g.parties} autoPlay label={shown.isPlayer ? `Your constituency · ${shown.name}` : shown.name} />
    </section>
  );
}

/** What the player promised, how long the counts ran and how it went, so the desk's commentary can use it. */
function campaignFacts(g: GameState, r: ElectionResult) {
  const ctx = systemContext(g) as Record<string, unknown>;
  const stv = (r as ElectionResultX).stv;
  const counts = stv
    ? Object.entries(stv)
        .map(([id, c]) => ({ name: r.constituencies.find((x) => x.id === id)?.name ?? id, counts: c.stages.length, seats: c.seats, decided_on_transfers: c.stages.length > 3 }))
        .sort((a, b) => b.counts - a.counts)
        .slice(0, 3)
    : undefined;
  return {
    broken_promises: ctx.broken_promises,
    kept_promises: ctx.kept_promises,
    flip_flop_attacks: ctx.flip_flop_attacks,
    longest_counts: counts,
  };
}

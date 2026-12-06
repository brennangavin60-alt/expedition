import { useEffect, useMemo, useState } from 'react';
import { slateTarget } from '../../../game/career';
import { core } from '../../../game/coreState';
import { leaderOf, playerParty, rivals } from '../../../game/selectors';
import type { GameState } from '../../../game/state';
import { PartyLogo } from '../../../ui/emblems';
import { factionName } from '../../parliament/engine';
import { parliament } from '../../parliament/state';
import { jitter, chamberMembers } from '../roster';
import { Figure, SceneDefs, SceneTitle, VoteTally, Verdict, memberProps, useCalm, useTiming } from '../kit';
import type { SceneProps } from '../registry';
import type { Member } from '../store';
import { VIEW, layoutColumns, layoutShelf, moodColor, moodWord, type Group } from './layout';
import './partyroom.css';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const SIDE_COLORS = ['#f5b700', '#4aa3ff', '#ff6b6b'];

interface Side {
  id: string;
  name: string;
  color: string;
  isPlayer: boolean;
  /** share of elected members, 0..100 */
  share: number;
  total?: number;
}

interface Item {
  m: Member;
  /** recruited but not yet elected */
  cand?: boolean;
  chair?: boolean;
}

// ------------------------------------------------------------------ data

function roster(g: GameState): { items: Item[]; seats: number } {
  const pid = g.playerPartyId;
  const pp = playerParty(g);
  const seats = g.gov.seats[pid] ?? 0;
  let ms: Member[] = chamberMembers(g)
    .filter((m) => m.partyId === pid)
    .map((m) => (m.isPlayer ? { ...m, factionId: g.career.factionId, factionName: factionName(g, g.career.factionId) } : m));
  if (!ms.length) {
    // no seats yet: the named people around the party, and the player
    ms = [{ id: 'player', name: g.player.name, partyId: pid, color: pp.color, isPlayer: true, loyalty: 100, role: g.office, factionId: g.career.factionId, factionName: factionName(g, g.career.factionId) }];
    for (const c of g.characters.filter((c) => c.active && c.partyId === pid && c.role !== 'journalist' && c.role !== 'foreign_leader')) {
      ms.push({ id: c.id, name: c.name, partyId: pid, color: pp.color, charId: c.id, factionId: c.factionId, factionName: factionName(g, c.factionId), loyalty: Math.round((c.relationship + 100) / 2), role: c.title });
    }
  }
  const items: Item[] = ms.map((m) => ({ m }));
  const found = g.career.path === 'found';
  if (found || seats === 0) {
    const unelected = found ? Math.max(0, g.career.candidates - seats) : 0;
    for (let i = 0; i < unelected; i++) {
      items.push({ cand: true, m: { id: `cand-${i}`, name: `Candidate ${i + 1}`, partyId: pid, color: pp.color, loyalty: Math.round(g.gov.partyUnity), role: 'Recruited, not yet elected' } });
    }
    const cap = found ? Math.max(slateTarget(g), g.career.candidates, ms.length) : 10;
    for (let i = items.length; i < cap; i++) items.push({ chair: true, m: { id: `chair-${i}`, name: 'Empty chair', partyId: pid, color: pp.color, loyalty: 0 } });
  }
  return { items, seats };
}

function sidesFor(g: GameState, stage: 0 | 1 | 2): Side[] | null {
  const res = core(g).contest;
  const mine = clamp(g.career.mpSupport, 5, 95);
  const mk = (id: string, name: string, isPlayer: boolean, share: number, i: number, total?: number): Side => ({ id, name, color: SIDE_COLORS[i] ?? SIDE_COLORS[2], isPlayer, share, total });
  if (res) {
    const order = [...res.candidates].sort((a, b) => Number(b.isPlayer) - Number(a.isPlayer));
    if (stage === 2) return order.map((c, i) => mk(c.id, c.name, c.isPlayer, c.mps, i, c.total));
    const others = order.filter((c) => !c.isPlayer);
    return order.map((c, i) => mk(c.id, c.name, c.isPlayer, c.isPlayer ? mine : (100 - mine) / Math.max(1, others.length), i));
  }
  if (!g.gov.challengeDue) return null;
  const leads = g.rung === 'leader' || g.rung === 'head';
  const other = leads ? rivals(g).sort((a, b) => b.ambition - a.ambition)[0] : leaderOf(g, g.playerPartyId);
  if (!other) return null;
  return [mk('player', g.player.name, true, mine, 0), mk(other.id, other.name, false, 100 - mine, 1)];
}

/** Heads per side: largest remainder, named candidates and the player stay on their own side. */
function assign(items: Item[], sides: Side[]): Record<string, number> {
  const real = items.filter((i) => !i.chair && !i.cand);
  const out: Record<string, number> = {};
  const n = real.length;
  const raw = sides.map((s) => (s.share / 100) * n);
  const quota = raw.map(Math.floor);
  let left = n - quota.reduce((a, b) => a + b, 0);
  raw
    .map((r, i) => ({ i, f: r - Math.floor(r) }))
    .sort((a, b) => b.f - a.f)
    .forEach(({ i }) => {
      if (left-- > 0) quota[i]++;
    });
  const free: Item[] = [];
  for (const it of real) {
    const k = sides.findIndex((s) => (s.isPlayer && it.m.isPlayer) || s.id === it.m.charId);
    if (k >= 0) {
      out[it.m.id] = k;
      quota[k]--;
    } else free.push(it);
  }
  free.sort((a, b) => jitter(a.m.id, 'side') - jitter(b.m.id, 'side'));
  let k = 0;
  for (const it of free) {
    while (k < sides.length - 1 && quota[k] <= 0) k++;
    out[it.m.id] = k;
    quota[k]--;
  }
  return out;
}

// ------------------------------------------------------------------ component

export function PartyRoom({ g, narrow }: SceneProps) {
  const calm = useCalm();
  const timing = useTiming();
  const pp = playerParty(g);
  const res = core(g).contest;
  const resKey = res ? `${res.kind}:${res.winnerId}:${res.candidates.map((c) => c.mps).join(',')}` : '';
  const [stage, setStage] = useState<0 | 1 | 2>(2);
  const [verdictOpen, setVerdictOpen] = useState(true);

  useEffect(() => {
    if (!res) return;
    setVerdictOpen(true);
    if (calm) {
      setStage(2);
      return;
    }
    setStage(0);
    const a = setTimeout(() => setStage(1), timing(700));
    const b = setTimeout(() => setStage(2), timing(2600));
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [resKey, calm]);

  const { items, seats } = useMemo(() => roster(g), [g]);
  const sides = sidesFor(g, res ? stage : 2);
  const split = !!sides && !(res && stage === 0);
  const sideOf = useMemo(() => (sides ? assign(items, sides) : {}), [items, sides?.map((s) => s.share).join(','), sides?.length]);

  const pr = parliament(g);
  const unity = g.gov.partyUnity;
  const leader = leaderOf(g, g.playerPartyId);
  const rivalIds = new Set(rivals(g).map((c) => c.id));
  const facLeaders = new Set(g.factions.map((f) => f.leaderId).filter(Boolean) as string[]);

  // faction clusters
  const clusters = useMemo(() => {
    const by = new Map<string, Item[]>();
    const keyOf = (it: Item) => (it.chair ? '_chairs' : it.cand ? '_cand' : it.m.factionId ?? '_none');
    for (const it of items) {
      const k = keyOf(it);
      by.set(k, [...(by.get(k) ?? []), it]);
    }
    const order = [...g.factions.map((f) => f.id), '_none', '_cand', '_chairs'];
    return order
      .filter((k) => by.has(k))
      .map((k) => {
        const its = by.get(k)!;
        its.sort((a, b) => Number(!!b.m.charId || !!b.m.isPlayer) - Number(!!a.m.charId || !!a.m.isPlayer));
        const real = its.filter((i) => !i.chair && !i.cand);
        const avgL = real.length ? real.reduce((a, i) => a + i.m.loyalty, 0) / real.length : 60;
        const anger = pr.anger[k] ?? 0;
        const mood = clamp(100 - anger * 2.4 - (100 - avgL) * 0.55 - Math.max(0, 60 - unity) * 0.5, 0, 100);
        const f = g.factions.find((x) => x.id === k);
        const name = f?.name ?? (k === '_cand' ? 'Recruited, not yet elected' : k === '_chairs' ? (seats === 0 ? 'Room for the party to grow' : 'Empty chairs') : 'Unaligned');
        return { key: k, name, items: its, real: real.length, mood, anger, special: k.startsWith('_') && k !== '_none' };
      });
  }, [items, g.factions, unity, pr.anger]);

  const layout = useMemo(() => {
    if (split && sides) {
      const groups: Group[] = sides.map((s, i) => ({ key: `side-${i}`, ids: items.filter((it) => !it.chair && !it.cand && sideOf[it.m.id] === i).map((it) => it.m.id) }));
      const extra = items.filter((it) => it.chair || it.cand).map((it) => it.m.id);
      const l = layoutColumns(groups);
      // chairs and unelected candidates wait along the back of the room
      extra.forEach((id, i) => (l.pos[id] = { x: 60 + (i * (VIEW.w - 120)) / Math.max(1, extra.length - 1 || 1), y: 500 }));
      return l;
    }
    return layoutShelf(clusters.map((c) => ({ key: c.key, ids: c.items.map((i) => i.m.id) })));
  }, [split, items, clusters, sideOf, sides]);

  const counts = sides ? sides.map((_, i) => items.filter((it) => !it.chair && !it.cand && sideOf[it.m.id] === i).length) : [];
  const n = counts.reduce((a, b) => a + b, 0);
  const winnerIdx = res && stage === 2 ? sides?.findIndex((s) => s.id === res.winnerId) ?? -1 : -1;
  const found = g.career.path === 'found';
  const real = items.filter((i) => !i.chair && !i.cand).length;

  const sub = sides ? (
    <span>{res ? 'The parliamentary party divides' : `A challenge is tabled. ${sides[1]?.name ?? 'A colleague'} has the signatures.`}</span>
  ) : (
    <span>
      {real} {g.country.titles.member}
      {real === 1 ? '' : 's'} · unity <span className="num">{Math.round(unity)}</span>
      {found && ` · ${g.career.candidates} of ${slateTarget(g)} candidates recruited`}
      {!found && seats === 0 && ' · no seats yet'}
    </span>
  );

  const verdict = res && stage === 2 && verdictOpen && (
    <Verdict
      key={resKey}
      kicker="Leadership contest"
      big={res.playerWon ? 'Victory' : 'Defeat'}
      sub={res.candidates.find((c) => c.id === res.winnerId)?.name + ` wins with ${res.candidates.find((c) => c.id === res.winnerId)?.total.toFixed(1)}%`}
      tone={res.playerWon ? 'pos' : 'neg'}
      onDone={() => setVerdictOpen(false)}
    />
  );

  // ---- phones: list by faction (or by side during a contest)
  if (narrow) {
    const lists: { key: string; title: string; its: Item[]; note?: string }[] = split && sides
      ? sides.map((s, i) => ({ key: s.id, title: s.name, its: items.filter((it) => !it.chair && !it.cand && sideOf[it.m.id] === i), note: `${counts[i]} of ${n}` }))
      : clusters.filter((c) => !c.items.every((i) => i.chair)).map((c) => ({ key: c.key, title: c.name, its: c.items.filter((i) => !i.chair), note: c.special ? undefined : `${moodWord(c.mood)} · ${c.real}` }));
    return (
      <div className="pr-list">
        <SceneTitle kicker="Party room" title={pp.name} sub={sub} />
        {sides && (
          <div className="pr-listcount num">{sides.map((s, i) => `${s.name} ${counts[i]}`).join(' · ')}</div>
        )}
        <div className="pr-listbody">
          {lists.map((l) => (
            <section key={l.key}>
              <h3>
                {l.title} {l.note && <span className="num faint">{l.note}</span>}
              </h3>
              <ul className="sc-list">
                {l.its.map((it) => (
                  <li key={it.m.id} {...memberProps(it.m, { party: pp.name })}>
                    <i style={{ background: it.cand ? 'transparent' : it.m.color, border: it.cand ? `1px dashed ${it.m.color}` : undefined }} />
                    <span className="grow">{it.m.isPlayer ? `${it.m.name} (you)` : it.m.name}</span>
                    {!it.m.isPlayer && <span className="num faint">{it.m.loyalty}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!items.some((i) => !i.chair) && <p className="faint" style={{ padding: 12 }}>The room is empty. Nobody sits for {pp.short} yet.</p>}
        </div>
        {verdict}
      </div>
    );
  }

  const d = layout.d;
  const fs = d * 0.82;
  const roleRing = (it: Item) => {
    const m = it.m;
    if (m.isPlayer) return { ring: '#fff4d6' };
    if (leader && m.charId === leader.id) return { ring: '#f5b700', dash: true };
    if (m.charId && rivalIds.has(m.charId)) return { ring: '#ff6b6b', dash: true };
    if (m.charId && facLeaders.has(m.charId)) return { ring: '#8ec5ff', dash: true };
    if (it.cand) return { ring: '#9aa3b5', dash: true };
    return {};
  };

  return (
    <div className={`pr-room ${calm ? 'calm' : ''}`}>
      <svg viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} preserveAspectRatio="xMidYMid meet" className="pr-svg" role="group" aria-label={`${pp.name} party room`}>
        <SceneDefs id="pr" />
        <defs>
          <linearGradient id="pr-wall" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#0a1226" />
            <stop offset="1" stopColor="#101a33" />
          </linearGradient>
          <radialGradient id="pr-lamp" cx="50%" cy="0%" r="100%">
            <stop offset="0" stopColor="#ffd98a" stopOpacity="0.5" />
            <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="pr-banner" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={pp.color} stopOpacity="0.95" />
            <stop offset="1" stopColor={pp.color} stopOpacity="0.55" />
          </linearGradient>
        </defs>

        {/* back wall, wainscot, floor in perspective */}
        <rect width={VIEW.w} height={VIEW.h} fill="url(#pr-wall)" />
        <rect y="150" width={VIEW.w} height="26" fill="url(#pr-wood)" opacity="0.7" />
        {[120, 300, 500, 700, 880].map((x) => (
          <rect key={x} x={x - 22} y="40" width="44" height="100" rx="3" fill="#0d1730" stroke="#1d2b4d" strokeWidth="1" />
        ))}
        <polygon points={`0,176 ${VIEW.w},176 ${VIEW.w},${VIEW.h} 0,${VIEW.h}`} fill="url(#pr-floor)" />
        {[0.12, 0.3, 0.55, 0.85].map((f, i) => (
          <line key={i} x1="0" x2={VIEW.w} y1={176 + (VIEW.h - 176) * f} y2={176 + (VIEW.h - 176) * f} stroke="#18264a" strokeOpacity={0.5} />
        ))}
        {[-4, -2, 0, 2, 4].map((k) => (
          <line key={k} x1={500 + k * 40} y1="176" x2={500 + k * 230} y2={VIEW.h} stroke="#18264a" strokeOpacity="0.45" />
        ))}
        {/* party banner */}
        <g transform="translate(436 8)">
          <path d="M0 0 H128 V92 L64 112 L0 92 Z" fill="url(#pr-banner)" stroke="#f5b700" strokeOpacity="0.35" />
          <g transform="translate(32 16)">
            {pp.logo ? <PartyLogo spec={pp.logo} size={64} /> : <text x="32" y="44" textAnchor="middle" className="pr-banner-t" fill="#fff">{pp.short}</text>}
          </g>
        </g>
        {[170, 830].map((x) => (
          <g key={x} className="pr-lamp">
            <ellipse cx={x} cy="100" rx="110" ry="130" fill="url(#pr-lamp)" />
            <circle cx={x} cy="42" r="5" fill="#ffe3a3" filter="url(#pr-glow)" />
          </g>
        ))}

        {/* cluster pools and labels */}
        {clusters.map((c) => {
          const b = layout.boxes[c.key];
          const showShelf = !split && b;
          const col = c.special ? '#7c8698' : moodColor(c.mood);
          return (
            <g key={c.key} className="pr-cluster" style={{ opacity: showShelf ? 1 : 0 }} aria-hidden={!showShelf}>
              {b && <ellipse cx={b.cx} cy={b.y + 52} rx={b.w * 0.62} ry={Math.max(30, b.w * 0.28)} fill={col} opacity={c.special ? 0.06 : 0.16} filter="url(#pr-soft)" />}
              {b && (
                <text x={b.cx} y={b.y + 12} textAnchor="middle" className="pr-flabel">
                  {c.name}
                </text>
              )}
              {b && !c.special && (
                <text x={b.cx} y={b.y + 25} textAnchor="middle" className="pr-fmood num" fill={col}>
                  {moodWord(c.mood).toUpperCase()} · {c.real}
                </text>
              )}
            </g>
          );
        })}
        {sides?.map((s, i) => {
          const b = split ? layout.boxes[`side-${i}`] : undefined;
          return (
            <g key={s.id} className="pr-side" style={{ opacity: b ? 1 : 0 }}>
              {b && (
                <>
                  <ellipse cx={b.cx} cy={b.y + 110} rx={b.w * 0.5} ry="110" fill={s.color} opacity={winnerIdx === i ? 0.3 : 0.14} filter="url(#pr-soft)" />
                  <text x={b.cx} y={b.y + 8} textAnchor="middle" className="pr-slabel" fill={s.color}>
                    {s.isPlayer ? `${s.name} (you)` : s.name}
                  </text>
                  <text x={b.cx} y={b.y + 26} textAnchor="middle" className="pr-fmood num" fill="#e8ecf4">
                    {counts[i]} OF {n}
                    {s.total !== undefined && ` · ${s.total.toFixed(1)}% OVERALL`}
                  </text>
                </>
              )}
            </g>
          );
        })}

        {/* people */}
        {items.map((it) => {
          const p = layout.pos[it.m.id];
          if (!p) return null;
          const idx = sideOf[it.m.id];
          const winning = winnerIdx >= 0 && idx === winnerIdx;
          const sideCol = split && sides && idx !== undefined ? sides[idx]?.color : undefined;
          const cl = clusters.find((c) => c.items.includes(it));
          const tense = !split && cl && !cl.special && cl.mood < 40;
          const delay = calm ? 0 : Math.round(jitter(it.m.id, 'mv') * 420);
          const style = { transform: `translate(${p.x}px, ${p.y}px)`, transitionDelay: `${delay}ms` };
          if (it.chair) {
            return (
              <g key={it.m.id} className="pr-mem" style={style} aria-hidden>
                <rect x={-d * 0.32} y={-d * 0.55} width={d * 0.64} height={d * 0.6} rx={d * 0.12} fill="none" stroke="#4b5a7d" strokeWidth="1" strokeDasharray="2 2" opacity="0.7" />
              </g>
            );
          }
          const rr = roleRing(it);
          const named = !!it.m.charId || it.m.isPlayer;
          const label = it.m.isPlayer ? 'You' : it.m.charId && (rivalIds.has(it.m.charId) || facLeaders.has(it.m.charId) || it.m.charId === leader?.id) ? it.m.name.split(' ').slice(-1)[0] : '';
          return (
            <g key={it.m.id} className={`pr-mem ${tense ? 'is-tense' : ''}`} style={style}>
              <Figure
                x={0}
                y={0}
                size={named ? fs * 1.2 : fs}
                color={it.m.color}
                lit={winning}
                dim={it.cand}
                ring={rr.ring}
                ringDash={rr.dash}
                glowId="pr"
                {...memberProps(it.m, { party: pp.name, extra: it.cand ? ['Not yet elected'] : [] })}
                style={{ cursor: 'pointer', ['--j' as string]: `${(jitter(it.m.id) * -4).toFixed(2)}s` }}
              >
                {sideCol && split && <circle r={d * 0.14} cx={0} cy={d * 0.34} fill={sideCol} opacity="0.9" />}
                {label && d >= 14 && (
                  <text y={d * 0.72} textAnchor="middle" className="pr-name">
                    {label}
                  </text>
                )}
              </Figure>
            </g>
          );
        })}

        {!items.some((i) => !i.chair) && (
          <text x="500" y="320" textAnchor="middle" className="pr-flabel">
            The room is empty
          </text>
        )}
      </svg>

      <SceneTitle kicker={sides ? 'Leadership contest' : 'Party room'} title={pp.name} sub={sub} />

      {sides && split && (
        <div className="pr-tally">
          {sides.length === 2 ? (
            <VoteTally yes={counts[0]} no={counts[1]} total={Math.max(1, n)} need={Math.ceil(n / 2)} labels={[sides[0].name, sides[1].name]} tense />
          ) : (
            <div className="sc-tally is-tense pr-multi num">
              {sides.map((s, i) => (
                <span key={s.id} style={{ color: s.color }}>
                  {s.name} {counts[i]}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="pr-legend num" aria-hidden>
        <span>
          <i style={{ background: '#fff4d6' }} /> you
        </span>
        <span>
          <i style={{ background: '#f5b700' }} /> leader
        </span>
        <span>
          <i style={{ background: '#ff6b6b' }} /> rival
        </span>
        <span>
          <i style={{ background: '#8ec5ff' }} /> faction head
        </span>
      </div>
      {verdict}
    </div>
  );
}

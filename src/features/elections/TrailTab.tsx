import { useMemo, useState } from 'react';
import type { Party } from '../../../shared/types';
import { buildConstituencies, playerConstituency, type Constituency } from '../../engine/elections';
import { dhondt } from '../../engine/elections';
import { fmtMoney } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { update } from '../../game/store';
import { SeatBar } from '../../ui/charts';
import { PartyChip } from '../../ui/emblems';
import { Icon } from '../../ui/Icon';
import { Button, Panel, Tag } from '../../ui/kit';
import { CAMPAIGN_DAYS, allocOf, currentLocalPolling, defaultAlloc, moneyPool, regionShift, saveAlloc, totals, type Alloc } from './campaign';

const MONEY_STEP = 5;
const MAX_TILES = 40;

const lead = (shares: Record<string, number>) => Object.entries(shares).sort((a, b) => b[1] - a[1]);

export function TrailTab({ g }: { g: GameState }) {
  const cons = useMemo(() => buildConstituencies(g.country), [g.country]);
  const alloc = allocOf(g);
  const poll = useMemo(() => currentLocalPolling(g, alloc), [g.parties, g.approval, g.groups, g.sys.elections, g.career.localSupport]);
  const pool = moneyPool(g);
  const used = totals(alloc);
  const daysLeft = CAMPAIGN_DAYS - used.days;
  const moneyLeft = pool - used.money;
  const mine = playerConstituency(cons, g.player.regionId);
  const pp = g.parties.find((p) => p.id === g.playerPartyId)!;
  const [sel, setSel] = useState<string>(g.player.regionId);
  const byParty = Object.fromEntries(g.parties.map((p) => [p.id, p]));

  const set = (a: Alloc) => update((s) => saveAlloc(s, a));
  const bump = (kind: 'days' | 'money', id: string, d: number) => {
    const next: Alloc = { days: { ...alloc.days }, money: { ...alloc.money } };
    const step = kind === 'days' ? d : d * MONEY_STEP;
    const v = Math.max(0, (next[kind][id] ?? 0) + step);
    const delta = v - (next[kind][id] ?? 0);
    if (kind === 'days' && delta > daysLeft) return;
    if (kind === 'money' && delta > moneyLeft) return;
    next[kind][id] = v;
    set(next);
  };

  const rows = g.country.regions.map((r) => {
    const list = cons.filter((c) => c.regionId === r.id);
    const seatsN = list.reduce((t, c) => t + c.seats, 0);
    let mineShare = 0;
    const leads: Record<string, number> = {};
    let marginal = 0;
    for (const c of list) {
      const sh = poll[c.id] ?? {};
      const ranked = lead(sh);
      mineShare += (sh[g.playerPartyId] ?? 0) * c.seats;
      leads[ranked[0]?.[0]] = (leads[ranked[0]?.[0]] ?? 0) + 1;
      if (c.seats === 1 ? ranked[0][0] !== g.playerPartyId && ranked[0][1] - (sh[g.playerPartyId] ?? 0) < 5 : false) marginal++;
      if (c.seats > 1) {
        const exp = ((sh[g.playerPartyId] ?? 0) / 100) * c.seats;
        if (Math.abs(exp - Math.round(exp) - 0.0) > 0.28 && exp > 0.3) marginal++;
      }
    }
    return { r, list, seatsN, share: seatsN ? mineShare / seatsN : 0, leads, marginal, shift: regionShift(g, r.id, alloc) };
  });

  const projected = useMemo(() => {
    const seats: Record<string, number> = {};
    for (const c of cons) {
      const sh = poll[c.id] ?? {};
      const winners = c.seats === 1 ? [lead(sh)[0]?.[0]] : dhondt(sh, c.seats);
      for (const w of winners) if (w) seats[w] = (seats[w] ?? 0) + 1;
    }
    return seats;
  }, [poll, cons]);

  const parts = g.parties.map((p) => ({ id: p.id, label: p.short, color: p.color, seats: projected[p.id] ?? 0 })).filter((p) => p.seats > 0).sort((a, b) => b.seats - a.seats);
  const selRow = rows.find((x) => x.r.id === sel) ?? rows[0];
  const nowShare = poll[mine.id]?.[g.playerPartyId] ?? 0;

  return (
    <div className="col" style={{ gap: 'var(--gap)' }}>
      <Panel
        eyebrow="Campaign trail"
        title="Where to spend the campaign"
        actions={
          <div className="row" style={{ gap: 6 }}>
            <Button size="sm" variant="secondary" onClick={() => set(defaultAlloc(g.country))}>
              Spread by population
            </Button>
            <Button size="sm" variant="ghost" onClick={() => set({ days: Object.fromEntries(g.country.regions.map((r) => [r.id, 0])), money: Object.fromEntries(g.country.regions.map((r) => [r.id, 0])) })}>
              Clear
            </Button>
          </div>
        }
      >
        <div className="el-stats">
          <div>
            <span className="eyebrow">Days left</span>
            <div className="el-stat num">
              {daysLeft}
              <span className="faint"> / {CAMPAIGN_DAYS}</span>
            </div>
          </div>
          <div>
            <span className="eyebrow">Money left</span>
            <div className="el-stat num">
              {fmtMoney(g, moneyLeft / 1000)}
              <span className="faint"> of {fmtMoney(g, pool / 1000)}</span>
            </div>
          </div>
          <div className="el-stat-wide">
            <span className="eyebrow">Projected seats on these numbers</span>
            <SeatBar parts={parts} total={g.country.seats} majority={Math.floor(g.country.seats / 2) + 1} height={14} />
          </div>
        </div>
        <p className="muted el-note">
          Each region gets a boost for {pp.short} with diminishing returns: the first days there count most. Money buys the same as days at roughly {MONEY_STEP} thousand for one day. Your own constituency ({mine.name}) polls {nowShare.toFixed(1)}% for you.
        </p>
      </Panel>

      <div className="el-regions">
        {rows.map(({ r, list, seatsN, share, leads, marginal, shift }) => {
          const topLead = Object.entries(leads).sort((a, b) => b[1] - a[1]);
          const tiles = tileList(list, poll, MAX_TILES, mine.id);
          return (
            <section key={r.id} className={`el-region ${sel === r.id ? 'is-sel' : ''}`}>
              <button className="el-region-head" onClick={() => setSel(r.id)} aria-pressed={sel === r.id} aria-label={`${r.name}: show constituencies`}>
                <span className="el-region-name">{r.name}</span>
                <span className="faint num">{seatsN} seats</span>
              </button>
              <div className="el-tiles" aria-hidden>
                {tiles.map((t, k) => (
                  <i key={k} className={t.mine ? 'is-mine' : ''} style={{ background: byParty[t.party]?.color ?? 'var(--text-3)' }} title={`${t.name}: ${byParty[t.party]?.short ?? ''}`} />
                ))}
              </div>
              <div className="el-leads">
                {topLead.slice(0, 3).map(([id, n]) => (
                  <span key={id} className="row" style={{ gap: 4 }}>
                    <PartyChip color={byParty[id]?.color ?? 'var(--text-3)'} short={byParty[id]?.short ?? id} size="sm" />
                    <span className="num faint">{n}</span>
                  </span>
                ))}
                {marginal > 0 && <Tag tone="accent">{marginal} in play</Tag>}
              </div>
              <div className="spread el-region-poll">
                <span className="muted">
                  {pp.short} polling <span className="num">{share.toFixed(1)}%</span>
                </span>
                <span className="num pos">{shift > 0 ? `+${shift.toFixed(1)} pts` : ''}</span>
              </div>
              <div className="el-steppers">
                <Stepper label="Days" value={alloc.days[r.id] ?? 0} onMinus={() => bump('days', r.id, -1)} onPlus={() => bump('days', r.id, 1)} plusOff={daysLeft <= 0} />
                <Stepper label="Money" value={`${(alloc.money[r.id] ?? 0)}k`} onMinus={() => bump('money', r.id, -1)} onPlus={() => bump('money', r.id, 1)} plusOff={moneyLeft < MONEY_STEP} minusOff={(alloc.money[r.id] ?? 0) <= 0} />
              </div>
            </section>
          );
        })}
      </div>

      {selRow && (
        <Panel eyebrow="Local polling" title={`${selRow.r.name}: ${selRow.list.length} constituenc${selRow.list.length === 1 ? 'y' : 'ies'}`}>
          <ul className="el-cons">
            {selRow.list.slice(0, 60).map((c) => (
              <ConsRow key={c.id} g={g} c={c} shares={poll[c.id] ?? {}} mine={c.id === mine.id} parties={g.parties} />
            ))}
          </ul>
          {selRow.list.length > 60 && <p className="faint">Showing 60 of {selRow.list.length}.</p>}
        </Panel>
      )}
    </div>
  );
}

function tileList(list: Constituency[], poll: Record<string, Record<string, number>>, max: number, mineId: string) {
  const per = Math.max(1, Math.ceil(list.length / max));
  const out: { party: string; name: string; mine: boolean }[] = [];
  for (let i = 0; i < list.length; i += per) {
    const chunk = list.slice(i, i + per);
    const tally: Record<string, number> = {};
    for (const c of chunk) {
      const top = lead(poll[c.id] ?? {})[0]?.[0];
      if (top) tally[top] = (tally[top] ?? 0) + 1;
    }
    const party = Object.entries(tally).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    out.push({ party, name: chunk.length > 1 ? `${chunk[0].name} and ${chunk.length - 1} more` : chunk[0].name, mine: chunk.some((c) => c.id === mineId) });
  }
  return out;
}

function Stepper({ label, value, onMinus, onPlus, plusOff, minusOff }: { label: string; value: number | string; onMinus: () => void; onPlus: () => void; plusOff?: boolean; minusOff?: boolean }) {
  const zero = value === 0 || value === '0k';
  return (
    <div className="el-stepper" role="group" aria-label={label}>
      <span className="faint el-stepper-label">{label}</span>
      <button className="el-step-btn" onClick={onMinus} disabled={minusOff ?? zero} aria-label={`Less ${label.toLowerCase()}`}>
        <Icon name="minus" size={14} />
      </button>
      <span className="num el-step-val">{value}</span>
      <button className="el-step-btn" onClick={onPlus} disabled={plusOff} aria-label={`More ${label.toLowerCase()}`}>
        <Icon name="plus" size={14} />
      </button>
    </div>
  );
}

function ConsRow({ g, c, shares, mine, parties }: { g: GameState; c: Constituency; shares: Record<string, number>; mine: boolean; parties: Party[] }) {
  const ranked = lead(shares).slice(0, 3);
  const top = parties.find((p) => p.id === ranked[0]?.[0]);
  const you = shares[g.playerPartyId] ?? 0;
  return (
    <li className={`el-con ${mine ? 'is-mine' : ''}`}>
      <div className="el-con-name">
        <span>{c.name}</span>
        <span className="faint num">{c.seats} seat{c.seats > 1 ? 's' : ''}</span>
        {mine && <Tag tone="accent">Your seat</Tag>}
      </div>
      <div className="el-con-shares">
        {ranked.map(([id, v]) => {
          const p = parties.find((x) => x.id === id);
          return (
            <span key={id} className="row" style={{ gap: 4 }}>
              <PartyChip color={p?.color ?? 'var(--text-3)'} short={p?.short ?? id} size="sm" />
              <span className="num">{v.toFixed(0)}</span>
            </span>
          );
        })}
      </div>
      <span className="faint el-con-you num">You {you.toFixed(1)}%{top && top.id !== g.playerPartyId && ranked[0] ? `, ${(ranked[0][1] - you).toFixed(1)} behind` : ''}</span>
    </li>
  );
}

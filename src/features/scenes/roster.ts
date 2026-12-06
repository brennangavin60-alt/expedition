// Everyone sitting in the national chamber, one entry per seat. Named characters take their party's first seats;
// the rest get generated names, stable for a save, so a seat is the same person every time it is drawn.
import type { Character, ElectionResult } from '../../../shared/types';
import { makeNames } from '../../engine/names';
import { makeRng } from '../../engine/rng';
import { isMinister, loyaltyOf } from '../parliament/engine';
import type { GameState } from '../../game/state';
import type { Member } from './store';

const SEATED_RUNGS = new Set(['backbencher', 'frontbench', 'minister', 'leader', 'head']);
const OTHERS = { id: 'others', short: 'Oth', name: 'Others', color: '#7c8698', econ: 200 };
const IND = { id: 'independents', short: 'Ind', name: 'Independents', color: '#9aa3b5', econ: 150 };

export const playerSeated = (g: GameState) => g.career.parliamentSeat || SEATED_RUNGS.has(g.rung);

export interface PartyBlock {
  id: string;
  name: string;
  short: string;
  color: string;
  econ: number;
  seats: number;
  gov: boolean;
}

/** Parties with seats, left to right; independents and others last. */
export function partyBlocks(g: GameState): PartyBlock[] {
  const out: PartyBlock[] = [];
  const known = new Set<string>();
  for (const p of g.parties) {
    known.add(p.id);
    const seats = g.gov.seats[p.id] ?? 0;
    if (seats > 0) out.push({ id: p.id, name: p.name, short: p.short, color: p.color, econ: p.econ, seats, gov: g.gov.governing.includes(p.id) });
  }
  const ind = Object.entries(g.gov.seats)
    .filter(([id]) => !known.has(id))
    .reduce((a, [, n]) => a + n, 0);
  out.sort((a, b) => a.econ - b.econ);
  if (ind > 0) out.push({ ...IND, seats: ind, gov: g.gov.governing.includes('independents') });
  const sum = out.reduce((a, b) => a + b.seats, 0);
  if (sum < g.country.seats) out.push({ ...OTHERS, seats: g.country.seats - sum, gov: false });
  return out;
}

function lastGeneral(g: GameState): ElectionResult | undefined {
  return [...g.elections].reverse().find((e) => e.kind === 'general' && e.constituencies?.length);
}

const cache = new Map<string, Member[]>();

/** One member per seat, ordered left to right by party. */
export function chamberMembers(g: GameState): Member[] {
  const blocks = partyBlocks(g);
  const key = `${g.id}:${g.seed}:${g.year}:${g.t}:${JSON.stringify(g.gov.seats)}:${g.characters.length}:${g.rung}:${g.gov.partyUnity}:${g.cabinet.length}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const seated = playerSeated(g);
  const general = lastGeneral(g);
  const seatNames: Record<string, string[]> = {};
  for (const c of general?.constituencies ?? []) for (const w of c.winners) (seatNames[w] ??= []).push(c.name);
  const exclude = [g.player.name, ...g.characters.map((c) => c.name)];
  const out: Member[] = [];

  for (const b of blocks) {
    const named: Character[] = g.characters.filter((c) => c.active && c.partyId === b.id && c.role !== 'journalist' && c.role !== 'foreign_leader');
    // leaders first so they take the front seat of the block
    named.sort((a, c) => rank(a) - rank(c));
    const rng = makeRng(g.seed, `mp-${b.id}`);
    const isPlayers = b.id === g.playerPartyId;
    const slots = b.seats;
    const people: Member[] = [];
    if (isPlayers && seated) {
      people.push({ id: 'player', name: g.player.name, partyId: b.id, color: b.color, isPlayer: true, loyalty: 100, gov: b.gov, role: g.office });
    }
    for (const c of named) {
      if (people.length >= slots) break;
      people.push({
        id: c.id,
        name: c.name,
        partyId: b.id,
        color: b.color,
        charId: c.id,
        factionId: c.factionId,
        factionName: g.factions.find((f) => f.id === c.factionId)?.name,
        loyalty: isPlayers ? loyaltyOf(c) : 50,
        gov: b.gov,
        role: isMinister(g, c.id) ? g.cabinet.find((m) => m.characterId === c.id)?.portfolio : c.title,
      });
    }
    const left = slots - people.length;
    const names = makeNames(g.country.id, rng, left, exclude);
    const facs = isPlayers ? g.factions.filter((f) => f.strength > 0) : [];
    const facTotal = facs.reduce((a, f) => a + f.strength, 0);
    for (let i = 0; i < left; i++) {
      const r = makeRng(g.seed, `mp-${b.id}-${i}`);
      let faction: (typeof facs)[number] | undefined;
      if (facTotal > 0) {
        let u = r.next() * facTotal;
        for (const f of facs) {
          u -= f.strength;
          if (u <= 0) {
            faction = f;
            break;
          }
        }
        faction ??= facs[facs.length - 1];
      }
      const base = isPlayers ? g.gov.partyUnity : 62;
      const loyalty = Math.max(5, Math.min(98, Math.round(base + r.normal(14))));
      people.push({
        id: `${b.id}-${i}`,
        name: names[i] ?? `${b.short} member ${i + 1}`,
        partyId: b.id,
        color: b.color,
        factionId: faction?.id,
        factionName: faction?.name,
        loyalty,
        gov: b.gov,
        role: g.country.titles.member,
      });
    }
    const cons = seatNames[b.id] ?? [];
    people.forEach((m, i) => {
      if (cons[i]) m.constituency = cons[i];
    });
    out.push(...people.slice(0, slots));
  }
  if (cache.size > 20) cache.clear();
  cache.set(key, out);
  return out;
}

function rank(c: Character) {
  if (['party_leader', 'opposition_leader', 'other_leader', 'coalition_partner'].includes(c.role)) return 0;
  if (c.role === 'rival') return 1;
  return 2;
}

/** Stable 0..1 jitter for idle animation offsets. */
export function jitter(id: string, salt = ''): number {
  let h = 2166136261;
  const s = id + salt;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

import type { Newspaper } from '../../../shared/types';
import { clamp } from '../../engine/rng';
import type { GameState } from '../../game/state';
import { mediaOf } from './state';

export type OutletKind = NonNullable<Newspaper['kind']>;

export const KIND_LABEL: Record<OutletKind, string> = { broadsheet: 'Broadsheet', tabloid: 'Tabloid', broadcaster: 'Broadcaster', online: 'Online outlet' };

/** Fictional names for the two outlets the base game lacks, by country id (historical starts share their country's names). */
const NAMES: Record<string, { broadcaster: string; online: string }> = {
  ireland: { broadcaster: 'Éire One News', online: 'The Liffey Dispatch' },
  uk: { broadcaster: 'Channel One News', online: 'The Westminster Wire' },
  usa: { broadcaster: 'Capitol Network News', online: 'The Open Ledger' },
  germany: { broadcaster: 'Bundesfunk Nachrichten', online: 'Berlin Briefing' },
  france: { broadcaster: 'Chaîne Nationale Info', online: 'Le Fil Politique' },
  italy: { broadcaster: 'Rete Uno Notizie', online: 'Il Dispaccio' },
  spain: { broadcaster: 'Telediario Nacional', online: 'El Boletín Digital' },
  greece: { broadcaster: 'Hellenic Broadcasting News', online: 'The Agora Wire' },
  portugal: { broadcaster: 'Canal Nacional Notícias', online: 'O Diário Aberto' },
  netherlands: { broadcaster: 'Nederland Journaal', online: 'De Haagse Lijn' },
  sweden: { broadcaster: 'Sverige Aktuellt', online: 'Riksdag Direkt' },
  poland: { broadcaster: 'Wiadomości Krajowe', online: 'Warsaw Signal' },
  japan: { broadcaster: 'Nippon News Hour', online: 'The Nagatacho Report' },
  canada: { broadcaster: 'Maple Network News', online: 'The Rideau Brief' },
  australia: { broadcaster: 'Southern Cross News', online: 'The Canberra Wire' },
  argentina: { broadcaster: 'Canal Federal Noticias', online: 'La Plaza Digital' },
};

const baseId = (id: string) => id.replace(/-\d{4}$/, '');

/** Opening standing with an outlet: its slant against the player's party, plus a head start for journalists. */
function openingRelationship(s: GameState, n: Newspaper): number {
  const party = s.parties.find((p) => p.id === s.playerPartyId);
  const econ = (party?.econ ?? 0) / 100;
  const align = n.slant === 'left' ? -econ : n.slant === 'right' || n.slant === 'tabloid' ? econ * 0.7 : n.slant === 'business' ? econ * 0.5 : 0;
  const base = Math.round(align * 25) + (s.player.background === 'journalist' ? 15 : 0) - (n.kind === 'tabloid' ? 5 : 0);
  return clamp(base, -40, 40);
}

/**
 * Gives every outlet a kind and a relationship, and adds the broadcaster and online outlet the
 * base game lacks. Idempotent; runs on new games and old saves.
 */
export function ensureOutlets(s: GameState): void {
  if (!s.country || !s.newspapers) return;
  const names = NAMES[baseId(s.country.id)] ?? { broadcaster: `${s.country.demonym} National News`, online: `The ${s.country.demonym} Dispatch` };
  const papers = s.newspapers;
  const kindOf: Record<string, OutletKind> = { centre: 'broadsheet', business: 'broadsheet', tabloid: 'tabloid', left: 'online', right: 'broadsheet' };
  const seen = new Set<OutletKind>();
  for (const n of papers) {
    if (!n.kind) {
      n.kind = kindOf[n.slant] ?? 'broadsheet';
      // the base game's left-leaning paper becomes the online outlet, under a fictional name
      if (n.kind === 'online' && !seen.has('online')) renameOutlet(s, n, names.online);
      else if (REAL_NAME.test(n.name)) renameOutlet(s, n, fictionalName(s, n));
    }
    seen.add(n.kind);
    if (n.relationship === undefined) n.relationship = openingRelationship(s, n);
  }
  if (!papers.some((n) => n.kind === 'broadcaster')) {
    const old = s.characters.find((c) => c.outlet === 'National Broadcaster');
    const b: Newspaper = {
      id: 'paper-4',
      name: names.broadcaster,
      slant: 'centre',
      kind: 'broadcaster',
      style: 'national broadcaster: formal, even-handed, flagship evening bulletin and morning radio, asks one clear question at a time',
    };
    b.relationship = openingRelationship(s, b);
    papers.push(b);
    if (old) for (const c of s.characters) if (c.outlet === 'National Broadcaster') c.outlet = b.name;
  }
  if (!papers.some((n) => n.kind === 'online')) {
    const o: Newspaper = { id: 'paper-5', name: names.online, slant: 'left', kind: 'online', style: 'online outlet: quick, direct, explainers and live blogs, writes for people who do not buy a paper' };
    o.relationship = openingRelationship(s, o);
    papers.push(o);
  }
  mediaOf(s);
}

/** Masthead words of well-known real publications; the base game's templates borrow some of them. */
const REAL_NAME = /\b(Times|Sun|Guardian|Observer|Business Post|Herald|Star|Mirror|Telegraph|Independent|Post)\b/;
const POOLS: Record<OutletKind, string[]> = {
  broadsheet: ['The {D} Chronicle', 'The {D} Review', 'The Capital Record'],
  tabloid: ['The Daily Courier', 'The Evening Bugle', 'The Daily Beacon'],
  broadcaster: [],
  online: [],
};
const BUSINESS_POOL = ['The Commerce Ledger', 'The Financial Chronicle', 'The Market Courier'];

function fictionalName(s: GameState, n: Newspaper): string {
  const h = [...s.country.id].reduce((a, c) => a + c.charCodeAt(0), 0);
  const pool = n.slant === 'business' ? BUSINESS_POOL : POOLS[n.kind ?? 'broadsheet'].length ? POOLS[n.kind ?? 'broadsheet'] : POOLS.broadsheet;
  const taken = new Set(s.newspapers.map((x) => x.name));
  for (let i = 0; i < pool.length; i++) {
    const name = pool[(h + i) % pool.length].replace('{D}', s.country.demonym);
    if (!taken.has(name)) return name;
  }
  return n.name;
}

function renameOutlet(s: GameState, n: Newspaper, name: string) {
  const wasOnline = n.kind === 'online';
  for (const c of s.characters) if (c.outlet === n.name) c.outlet = name;
  n.name = name;
  if (wasOnline) n.style = 'online outlet: quick, direct, explainers and live blogs, focused on fairness, public services and the environment';
}

export const outletById = (s: GameState, id: string) => s.newspapers.find((n) => n.id === id);
export const outletByName = (s: GameState, name?: string) => (name ? s.newspapers.find((n) => n.name === name) : undefined);

/** Move an outlet's relationship with the player and keep a short labelled log for the outlets panel. */
export function shiftOutlet(s: GameState, outletId: string, delta: number, reason: string): void {
  const n = outletById(s, outletId);
  if (!n) return;
  const before = n.relationship ?? 0;
  const next = clamp(Math.round(before + delta), -100, 100);
  if (next === before) return;
  n.relationship = next;
  const m = mediaOf(s);
  m.log.unshift({ year: s.year, outletId, delta: next - before, reason });
  m.log = m.log.slice(0, 40);
}

export function relationshipWord(r: number): string {
  return r <= -50 ? 'Hostile' : r <= -15 ? 'Cold' : r < 15 ? 'Neutral' : r < 50 ? 'Warm' : 'Friendly';
}

/** The facts about an outlet that go to the AI. */
export const outletBrief = (n: Newspaper) => ({ id: n.id, name: n.name, kind: n.kind ?? 'broadsheet', slant: n.slant, style: n.style, relationship: n.relationship ?? 0 });

/** The budget balance in words; the deficit indicator is positive for a deficit and negative for a surplus. */
export const balanceText = (v: number) => (v >= 0 ? `deficit ${v.toFixed(1)}% of GDP` : `surplus ${(-v).toFixed(1)}% of GDP`);

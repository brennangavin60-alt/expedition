import type { Party } from '../../shared/types';
import { uid } from '../engine/rng';
import { api } from './api';
import { getGame, update } from './store';
import { playerParty } from './selectors';

interface WorldReply {
  characters?: { id: string; name: string; personality?: string; voice?: string; red_lines?: string[] }[];
  newspapers?: { id: string; name: string; style?: string }[];
  factions?: { id: string; name: string; stance?: string }[];
  personas?: { id: string; bio: string }[];
  pledges?: string[];
}

function fallbackPledges(p: Party): string[] {
  if (p.econ < -20) return ['Protect health and education spending from cuts', 'Build more social and affordable homes', 'Raise taxes on the highest earners before touching services'];
  if (p.econ > 25) return ['No increase in income tax or corporate tax', 'Bring the deficit down every year', 'Cut red tape for small businesses'];
  return ['Keep the public finances sustainable without raising income tax', 'Invest in housing and infrastructure', 'Protect core health and welfare spending'];
}

const clean = (s?: string) => (typeof s === 'string' ? s.trim() : '');

/**
 * Asks the AI to give the freshly generated world names, personalities and voices, then merges the
 * reply by id. Fire and forget: the game is fully playable on the defaults if the call fails.
 */
export async function enrichWorld(): Promise<void> {
  const g = getGame();
  if (!g) return;
  const gameId = g.id;
  const pp = playerParty(g);
  const regionName = (id: string) => g.country.regions.find((r) => r.id === id)?.name ?? '';
  const partyName = (id?: string) => g.parties.find((p) => p.id === id)?.name ?? '';

  let reply: WorldReply = {};
  try {
    reply = await api<WorldReply>('/world/enrich', {
      mode: g.mode,
      country: { name: g.country.name, demonym: g.country.demonym, summary: g.country.summary, backstory: g.country.backstory ?? '' },
      titles: g.country.titles,
      player_party: { name: pp.name, econ: pp.econ, social: pp.social, blurb: pp.blurb },
      characters: g.characters.map((c) => ({ id: c.id, name: c.name, role: c.role, title: c.title, party: partyName(c.partyId), econ: c.econ, social: c.social })),
      newspapers: g.newspapers.map((n) => ({ id: n.id, name: n.name, slant: n.slant })),
      factions: g.factions.map((f) => ({ id: f.id, name: f.name, stance: f.stance })),
      personas: g.personas.map((p) => ({ id: p.id, name: p.name, age: p.age, occupation: p.occupation, region: regionName(p.regionId), vote: p.vote })),
    });
  } catch (e) {
    console.warn('[enrich] using default world', e);
  }

  update((s) => {
    if (s.id !== gameId) return;
    const taken = new Set([s.player.name, ...s.characters.map((c) => c.name)]);

    for (const c of s.characters) {
      const r = reply.characters?.find((x) => x.id === c.id);
      if (!r) continue;
      const name = clean(r.name);
      if (name && name !== c.name && !taken.has(name)) {
        if (s.gov.headName === c.name) s.gov.headName = name;
        taken.add(name);
        c.name = name;
      }
      if (clean(r.personality)) c.personality = clean(r.personality);
      if (clean(r.voice)) c.voice = clean(r.voice);
      const lines = (r.red_lines ?? []).map(clean).filter(Boolean);
      if (c.id.startsWith('lead-') && lines.length) c.redLines = lines.slice(0, 3);
    }

    for (const n of s.newspapers) {
      const r = reply.newspapers?.find((x) => x.id === n.id);
      if (!r) continue;
      const name = clean(r.name);
      if (name && name !== n.name) {
        for (const c of s.characters) if (c.outlet === n.name) c.outlet = name;
        n.name = name;
      }
      if (clean(r.style)) n.style = clean(r.style);
    }

    for (const f of s.factions) {
      const r = reply.factions?.find((x) => x.id === f.id);
      if (!r) continue;
      if (clean(r.name)) f.name = clean(r.name);
      if (clean(r.stance)) f.stance = clean(r.stance);
    }

    for (const p of s.personas) {
      const r = reply.personas?.find((x) => x.id === p.id);
      if (r && clean(r.bio)) p.bio = clean(r.bio);
    }

    if (!s.gov.pledges.length) {
      const fromAi = s.mode !== 'career' ? (reply.pledges ?? []).map(clean).filter(Boolean).slice(0, 4) : [];
      const texts = fromAi.length ? fromAi : fallbackPledges(s.parties.find((p) => p.id === s.playerPartyId) ?? pp);
      s.gov.pledges = texts.map((text) => ({ id: uid('pl'), text, status: 'open' as const }));
    }
  });
}

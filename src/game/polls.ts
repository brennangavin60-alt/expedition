import type { GroupKey, SocialPost } from '../../shared/types';
import { GROUP_KEYS, GROUP_LABELS } from '../../shared/types';
import { dhondt } from '../engine/elections';
import { makeNames } from '../engine/names';
import { clamp, makeRng, round, uid } from '../engine/rng';
import { api, withFallback } from './api';
import { latestPoll, leaderOf, partyById, playerParty } from './selectors';
import type { GameState } from './state';
import { getGame, update } from './store';

/** Calendar-ish x position of a poll point, so half-year ticks and annual points share one axis. */
export const pollX = (g: GameState, t: number) => g.year - (g.t - t) / 2;

export interface ProjectionPoint {
  x: number;
  lo: number;
  mid: number;
  hi: number;
}

export interface PartyProjection {
  partyId: string;
  points: ProjectionPoint[];
  end: number;
}

/** Election-day x position (whole years so chart hover lines up); at least a year past the latest poll. */
export function electionX(g: GameState): number {
  return Math.max(g.gov.nextElectionYear, g.year + 1);
}

/** One poll series per party, one point per year (the latest poll of that year wins). */
export function partySeries(g: GameState, partyId: string, n = 12): { x: number; y: number }[] {
  const byX = new Map<number, number>();
  for (const p of g.polls) byX.set(Math.round(pollX(g, p.t)), p.shares[partyId] ?? 0);
  return [...byX.entries()]
    .sort((a, b) => a[0] - b[0])
    .slice(-n)
    .map(([x, y]) => ({ x, y }));
}

/** Damped recent trend, widening uncertainty: ±(1.5 + 1.2 × years ahead). */
export function projectParty(g: GameState, partyId: string): PartyProjection {
  const pts = partySeries(g, partyId);
  const last = pts[pts.length - 1] ?? { x: g.year, y: latestPoll(g)[partyId] ?? 0 };
  const ref = pts[Math.max(0, pts.length - 3)] ?? last;
  const slope = last.x > ref.x ? (last.y - ref.y) / (last.x - ref.x) : 0;
  const steps = clamp(Math.round(electionX(g) - last.x), 1, 6);
  const points: ProjectionPoint[] = [{ x: last.x, lo: last.y, mid: last.y, hi: last.y }];
  for (let yrs = 1; yrs <= steps; yrs++) {
    const mid = clamp(last.y + clamp(slope * yrs * 0.5, -6, 6), 0.5, 90);
    const half = 1.5 + 1.2 * yrs;
    points.push({ x: last.x + yrs, lo: Math.max(0, mid - half), mid, hi: mid + half });
  }
  return { partyId, points, end: points[points.length - 1].mid };
}

/** Projected vote shares on election day: leading parties follow their projection, the rest hold. */
export function projectedShares(g: GameState): Record<string, number> {
  const base = latestPoll(g);
  const top = topParties(g, 3);
  const out: Record<string, number> = { ...base };
  for (const id of top) out[id] = projectParty(g, id).end;
  const total = Object.values(out).reduce((a, b) => a + b, 0) || 1;
  for (const k of Object.keys(out)) out[k] = round((out[k] / total) * 100, 1);
  return out;
}

export function topParties(g: GameState, n: number): string[] {
  const shares = latestPoll(g);
  return g.parties
    .map((p) => p.id)
    .sort((a, b) => (shares[b] ?? 0) - (shares[a] ?? 0))
    .slice(0, n);
}

/** Cheap seat estimate: D'Hondt for proportional systems, a cube-law style winner bonus for first-past-the-post. */
export function projectSeats(g: GameState, shares: Record<string, number>): Record<string, number> {
  const total = g.country.seats;
  const seats: Record<string, number> = {};
  for (const p of g.parties) seats[p.id] = 0;
  if (g.country.electoral === 'pr') {
    const eligible = Object.fromEntries(Object.entries(shares).filter(([, v]) => v >= 1.5));
    for (const id of dhondt(eligible, total)) seats[id]++;
    return seats;
  }
  const weights = Object.entries(shares).map(([id, v]) => [id, Math.pow(Math.max(0, v), 2.4)] as const);
  const sum = weights.reduce((a, [, w]) => a + w, 0) || 1;
  const rem: { id: string; r: number }[] = [];
  let used = 0;
  for (const [id, w] of weights) {
    const exact = (w / sum) * total;
    seats[id] = Math.floor(exact);
    used += seats[id];
    rem.push({ id, r: exact - seats[id] });
  }
  rem.sort((a, b) => b.r - a.r);
  for (let i = 0; used < total && i < rem.length; i++, used++) seats[rem[i].id]++;
  return seats;
}

/** Approval trend: yearly history plus the more frequent poll points, de-duplicated by x. */
export function approvalSeries(g: GameState): { x: number; y: number }[] {
  const byX = new Map<number, number>();
  for (const h of g.history) byX.set(h.year, h.approval);
  for (const p of g.polls) byX.set(Math.round(pollX(g, p.t)), p.approval);
  byX.set(g.year, g.approval);
  return [...byX.entries()].sort((a, b) => a[0] - b[0]).map(([x, y]) => ({ x, y }));
}

export function groupHistory(g: GameState, k: GroupKey): number[] {
  return [...g.history.map((h) => h.groups[k]), g.groups[k]].filter((v) => typeof v === 'number');
}

export function groupChange(g: GameState, k: GroupKey): number {
  const h = g.history;
  if (!h.length) return 0;
  const prev = h[h.length - 1].year === g.year && h.length > 1 ? h[h.length - 2] : h[h.length - 1];
  return round(g.groups[k] - prev.groups[k], 1);
}

const POS_WORDS = ['growth', 'boost', 'rise', 'rises', 'recovery', 'jobs', 'win', 'wins', 'praise', 'success', 'relief', 'deal', 'surge', 'record', 'gains', 'cut', 'fall in unemployment', 'confidence'];
const NEG_WORDS = ['crisis', 'fury', 'row', 'revolt', 'anger', 'blow', 'fail', 'fails', 'collapse', 'scandal', 'cuts', 'slump', 'chaos', 'u-turn', 'rebuke', 'defeat', 'warn', 'warns', 'broken', 'leak', 'shambles', 'doubt', 'losses', 'betray', 'fears'];

/** Crude lexicon score for a headline, -1..1. */
export function toneOf(text: string): number {
  const t = text.toLowerCase();
  let s = 0;
  for (const w of POS_WORDS) if (new RegExp(`\\b${w}`).test(t)) s++;
  for (const w of NEG_WORDS) if (new RegExp(`\\b${w}`).test(t)) s--;
  return clamp(s / 2, -1, 1);
}

export interface MediaSentiment {
  /** -100..100 over recent news items */
  overall: number;
  sample: number;
  papers: { id: string; name: string; slant: string; headline: string; tone: number }[];
}

export function mediaSentiment(g: GameState): MediaSentiment {
  const recent = g.news.slice(0, 24);
  const score = recent.reduce((a, n) => a + (n.tone === 'good' ? 1 : n.tone === 'bad' ? -1 : 0), 0);
  const papers = g.frontPages.map((f) => ({ id: f.paperId, name: f.paper, slant: f.slant, headline: f.headline, tone: toneOf(`${f.headline} ${f.standfirst}`) }));
  const paperAvg = papers.length ? papers.reduce((a, p) => a + p.tone, 0) / papers.length : 0;
  const newsAvg = recent.length ? score / recent.length : 0;
  const overall = Math.round((recent.length ? newsAvg * 0.7 + paperAvg * 0.3 : paperAvg) * 100);
  return { overall, sample: recent.length + papers.length, papers };
}

// ------------------------------------------------------------------ social feed

const OCCUPATION: Record<GroupKey, string[]> = {
  young: ['apprentice electrician', 'junior developer', 'barista', 'warehouse operative'],
  pensioners: ['retired bus driver', 'retired teacher', 'retired nurse', 'retired farmer'],
  farmers: ['dairy farmer', 'tillage farmer', 'sheep farmer'],
  business: ['shop owner', 'café owner', 'haulage contractor', 'small builder'],
  public_sector: ['nurse', 'primary teacher', 'council clerk', 'paramedic'],
  renters: ['renting a one-bed', 'sharing a rented house', 'renter with two kids'],
  homeowners: ['homeowner', 'mortgage holder', 'landlord with one flat'],
  students: ['undergraduate', 'postgrad researcher', 'nursing student'],
};

const FOR_LINES = [
  'Not everything is right, but {group} are finally being listened to. Giving {leader} some credit.',
  'Cautiously impressed. Whatever you think of {party}, this year was steadier than the last.',
  'Credit where it is due. {group} have had a better deal this time round.',
];
const AGAINST_LINES = [
  'Another year, another promise. {group} are still waiting to feel any difference.',
  'Ask anyone in my line of work what {leader} has done for us. Go on, ask.',
  'Costs up, patience down. {party} has lost me for good.',
];
const MIXED_LINES = [
  'Some of it is sensible, some of it is a mess. Reserving judgement on {leader} until the figures come in.',
  'Half of what was announced will never be delivered. The other half I quite like.',
];

export function fallbackPosts(g: GameState, count = 6): SocialPost[] {
  const rng = makeRng(g.seed, `feed-${g.t}-${g.feed.length}`);
  const names = makeNames(g.country.id, rng, count);
  const party = playerParty(g);
  const leader = g.player.name.split(' ').slice(-1)[0];
  const groups = [...GROUP_KEYS].sort((a, b) => g.groups[a] - g.groups[b]);
  const picks = rng.shuffle([...groups.slice(0, 3), ...groups.slice(-2), rng.pick(groups)]).slice(0, count);
  return picks.map((k, i) => {
    const v = g.groups[k];
    const stance: SocialPost['stance'] = v >= 52 ? 'for' : v <= 40 ? 'against' : 'mixed';
    const pool = stance === 'for' ? FOR_LINES : stance === 'against' ? AGAINST_LINES : MIXED_LINES;
    const text = rng
      .pick(pool)
      .replace('{group}', GROUP_LABELS[k].toLowerCase())
      .replace('{leader}', leader)
      .replace('{party}', party.name);
    const name = names[i] ?? `Voter ${i + 1}`;
    const region = rng.pick(g.country.regions).name;
    return {
      id: uid('post'),
      name,
      handle: `@${name.toLowerCase().replace(/[^a-z]+/g, '_').replace(/^_|_$/g, '')}`,
      persona: `${rng.int(19, 74)}, ${rng.pick(OCCUPATION[k])}, ${region}`,
      text,
      stance,
      likes: rng.int(2, 420),
      t: g.t,
    };
  });
}

/** Fetches a fresh batch of voter posts, falling back to offline templates, and prepends them to the feed. */
export async function refreshFeed(count = 8): Promise<{ offline: boolean; added: number }> {
  const g = getGame();
  const body = {
    country: g.country.name,
    year: g.year,
    leader: g.player.name,
    party: playerParty(g).name,
    decisions: g.decisions.slice(-4).map((d) => d.summary),
    headlines: g.news.slice(0, 5).map((n) => n.text),
    approval: g.approval,
    count,
  };
  const { data, offline } = await withFallback<SocialPost[]>(
    async () => {
      const res = await api<{ posts: { name: string; handle: string; persona?: string; text: string; stance?: SocialPost['stance']; likes?: number }[] }>('/flavour/social', body);
      const rng = makeRng(g.seed, `likes-${g.t}-${g.feed.length}`);
      const posts = (res.posts ?? []).filter((p) => p.text).slice(0, count);
      if (!posts.length) throw new Error('empty feed');
      return posts.map((p) => ({
        id: uid('post'),
        name: p.name,
        handle: p.handle.startsWith('@') ? p.handle : `@${p.handle}`,
        persona: p.persona ?? '',
        text: p.text,
        stance: (['for', 'against', 'mixed'] as const).includes(p.stance as never) ? (p.stance as SocialPost['stance']) : 'mixed',
        likes: p.likes ?? rng.int(3, 380),
        t: g.t,
      }));
    },
    () => fallbackPosts(g, 6),
  );
  update((s) => {
    s.feed = [...data, ...s.feed].slice(0, 60);
  });
  return { offline, added: data.length };
}

/** Party leader label for tables: the named leader, or the player when they lead the party. */
export function partyLeaderName(g: GameState, partyId: string): string {
  if (partyId === g.playerPartyId && (g.rung === 'leader' || g.rung === 'head')) return g.player.name;
  return leaderOf(g, partyId)?.name ?? partyById(g, partyId)?.name ?? '';
}

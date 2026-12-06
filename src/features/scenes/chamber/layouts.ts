// Where everyone sits. Each preset country gets its real chamber shape and voting style; custom countries get a
// generic hemicycle. Coordinates are in a 1000 x 600 viewBox, seen from behind the chair looking at the members.
import type { Country } from '../../../../shared/types';
import { jitter } from '../roster';
import type { Member } from '../store';

/** electronic: seats light up; lobby: members walk out to the division lobbies; rise: members stand to be counted */
export type VoteStyle = 'electronic' | 'lobby' | 'rise';

export interface ChamberSpec {
  kind: 'hemicycle' | 'westminster';
  /** arc of the hemicycle in degrees, 180 is a semicircle */
  span: number;
  /** vertical squash of the arc, the camera's tilt */
  squash: number;
  /** parties on the chair's right are the left wing (US House) */
  flip?: boolean;
  /** government sits on the chair's right regardless of left and right (Dáil) */
  govRight?: boolean;
  /** seated by constituency rather than party (Riksdag) */
  byRegion?: boolean;
  vote: VoteStyle;
  chair: string;
  /** seat upholstery */
  bench: string;
  /** how the house votes, shown under the tally */
  voteNote: string;
  /** a curved far end (Australia's horseshoe) */
  horseshoe?: boolean;
}

const base: ChamberSpec = { kind: 'hemicycle', span: 180, squash: 0.74, vote: 'electronic', chair: 'Presiding officer', bench: '#3a4a6e', voteNote: 'Electronic vote' };

const SPECS: Record<string, Partial<ChamberSpec>> = {
  ireland: { govRight: true, chair: 'Ceann Comhairle', bench: '#2e5a6a', voteNote: 'Electronic vote, TDs press Tá or Níl' },
  uk: { kind: 'westminster', vote: 'lobby', chair: 'Speaker', bench: '#2f6b47', voteNote: 'Division: Ayes and Noes walk through the lobbies' },
  canada: { kind: 'westminster', vote: 'rise', chair: 'Speaker', bench: '#2f6b47', voteNote: 'Recorded division: members rise in turn' },
  australia: { kind: 'westminster', vote: 'lobby', horseshoe: true, chair: 'Speaker', bench: '#2f6b47', voteNote: 'Division: Ayes to the right of the chair, Noes to the left' },
  usa: { flip: true, chair: 'Speaker', bench: '#3c4f7a', voteNote: 'Electronic vote, yea and nay on the board' },
  germany: { span: 196, vote: 'rise', chair: 'President of the Bundestag', bench: '#3e4f94', voteNote: 'Vote by rising, counted from the chair' },
  france: { chair: 'Président de l’Assemblée', bench: '#8a2a35', voteNote: 'Electronic vote, pour and contre' },
  italy: { span: 204, squash: 0.8, chair: 'Presidente della Camera', bench: '#7d2d2d', voteNote: 'Electronic vote' },
  spain: { span: 200, chair: 'Presidenta del Congreso', bench: '#8b2e2e', voteNote: 'Electronic vote, sí and no' },
  greece: { span: 170, chair: 'Speaker of the Vouli', bench: '#6c3a2c', voteNote: 'Electronic vote' },
  portugal: { chair: 'Presidente da Assembleia', bench: '#7a2f33', voteNote: 'Vote by rising, then counted' , vote: 'rise' },
  netherlands: { span: 150, squash: 0.7, vote: 'rise', chair: 'Voorzitter', bench: '#2f5a8a', voteNote: 'Hands raised by party, then counted' },
  sweden: { byRegion: true, chair: 'Talman', bench: '#4a5a7a', voteNote: 'Electronic vote; members sit by constituency, not party' },
  poland: { chair: 'Marszałek Sejmu', bench: '#5c4a38', voteNote: 'Electronic vote' },
  japan: { span: 150, squash: 0.7, vote: 'rise', chair: 'Speaker', bench: '#6a4a2e', voteNote: 'Vote by rising' },
  argentina: { span: 190, chair: 'Presidente de la Cámara', bench: '#6e2f2f', voteNote: 'Electronic vote' },
};

export function chamberSpec(c: Country): ChamberSpec {
  if (c.custom) return base;
  const key = Object.keys(SPECS).find((k) => c.id === k || c.id.startsWith(`${k}-`) || c.id.startsWith(`${k}_`));
  return { ...base, ...(key ? SPECS[key] : {}) };
}

export interface Seat {
  x: number;
  y: number;
  size: number;
  /** 0 is the front row */
  row: number;
  side: 'gov' | 'opp' | 'cross' | 'bar' | 'arc';
}

export interface Placed {
  seats: Map<string, Seat>;
  /** the chair, where the Speaker sits */
  chair: { x: number; y: number };
  /** empty seats to draw as benches */
  benches: { x: number; y: number; size: number }[];
  /** where Ayes and Noes go in a lobby division */
  lobby?: { yes: { x: number; y: number; w: number }; no: { x: number; y: number; w: number } };
}

export const VIEW = { w: 1000, h: 600 };

/** Lay out members. `order` is left to right by party already (see partyBlocks); `gov` says who governs. */
export function place(spec: ChamberSpec, members: Member[], country: Country, total = members.length): Placed {
  return spec.kind === 'westminster' ? westminster(spec, members) : hemicycle(spec, members, country, Math.max(total, members.length));
}

// ------------------------------------------------------------------ hemicycle

function hemicycle(spec: ChamberSpec, members: Member[], country: Country, total: number): Placed {
  const N = Math.max(1, total);
  const cx = 500;
  const cy = 548;
  const R = 450;
  const rows = Math.max(2, Math.min(16, Math.round(Math.sqrt(N) * 0.62)));
  const r0 = N < 60 ? 0.5 : 0.36;
  const radii = Array.from({ length: rows }, (_, i) => r0 + ((1 - r0) * i) / Math.max(1, rows - 1));
  const sum = radii.reduce((a, b) => a + b, 0);
  const counts = radii.map((r) => Math.floor((N * r) / sum));
  let left = N - counts.reduce((a, b) => a + b, 0);
  for (let i = rows - 1; left > 0; i = (i - 1 + rows) % rows, left--) counts[i]++;
  const span = (spec.span * Math.PI) / 180;
  const a0 = Math.PI / 2 + span / 2;
  const raw: { x: number; y: number; a: number; r: number; row: number; size: number }[] = [];
  const outerGap = (span * R) / Math.max(1, counts[rows - 1]);
  const rowGap = ((1 - r0) * R * spec.squash) / Math.max(1, rows - 1);
  const size = Math.max(5, Math.min(26, Math.min(outerGap * 0.92, rowGap * 1.25)));
  radii.forEach((r, row) => {
    const n = counts[row];
    for (let i = 0; i < n; i++) {
      const a = n === 1 ? Math.PI / 2 : a0 - (span * (i + 0.5)) / n;
      const depth = Math.max(0, Math.sin(a)) * r;
      raw.push({ x: cx + Math.cos(a) * r * R, y: cy - Math.sin(a) * r * R * spec.squash, a, r, row, size: size * (1.06 - depth * 0.2) });
    }
  });
  // wedges: walk the seats left to right by angle, so each party takes a slice through every row
  raw.sort((p, q) => q.a - p.a || p.r - q.r);
  const ordered = orderForHemicycle(spec, members, country);
  const seats = new Map<string, Seat>();
  let i = 0;
  // within a party's slice, the front rows go to the people listed first (leaders, ministers, you)
  for (const run of runs(ordered, spec.byRegion ? (m) => m.regionId ?? '' : (m) => m.partyId)) {
    const slice = raw.slice(i, i + run.length).sort((p, q) => p.row - q.row || q.a - p.a);
    run.forEach((m, k) => {
      const s = slice[k];
      if (s) seats.set(m.id, { x: s.x, y: s.y, size: s.size, row: s.row, side: 'arc' });
    });
    i += run.length;
  }
  const benches = raw.slice(i).map((s) => ({ x: s.x, y: s.y, size: s.size }));
  return { seats, chair: { x: cx, y: cy + 20 }, benches };
}

function runs<T>(list: T[], key: (t: T) => string): T[][] {
  const out: T[][] = [];
  for (const m of list) {
    const last = out[out.length - 1];
    if (last && key(last[0]) === key(m)) last.push(m);
    else out.push([m]);
  }
  return out;
}

function orderForHemicycle(spec: ChamberSpec, members: Member[], country: Country): Member[] {
  let list = [...members];
  if (spec.flip) {
    const groups = runs(list, (m) => m.partyId).reverse();
    list = groups.flat();
  }
  if (spec.govRight) {
    const opp = runs(list.filter((m) => !m.gov), (m) => m.partyId);
    const gov = runs(list.filter((m) => m.gov), (m) => m.partyId);
    list = [...opp, ...gov].flat();
  }
  if (spec.byRegion) list = byRegion(list, country);
  return list;
}

/** Riksdag: give each member a constituency in proportion to population, then seat constituency by constituency. */
function byRegion(list: Member[], country: Country): Member[] {
  const N = list.length;
  const regions = country.regions.length ? country.regions : [{ id: 'all', name: country.name, pop: 1, lean: 0, urban: 0.5 }];
  const totalPop = regions.reduce((a, r) => a + r.pop, 0) || 1;
  const quota = regions.map((r) => ({ r, n: Math.floor((r.pop / totalPop) * N), rem: ((r.pop / totalPop) * N) % 1 }));
  let left = N - quota.reduce((a, q) => a + q.n, 0);
  for (const q of [...quota].sort((a, b) => b.rem - a.rem)) {
    if (left-- <= 0) break;
    q.n++;
  }
  const slots: string[] = quota.flatMap((q) => Array<string>(q.n).fill(q.r.id));
  // a stride through the slots spreads every party across the constituencies
  let stride = Math.max(1, Math.round(N * 0.618));
  while (gcd(stride, N) !== 1) stride++;
  const tagged = list.map((m, i) => ({ ...m, regionId: m.regionId ?? slots[(i * stride) % N], constituency: m.constituency ?? regions.find((r) => r.id === slots[(i * stride) % N])?.name }));
  const idx = new Map(regions.map((r, i) => [r.id, i]));
  const pos = new Map(list.map((m, i) => [m.id, i]));
  return tagged.sort((a, b) => (idx.get(a.regionId!) ?? 0) - (idx.get(b.regionId!) ?? 0) || pos.get(a.id)! - pos.get(b.id)!);
}
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

// ------------------------------------------------------------------ Westminster

function westminster(spec: ChamberSpec, members: Member[]): Placed {
  const ROWS = 5;
  const x0 = 210;
  const x1 = 850;
  const gangway = 590;
  const seats = new Map<string, Seat>();
  const gov = members.filter((m) => m.gov);
  const cross = members.filter((m) => !m.gov && (m.partyId === 'independents' || m.partyId === 'others'));
  // the official opposition (largest party) takes the front bench opposite; smaller parties further down
  const oppParties = runs(members.filter((m) => !m.gov && !cross.includes(m)), (m) => m.partyId).sort((a, b) => b.length - a.length);
  const opp = oppParties.flat();
  const perSide = Math.max(gov.length, opp.length, 10);
  const perRow = Math.ceil(Math.min(perSide, 300) / ROWS);
  const gap = Math.max(9.5, Math.min(26, (x1 - x0 - 24) / perRow));
  const size = Math.min(22, gap * 1.05);
  const fit = Math.floor((x1 - x0 - 24) / gap);
  const benches: Placed['benches'] = [];
  const rowY = (side: 'gov' | 'opp', r: number) => (side === 'gov' ? 368 + r * 34 : 236 - r * 34);
  const slotsFor = (side: 'gov' | 'opp') => {
    const out: { x: number; y: number; row: number }[] = [];
    for (let r = 0; r < ROWS; r++) {
      for (let k = 0; k < fit; k++) {
        let x = x0 + 12 + k * gap;
        if (x > gangway - gap / 2) x += 24;
        if (x > x1) continue;
        // the horseshoe: benches curl in towards the cross benches at the far end
        const curl = spec.horseshoe ? Math.max(0, x - 760) * 0.35 * (side === 'gov' ? -1 : 1) : 0;
        out.push({ x, y: rowY(side, r) + curl, row: r });
      }
    }
    // fill from the Speaker's end, front row first
    return out.sort((a, b) => a.row - b.row || a.x - b.x);
  };
  const bar: Member[] = [];
  const fill = (list: Member[], side: 'gov' | 'opp') => {
    const slots = slotsFor(side);
    list.forEach((m, i) => {
      const s = slots[i];
      if (s) seats.set(m.id, { x: s.x, y: s.y, size: size * (0.94 + (side === 'gov' ? s.row : -s.row) * 0.012), row: s.row, side });
      else bar.push(m);
    });
    for (const s of slots.slice(list.length)) benches.push({ x: s.x, y: s.y, size });
  };
  fill(gov, 'gov');
  fill(opp, 'opp');
  // cross benches at the far end facing the chair; the horseshoe curves them round
  cross.forEach((m, i) => {
    const col = Math.floor(i / 9);
    const k = i % 9;
    const x = 884 + col * 22;
    const y = 300 + (k - 4) * 22;
    seats.set(m.id, { x: spec.horseshoe ? x - Math.abs(k - 4) * 6 : x, y, size: Math.min(size, 18), row: col, side: 'cross' });
  });
  // more members than seats: the rest stand at the bar of the house, as they do on a full day
  bar.forEach((m, i) => {
    const col = i % 10;
    const row = Math.floor(i / 10);
    seats.set(m.id, { x: 860 + col * 12 + (row % 2) * 6, y: 548 - row * 11, size: size * 0.86, row: ROWS + row, side: 'bar' });
  });
  return {
    seats,
    chair: { x: 120, y: 302 },
    benches,
    lobby: { yes: { x: 230, y: 572, w: 600 }, no: { x: 230, y: 40, w: 600 } },
  };
}

/** Stable spot inside a lobby for the n-th member through it. */
export function lobbySpot(l: { x: number; y: number; w: number }, n: number, up: boolean) {
  const per = Math.floor(l.w / 7);
  const row = Math.floor(n / per);
  const col = n % per;
  return { x: l.x + col * 7 + (row % 2) * 3.5, y: l.y + (up ? row * 5 : -row * 5) };
}

export const stagger = (id: string, ms: number) => Math.round(jitter(id, 'walk') * ms);

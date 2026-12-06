// What the map shows. Each lens turns the game state into one value per region (column height and
// colour) and, for some lenses, markers. National indicators are spread across regions with a fixed,
// labelled estimate (urban/rural pattern plus a stable regional character), averaging back to the national figure.
import { INDICATOR_META, SPEND_KEYS, type Region } from '../../../shared/types';
import { currentLocalPolling } from '../elections/campaign';
import { citizensOf } from '../people/system';
import { deliveryOf } from '../people/delivery';
import type { GameState } from '../../game/state';
import { playerParty } from '../../game/selectors';
import { hash } from './geo';

export type LensId = 'approval' | 'vote' | 'unemployment' | 'housing' | 'emigration' | 'inequality' | 'services' | 'protests' | 'delivery' | 'citizens';
export type RGB = [number, number, number];

export interface RegionReading {
  value: number;
  /** 0..1, drives height and brightness */
  norm: number;
  text: string;
  color: RGB;
  /** party leading, for the vote lens */
  partyId?: string;
}

export interface Marker {
  id: string;
  kind: 'protest' | 'strike' | 'project' | 'citizen';
  regionId: string;
  label: string;
  detail: string;
  /** 0..1 */
  size: number;
  color: RGB;
  status?: string;
  /** a place name to pin it to, when it has one */
  place?: string;
}

export interface Lens {
  id: LensId;
  label: string;
  short: string;
  /** shown under the legend */
  note: string;
  estimate?: boolean;
  regions: (g: GameState) => Record<string, RegionReading>;
  markers?: (g: GameState) => Marker[];
  legend: { lo: string; hi: string; ramp: RGB[] };
  /** legend ends that depend on the current game, when the scale is not fixed */
  legendFor?: (g: GameState) => { lo: string; hi: string };
}

export const hex = (h: string): RGB => {
  const m = h.replace('#', '');
  const n = parseInt(m.length === 3 ? m.replace(/./g, '$&$&') : m, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export function rampAt(ramp: RGB[], t: number): RGB {
  const x = Math.max(0, Math.min(0.9999, t)) * (ramp.length - 1);
  const i = Math.floor(x);
  const f = x - i;
  const a = ramp[i];
  const b = ramp[i + 1] ?? a;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

const AMBER: RGB[] = [hex('#132038'), hex('#3a3a2c'), hex('#8a6512'), hex('#f5b700'), hex('#ffe9a8')];
const HEAT: RGB[] = [hex('#0f2a3a'), hex('#4a2a44'), hex('#a8333a'), hex('#ff5a3c'), hex('#ffc4a8')];
const TEAL_RED: RGB[] = [hex('#1d7fa8'), hex('#1c3b55'), hex('#3b2f3e'), hex('#b8452e'), hex('#ff8a52')];
const VIOLET: RGB[] = [hex('#151d3a'), hex('#3a2a6a'), hex('#7a45c8'), hex('#c58bff'), hex('#f0dcff')];
const MAGENTA: RGB[] = [hex('#16203a'), hex('#4a2050'), hex('#a8307a'), hex('#ff4fa3'), hex('#ffd0e8')];
const CYAN: RGB[] = [hex('#2a1a2a'), hex('#2c2d44'), hex('#1f6b88'), hex('#2bd4ff'), hex('#c9f6ff')];

/** Stable -1..1 character of a region for a metric. */
const character = (regionId: string, key: string) => ((hash(`${regionId}:${key}`) % 2001) / 1000 - 1);

/** Spreads a national figure across regions, keeping the population-weighted mean equal to it. */
function spread(regions: Region[], national: number, f: (r: Region) => number): Record<string, number> {
  const raw = regions.map((r) => ({ r, v: f(r) }));
  const mean = raw.reduce((s, x) => s + x.v * x.r.pop, 0) / (raw.reduce((s, x) => s + x.r.pop, 0) || 1);
  return Object.fromEntries(raw.map((x) => [x.r.id, national + (x.v - mean)]));
}

function scaled(values: Record<string, number>, ramp: RGB[], fmt: (v: number) => string, invert = false, lo?: number, hi?: number): Record<string, RegionReading> {
  const vs = Object.values(values);
  const a = lo ?? Math.min(...vs);
  const b = hi ?? Math.max(...vs);
  const span = b - a || 1;
  return Object.fromEntries(
    Object.entries(values).map(([id, v]) => {
      const t = (v - a) / span;
      const norm = 0.12 + 0.88 * (invert ? 1 - t : t);
      return [id, { value: v, norm, text: fmt(v), color: rampAt(ramp, invert ? 1 - t : t) }];
    }),
  );
}

const pct = (d = 1) => (v: number) => `${v.toFixed(d)}%`;

/** Regional approval usually spans a few points, so the scale is a 20+ point window around it rather than 0-100. */
function approvalRange(g: GameState): [number, number] {
  const vs = Object.values(g.regions);
  if (!vs.length) return [15, 75];
  const min = Math.min(...vs);
  const max = Math.max(...vs);
  const half = Math.max(10, (max - min) / 2 + 3);
  const mid = (min + max) / 2;
  return [Math.max(0, Math.round(mid - half)), Math.min(100, Math.round(mid + half))];
}
const approvalLegend = (g: GameState) => {
  const [lo, hi] = approvalRange(g);
  return { lo: `${lo}%`, hi: `${hi}%` };
};

/** Spending on services against the starting budget, as an index where 100 is the start. */
export function servicesIndex(g: GameState): number {
  const keys = SPEND_KEYS.filter((k) => k === 'health' || k === 'education' || k === 'housing' || k === 'infrastructure' || k === 'welfare');
  const now = keys.reduce((s, k) => s + (g.budget.spending[k] ?? 0), 0);
  const start = keys.reduce((s, k) => s + (g.country.budget.spending[k] ?? 0), 0) || 1;
  return (now / start) * 100;
}

const STATUS_COLOR: Record<string, RGB> = {
  on_track: hex('#5cd6a0'),
  delivered: hex('#2bd4ff'),
  delayed: hex('#f5b700'),
  over_budget: hex('#ff8a3c'),
  failed: hex('#ff4a4a'),
};

export const LENSES: Lens[] = [
  {
    id: 'approval',
    label: 'Approval',
    short: 'Approval',
    note: 'Your approval in each region, from the groups that live there.',
    regions: (g) => scaled(g.regions, AMBER, pct(0), false, ...approvalRange(g)),
    legendFor: approvalLegend,
    legend: { lo: '15%', hi: '75%', ramp: AMBER },
  },
  {
    id: 'vote',
    label: 'Voting intention',
    short: 'Vote',
    note: 'The party leading the local polls in each seat. Height is the leader’s share.',
    regions: (g) => {
      const polls = currentLocalPolling(g);
      const totals: Record<string, Record<string, number>> = {};
      for (const [cid, shares] of Object.entries(polls)) {
        const reg = cid.replace(/-\d+$/, '');
        const t = (totals[reg] ??= {});
        for (const [p, v] of Object.entries(shares)) t[p] = (t[p] ?? 0) + v;
      }
      return Object.fromEntries(
        Object.entries(totals).map(([reg, t]) => {
          const sum = Object.values(t).reduce((a, b) => a + b, 0) || 1;
          const [pid, v] = Object.entries(t).sort((a, b) => b[1] - a[1])[0];
          const share = (v / sum) * 100;
          const party = g.parties.find((p) => p.id === pid);
          return [reg, { value: share, norm: Math.min(1, 0.2 + (share - 15) / 35), text: `${party?.short ?? pid} ${share.toFixed(0)}%`, color: hex(party?.color ?? '#888888'), partyId: pid }];
        }),
      );
    },
    legend: { lo: 'narrow lead', hi: 'dominant', ramp: [hex('#334'), hex('#ccc')] },
  },
  {
    id: 'unemployment',
    label: 'Unemployment',
    short: 'Jobs',
    note: 'Regional estimate: rural and peripheral regions run higher than the national rate.',
    estimate: true,
    regions: (g) => {
      const n = g.indicators.unemployment;
      return scaled(spread(g.country.regions, n, (r) => n * (0.32 * (0.6 - r.urban) + 0.1 * character(r.id, 'u'))), HEAT, pct(1));
    },
    legend: { lo: 'lower', hi: 'higher', ramp: HEAT },
  },
  {
    id: 'housing',
    label: 'House prices',
    short: 'Homes',
    note: 'Regional estimate of the yearly change in house prices: cities move furthest.',
    estimate: true,
    regions: (g) => {
      const n = g.indicators.house_prices;
      return scaled(spread(g.country.regions, n, (r) => (r.urban - 0.55) * (4 + Math.abs(n) * 0.4) + 1.2 * character(r.id, 'h')), TEAL_RED, (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`);
    },
    legend: { lo: 'falling', hi: 'rising', ramp: TEAL_RED },
  },
  {
    id: 'emigration',
    label: 'Emigration',
    short: 'Emigr.',
    note: 'Regional estimate of net migration per 1,000 people. Young people leave rural regions first.',
    estimate: true,
    regions: (g) => {
      const n = g.indicators.emigration;
      const good = INDICATOR_META.emigration.good;
      return scaled(spread(g.country.regions, n, (r) => (r.urban - 0.55) * 3 * (good === 1 ? 1 : -1) + 0.8 * character(r.id, 'e')), VIOLET, (v) => `${v >= 0 ? '+' : ''}${v.toFixed(1)}`, good === 1);
    },
    legend: { lo: 'staying', hi: 'leaving', ramp: VIOLET },
  },
  {
    id: 'inequality',
    label: 'Inequality',
    short: 'Gini',
    note: 'Regional estimate of the Gini coefficient. Big cities hold both the richest and the poorest.',
    estimate: true,
    regions: (g) => {
      const n = g.indicators.gini;
      return scaled(spread(g.country.regions, n, (r) => (r.urban - 0.5) * 5 + 1.4 * character(r.id, 'g')), MAGENTA, (v) => v.toFixed(1));
    },
    legend: { lo: 'more equal', hi: 'less equal', ramp: MAGENTA },
  },
  {
    id: 'services',
    label: 'Public services',
    short: 'Services',
    note: 'Spending on health, schools, housing, transport and welfare against the starting budget (100). Remote regions feel cuts first.',
    estimate: true,
    regions: (g) => {
      const n = servicesIndex(g);
      return scaled(spread(g.country.regions, n, (r) => (r.urban - 0.5) * 6 * (n < 100 ? 1.6 : 0.8) + 2 * character(r.id, 's')), CYAN, (v) => v.toFixed(0));
    },
    legend: { lo: 'stretched', hi: 'well funded', ramp: CYAN },
  },
  {
    id: 'protests',
    label: 'Protests and strikes',
    short: 'Unrest',
    note: 'Protests and strikes this year and last. Columns are the number of people out.',
    regions: (g) => {
      const v: Record<string, number> = Object.fromEntries(g.country.regions.map((r) => [r.id, 0]));
      for (const p of g.protests ?? []) if (p.year >= g.year - 1 && v[p.regionId] !== undefined) v[p.regionId] += p.size * (p.active ? 1 : 0.5);
      const max = Math.max(1, ...Object.values(v));
      return Object.fromEntries(Object.entries(v).map(([id, x]) => [id, { value: x, norm: 0.06 + 0.94 * (x / max), text: x ? `${Math.round(x)}k out` : 'quiet', color: rampAt(HEAT, x / max) }]));
    },
    markers: (g) =>
      (g.protests ?? [])
        .filter((p) => p.year >= g.year - 1)
        .map((p) => ({ id: p.id, kind: p.kind, regionId: p.regionId, label: p.title, detail: `${p.kind === 'strike' ? 'Strike' : 'Protest'}, ${p.year}: about ${Math.round(p.size)},000 people${p.active ? ', still going' : ''}.`, size: Math.min(1, p.size / 60), color: p.kind === 'strike' ? hex('#ff8a3c') : hex('#ff4a4a'), status: p.active ? 'active' : 'ended' })),
    legend: { lo: 'quiet', hi: 'unrest', ramp: HEAT },
  },
  {
    id: 'delivery',
    label: 'Delivery projects',
    short: 'Projects',
    note: 'Programmes you launched, placed where they are built. Colour is their status.',
    regions: (g) => {
      const v: Record<string, number> = Object.fromEntries(g.country.regions.map((r) => [r.id, 0]));
      const ms = projectMarkers(g);
      for (const m of ms) v[m.regionId] = (v[m.regionId] ?? 0) + 1;
      const max = Math.max(1, ...Object.values(v));
      return Object.fromEntries(Object.entries(v).map(([id, x]) => [id, { value: x, norm: 0.06 + 0.5 * (x / max), text: x ? `${x} project${x === 1 ? '' : 's'}` : 'none', color: rampAt(CYAN, 0.2 + 0.6 * (x / max)) }]));
    },
    markers: (g) => projectMarkers(g),
    legend: { lo: 'none', hi: 'many', ramp: CYAN },
  },
  {
    id: 'citizens',
    label: 'Your five citizens',
    short: 'People',
    note: 'Where the five people you follow live, and how they feel about you.',
    regions: (g) => scaled(g.regions, AMBER, pct(0), false, ...approvalRange(g)),
    legendFor: approvalLegend,
    markers: (g) =>
      (citizensOf(g)?.list ?? []).map((c) => ({
        id: c.id,
        kind: 'citizen' as const,
        regionId: c.regionId,
        place: c.place,
        label: c.name,
        detail: `${c.occupation}, ${c.place}. ${c.abroadSince ? 'Now living abroad.' : c.hostile ? 'Has turned against you.' : 'Still listening.'}`,
        size: 0.5,
        color: c.hostile ? hex('#ff5a3c') : c.abroadSince ? hex('#7a85a0') : hex('#f5b700'),
        status: c.hostile ? 'hostile' : 'ok',
      })),
    legend: { lo: '15%', hi: '75%', ramp: AMBER },
  },
];

export const lensById = (id: LensId) => LENSES.find((l) => l.id === id) ?? LENSES[0];

/** Delivery programmes pinned to a region: housing and health go where need is greatest, the rest spread by population. */
function projectMarkers(g: GameState): Marker[] {
  let list: ReturnType<typeof deliveryOf>['programmes'] = [];
  try {
    list = (g.sys?.delivery as { programmes?: typeof list } | undefined)?.programmes ?? [];
  } catch {
    list = [];
  }
  const regions = [...g.country.regions].sort((a, b) => b.pop - a.pop);
  return list.map((p, i) => {
    const h = hash(p.id);
    const reg = p.kind === 'housing' ? regions.sort((a, b) => b.urban - a.urban)[h % 2] : regions[h % regions.length];
    const status = String(p.status);
    return {
      id: p.id,
      kind: 'project' as const,
      regionId: (reg ?? regions[i % regions.length]).id,
      label: p.summary.length > 60 ? `${p.summary.slice(0, 58)}…` : p.summary,
      detail: `${status.replace('_', ' ')} · risk ${Math.round(p.risk * 100)}% · started ${p.year}`,
      size: Math.min(1, 0.3 + p.costPct * 2),
      color: STATUS_COLOR[status] ?? hex('#f5b700'),
      status,
    };
  });
}

/** Lens each screen opens on, so the map follows the conversation. */
export const SCREEN_LENS: Record<string, LensId> = {
  popularity: 'approval',
  briefing: 'approval',
  results: 'approval',
  budget: 'services',
  outlook: 'unemployment',
  society: 'protests',
  citizens: 'citizens',
  campaign: 'vote',
  election: 'vote',
  parliament: 'vote',
  opposition: 'vote',
  promises: 'delivery',
  league: 'unemployment',
};

export const partyColor = (g: GameState) => hex(playerParty(g).color);

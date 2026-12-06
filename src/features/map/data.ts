// Map geometry for the player's country: bundled Natural Earth regions for real countries
// (public/maps, built by scripts/build-maps.ts), a seeded procedural map for custom countries,
// and constituencies cut out of each region with seeded Voronoi cells.
import { Delaunay } from 'd3-delaunay';
import polygonClipping from 'polygon-clipping';
import type { Country } from '../../../shared/types';
import { buildConstituencies } from '../../engine/elections';
import { asMulti, bbox, boxMetres, hash, inMulti, labelPoint, mergeBox, multiArea, rng, spreadPoints, randomInside, type Multi, type Ring } from './geo';

export interface MapRegion {
  id: string;
  name: string;
  multi: Multi;
  centre: [number, number];
  area: number;
}
export interface MapCity {
  name: string;
  lon: number;
  lat: number;
  pop: number;
  capital?: boolean;
  regionId?: string;
}
export interface MapCell {
  id: string;
  name: string;
  regionId: string;
  seats: number;
  multi: Multi;
  centre: [number, number];
}
export interface MapData {
  key: string;
  procedural: boolean;
  regions: MapRegion[];
  outline: Multi;
  rivers: [number, number][][];
  cities: MapCity[];
  box: [number, number, number, number];
  /** diagonal of the country in metres */
  size: number;
}

/** Historical starts share their country's map ("ireland-2008" uses "ireland"). */
export const mapFileId = (c: Country) => c.id.replace(/-\d{4}$/, '');

const cache = new Map<string, Promise<MapData>>();

export function loadMap(country: Country, seed: number): Promise<MapData> {
  const key = country.custom ? `custom:${country.name}:${seed}` : mapFileId(country);
  let p = cache.get(key);
  if (!p) {
    p = (country.custom ? Promise.resolve(proceduralMap(country, seed)) : fetchMap(country)).catch(() => proceduralMap(country, seed));
    cache.set(key, p);
  }
  return p;
}

async function fetchMap(country: Country): Promise<MapData> {
  const res = await fetch(`/maps/${mapFileId(country)}.json`);
  if (!res.ok) throw new Error(`no map for ${country.id}`);
  const raw = (await res.json()) as { regions: { id: string; geometry: any }[]; outline: any; rivers: [number, number][][]; cities: MapCity[] };
  const regions: MapRegion[] = [];
  for (const r of raw.regions) {
    const def = country.regions.find((x) => x.id === r.id);
    if (!def || !r.geometry) continue;
    const multi = asMulti(r.geometry);
    regions.push({ id: r.id, name: def.name, multi, centre: labelPoint(multi), area: multiArea(multi) });
  }
  const outline = raw.outline ? asMulti(raw.outline) : regions.flatMap((r) => r.multi);
  const cities = raw.cities.map((c) => ({ ...c, regionId: regions.find((r) => inMulti([c.lon, c.lat], r.multi))?.id }));
  return finish({ key: mapFileId(country), procedural: false, regions, outline, rivers: raw.rivers, cities });
}

function finish(d: Omit<MapData, 'box' | 'size'>): MapData {
  const box = d.regions.reduce((b, r) => mergeBox(b, bbox(r.multi)), bbox(d.outline));
  return { ...d, box, size: boxMetres(box) };
}

// ------------------------------------------------------------------ procedural countries

const SYL_A = ['bra', 'ka', 'vel', 'mor', 'tal', 'sen', 'dor', 'lin', 'ast', 'rho', 'gal', 'tor', 'ven', 'mar', 'kel', 'oss', 'pra', 'dun', 'hal', 'ser', 'lu', 'nor', 'bel', 'cas'];
const SYL_B = ['a', 'e', 'i', 'o', 'u', 'ea', 'ia', 'ou'];
const SYL_C = ['n', 'r', 'ck', 'mund', 'holm', 'burg', 'grad', 'port', 'stad', 'ford', 'mont', 'via', 'mark', 'ra', 'lis', 'ova', 'heim', 'by', 'ton', 'dal'];

function placeName(r: () => number): string {
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const n = pick(SYL_A) + (r() < 0.6 ? pick(SYL_B) : '') + pick(SYL_C);
  return n.charAt(0).toUpperCase() + n.slice(1);
}

/** A coastline from layered sine noise around a centre, the same for every load of a save. */
function coast(cx: number, cy: number, R: number, r: () => number, points = 220, roughness = 1): Ring {
  const waves = Array.from({ length: 7 }, (_, i) => ({ k: i + 2, a: (r() * 0.32 * roughness) / (1 + i * 0.55), ph: r() * Math.PI * 2 }));
  const fine = Array.from({ length: 6 }, (_, i) => ({ k: 11 + i * 4, a: (r() * 0.05 * roughness) / (1 + i * 0.3), ph: r() * Math.PI * 2 }));
  const stretch = 0.75 + r() * 0.6;
  const tilt = r() * Math.PI;
  const kx = 1 / Math.cos((cy * Math.PI) / 180);
  const ring: Ring = [];
  for (let i = 0; i < points; i++) {
    const t = (i / points) * Math.PI * 2;
    let rad = 1;
    for (const w of [...waves, ...fine]) rad += w.a * Math.sin(w.k * t + w.ph);
    rad = Math.max(0.35, rad) * R;
    const x = Math.cos(t) * rad * stretch;
    const y = Math.sin(t) * rad;
    ring.push([cx + (x * Math.cos(tilt) - y * Math.sin(tilt)) * kx, cy + x * Math.sin(tilt) + y * Math.cos(tilt)]);
  }
  ring.push(ring[0]);
  return ring;
}

function voronoiCells(points: [number, number][], box: [number, number, number, number]): Ring[] {
  const pad = 1;
  const v = Delaunay.from(points).voronoi([box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad]);
  return points.map((_, i) => (v.cellPolygon(i) as unknown as Ring) ?? []);
}

const clip = (shape: Multi, cell: Ring): Multi => (cell.length > 3 ? (polygonClipping.intersection(shape as any, [cell] as any) as unknown as Multi) : []);

export function proceduralMap(country: Country, seed: number): MapData {
  const r = rng(hash(`${country.name}:${seed}`));
  const cx = 12;
  const cy = 47;
  const R = Math.min(4.2, 1.6 + Math.log10(Math.max(1, country.population)) * 1.1);
  const main = coast(cx, cy, R, r);
  const outline: Multi = [[main]];
  // one or two islands offshore
  const islands = 1 + Math.floor(r() * 2);
  for (let i = 0; i < islands; i++) {
    const ang = r() * Math.PI * 2;
    const d = R * (1.25 + r() * 0.35);
    outline.push([coast(cx + (Math.cos(ang) * d) / Math.cos((cy * Math.PI) / 180), cy + Math.sin(ang) * d, R * (0.12 + r() * 0.12), r, 60, 0.7)]);
  }
  const box = bbox(outline);
  const regionsDef = [...country.regions];
  const seeds = spreadPoints([[main]], regionsDef.length, r);
  // the most urban region gets the seed nearest the coast's centre of mass, so the capital sits inland of a bay
  const cells = voronoiCells(seeds, box);
  const regions: MapRegion[] = [];
  regionsDef.forEach((def, i) => {
    let multi = clip([[main]], cells[i]);
    // islands join whichever region they are nearest
    for (const isl of outline.slice(1)) {
      const c = labelPoint([isl]);
      let best = 0;
      let bd = Infinity;
      seeds.forEach((s, j) => {
        const d = (s[0] - c[0]) ** 2 + (s[1] - c[1]) ** 2;
        if (d < bd) {
          bd = d;
          best = j;
        }
      });
      if (best === i) multi = [...multi, isl];
    }
    if (!multi.length) return;
    regions.push({ id: def.id, name: def.name, multi, centre: labelPoint(multi), area: multiArea(multi) });
  });
  // cities: more in urban regions; the capital is the biggest city of the most urban region
  const cities: MapCity[] = [];
  const byUrban = [...regionsDef].sort((a, b) => b.urban - a.urban);
  for (const def of regionsDef) {
    const reg = regions.find((x) => x.id === def.id);
    if (!reg) continue;
    const n = 1 + Math.round(def.urban * 2.5);
    const pts = spreadPoints(reg.multi, n, r, [reg.centre]);
    pts.forEach((p, k) => {
      const pop = Math.round(country.population * 1e6 * def.pop * def.urban * (k === 0 ? 0.45 : 0.15 / k));
      cities.push({ name: placeName(r), lon: p[0], lat: p[1], pop, regionId: def.id, capital: def.id === byUrban[0].id && k === 0 });
    });
  }
  const capital = cities.find((c) => c.capital);
  if (capital) capital.pop *= 2;
  // rivers: walk from the interior towards the nearest stretch of coast
  const rivers: [number, number][][] = [];
  for (let i = 0; i < 3 + Math.floor(r() * 2); i++) {
    let p = randomInside([[main]], r);
    let target = main[0];
    let td = Infinity;
    for (const q of main) {
      const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
      if (d < td) {
        td = d;
        target = q;
      }
    }
    const line: [number, number][] = [p];
    let ang = Math.atan2(target[1] - p[1], target[0] - p[0]) + (r() - 0.5);
    for (let s = 0; s < 80; s++) {
      const want = Math.atan2(target[1] - p[1], target[0] - p[0]);
      ang += (want - ang) * 0.25 + (r() - 0.5) * 0.7;
      p = [p[0] + Math.cos(ang) * R * 0.04, p[1] + Math.sin(ang) * R * 0.04];
      line.push(p);
      if (!inMulti(p, [[main]])) break;
    }
    rivers.push(line);
  }
  return finish({ key: `custom:${country.name}`, procedural: true, regions, outline, rivers, cities });
}

// ------------------------------------------------------------------ constituencies

const cellCache = new Map<string, MapCell[]>();

/**
 * One shape per constituency, cut from its region with Voronoi cells around evenly spread seeds.
 * Seats in cities are smaller: some seeds start at the region's cities. Seeded, so stable per save.
 */
export function constituencyCells(map: MapData, country: Country, seed: number): MapCell[] {
  const key = `${map.key}:${seed}`;
  const hit = cellCache.get(key);
  if (hit) return hit;
  const cons = buildConstituencies(country);
  const out: MapCell[] = [];
  for (const reg of map.regions) {
    const list = cons.filter((c) => c.regionId === reg.id);
    if (!list.length) continue;
    const r = rng(hash(`${key}:${reg.id}`));
    if (list.length === 1) {
      out.push({ id: list[0].id, name: list[0].name, regionId: reg.id, seats: list[0].seats, multi: reg.multi, centre: reg.centre });
      continue;
    }
    const def = country.regions.find((x) => x.id === reg.id);
    const cities = map.cities.filter((c) => c.regionId === reg.id).slice(0, 6);
    const urbanSeeds = Math.min(list.length - 1, Math.round(list.length * (def?.urban ?? 0.5) * 0.45));
    const fixed: [number, number][] = [];
    const kx = Math.cos((reg.centre[1] * Math.PI) / 180);
    for (let i = 0; i < urbanSeeds && cities.length; i++) {
      const c = cities[i % cities.length];
      const spread = Math.sqrt(reg.area) * 0.06 * (1 + Math.floor(i / cities.length));
      const p: [number, number] = [c.lon + ((r() - 0.5) * spread) / kx, c.lat + (r() - 0.5) * spread];
      if (inMulti(p, reg.multi)) fixed.push(p);
    }
    const pts = spreadPoints(reg.multi, list.length, r, fixed);
    const cells = voronoiCells(pts, bbox(reg.multi));
    list.forEach((c, i) => {
      const multi = clip(reg.multi, cells[i]);
      if (!multi.length) return;
      out.push({ id: c.id, name: c.name, regionId: reg.id, seats: c.seats, multi, centre: pts[i] });
    });
  }
  cellCache.set(key, out);
  return out;
}

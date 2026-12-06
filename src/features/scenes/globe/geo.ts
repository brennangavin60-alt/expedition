// Locations and orthographic projection for the globe scene.
import { hashString } from '../../../engine/rng';

export interface LatLon {
  lat: number;
  lon: number;
}

/** Capital (or a representative point for a bloc) per country id, with the Natural Earth ISO code of its land. */
export const HOME: Record<string, LatLon & { iso: string }> = {
  ireland: { lat: 53.3, lon: -6.3, iso: 'IRL' },
  uk: { lat: 51.5, lon: -0.1, iso: 'GBR' },
  usa: { lat: 38.9, lon: -77, iso: 'USA' },
  germany: { lat: 52.5, lon: 13.4, iso: 'DEU' },
  france: { lat: 48.9, lon: 2.35, iso: 'FRA' },
  italy: { lat: 41.9, lon: 12.5, iso: 'ITA' },
  spain: { lat: 40.4, lon: -3.7, iso: 'ESP' },
  greece: { lat: 38, lon: 23.7, iso: 'GRC' },
  portugal: { lat: 38.7, lon: -9.1, iso: 'PRT' },
  netherlands: { lat: 52.4, lon: 4.9, iso: 'NLD' },
  sweden: { lat: 59.3, lon: 18, iso: 'SWE' },
  poland: { lat: 52.2, lon: 21, iso: 'POL' },
  japan: { lat: 35.7, lon: 139.7, iso: 'JPN' },
  canada: { lat: 45.4, lon: -75.7, iso: 'CAN' },
  australia: { lat: -35.3, lon: 149.1, iso: 'AUS' },
  argentina: { lat: -34.6, lon: -58.4, iso: 'ARG' },
};

/** Partner ids from world/partners.ts. `iso` is set when the partner is a single country we have land for. */
export const PARTNER_AT: Record<string, LatLon & { iso?: string }> = {
  eu: { lat: 50.8, lon: 4.4 },
  us: { lat: 38.9, lon: -77, iso: 'USA' },
  uk: { lat: 51.5, lon: -0.1, iso: 'GBR' },
  china: { lat: 39.9, lon: 116.4, iso: 'CHN' },
  turkey: { lat: 39.9, lon: 32.9, iso: 'TUR' },
  brazil: { lat: -15.8, lon: -47.9, iso: 'BRA' },
  norway: { lat: 59.9, lon: 10.7, iso: 'NOR' },
  ukraine: { lat: 50.4, lon: 30.5, iso: 'UKR' },
  japan: { lat: 35.7, lon: 139.7, iso: 'JPN' },
  korea: { lat: 37.6, lon: 127, iso: 'KOR' },
  indopac: { lat: 8, lon: 118 },
  asean: { lat: 10, lon: 105 },
  namerica: { lat: 23, lon: -102 },
  africa: { lat: 5, lon: 20 },
  mediterranean: { lat: 35, lon: 25 },
  latam: { lat: -10, lon: -60 },
  mercosur: { lat: -30, lon: -58 },
  commonwealth: { lat: 20, lon: 75 },
  gulf: { lat: 25, lon: 50 },
  balkans: { lat: 43, lon: 21 },
};

/** Ocean spots where an invented country can sit without landing on a real one. */
const FICTIONAL_SPOTS: LatLon[] = [
  { lat: 30, lon: -40 },
  { lat: -20, lon: -25 },
  { lat: 12, lon: -150 },
  { lat: -10, lon: 80 },
  { lat: -35, lon: -110 },
  { lat: 38, lon: -50 },
];

export const baseId = (id: string) => id.replace(/-\d{4}$/, '');

export function homeAt(country: { id: string; custom?: boolean }, seed: number): LatLon & { iso?: string; fictional?: boolean } {
  if (country.custom) return { ...FICTIONAL_SPOTS[hashString(`${seed}:${country.id}`) % FICTIONAL_SPOTS.length], fictional: true };
  return HOME[baseId(country.id)] ?? { ...FICTIONAL_SPOTS[hashString(country.id) % FICTIONAL_SPOTS.length], fictional: true };
}

const D2R = Math.PI / 180;

export interface View {
  lon: number;
  lat: number;
}

/** Unit vector for a point on the sphere. */
export const toVec = (lat: number, lon: number): [number, number, number] => {
  const cl = Math.cos(lat * D2R);
  return [cl * Math.sin(lon * D2R), Math.sin(lat * D2R), cl * Math.cos(lon * D2R)];
};

/** Orthographic projection of a unit-ish vector: x right, y up, z towards the viewer. */
export function rotate(v: [number, number, number], view: View): [number, number, number] {
  const a = -view.lon * D2R;
  const b = view.lat * D2R;
  const x1 = v[0] * Math.cos(a) + v[2] * Math.sin(a);
  const z1 = -v[0] * Math.sin(a) + v[2] * Math.cos(a);
  const y2 = v[1] * Math.cos(b) - z1 * Math.sin(b);
  const z2 = v[1] * Math.sin(b) + z1 * Math.cos(b);
  return [x1, y2, z2];
}

export function project(lat: number, lon: number, view: View): [number, number, number] {
  return rotate(toVec(lat, lon), view);
}

/** Great-circle angle in radians between two points. */
export function angle(a: LatLon, b: LatLon): number {
  const u = toVec(a.lat, a.lon);
  const v = toVec(b.lat, b.lon);
  return Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2])));
}

/** Points along the great circle from a to b, lifted off the surface in the middle so the arc floats. */
export function arcVectors(a: LatLon, b: LatLon, steps: number, lift: number): [number, number, number][] {
  const u = toVec(a.lat, a.lon);
  const v = toVec(b.lat, b.lon);
  const w = angle(a, b);
  const sw = Math.sin(w) || 1e-6;
  const out: [number, number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const k1 = Math.sin((1 - t) * w) / sw;
    const k2 = Math.sin(t * w) / sw;
    const h = 1 + Math.sin(Math.PI * t) * lift * (0.35 + w / Math.PI);
    out.push([(u[0] * k1 + v[0] * k2) * h, (u[1] * k1 + v[1] * k2) * h, (u[2] * k1 + v[2] * k2) * h]);
  }
  return out;
}

/** Relationship -100..100 as a colour, red through amber to green. */
export const relColor = (rel: number, a = 1) => `hsla(${Math.round(((rel + 100) / 200) * 125)}, 78%, 58%, ${a})`;

export const shortAngle = (from: number, to: number) => ((((to - from) % 360) + 540) % 360) - 180;

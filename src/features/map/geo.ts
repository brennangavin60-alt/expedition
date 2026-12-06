// Geometry helpers for the map: lon/lat polygons, sampling, areas and centroids. No dependencies.

export type Ring = [number, number][];
export type Poly = Ring[]; // outer ring first, then holes
export type Multi = Poly[];

export function asMulti(g: { type: string; coordinates: any }): Multi {
  return g.type === 'Polygon' ? [g.coordinates as Poly] : (g.coordinates as Multi);
}

export function ringArea(r: Ring): number {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] + r[i][0]) * (r[j][1] - r[i][1]);
  return a / 2;
}

export function multiArea(m: Multi): number {
  return m.reduce((s, p) => s + Math.abs(ringArea(p[0])) - p.slice(1).reduce((h, r) => h + Math.abs(ringArea(r)), 0), 0);
}

function ringCentroid(r: Ring): [number, number, number] {
  let x = 0;
  let y = 0;
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    x += (r[j][0] + r[i][0]) * f;
    y += (r[j][1] + r[i][1]) * f;
    a += f;
  }
  a /= 2;
  if (Math.abs(a) < 1e-12) return [r[0][0], r[0][1], 0];
  return [x / (6 * a), y / (6 * a), Math.abs(a)];
}

/** Centroid of the largest part, nudged inside if it falls in a bay. */
export function labelPoint(m: Multi): [number, number] {
  let best: Poly = m[0];
  let ba = -1;
  for (const p of m) {
    const a = Math.abs(ringArea(p[0]));
    if (a > ba) {
      ba = a;
      best = p;
    }
  }
  const [cx, cy] = ringCentroid(best[0]);
  if (inPoly([cx, cy], best)) return [cx, cy];
  // fall back to the interior point nearest the centroid on a coarse grid
  const b = bbox([best]);
  let pick: [number, number] = best[0][0];
  let pd = Infinity;
  for (let i = 1; i < 12; i++)
    for (let j = 1; j < 12; j++) {
      const p: [number, number] = [b[0] + ((b[2] - b[0]) * i) / 12, b[1] + ((b[3] - b[1]) * j) / 12];
      if (!inPoly(p, best)) continue;
      const d = (p[0] - cx) ** 2 + (p[1] - cy) ** 2;
      if (d < pd) {
        pd = d;
        pick = p;
      }
    }
  return pick;
}

export function inRing(pt: [number, number], r: Ring): boolean {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
export const inPoly = (pt: [number, number], p: Poly) => inRing(pt, p[0]) && !p.slice(1).some((h) => inRing(pt, h));
export const inMulti = (pt: [number, number], m: Multi) => m.some((p) => inPoly(pt, p));

export function bbox(m: Multi): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const p of m)
    for (const [x, y] of p[0]) {
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  return [x0, y0, x1, y1];
}

export function mergeBox(a: [number, number, number, number], b: [number, number, number, number]): [number, number, number, number] {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

/** Rough size of a box in metres, used to scale column heights to the country. */
export function boxMetres(b: [number, number, number, number]): number {
  const midLat = ((b[1] + b[3]) / 2) * (Math.PI / 180);
  const w = (b[2] - b[0]) * 111_000 * Math.cos(midLat);
  const h = (b[3] - b[1]) * 111_000;
  return Math.hypot(w, h);
}

/** Seeded PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A random point inside the shape (rejection sampling). */
export function randomInside(m: Multi, r: () => number, box = bbox(m)): [number, number] {
  for (let i = 0; i < 400; i++) {
    const p: [number, number] = [box[0] + r() * (box[2] - box[0]), box[1] + r() * (box[3] - box[1])];
    if (inMulti(p, m)) return p;
  }
  return labelPoint(m);
}

/** Evenly spread points inside the shape (Mitchell's best candidate), starting from any fixed points given. */
export function spreadPoints(m: Multi, n: number, r: () => number, fixed: [number, number][] = []): [number, number][] {
  const box = bbox(m);
  const kx = Math.cos((((box[1] + box[3]) / 2) * Math.PI) / 180);
  const pts = [...fixed];
  while (pts.length < n) {
    let best: [number, number] | null = null;
    let bd = -1;
    for (let k = 0; k < 10; k++) {
      const c = randomInside(m, r, box);
      let d = Infinity;
      for (const q of pts) d = Math.min(d, ((c[0] - q[0]) * kx) ** 2 + (c[1] - q[1]) ** 2);
      if (d > bd) {
        bd = d;
        best = c;
      }
    }
    pts.push(best!);
  }
  return pts.slice(0, n);
}

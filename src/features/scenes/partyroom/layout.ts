// Packs members into labelled clusters (shelf) or into a few wide columns (sides of a leadership contest).
export interface Group {
  key: string;
  ids: string[];
}
export interface Box {
  key: string;
  x: number;
  y: number;
  w: number;
  cx: number;
}
export interface Layout {
  pos: Record<string, { x: number; y: number }>;
  boxes: Record<string, Box>;
  d: number;
}

export const VIEW = { w: 1000, h: 560 };
const X0 = 40;
const AREA_W = 920;
const Y0 = 165;
const AREA_H = 300;

const colsFor = (n: number) => Math.max(1, Math.ceil(Math.sqrt(n * 1.5)));

function place(g: Group, box: Box, d: number, top: number, pos: Layout['pos']) {
  const cols = colsFor(g.ids.length);
  g.ids.forEach((id, i) => {
    const r = Math.floor(i / cols);
    const inRow = Math.min(cols, g.ids.length - r * cols);
    const c = i % cols;
    pos[id] = { x: box.cx - (inRow * d) / 2 + c * d + d / 2, y: top + r * d * 0.9 + d * 0.9 };
  });
}

export function layoutShelf(groups: Group[]): Layout {
  const live = groups.filter((g) => g.ids.length > 0);
  let d = 8;
  let lines: { items: { g: Group; w: number; h: number }[]; h: number }[] = [];
  for (let t = 26; t >= 8; t--) {
    const items = live.map((g) => {
      const cols = colsFor(g.ids.length);
      return { g, w: cols * t + t * 1.6, h: Math.ceil(g.ids.length / cols) * t * 0.9 + 40 };
    });
    const ls: typeof lines = [];
    let cur: (typeof items)[number][] = [];
    let cw = 0;
    for (const it of items) {
      if (cur.length && cw + it.w > AREA_W) {
        ls.push({ items: cur, h: Math.max(...cur.map((c) => c.h)) });
        cur = [];
        cw = 0;
      }
      cur.push(it);
      cw += it.w;
    }
    if (cur.length) ls.push({ items: cur, h: Math.max(...cur.map((c) => c.h)) });
    d = t;
    lines = ls;
    if (ls.reduce((a, l) => a + l.h, 0) <= AREA_H) break;
  }
  const pos: Layout['pos'] = {};
  const boxes: Layout['boxes'] = {};
  const total = lines.reduce((a, l) => a + l.h, 0);
  let y = Y0 + Math.max(0, (AREA_H - total) / 2);
  for (const l of lines) {
    const w = l.items.reduce((a, c) => a + c.w, 0);
    let x = X0 + (AREA_W - w) / 2;
    for (const it of l.items) {
      const box = { key: it.g.key, x, y, w: it.w, cx: x + it.w / 2 };
      boxes[it.g.key] = box;
      place(it.g, box, d, y + 30, pos);
      x += it.w;
    }
    y += l.h;
  }
  return { pos, boxes, d };
}

export function layoutColumns(groups: Group[]): Layout {
  const k = Math.max(1, groups.length);
  const rw = AREA_W / k;
  const nmax = Math.max(1, ...groups.map((g) => g.ids.length));
  let d = 8;
  for (let t = 26; t >= 8; t--) {
    d = t;
    const cols = colsFor(nmax);
    if (cols * t <= rw - 40 && Math.ceil(nmax / cols) * t * 0.9 <= AREA_H - 40) break;
  }
  const pos: Layout['pos'] = {};
  const boxes: Layout['boxes'] = {};
  groups.forEach((g, j) => {
    const cx = X0 + rw * (j + 0.5);
    const box = { key: g.key, x: cx - rw / 2 + 10, y: Y0 - 20, w: rw - 20, cx };
    boxes[g.key] = box;
    place(g, box, d, Y0 + 20, pos);
  });
  return { pos, boxes, d };
}

/** Amber when content, cold blue when uneasy, red when angry. */
export function moodColor(mood: number): string {
  const stops = [
    { m: 0, h: 350, s: 78, l: 56 },
    { m: 40, h: 215, s: 62, l: 62 },
    { m: 70, h: 42, s: 92, l: 58 },
    { m: 100, h: 42, s: 96, l: 58 },
  ];
  const i = stops.findIndex((s) => s.m >= mood);
  if (i <= 0) return `hsl(${stops[0].h} ${stops[0].s}% ${stops[0].l}%)`;
  const a = stops[i - 1];
  const b = stops[i];
  const f = (mood - a.m) / (b.m - a.m);
  const lerp = (x: number, y: number) => Math.round(x + (y - x) * f);
  return `hsl(${lerp(a.h, b.h)} ${lerp(a.s, b.s)}% ${lerp(a.l, b.l)}%)`;
}

export const moodWord = (m: number) => (m >= 72 ? 'Content' : m >= 52 ? 'Uneasy' : m >= 32 ? 'Restless' : 'Angry');

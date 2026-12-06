import type { Protest, Region } from '../../../shared/types';
import { Empty } from '../../ui/kit';

interface Rect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Slice-and-dice treemap: a schematic tile map where each region's area is its share of population. */
export function layoutTiles(items: { id: string; weight: number }[], x: number, y: number, w: number, h: number): Rect[] {
  if (items.length === 0) return [];
  if (items.length === 1) return [{ id: items[0].id, x, y, w, h }];
  const sorted = [...items].sort((a, b) => b.weight - a.weight);
  const total = sorted.reduce((t, i) => t + i.weight, 0);
  // fill the first half greedily so both halves are close to equal weight
  let acc = 0;
  let cut = 1;
  for (let i = 0; i < sorted.length - 1; i++) {
    acc += sorted[i].weight;
    cut = i + 1;
    if (acc >= total / 2) break;
  }
  const a = sorted.slice(0, cut);
  const b = sorted.slice(cut);
  const wa = a.reduce((t, i) => t + i.weight, 0) / total;
  if (w >= h) return [...layoutTiles(a, x, y, w * wa, h), ...layoutTiles(b, x + w * wa, y, w * (1 - wa), h)];
  return [...layoutTiles(a, x, y, w, h * wa), ...layoutTiles(b, x, y + h * wa, w, h * (1 - wa))];
}

const W = 100;
const H = 64;

/** Regions as tiles (not a real map) with protest markers sized by turnout. Circles are protests, diamonds are strikes. */
export function ProtestMap({ regions, approval, protests, year }: { regions: Region[]; approval: Record<string, number>; protests: Protest[]; year: number }) {
  if (!regions.length) return <Empty>No regions.</Empty>;
  const tiles = layoutTiles(regions.map((r) => ({ id: r.id, weight: r.pop })), 0, 0, W, H);
  const by = new Map(regions.map((r) => [r.id, r]));
  const marks = protests.filter((p) => p.year >= year - 1);
  const maxSize = Math.max(20, ...marks.map((p) => p.size));
  const label = `Schematic map of ${regions.length} regions. ${marks.filter((p) => p.active).length} protests or strikes this year.`;
  return (
    <svg className="wd-map" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
      {tiles.map((t) => {
        const r = by.get(t.id)!;
        const here = marks.filter((p) => p.regionId === t.id);
        return (
          <g key={t.id}>
            <rect className="wd-tile" x={t.x + 0.3} y={t.y + 0.3} width={t.w - 0.6} height={t.h - 0.6} />
            <text className="wd-tile-name" x={t.x + 1.6} y={t.y + 4.2}>
              {r.name.length > Math.max(10, t.w / 1.9) ? `${r.name.slice(0, Math.max(9, Math.floor(t.w / 1.9)))}…` : r.name}
            </text>
            <text className="wd-tile-sub" x={t.x + 1.6} y={t.y + 7.4}>
              {Math.round(approval[t.id] ?? 0)}% approve
            </text>
            {here.map((p, i) => {
              const rad = 1.4 + Math.sqrt(p.size / maxSize) * 3.6;
              const cx = t.x + t.w - 2 - rad - i * (rad * 1.9);
              const cy = t.y + t.h - 2 - rad;
              const old = !p.active;
              return (
                <g key={p.id} className={`wd-mark ${old ? 'is-old' : ''}`}>
                  <title>{`${p.title}${p.size ? `, about ${p.size}k people` : ''}${old ? ' (last year)' : ''}`}</title>
                  {p.kind === 'strike' ? <rect className="wd-mark-strike" x={cx - rad} y={cy - rad} width={rad * 2} height={rad * 2} transform={`rotate(45 ${cx} ${cy})`} /> : <circle className="wd-mark-protest" cx={cx} cy={cy} r={rad} />}
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

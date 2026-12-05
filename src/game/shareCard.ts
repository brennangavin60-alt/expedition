import { INDICATOR_META } from '../../shared/types';
import { indicatorRows, officesHeld, yearRange, type LegacyReport } from './legacy';
import { playerParty } from './selectors';
import type { GameState } from './state';

const W = 1200;
const H = 630;
const BG = '#0f1012';
const PANEL = '#15161a';
const LINE = '#34373d';
const TEXT = '#ecebe6';
const MUTED = '#a7a9ae';
const FAINT = '#6f727a';
const ACCENT = '#f5b700';
const POS = '#5cba8a';
const NEG = '#e8664f';

const UI = '"Public Sans", system-ui, "Segoe UI", sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, Menlo, monospace';

async function loadFonts() {
  try {
    await Promise.all([
      document.fonts.load(`700 56px "Public Sans"`),
      document.fonts.load(`600 20px "Public Sans"`),
      document.fonts.load(`400 20px "Public Sans"`),
      document.fonts.load(`500 28px "IBM Plex Mono"`),
      document.fonts.load(`400 16px "IBM Plex Mono"`),
    ]);
    await document.fonts.ready;
  } catch {
    // fall back to system fonts
  }
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines);
    let last = cut[maxLines - 1];
    while (last && ctx.measureText(`${last}...`).width > maxWidth) last = last.slice(0, -1);
    cut[maxLines - 1] = `${last.trimEnd()}...`;
    return cut;
  }
  return lines;
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, start: number, min: number, weight = 700): number {
  let size = start;
  ctx.font = `${weight} ${size}px ${UI}`;
  while (ctx.measureText(text).width > maxWidth && size > min) {
    size -= 2;
    ctx.font = `${weight} ${size}px ${UI}`;
  }
  return size;
}

function fmt(key: keyof typeof INDICATOR_META, v: number): string {
  const m = INDICATOR_META[key];
  return `${v.toFixed(m.decimals)}${m.unit === '%' || m.unit === '% y/y' ? '%' : ''}`;
}

/** Draws the 1200x630 summary card with flat colours only. */
export async function renderShareCard(g: GameState, report: LegacyReport): Promise<Blob> {
  await loadFonts();
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  ctx.textBaseline = 'alphabetic';

  const party = playerParty(g);
  const [from, to] = yearRange(g);

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = party.color;
  ctx.fillRect(0, 0, 14, H);

  // wordmark
  const bx = 56;
  const by = 62;
  ctx.fillStyle = ACCENT;
  [10, 18, 14].forEach((h, i) => ctx.fillRect(bx + i * 7, by - h, 4, h));
  ctx.fillStyle = TEXT;
  ctx.font = `700 18px ${UI}`;
  ctx.textAlign = 'left';
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '4px';
  ctx.fillText('MANDATE', bx + 34, by);
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0px';

  ctx.fillStyle = FAINT;
  ctx.font = `400 15px ${MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${g.country.name}  ${from}-${to}`, W - 56, by);
  ctx.textAlign = 'left';

  // grade block
  const gx = W - 56 - 220;
  const gy = 108;
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 4;
  ctx.strokeRect(gx, gy, 220, 220);
  ctx.fillStyle = ACCENT;
  ctx.textAlign = 'center';
  ctx.font = `500 ${report.grade.length > 1 ? 112 : 132}px ${MONO}`;
  ctx.fillText(report.grade, gx + 110, gy + (report.grade.length > 1 ? 150 : 158));
  ctx.fillStyle = FAINT;
  ctx.font = `600 13px ${UI}`;
  ctx.fillText('FINAL GRADE', gx + 110, gy + 196);
  ctx.textAlign = 'left';

  // name and title
  const textW = gx - bx - 40;
  ctx.fillStyle = MUTED;
  ctx.font = `600 16px ${UI}`;
  ctx.fillText(`${party.name.toUpperCase()}`, bx, 130);
  ctx.fillStyle = TEXT;
  const nameSize = fit(ctx, g.player.name, textW, 60, 34);
  ctx.fillText(g.player.name, bx, 190);
  ctx.fillStyle = ACCENT;
  const titleSize = fit(ctx, report.title, textW, 34, 22, 600);
  ctx.fillText(report.title, bx, 190 + Math.round(nameSize * 0.2) + titleSize + 8);

  // offices
  const offices = officesHeld(g)
    .map((e) => e.title)
    .filter((t, i, a) => a.indexOf(t) === i)
    .slice(-3)
    .reverse();
  ctx.font = `400 17px ${UI}`;
  ctx.fillStyle = MUTED;
  const officeY = 190 + Math.round(nameSize * 0.2) + titleSize + 52;
  (offices.length ? offices : [g.office]).forEach((o, i) => {
    ctx.fillStyle = i === 0 ? TEXT : MUTED;
    ctx.fillRect(bx, officeY + i * 28 - 10, 6, 6);
    ctx.fillText(o.length > 64 ? `${o.slice(0, 61)}...` : o, bx + 18, officeY + i * 28);
  });

  // stats
  const rows = indicatorRows(g);
  const pick = (['gdp_growth', 'unemployment', 'debt_to_gdp', 'inflation'] as const).map((k) => rows.find((r) => r.key === k)!);
  const stats = [
    ...pick.slice(0, 3).map((r) => ({
      label: INDICATOR_META[r.key].label.toUpperCase(),
      value: fmt(r.key, r.end),
      delta: r.delta,
      good: INDICATOR_META[r.key].good,
      dec: INDICATOR_META[r.key].decimals,
    })),
    { label: 'APPROVAL', value: `${Math.round(g.approval)}%`, delta: g.approval - (g.history[0]?.approval ?? g.approval), good: 1 as const, dec: 0 },
  ];
  const sy = 408;
  const sw = (W - 112 - 3 * 16) / 4;
  stats.forEach((s, i) => {
    const x = 56 + i * (sw + 16);
    ctx.fillStyle = PANEL;
    ctx.fillRect(x, sy, sw, 104);
    ctx.fillStyle = LINE;
    ctx.fillRect(x, sy, sw, 1);
    ctx.fillStyle = FAINT;
    ctx.font = `600 12px ${UI}`;
    ctx.fillText(s.label, x + 18, sy + 30);
    ctx.fillStyle = TEXT;
    ctx.font = `500 38px ${MONO}`;
    ctx.fillText(s.value, x + 18, sy + 72);
    const d = s.delta;
    const tone = Math.abs(d) < 0.05 || s.good === 0 ? FAINT : d * s.good > 0 ? POS : NEG;
    ctx.fillStyle = tone;
    ctx.font = `400 14px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.fillText(`${d >= 0 ? '+' : '-'}${Math.abs(d).toFixed(s.dec)}`, x + sw - 16, sy + 90);
    ctx.textAlign = 'left';
  });

  // epitaph
  ctx.fillStyle = MUTED;
  ctx.font = `400 italic 20px ${UI}`;
  const lines = wrap(ctx, report.epitaph, W - 112, 2);
  lines.forEach((l, i) => ctx.fillText(l, 56, 556 + i * 28));

  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not encode the summary card.'))), 'image/png');
  });
}

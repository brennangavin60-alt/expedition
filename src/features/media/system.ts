import { clamp } from '../../engine/rng';
import { addGroupDeltas, adjustApproval, registerSystem } from '../../game/systems';
import { balanceText, ensureOutlets, shiftOutlet } from './outlets';
import { mediaOf } from './state';

/**
 * Outlets, and the delayed approval from speeches. Outlet standing moves with how each outlet's
 * slant sits with the year's decisions, with approval and with scandal; interviews, press
 * conferences and speeches move it directly (see conv.ts and speech.ts).
 */
registerSystem({
  id: 'media',

  init(s) {
    ensureOutlets(s);
  },

  preStep(s, ctx) {
    if (ctx.kind !== 'player') return;
    // the finished year's front pages are still in s.frontPages here; keep them before the next set replaces them
    const last = s.gov.lastResults;
    if (last && s.frontPages?.length) (mediaOf(s).frontArchive ??= {})[last.year] = structuredClone(s.frontPages);
    for (const p of mediaOf(s).pending) if (Object.keys(p.groups).length) addGroupDeltas(ctx, p.label, p.groups);
  },

  postStep(s, ctx) {
    if (ctx.kind !== 'player' || !ctx.after) return;
    const m = mediaOf(s);
    for (const p of m.pending) if (p.approval) adjustApproval(s, ctx, p.approval, p.label);
    m.pending = [];

    // coverage of the year's decisions: slant against where each decision sits, plus its quality
    for (const n of s.newspapers) {
      let d = 0;
      let top: { summary: string; v: number } | undefined;
      for (const r of ctx.reviews) {
        const econ = (r.position?.econ ?? 0) / 100;
        const lean = n.slant === 'left' ? -econ * 1.4 : n.slant === 'business' ? econ * 1.1 : n.slant === 'right' || n.slant === 'tabloid' ? econ * 0.8 : 0;
        const v = lean + r.score * 1.2;
        d += v;
        if (!top || Math.abs(v) > Math.abs(top.v)) top = { summary: r.summary, v };
      }
      d = clamp(d, -6, 6);
      if (Math.abs(d) >= 1 && top) shiftOutlet(s, n.id, Math.round(d), `${d > 0 ? 'Liked' : 'Panned'} "${top.summary.slice(0, 48)}"`);
      // the financial press watches the deficit
      if (n.slant === 'business') {
        const dd = ctx.after.deficit - ctx.before.deficit;
        if (dd > 0.6) shiftOutlet(s, n.id, -3, `Budget balance worsened: ${balanceText(ctx.after.deficit)}`);
        else if (dd < -0.6) shiftOutlet(s, n.id, 2, `Budget balance improved: ${balanceText(ctx.after.deficit)}`);
      }
      if (ctx.scandalHit >= 2) shiftOutlet(s, n.id, n.kind === 'tabloid' || n.kind === 'online' ? -4 : -2, 'Scandal coverage');
    }
  },

  onNewYear(s) {
    // old goodwill and old grudges both fade
    for (const n of s.newspapers) if (n.relationship) n.relationship = Math.round(n.relationship * 0.92);
  },

  context(s) {
    return { outlets: s.newspapers.map((n) => ({ name: n.name, kind: n.kind, slant: n.slant, relationship: n.relationship })) };
  },
});


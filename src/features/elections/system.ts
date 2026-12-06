import type { ElectionResult, Pledge } from '../../../shared/types';
import type { ElectionResultX } from '../../engine/elections';
import { api, withFallback } from '../../game/api';
import { getGame, update } from '../../game/store';
import { adjustApproval, registerSystem } from '../../game/systems';
import { clamp, round } from '../../engine/rng';
import { flipFlopLines, positionOf, recordVsRhetoric, type Pos } from './compass-model';
import { checkPledge, ensureTargets, isSettled } from './pledges';
import { elSys } from './state';

const short = (t: string) => (t.length > 60 ? `${t.slice(0, 57)}...` : t);

export function activePledges(pledges: Pledge[]) {
  return pledges.filter((p) => !isSettled(p));
}

registerSystem({
  id: 'elections',
  init(s) {
    elSys(s);
    ensureTargets(s);
  },

  postStep(s, ctx) {
    if (ctx.kind !== 'player') return;
    ensureTargets(s);
    const sys = elSys(s);
    const broken: Pledge[] = [];
    const kept: Pledge[] = [];
    for (const p of s.gov.pledges) {
      if (isSettled(p)) continue;
      const c = checkPledge(s, p, ctx.year);
      p.progress = c.progress;
      p.note = c.note;
      if (c.status !== p.status) {
        p.status = c.status;
        p.settledYear = ctx.year;
        if (c.status === 'broken') broken.push(p);
        if (c.status === 'kept') kept.push(p);
      }
    }
    // gov.ts already docked trust and approval for promises the AI flagged this year; those are 'broken' before this point, so nothing is counted twice
    if (broken.length) {
      const n = Math.min(3, broken.length);
      s.player.ratings.trust = clamp(s.player.ratings.trust - 4 * n, 5, 95);
      adjustApproval(s, ctx, -1.5 * n, `Broken promise${broken.length > 1 ? 's' : ''}: ${broken.map((p) => short(p.text)).join('; ')}`);
      for (const p of broken) ctx.notes.push(`Promise broken: ${p.text}. ${p.note ?? ''}`.trim());
    }
    if (kept.length) {
      const n = Math.min(3, kept.length);
      s.player.ratings.trust = clamp(s.player.ratings.trust + 2 * n, 5, 95);
      adjustApproval(s, ctx, 0.5 * n, `Promise${kept.length > 1 ? 's' : ''} kept: ${kept.map((p) => short(p.text)).join('; ')}`);
      for (const p of kept) ctx.notes.push(`Promise kept: ${p.text}.`);
    }

    // record against rhetoric
    const rec = recordVsRhetoric(s);
    sys.compass.lastGap = rec.gap;
    if (rec.n >= 5 && rec.gap >= 55 && !sys.compass.penalisedYears.includes(ctx.year)) {
      sys.compass.penalisedYears.push(ctx.year);
      const hit = round(Math.min(1.0, 0.3 + (rec.gap - 55) / 100), 1);
      s.player.ratings.trust = clamp(s.player.ratings.trust - 2, 5, 95);
      adjustApproval(s, ctx, -hit, 'Your record does not match what you said you believe');
      ctx.notes.push('Your decisions point a different way from the beliefs you campaigned on. Opponents are calling it flip-flopping.');
    }
  },

  /** Positions decisions on the compass: one cheap AI call a year for decisions nobody has positioned yet, offline rules otherwise. */
  async afterSign(results) {
    const g = getGame();
    const todo = g.decisions.filter((d) => d.year === results.year && !d.position);
    if (!todo.length) return;
    const { data } = await withFallback(
      () =>
        api<{ positions: { id: string; econ: number; social: number }[] }>('/ext/elections/positions', {
          country: g.country.name,
          decisions: todo.map((d) => ({ id: d.id, summary: d.summary })),
        }),
      () => ({ positions: [] as { id: string; econ: number; social: number }[] }),
    );
    update((s) => {
      for (const d of s.decisions) {
        if (d.year !== results.year || d.position) continue;
        const ai = data.positions.find((p) => p.id === d.id);
        const pos: Pos | undefined = ai && Number.isFinite(ai.econ) && Number.isFinite(ai.social) ? { econ: clamp(ai.econ, -100, 100), social: clamp(ai.social, -100, 100) } : positionOf(d);
        if (pos) d.position = pos;
      }
    });
  },

  onElection(s, r: ElectionResult) {
    // full counts are only kept for the player's own constituency, to keep the save small
    const x = r as ElectionResultX;
    if (x.stv) {
      const mine = r.constituencies.find((c) => c.isPlayer)?.id;
      x.stv = mine && x.stv[mine] ? { [mine]: x.stv[mine] } : undefined;
    }
    // an election closes the term: promises still open are settled on what was achieved
    for (const p of s.gov.pledges) {
      if (isSettled(p) || (p.target?.by ?? 0) > s.year) continue;
      const c = checkPledge(s, p, s.year);
      p.status = c.status === 'kept' ? 'kept' : 'broken';
      p.note = c.note;
      p.settledYear = s.year;
    }
  },

  context(s) {
    const pledges = s.gov.pledges;
    const broken = pledges.filter((p) => p.status === 'broken').map((p) => `${p.text}${p.note ? ` (${p.note})` : ''}`);
    const kept = pledges.filter((p) => p.status === 'kept').map((p) => p.text);
    const rec = recordVsRhetoric(s);
    const flips = flipFlopLines(rec);
    return {
      broken_promises: broken.slice(-5),
      kept_promises: kept.slice(-4),
      ...(flips.length ? { flip_flop_attacks: flips } : {}),
      ...(rec.actual ? { record_vs_rhetoric: { stated: rec.stated, actual: rec.actual, gap: rec.gap } } : {}),
    };
  },
});


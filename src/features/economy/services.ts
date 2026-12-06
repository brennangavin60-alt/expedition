import type { GroupKey, SpendKey } from '../../../shared/types';
import { SPEND_LABELS } from '../../../shared/types';
import { clamp, round } from '../../engine/rng';
import { addEffect, addGroupDeltas, registerSystem } from '../../game/systems';

interface Service {
  /** what people notice once the cut goes deep */
  bites: string;
  groups: Partial<Record<GroupKey, number>>;
  /** growth lost per unit of shortfall */
  growth?: number;
}

const SERVICES: Partial<Record<SpendKey, Service>> = {
  health: { bites: 'longer waiting lists and ward closures', groups: { pensioners: 1, public_sector: 1, young: 0.4 } },
  education: { bites: 'larger classes and school closures', groups: { students: 1, young: 0.6, public_sector: 0.8 } },
  welfare: { bites: 'benefit cuts hit household incomes', groups: { pensioners: 0.8, renters: 0.8, young: 0.5, students: 0.4 } },
  housing: { bites: 'housing programmes stall', groups: { renters: 1, young: 0.8, students: 0.5 } },
  infrastructure: { bites: 'roads, rail and the grid fall behind', groups: { farmers: 1, business: 0.6 }, growth: 1.2 },
};

/** Cuts below this share of the starting level are absorbed with efficiencies; deeper cuts show up in the services themselves. */
const TOLERANCE = 0.12;

/** How far a department is below where it started, past the tolerance. 0 = fine, 0.3 = a 42% cut. */
export const shortfall = (now: number, base: number) => (base < 0.3 ? 0 : Math.max(0, 1 - now / base - TOLERANCE));

registerSystem({
  id: 'services',
  preStep(s, ctx) {
    if (ctx.kind !== 'player') return;
    for (const [k, svc] of Object.entries(SERVICES) as [SpendKey, Service][]) {
      const short = shortfall(ctx.budget.spending[k], s.country.budget.spending[k]);
      if (short < 0.02) continue;
      const deltas: Partial<Record<GroupKey, number>> = {};
      for (const [g, w] of Object.entries(svc.groups) as [GroupKey, number][]) deltas[g] = round(-clamp(9 * short * w, 0, 3.5), 2);
      addGroupDeltas(ctx, `Deep cuts to ${SPEND_LABELS[k].toLowerCase()}: ${svc.bites}`, deltas);
      if (svc.growth) addEffect(ctx, 'gdp_growth', round(-Math.min(0.5, svc.growth * short), 2), `Run-down ${SPEND_LABELS[k].toLowerCase()} holds back growth`, 'system');
    }
  },
});

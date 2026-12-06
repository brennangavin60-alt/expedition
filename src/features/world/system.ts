import { registerSystem } from '../../game/systems';
import type { GameState } from '../../game/state';
import { applyDiplomacy, governs, prepareDiplomacy, recordPartnerHistory } from './diplomacy';
import { checkDonations, endOldProtests, initGroups, offerDonation, reactGroups, refreshDemands } from './groups';
import { initPartners } from './partners';
import { activeReferendum, holdReferendum, maybeForceReferendum } from './referendum';
import { world } from './types';

/** True when this year's diplomacy, demands, donation offers and forced referendums have not been set up yet. */
export const needsPrepare = (s: GameState) => governs(s) && world(s).society.preparedYear !== s.year;

/** Idempotent per year. Called at the start of each year and by any panel that opens before that ran. */
export function prepareWorldYear(s: GameState) {
  if (!s.country) return;
  initPartners(s);
  initGroups(s);
  const w = world(s);
  prepareDiplomacy(s);
  if (!governs(s) || w.society.preparedYear === s.year) return;
  w.society.preparedYear = s.year;
  endOldProtests(s);
  refreshDemands(s);
  offerDonation(s);
  maybeForceReferendum(s);
}

registerSystem({
  id: 'world',

  init(s) {
    if (!s.country) return;
    world(s);
    initPartners(s);
    initGroups(s);
    if (governs(s)) prepareWorldYear(s);
  },

  preStep(s, ctx) {
    if (ctx.kind !== 'player' || !governs(s)) return;
    prepareWorldYear(s);
    applyDiplomacy(s, ctx);
    reactGroups(s, ctx);
    checkDonations(s, ctx);
    holdReferendum(s, ctx);
  },

  postStep(s, ctx) {
    if (ctx.kind !== 'player') return;
    recordPartnerHistory(s);
  },

  onNewYear(s) {
    prepareWorldYear(s);
  },

  onElection(s) {
    // donor money was spent on that campaign
    const w = world(s);
    w.campaignBonus = { funds: 0, boost: 0 };
  },

  context(s) {
    if (!s.partners.length && !s.pressure.length) return {};
    const ref = activeReferendum(s);
    return {
      world: {
        trading_partners: s.partners.map((p) => ({ name: p.name, relationship: Math.round(p.relationship), export_share_pct: p.tradeShare, member: p.member || undefined, live_issue: p.issue })),
        pressure_groups: s.pressure.map((g) => ({ name: g.name, mood: Math.round(g.mood), influence: g.influence })),
        protests_this_year: s.protests.filter((p) => p.active).map((p) => p.title),
        accepted_donations: s.donations.filter((d) => d.status === 'accepted' && !d.exposed).map((d) => d.donor),
        donor_campaign_funds_thousands: world(s).campaignBonus.funds || undefined,
        referendum: ref ? { question: ref.question, poll_yes: ref.yesPoll } : undefined,
      },
    };
  },
});

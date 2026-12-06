import { clamp, makeRng, round } from '../../engine/rng';
import { isHead, playerParty } from '../../game/selectors';
import type { GameState } from '../../game/state';
import { addCapital, addEffect, addGroupDeltas, addScandal, adjustApproval, registerSystem } from '../../game/systems';
import {
  PORTFOLIOS,
  capitalBand,
  charOf,
  dismissMinister,
  earnYearlyCapital,
  ensureGovernment,
  loyaltyOf,
  ministerFor,
  packageDirection,
  portfolioTitle,
  DEPARTMENT_EFFECTS,
  votePasses,
} from './engine';
import { currentRound, parliament } from './state';

const governing = (s: GameState) => s.gov.inPower && isHead(s);
const CONV_MODES = ['interview', 'debate', 'questions', 'press_conference'];

registerSystem({
  id: 'parliament',

  init(s) {
    parliament(s);
    if (governing(s)) ensureGovernment(s);
  },

  preStep(s, ctx) {
    if (ctx.kind !== 'player' || !governing(s)) return;
    const pp = playerParty(s);
    const round_ = currentRound(s);

    // concessions made to win votes cost approval with a group
    if (!ctx.defeated) {
      for (const c of round_.concessions) {
        const who = charOf(s, c.charId)?.name ?? 'a backbencher';
        addGroupDeltas(ctx, `Concession to ${who} to win their vote`, { [c.group]: -1.2 });
        ctx.notes.push(`The package was softened to win over ${who}.`);
      }
    }

    // ministers: delivery, leaks, protest resignations, plots
    const pkg = packageDirection(s);
    for (const def of PORTFOLIOS) {
      const m = ministerFor(s, def.key);
      const eff = DEPARTMENT_EFFECTS[def.key];
      if (!m) {
        addDelivery(ctx, eff, `${portfolioTitle(s, def.key)}: no minister in post`, -0.3);
        continue;
      }
      const c = charOf(s, m.characterId);
      if (!c) continue;
      const rng = makeRng(s.seed, `minister-${ctx.year}-${m.id}`);
      m.loyalty = loyaltyOf(c);
      m.ambition = c.ambition;
      const target = (m.competence - 50) * 1.6 + rng.normal(14) - (m.loyalty < 35 ? 8 : 0);
      m.performance = clamp(Math.round(m.performance * 0.4 + target * 0.6), -100, 100);
      const sc = m.performance / 100;
      if (Math.abs(m.performance) >= 12) addDelivery(ctx, eff, `${m.portfolio}: ${sc > 0 ? 'competent delivery' : 'poor delivery'}`, sc);

      const grievance = parliament(s).grievance[c.id] ?? 0;
      const leakChance = 0.03 + Math.max(0, 60 - m.loyalty) / 500 + (m.weakness === 'Prone to leaks' ? 0.07 : 0) + grievance / 600;
      if (rng.chance(leakChance)) {
        addScandal(ctx, 1.2, `Leak from the ${m.portfolio}`);
        ctx.notes.push(`Someone in the ${m.portfolio}'s office leaked a cabinet disagreement. ${c.name} denies it.`);
      }
      const lean = c.econ - pp.econ;
      const conflict = Math.max(0, -Math.sign(pkg.econ) * lean) * (Math.abs(pkg.econ) / 25);
      if (conflict >= 18 && m.loyalty < 55 && rng.chance(0.35)) {
        dismissMinister(s, def.key, 'resigned');
        addScandal(ctx, 1.5, `${m.portfolio} resigns over the package`);
        ctx.notes.push(`${c.name} resigned as ${m.portfolio} in protest at the package. The post is vacant.`);
        continue;
      }
      if (m.loyalty < 40 && m.ambition > 65 && s.approval < 42 && rng.chance(0.5)) {
        c.ambition = clamp(c.ambition + 3, 0, 100);
        s.career.mpSupport = clamp(round(s.career.mpSupport - 2, 1), 5, 95);
        ctx.notes.push(`${c.name} is sounding out colleagues about your future.`);
      }
    }
  },

  postStep(s, ctx) {
    if (ctx.kind !== 'player' || !governing(s)) return;
    const p = parliament(s);
    const pf = s.gov.preflight;
    const passed = !!pf && !ctx.defeated && votePasses(pf.vote);
    if (pf) {
      p.history.unshift({ year: ctx.year, yes: pf.vote.yes, no: pf.vote.no, abstain: pf.vote.abstain, passed: !ctx.defeated, forced: !!pf.forced, rebels: pf.vote.rebels });
      p.history = p.history.slice(0, 12);
    }
    if (ctx.defeated) adjustApproval(s, ctx, -(2 + ((pf?.vote.rebels ?? 0) > 0 ? 1 : 0)), 'Lost the vote on the budget');
    const contested = !!pf && (pf.vote.wavering ?? 0) > 0 || (!!pf && Math.abs(pf.vote.yes - pf.vote.no) < s.country.seats * 0.1);
    earnYearlyCapital(s, passed, !!pf?.forced, contested);

    // good and bad media performances this year
    let gained = 0;
    for (const conv of s.conversations) {
      if (p.seenConvs.includes(conv.id)) continue;
      p.seenConvs.push(conv.id);
      if (!CONV_MODES.includes(conv.mode) || !conv.score) continue;
      if (conv.score.overall >= 70 && gained < 4) {
        gained += 2;
        addCapital(s, 2, `Well received: ${conv.title}`);
      } else if (conv.score.overall < 35) addCapital(s, -1, `Went badly: ${conv.title}`);
    }
    p.seenConvs = p.seenConvs.slice(-60);
    p.deals = p.deals.filter((d) => d.status === 'open' || d.madeYear >= ctx.year - 3);
  },

  onNewYear(s) {
    ensureGovernment(s);
    currentRound(s);
  },

  onElection(s) {
    s.whatIfUsed = 0;
    const p = parliament(s);
    p.removed = [];
    p.anger = {};
    ensureGovernment(s);
    if (governing(s)) addCapital(s, 10, 'Won the election');
  },

  context(s) {
    if (!governing(s)) return {};
    return {
      political_capital: capitalBand(s.capital),
      cabinet: s.cabinet.map((m) => ({ portfolio: m.portfolio, minister: charOf(s, m.characterId)?.name, performance: m.performance > 20 ? 'strong' : m.performance < -20 ? 'struggling' : 'steady' })),
    };
  },
});

function addDelivery(ctx: Parameters<typeof addEffect>[0], eff: (typeof DEPARTMENT_EFFECTS)[keyof typeof DEPARTMENT_EFFECTS], label: string, sc: number) {
  if (eff.indicator) addEffect(ctx, eff.indicator[0], round(eff.indicator[1] * sc, 3), label, 'system');
  if (eff.groups) addGroupDeltas(ctx, label, Object.fromEntries(Object.entries(eff.groups).map(([k, v]) => [k, round((v as number) * sc, 2)])));
  if (eff.scandal && sc < 0) addScandal(ctx, round(-eff.scandal * sc, 2), label);
}


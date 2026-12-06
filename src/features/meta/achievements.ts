import type { ElectionResult } from '../../../shared/types';
import { economicMood, overallApproval, regionApproval } from '../../engine/politics';
import { round, clamp } from '../../engine/rng';
import { DIFFICULTY, adjustApproval, bump, registerSystem, type YearCtx } from '../../game/systems';
import type { GameState } from '../../game/state';
import { playerParty } from '../../game/selectors';
import { toast } from '../../ui/kit';
import { GROUP_KEYS, GROUP_WEIGHTS } from '../../../shared/types';

export interface Achievement {
  id: string;
  label: string;
  detail: string;
  test: (s: GameState, ctx?: YearCtx, election?: ElectionResult) => boolean;
}

const timelineCount = (s: GameState, title: string) => s.timeline.filter((e) => e.title === title).length;
const playerRuns = (s: GameState) => s.gov.inPower && s.gov.governing[0] === s.playerPartyId;
const wonGovernment = (s: GameState) => playerRuns(s) && s.elections.some((e) => e.kind === 'general');
const startOf = (s: GameState) => s.history[0]?.indicators ?? s.country.baseline;

/** Understated list: plain conditions that read from the saved game, so they can be checked at any time. */
export const ACHIEVEMENTS: Achievement[] = [
  {
    id: 'balanced_in_recession',
    label: 'Balanced the budget in a recession',
    detail: 'Ended a year with the budget in balance or surplus while growth was under 0.5% or a recession had hit.',
    test: (s, ctx) => !!ctx && s.gov.inPower && s.indicators.deficit <= 0 && (ctx.before.gdp_growth < 0.5 || s.events.some((e) => e.year === ctx.year && e.kind === 'recession')),
  },
  {
    id: 'founded_won',
    label: 'Won from a party you founded',
    detail: 'Took office as head of government at the head of your own party.',
    test: (s) => s.career.path === 'found' && playerRuns(s) && s.mode === 'career',
  },
  {
    id: 'three_confidence',
    label: 'Survived three no-confidence votes',
    detail: 'Three motions of no confidence, three times still in office.',
    test: (s) => timelineCount(s, 'Survived a motion of no confidence') >= 3,
  },
  {
    id: 'two_terms',
    label: 'Served two full terms',
    detail: 'Stayed in government for twice the length of one parliamentary term.',
    test: (s) => s.gov.inPower && s.gov.yearsInPower >= 2 * (s.country.termYears || 4),
  },
  {
    id: 're_elected',
    label: 'Re-elected',
    detail: 'Won a general election while in government.',
    test: (s, _c, e) => !!e && e.kind === 'general' && playerRuns(s) && s.elections.filter((x) => x.kind === 'general').length >= 1 && s.timeline.some((t) => t.kind === 'election' && t.won) && s.gov.yearsInPower > 0,
  },
  {
    id: 'kept_every_promise',
    label: 'Kept every promise',
    detail: 'At an election, every pledge you made had been kept (three or more).',
    test: (s, _c, e) => !!e && s.gov.pledges.length >= 3 && s.gov.pledges.every((p) => p.status === 'kept'),
  },
  {
    id: 'debt_down_ten',
    label: 'Brought debt down ten points of GDP',
    detail: 'Finished a year at least ten points of GDP below where you started.',
    test: (s) => s.gov.inPower && s.gov.yearsInPower >= 3 && s.indicators.debt_to_gdp <= startOf(s).debt_to_gdp - 10,
  },
  {
    id: 'jobs_under_five',
    label: 'Unemployment under 5%',
    detail: 'Got the jobless rate below 5% after starting at 6% or more.',
    test: (s) => s.gov.inPower && s.gov.yearsInPower >= 2 && s.indicators.unemployment < 5 && startOf(s).unemployment >= 6,
  },
  {
    id: 'growth_streak',
    label: 'Three years of growth above 3%',
    detail: 'Three consecutive years of real growth above 3% in government.',
    test: (s) => {
      const h = s.history.filter((x) => x.inPower).slice(-3);
      return h.length === 3 && h.every((x) => x.indicators.gdp_growth > 3);
    },
  },
  {
    id: 'approval_sixty',
    label: 'Approval of 60% or more',
    detail: 'Reached 60% approval while governing.',
    test: (s) => s.gov.inPower && s.gov.yearsInPower >= 1 && s.approval >= 60,
  },
  {
    id: 'through_the_crisis',
    label: 'Governed through a historical crisis',
    detail: 'Started in a real crisis and was still in office four years later.',
    test: (s) => s.mode === 'historical' && s.gov.inPower && s.gov.yearsInPower >= 4,
  },
  {
    id: 'held_coalition',
    label: 'Held a coalition together for a full term',
    detail: 'Governed with partners for a whole parliamentary term without losing one.',
    test: (s) => s.gov.inPower && s.gov.governing.length > 1 && s.gov.yearsInPower >= (s.country.termYears || 4) && s.gov.coalitionStability >= 40,
  },
  {
    id: 'saw_off_challenge',
    label: 'Saw off a leadership challenge',
    detail: 'Won a vote on your own leadership.',
    test: (s) => timelineCount(s, 'Saw off a leadership challenge') >= 1,
  },
  {
    id: 'no_default',
    label: 'Five years without a market panic',
    detail: 'Five years in government without a bond-market panic or default.',
    test: (s) => s.gov.inPower && s.gov.yearsInPower >= 5 && !(s.counters.market_panics ?? 0) && !(s.counters.defaults ?? 0),
  },
  {
    id: 'daily_three',
    label: 'Three years into a daily challenge',
    detail: 'Reached year three of the daily challenge.',
    test: (s) => !!s.daily && s.gov.inPower && s.gov.yearsInPower >= 3,
  },
  {
    id: 'from_nobody',
    label: 'From party member to head of government',
    detail: 'Started as a local member and ended up running the country.',
    test: (s) => s.mode === 'career' && s.career.path === 'join' && playerRuns(s),
  },
];

export const achievementById = (id: string) => ACHIEVEMENTS.find((a) => a.id === id);

/** Awards anything newly met. Returns the new ones. */
export function checkAchievements(s: GameState, ctx?: YearCtx, election?: ElectionResult): Achievement[] {
  const earned: Achievement[] = [];
  const have = new Set(s.achievements.map((a) => a.id));
  for (const a of ACHIEVEMENTS) {
    if (have.has(a.id)) continue;
    let ok = false;
    try {
      ok = a.test(s, ctx, election);
    } catch {
      ok = false;
    }
    if (!ok) continue;
    s.achievements.push({ id: a.id, t: s.t, label: a.label });
    earned.push(a);
  }
  for (const a of earned) queueMicrotask(() => toast(`Achievement: ${a.label}`, 'good'));
  return earned;
}

/** What voters tolerate scales with difficulty: the economy's pull on each group is multiplied by patience. */
function applyPatience(s: GameState, ctx: YearCtx) {
  const k = DIFFICULTY[s.difficulty ?? 'realistic'].patience - 1;
  if (ctx.kind !== 'player' || !ctx.after || Math.abs(k) < 0.01) return;
  const mood = economicMood(ctx.before, ctx.after, ctx.prevBudget, ctx.budget, s.country.baseline);
  const before = overallApproval(s.groups);
  for (const g of GROUP_KEYS) s.groups[g] = round(clamp(s.groups[g] + k * clamp(mood[g], -10, 10), 3, 92), 1);
  const delta = round(overallApproval(s.groups) - before, 2);
  if (Math.abs(delta) < 0.05) return;
  const pp = playerParty(s);
  for (const r of s.country.regions) s.regions[r.id] = regionApproval(r, s.groups, pp);
  // the group moves are already in s.groups; record the matching overall change with its label
  adjustApproval(s, ctx, delta, k > 0 ? 'Impatient voters (difficulty)' : 'Patient voters (difficulty)');
}

const JUDGING_NOTES = {
  lenient: 'Reviewers are generous: give the benefit of the doubt on untested ideas and score a plausible decision slightly above its middle.',
  fair: '',
  strict: 'Reviewers are strict: assume implementation is hard, penalise vague or uncosted ideas, and widen the uncertainty ranges.',
} as const;

registerSystem({
  id: 'meta',
  init(s) {
    s.achievements ??= [];
    s.tutorial ??= { done: false, step: 0 };
  },
  postStep(s, ctx) {
    applyPatience(s, ctx);
    if (ctx.kind === 'player') {
      checkAchievements(s, ctx);
      if (s.indicators.deficit <= 0) bump(s, 'balanced_years');
    }
  },
  onElection(s, r) {
    if (wonGovernment(s)) bump(s, 'elections_won_in_government');
    checkAchievements(s, undefined, r);
  },
  context(s) {
    const note = JUDGING_NOTES[DIFFICULTY[s.difficulty ?? 'realistic'].judging];
    return note ? { judging_note: note } : {};
  },
});

export { GROUP_WEIGHTS };

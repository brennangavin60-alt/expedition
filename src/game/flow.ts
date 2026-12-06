import type { Cause, ElectionResult, GroupKey, Indicators, IndicatorKey, Party } from '../../shared/types';
import { GROUP_KEYS, GROUP_WEIGHTS, INDICATOR_KEYS } from '../../shared/types';
import { coalitionOptions, runGeneralElection } from '../engine/elections';
import { realiseEffect, sanitiseEffect, stepYear } from '../engine/economy';
import { indicatorCauses, type Labelled } from './causes';
import { normaliseShares, overallApproval, rawShares, regionApproval, restingApproval, economicMood } from '../engine/politics';
import { clamp, makeRng, round, uid } from '../engine/rng';
import { api, withFallback } from './api';
import { addNews, remember } from './common';
import { core, type ConfidenceResult, type ContestCandidate, type ContestResult } from './coreState';
import { aiContext, currentShares, headOfGovernment, isLeader, latestPoll, leaderOf, majorityNeeded, partyById, playerParty, pollContext, rivals, tickLabel } from './selectors';
import type { GameState } from './state';
import { getGame, update } from './store';
import { officeTitle } from './world';
import { addCapital, runElection } from './systems';
import { allocOf, electionInput, electionYear, totals, wantsCampaign } from '../features/elections/campaign';
import { elSys } from '../features/elections/state';

// ------------------------------------------------------------------ general elections

export function playerStanding(s: GameState) {
  return s.career.parliamentSeat || s.career.selected || isLeader(s) || s.rung === 'minister' || s.rung === 'frontbench' || s.rung === 'backbencher';
}

/** Opens the campaign screens (manifesto, campaign, candidates) before the count. Players not on a ballot go straight to election night. */
export function prepareGeneralElection() {
  if (wantsCampaign(getGame())) {
    update((s) => {
      s.screen = 'campaign';
    });
    return;
  }
  startElectionNight();
}

/** Runs the count with the player's campaign choices and opens the election screen. Skipping every campaign step still lands here. */
export function startElectionNight() {
  update((s) => {
    const alloc = allocOf(s);
    const result = runGeneralElection(electionInput(s, { alloc }));
    const e = elSys(s);
    // a founded party pays for its campaign out of its own funds
    if (s.career.path === 'found' && e.campaign.touched && e.campaign.year === electionYear(s)) s.career.funds = Math.max(0, s.career.funds - totals(alloc).money);
    e.campaign.year = electionYear(s);
    e.campaign.run = true;
    s.pendingElection = result;
    s.screen = 'election';
  });
}

export interface GovernmentPlan {
  lead: string;
  partners: string[];
  minority: boolean;
}

/** Works out who governs after an election. The player chooses partners separately when they lead. */
export function likelyGovernment(s: GameState, seats: Record<string, number>): GovernmentPlan {
  const eligible = s.parties;
  const order = [...eligible].sort((a, b) => (seats[b.id] ?? 0) - (seats[a.id] ?? 0));
  for (const lead of order.slice(0, 2)) {
    const opts = coalitionOptions(eligible, seats, s.country.seats, lead.id);
    if (opts.length) return { lead: lead.id, partners: opts[0].partners, minority: false };
  }
  return { lead: order[0].id, partners: [], minority: true };
}

export function concludeGeneralElection(choice?: { partners: string[] }) {
  update((s) => {
    const r = s.pendingElection;
    if (!r) return;
    const wasInPower = s.gov.inPower;
    s.gov.seats = { ...r.seats };
    for (const p of s.parties) p.seats = r.seats[p.id] ?? 0;
    s.gov.lastElectionYear = s.year;
    s.gov.nextElectionYear = s.year + (s.country.termYears || 4);

    // the player's own seat
    if (r.playerWonSeat !== undefined) {
      s.career.parliamentSeat = r.playerWonSeat;
      if (r.playerWonSeat && (s.rung === 'candidate' || s.rung === 'member' || s.rung === 'councillor')) s.rung = 'backbencher';
      if (!r.playerWonSeat && (s.rung === 'candidate' || s.rung === 'backbencher' || s.rung === 'frontbench')) s.rung = s.career.councilSeat ? 'councillor' : 'member';
    }
    s.career.selected = false;

    const plan = s.rung === 'leader' || s.rung === 'head' ? planForLeader(s, r.seats, choice) : likelyGovernment(s, r.seats);
    s.gov.governing = [plan.lead, ...plan.partners];
    const playerGoverns = plan.lead === s.playerPartyId && isLeader(s) && (s.career.parliamentSeat || s.country.system === 'presidential');
    const pp = playerParty(s);

    let outcome: string;
    if (playerGoverns) {
      s.rung = 'head';
      s.phase = 'government';
      s.gov.inPower = true;
      if (!wasInPower) {
        s.gov.yearsInPower = 0;
        s.timeline.push({ t: s.t, label: tickLabel(s), title: `Became ${s.country.titles.headOfGov}`, detail: plan.partners.length ? `Leading a coalition with ${plan.partners.map((id) => partyById(s, id)?.name).join(' and ')}.` : plan.minority ? 'Leading a minority government.' : `${pp.name} won a majority.`, kind: 'office', won: true });
      }
      outcome = plan.partners.length ? `${pp.name} leads a coalition` : plan.minority ? `${pp.name} forms a minority government` : `${pp.name} wins a majority`;
      // coalition partners become characters with red lines
      for (const id of plan.partners) {
        const c = leaderOf(s, id);
        if (c) c.role = 'coalition_partner';
      }
      for (const c of s.characters) if (c.role === 'coalition_partner' && !plan.partners.includes(c.partyId ?? '')) c.role = 'other_leader';
      s.gov.coalitionStability = 70;
      s.gov.headName = s.player.name;
    } else {
      s.gov.inPower = false;
      for (const c of s.characters) if (c.role === 'coalition_partner') c.role = 'other_leader';
      const head = leaderOf(s, plan.lead);
      s.gov.headName = head?.name ?? partyById(s, plan.lead)?.name ?? 'The government';
      const leadName = partyById(s, plan.lead)?.name ?? 'Another party';
      outcome = plan.partners.length ? `${leadName} forms a coalition` : `${leadName} takes power`;
      if (wasInPower) {
        s.timeline.push({ t: s.t, label: tickLabel(s), title: 'Lost power', detail: `${leadName} formed the next government.`, kind: 'loss', won: false });
      }
      if (isLeader(s)) {
        s.rung = 'leader';
        s.phase = 'opposition';
        // a defeated leader looks vulnerable
        if (wasInPower) {
          s.career.mpSupport = clamp(s.career.mpSupport - 15, 5, 95);
          for (const c of rivals(s)) c.ambition = clamp(c.ambition + 15, 0, 100);
          s.gov.challengeDue = true;
        }
      } else if (s.gov.governing.includes(s.playerPartyId)) {
        // party is in government under someone else: talented backbenchers get promoted
        if (s.career.parliamentSeat && s.career.partyFavour >= 55 && s.player.ratings.competence >= 50) {
          s.rung = 'minister';
          s.career.portfolio = s.career.portfolio ?? pickPortfolio(s);
          s.timeline.push({ t: s.t, label: tickLabel(s), title: `Appointed ${s.country.titles.minister} for ${s.career.portfolio}`, detail: 'Promoted in the new government.', kind: 'office', won: true });
        }
        s.phase = 'career';
      } else {
        s.phase = 'career';
      }
    }
    s.office = officeTitle(s);
    r.outcome = outcome;
    s.elections.push(r);
    s.timeline.push({
      t: s.t,
      label: tickLabel(s),
      title: r.label,
      detail: `${outcome}. ${pp.short} ${r.seats[pp.id] ?? 0} seats, ${round(r.shares[pp.id] ?? 0, 1)}%.${r.playerWonSeat === undefined ? '' : r.playerWonSeat ? ' You held your seat.' : ' You lost your seat.'}`,
      kind: 'election',
      won: playerGoverns || !!r.playerWonSeat,
    });
    addNews(s, 'Election', outcome, playerGoverns ? 'good' : 'bad');
    runElection(s, r);
    s.pendingElection = undefined;
    // refresh polls after the election to the actual result
    s.polls.push({ label: `${s.year} result`, t: s.t, shares: { ...r.shares }, approval: s.approval });
    // poll calibration absorbs the new reality so the post-election model starts from the result
    const ctx = pollContext(s);
    const model = rawShares(ctx);
    for (const p of s.parties) s.calib[p.id] = (s.calib[p.id] ?? 0) + Math.log(Math.max(0.3, r.shares[p.id] ?? 0.3) / Math.max(0.3, model[p.id]));
    s.momentum = {};
    if (s.phase === 'government') {
      s.gov.step = 'briefing';
      s.screen = 'briefing';
      s.draft = { text: '', budget: structuredClone(s.budget), responses: {} };
    } else if (s.phase === 'opposition') {
      s.screen = 'opposition';
    } else {
      s.screen = 'career';
    }
  });
}

function planForLeader(s: GameState, seats: Record<string, number>, choice?: { partners: string[] }): GovernmentPlan {
  if (choice) {
    const total = (seats[s.playerPartyId] ?? 0) + choice.partners.reduce((t, id) => t + (seats[id] ?? 0), 0);
    return { lead: s.playerPartyId, partners: choice.partners, minority: total < majorityNeeded(s) };
  }
  return likelyGovernment(s, seats);
}

function pickPortfolio(s: GameState) {
  const b = s.player.background;
  const map: Record<string, string> = { teacher: 'Education', doctor: 'Health', farmer: 'Agriculture', business: 'Enterprise', lawyer: 'Justice', economist: 'Public Expenditure', union: 'Social Protection', activist: 'Climate', soldier: 'Defence', journalist: 'Communications' };
  return map[b] ?? 'Housing';
}

/** Options the player can choose between when they lead the largest party after an election. */
export function playerCoalitionOptions(s: GameState, seats: Record<string, number>) {
  const eligible = s.parties;
  return coalitionOptions(eligible, seats, s.country.seats, s.playerPartyId).map((o) => ({
    ...o,
    parties: o.partners.map((id) => partyById(s, id)!).filter(Boolean) as Party[],
    redLines: o.partners.flatMap((id) => leaderOf(s, id)?.redLines ?? []),
  }));
}

// ------------------------------------------------------------------ confidence votes

export type { ConfidenceResult, ContestCandidate, ContestResult } from './coreState';

/**
 * A motion of no confidence. The result is kept in the save (core(s).confidence) until the player has seen it,
 * and it changes things: a comfortable win rallies the party, a narrow one leaves the partners restless,
 * and a defeat sends the country to the polls with the party looking for someone to blame.
 */
export function runConfidenceVote(): ConfidenceResult {
  const s = getGame();
  const rng = makeRng(s.seed, `confidence-${s.t}`);
  const own = s.gov.seats[s.playerPartyId] ?? 0;
  const rebels = Math.round(own * clamp((45 - s.gov.partyUnity) / 200 + (30 - s.approval) / 300, 0, 0.15));
  const blocs: ConfidenceResult['blocs'] = [{ label: playerParty(s).name, seats: own, yes: own - rebels, note: rebels ? `${rebels} rebel${rebels === 1 ? '' : 's'} stayed away or voted against` : 'United' }];
  let yes = own - rebels;
  for (const id of s.gov.governing) {
    if (id === s.playerPartyId) continue;
    const seats = s.gov.seats[id] ?? 0;
    const y = s.gov.coalitionStability > 30 ? seats : Math.round(seats * 0.3);
    yes += y;
    blocs.push({ label: partyById(s, id)?.name ?? id, seats, yes: y, note: y < seats ? 'Partner in revolt' : 'Coalition partner' });
  }
  // independents and small parties split
  const ind = s.gov.governing.includes('independents') ? 0 : s.gov.seats['independents'] ?? 0;
  const indYes = Math.round(ind * clamp(0.35 + (s.approval - 30) / 100 + rng.normal(0.08), 0, 1));
  if (ind) blocs.push({ label: 'Independents', seats: ind, yes: indYes, note: `${indYes} of ${ind} backed the government` });
  yes += indYes;
  const total = s.country.seats;
  const no = total - yes - Math.round(total * 0.01);
  const survived = yes > no;
  const margin = Math.abs(yes - no) / total;
  const narrow = survived && margin < 0.04;
  const consequences: string[] = [];
  const res: ConfidenceResult = { yes, no, survived, detail: survived ? `The government survived by ${yes - no} vote${yes - no === 1 ? '' : 's'}.` : `The government fell by ${no - yes} vote${no - yes === 1 ? '' : 's'}.`, blocs, consequences };
  update((g) => {
    g.gov.confidenceDue = false;
    const was = g.gov.partyUnity;
    const wasApproval = g.approval;
    g.timeline.push({ t: g.t, label: tickLabel(g), title: survived ? 'Survived a motion of no confidence' : 'Lost a motion of no confidence', detail: res.detail, kind: 'contest', won: survived });
    if (survived && !narrow) {
      g.gov.partyUnity = clamp(g.gov.partyUnity + 8, 0, 100);
      g.approval = round(g.approval + 1, 1);
      addCapital(g, 3, 'Won a confidence vote comfortably');
      consequences.push('The party rallies. Unity up 8 points.', 'Approval up 1 point as the opposition looks like it overreached.', 'Political capital up 3.');
      addNews(g, g.country.titles.legislatureShort, res.detail, 'good');
    } else if (survived) {
      g.gov.partyUnity = clamp(g.gov.partyUnity + 2, 0, 100);
      if (g.gov.governing.length > 1) g.gov.coalitionStability = clamp(g.gov.coalitionStability - 6, 0, 100);
      for (const c of rivals(g)) c.ambition = clamp(c.ambition + 6, 0, 100);
      consequences.push('A survival, but only just. Unity up 2 points.', 'Rivals in the party noted how close it was. Their ambition is up.');
      if (g.gov.governing.length > 1) consequences.push('Coalition partners are unsettled. Stability down 6 points.');
      addNews(g, g.country.titles.legislatureShort, `${res.detail} The margin was uncomfortably thin.`, 'neutral');
    } else {
      g.gov.nextElectionYear = g.year;
      g.gov.partyUnity = clamp(g.gov.partyUnity - 10, 0, 100);
      g.approval = round(g.approval - 2, 1);
      for (const c of rivals(g)) c.ambition = clamp(c.ambition + 12, 0, 100);
      g.career.mpSupport = clamp(g.career.mpSupport - 12, 0, 100);
      consequences.push('The government has fallen and the legislature is dissolved. A general election follows.', 'Approval down 2 points. Unity down 10.', `Support among your own ${g.country.titles.member}s down 12 points. Rivals are already counting.`);
      addNews(g, g.country.titles.legislatureShort, `${res.detail} An election has been called.`, 'bad');
    }
    consequences.unshift(`Approval ${wasApproval.toFixed(1)}% to ${g.approval.toFixed(1)}%. Party unity ${Math.round(was)} to ${Math.round(g.gov.partyUnity)}.`);
    core(g).confidence = res;
  });
  return res;
}

/** The player has seen the result: clear it and, after a defeat, go to the country. */
export function acknowledgeConfidence() {
  const lost = !!core(getGame()).confidence && !core(getGame()).confidence!.survived;
  update((g) => {
    delete core(g).confidence;
  });
  if (lost) prepareGeneralElection();
}

// ------------------------------------------------------------------ leadership contests



/**
 * Leadership contest inside the player's party: half elected members, half members.
 * kind 'challenge' = player challenges the leader, 'defence' = a rival challenges the player, 'vacancy' = open contest.
 */
export function runLeadershipContest(kind: ContestResult['kind']): ContestResult {
  const s = getGame();
  const rng = makeRng(s.seed, `contest-${s.t}-${kind}`);
  const r = s.player.ratings;
  const personal = (r.competence - 50) * 0.25 + (r.recognition - 40) * 0.1 + (r.likeability - 50) * 0.12 + (s.approval - 40) * 0.25;
  const candidates: ContestCandidate[] = [];
  candidates.push({ id: 'player', name: s.player.name, isPlayer: true, mps: Math.max(2, s.career.mpSupport + personal * 0.6), members: Math.max(2, s.career.memberSupport + personal * 0.5), total: 0 });
  const others = rivals(s).sort((a, b) => b.ambition - a.ambition);
  if (kind === 'challenge') {
    const leader = leaderOf(s, s.playerPartyId);
    if (leader) candidates.push({ id: leader.id, name: leader.name, isPlayer: false, mps: 48 + leader.relationship * 0.05 + rng.normal(6), members: 50 + rng.normal(8), total: 0 });
  } else {
    for (const c of others.slice(0, kind === 'vacancy' ? 2 : 1)) candidates.push({ id: c.id, name: c.name, isPlayer: false, mps: (c.mpBase ?? 30) + c.ambition * 0.15 + rng.normal(6), members: 30 + c.ambition * 0.2 + rng.normal(8), total: 0 });
  }
  const norm = (k: 'mps' | 'members') => {
    const t = candidates.reduce((a, c) => a + Math.max(1, c[k]), 0);
    for (const c of candidates) c[k] = round((Math.max(1, c[k]) / t) * 100, 1);
  };
  norm('mps');
  norm('members');
  for (const c of candidates) c.total = round((c.mps + c.members) / 2, 1);
  candidates.sort((a, b) => b.total - a.total);
  const winner = candidates[0];
  const consequences: string[] = [];
  const res: ContestResult = { kind, candidates, winnerId: winner.id, playerWon: winner.isPlayer, consequences };

  update((g) => {
    g.gov.challengeDue = false;
    const party = playerParty(g);
    const label = tickLabel(g);
    if (res.playerWon) {
      if (kind !== 'defence') {
        // the old leader steps back
        const old = leaderOf(g, g.playerPartyId);
        if (old && old.role === 'party_leader') {
          old.role = 'colleague';
          old.title = `Former leader of ${party.name}`;
          old.relationship = clamp(old.relationship - 30, -100, 100);
          remember(g, old.id, `${g.year}: ousted by ${g.player.name} in a leadership contest`);
        }
      }
      const governs = g.gov.governing[0] === g.playerPartyId;
      g.rung = governs ? 'head' : 'leader';
      if (governs) {
        g.phase = 'government';
        g.gov.inPower = true;
        g.gov.headName = g.player.name;
        g.gov.step = 'briefing';
        g.gov.yearsInPower = 0;
        g.draft = { text: '', budget: structuredClone(g.budget), responses: {} };
        g.lastBudget = structuredClone(g.budget);
      } else g.phase = 'opposition';
      consequences.push(kind === 'defence' ? 'You stay leader. The challenger is weakened and the party is quieter for it.' : `You are leader of ${party.name}. The old leader steps back to the benches.`, governs ? 'You return to the head of government with the party behind you.' : 'You lead the opposition.', 'Party unity up 10 points. Rivals lose ambition.');
      g.career.mpSupport = clamp(Math.max(g.career.mpSupport, 55), 0, 100);
      g.career.memberSupport = clamp(Math.max(g.career.memberSupport, 55), 0, 100);
      g.gov.partyUnity = clamp(g.gov.partyUnity + 10, 0, 100);
      for (const c of rivals(g)) {
        c.ambition = clamp(c.ambition - 20, 0, 100);
        remember(g, c.id, `${g.year}: lost out when ${g.player.name} won the leadership`);
      }
      g.timeline.push({ t: g.t, label, title: kind === 'defence' ? 'Saw off a leadership challenge' : `Elected leader of ${party.name}`, detail: candidates.map((c) => `${c.name} ${c.total}%`).join(', '), kind: 'contest', won: true });
      addNews(g, party.name, kind === 'defence' ? `${g.player.name} survives the leadership challenge.` : `${g.player.name} is the new leader of ${party.name}.`, 'good');
    } else {
      const wasHead = g.rung === 'head';
      const winnerChar = g.characters.find((c) => c.id === winner.id);
      if (winnerChar) {
        winnerChar.role = 'party_leader';
        winnerChar.title = `Leader of ${party.name}`;
        remember(g, winnerChar.id, `${g.year}: beat ${g.player.name} for the party leadership`);
      }
      if (kind === 'defence' || isLeader(g)) {
        g.rung = g.career.parliamentSeat ? 'backbencher' : 'member';
        consequences.push(`${winner.name} is now leader of ${party.name}. You go back to the ${g.career.parliamentSeat ? 'back benches' : 'ranks'}.`, wasHead ? 'You no longer run the country. Your party goes on without you.' : 'You are out of the leader’s chair.');
        g.timeline.push({ t: g.t, label, title: 'Lost the party leadership', detail: `${winner.name} won with ${winner.total}%.`, kind: 'loss', won: false });
        if (wasHead) {
          g.gov.inPower = false;
          g.gov.headName = winner.name;
        }
      } else {
        g.timeline.push({ t: g.t, label, title: 'Leadership bid failed', detail: `${winner.name} won with ${winner.total}%.`, kind: 'contest', won: false });
        g.career.partyFavour = clamp(g.career.partyFavour - 20, 0, 100);
        consequences.push('Party favour down 20 points. The leadership will remember who stood against them.');
      }
      g.phase = 'career';
      g.career.mpSupport = clamp(g.career.mpSupport - 10, 0, 100);
      consequences.push(`Support among your own ${g.country.titles.member}s down 10 points.`);
      addNews(g, party.name, `${winner.name} wins the ${party.name} leadership contest.`, 'bad');
    }
    g.office = officeTitle(g);
    g.screen = g.phase === 'government' ? 'briefing' : g.phase === 'opposition' ? 'opposition' : 'career';
    core(g).contest = res;
  });
  return res;
}

// ------------------------------------------------------------------ years when the player does not run the country

interface AiYear {
  decisions: { summary: string; effects: { indicator: IndicatorKey; delta: number; range: [number, number]; lag_years: number }[]; group_approval: { group: GroupKey; delta: number }[]; review: string }[];
  headline: string;
}

/** One year of an AI-run government. Used during the career phase and in opposition. */
export async function aiGovernmentYear(): Promise<AiYear> {
  const g = getGame();
  const head = headOfGovernment(g);
  const lead = partyById(g, g.gov.governing[0]);
  const { data } = await withFallback(
    () => api<AiYear>('/gov/ai-year', { context: aiContext(g), government: { party: lead?.name, econ: lead?.econ, social: lead?.social, leader: head?.name, personality: head?.personality } }),
    () => ({ decisions: [{ summary: `${lead?.name ?? 'The government'} passes a cautious budget`, effects: [], group_approval: [], review: 'Little changes.' }], headline: 'A cautious year in government' }),
  );
  update((s) => {
    const year = s.year;
    const effects: Partial<Indicators> = {};
    const pieces: Labelled[] = [];
    const govName = partyById(s, s.gov.governing[0])?.short ?? 'Government';
    for (const d of data.decisions) {
      for (const e of d.effects) {
        if (!(INDICATOR_KEYS as string[]).includes(e.indicator)) continue;
        const fx = sanitiseEffect(e);
        effects[fx.indicator] = (effects[fx.indicator] ?? 0) + fx.delta * 0.8;
        pieces.push({ label: `${govName} government: ${d.summary}`, indicator: fx.indicator, value: fx.delta * 0.8, kind: 'system' });
      }
    }
    // decisions the player made while in office still land after they have gone
    for (const p of s.pipeline) {
      if (p.landsYear === year && p.realised === undefined) {
        p.realised = realiseEffect(p, s.seed);
        effects[p.indicator] = (effects[p.indicator] ?? 0) + p.realised;
        const fromYear = s.decisions.find((d) => d.id === p.decisionId)?.year ?? year;
        pieces.push({ label: p.summary, indicator: p.indicator, value: p.realised, kind: fromYear < year ? 'delayed' : 'decision', fromYear });
      }
    }
    const before = { ...s.indicators };
    const approvalBefore = s.approval;
    const step = { country: s.country, prev: before, prevBudget: s.budget, budget: s.budget, prevRecurringPct: 0, recurringPct: 0, effects, shocks: {}, seed: s.seed, year };
    s.indicators = stepYear(step);
    const causes = indicatorCauses(step, s.indicators, pieces);
    causes.approval = driftOutOfPower(s, before, approvalBefore);
    const shares = normaliseShares(rawShares(pollContext(s)));
    s.polls.push({ label: String(year), t: s.t, shares, approval: s.approval });
    s.history.push({ year, indicators: { ...s.indicators }, approval: s.approval, groups: { ...s.groups }, polls: shares, ratings: { ...s.player.ratings }, inPower: false, causes });
    addNews(s, partyById(s, s.gov.governing[0])?.name ?? 'Government', data.headline || data.decisions[0]?.summary || '', 'neutral');
    for (const d of data.decisions.slice(0, 3)) addNews(s, 'Government', d.summary, 'neutral');
  });
  return data;
}

/** Player approval when not governing: resting point from ratings and party fit, nudged by the economy (bad times help the opposition). */
export function driftOutOfPower(s: GameState, before: Indicators, approvalBefore = s.approval): Cause[] {
  const pp = playerParty(s);
  const mood = economicMood(before, s.indicators, s.budget, s.budget, s.country.baseline);
  const inGov = s.gov.governing.includes(s.playerPartyId);
  const moodDelta = {} as Record<GroupKey, number>;
  for (const k of GROUP_KEYS) {
    const rest = restingApproval(pp, k, s.player.ratings, s.country.publicLean * 0.3) * (s.player.ratings.recognition < 30 ? 0.85 : 1);
    const m = clamp(mood[k], -6, 6) * (inGov ? 0.5 : -0.4);
    moodDelta[k] = m;
    s.groups[k] = round(clamp(s.groups[k] + (rest - s.groups[k]) * 0.3 + m, 3, 92), 1);
  }
  s.approval = overallApproval(s.groups);
  for (const r of s.country.regions) s.regions[r.id] = regionApproval(r, s.groups, pp);
  // "Why?" for approval: the economy's push, then the pull back towards the party's natural level
  const economy = GROUP_KEYS.reduce((t, k) => t + moodDelta[k] * GROUP_WEIGHTS[k], 0) / GROUP_KEYS.reduce((t, k) => t + GROUP_WEIGHTS[k], 0);
  const total = s.approval - approvalBefore;
  const list: Cause[] = [
    { label: inGov ? 'The economy under a government your party is part of' : 'The economy under the government (bad times help the opposition)', value: round(economy, 2), kind: 'trend' },
    { label: 'Drift back towards your party’s natural level of support', value: round(total - economy, 2), kind: 'politics' },
  ];
  return list.filter((c) => Math.abs(c.value) >= 0.05).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

export function advanceOppositionYear() {
  return (async () => {
    await aiGovernmentYear();
    update((s) => {
      s.year += 1;
      s.t += 2;
      s.career.ap = s.career.maxAp;
      s.momentum = Object.fromEntries(Object.entries(s.momentum).map(([k, v]) => [k, round(v * 0.6, 3)]));
      // a weak opposition leader gets challenged
      const rng = makeRng(s.seed, `opp-challenge-${s.year}`);
      const top = rivals(s).sort((a, b) => b.ambition - a.ambition)[0];
      if (top && s.career.mpSupport < 45 && top.ambition > 65 && rng.chance(0.5)) s.gov.challengeDue = true;
    });
  })();
}

export function electionDue(s: GameState) {
  return s.year >= s.gov.nextElectionYear;
}


import type { DecisionReview, Effect, GameEvent, GroupKey, Indicators, IndicatorKey, PipelineItem, Scandal, SpendKey, TaxKey } from '../../shared/types';
import { GROUP_KEYS, INDICATOR_KEYS, SPEND_KEYS } from '../../shared/types';
import { bnToPct, describeBudgetChanges, gdpLocalBn, realiseEffect, sanitiseEffect, stepYear } from '../engine/economy';
import { economicMood, normaliseShares, overallApproval, rawShares, regionApproval, updateGroups } from '../engine/politics';
import { clamp, makeRng, round, uid } from '../engine/rng';
import { api, withFallback } from './api';
import { aiContext, charBrief, governingSeats, majorityNeeded, oppositionLeader, playerParty, pollContext, rivals } from './selectors';
import type { GameState, Preflight, YearResults } from './state';
import { getGame, update } from './store';
import { addNews, remember } from './common';
import { approvalCauses, indicatorCauses, type Labelled } from './causes';
import { newYearCtx, runAfterSign, runNewYear, runPost, runPre } from './systems';
import type { CauseKind } from '../../shared/types';
import { defeatAftermath, ensureGovernment, settleCoalitionAndParty, tally, votePasses, whipNote } from '../features/parliament/engine';
import { currentRound } from '../features/parliament/state';
import { activeStories, directorOf, pastChoices, pickEvents, prepareYear, recordEvents, type PickedKind } from '../features/people/director';

// ------------------------------------------------------------------ events

interface EventKind {
  kind: string;
  label: string;
  weight: (g: GameState) => number;
  shock: Partial<Indicators>;
  severity: GameEvent['severity'];
  fallback: { title: string; description: string; choices: [string, string][] };
}

export const EVENT_KINDS: EventKind[] = [
  {
    kind: 'recession',
    label: 'Recession',
    weight: (g) => (g.indicators.gdp_growth < 1 ? 2.2 : 0.5),
    shock: { gdp_growth: -1.6, unemployment: 0.6 },
    severity: 'crisis',
    fallback: { title: 'Economy tips into recession', description: 'Two quarters of contraction are confirmed. Retail and construction are shedding jobs and business confidence is at its lowest in years.', choices: [['Stimulus package', 'Borrow to fund public works and tax relief now.'], ['Hold the line', 'Protect the public finances and let stabilisers work.'], ['Targeted job support', 'Wage subsidies for firms that keep staff on.']] },
  },
  {
    kind: 'bond_market_panic',
    label: 'Bond market panic',
    weight: (g) => (g.indicators.debt_to_gdp > 100 ? 2.5 : g.indicators.debt_to_gdp > 75 ? 0.9 : 0.05) + (g.indicators.deficit > 5 ? 1.5 : 0),
    shock: { gdp_growth: -0.6, debt_to_gdp: 2 },
    severity: 'crisis',
    fallback: { title: 'Borrowing costs spike as investors take fright', description: 'Ten-year yields jumped a full point in a week after a weak debt auction. Ratings agencies have put the country on negative watch.', choices: [['Emergency consolidation', 'Announce spending cuts and tax rises to calm markets.'], ['Seek outside support', 'Open talks on a precautionary credit line.'], ['Ride it out', 'Insist the fundamentals are sound and wait.']] },
  },
  {
    kind: 'energy_shock',
    label: 'Energy price shock',
    weight: (g) => (g.country.tags.includes('energy-dependent') ? 2 : 0.8),
    shock: { inflation: 1.3, gdp_growth: -0.4 },
    severity: 'major',
    fallback: { title: 'Gas prices double after supply disruption', description: 'Wholesale energy prices have spiked and suppliers are warning of household bill increases of up to 40% this winter.', choices: [['Cap household bills', 'Pay suppliers to hold prices down for a year.'], ['Targeted support', 'Payments to low-income and pensioner households only.'], ['Windfall tax', 'Tax energy company profits to fund relief.']] },
  },
  {
    kind: 'pandemic',
    label: 'Pandemic',
    weight: () => 0.12,
    shock: { gdp_growth: -2.5, unemployment: 1.2, deficit: 2 },
    severity: 'crisis',
    fallback: { title: 'New respiratory virus overwhelms hospitals', description: 'A fast-spreading virus has filled intensive care units. Public health officials are asking for restrictions.', choices: [['Lockdown', 'Close non-essential business for six weeks with wage support.'], ['Targeted measures', 'Protect the vulnerable, keep the economy open.'], ['Mass testing', 'Invest heavily in testing and tracing instead.']] },
  },
  {
    kind: 'flood',
    label: 'Flooding',
    weight: () => 0.7,
    shock: { gdp_growth: -0.15, deficit: 0.2 },
    severity: 'minor',
    fallback: { title: 'Storm floods towns along the river basin', description: 'Thousands of homes and businesses are under water after record rainfall. Insurers are refusing cover in the worst-hit areas.', choices: [['Emergency fund', 'Direct grants to flooded households and firms.'], ['Flood defences programme', 'A multi-year investment in defences.'], ['Insurance scheme', 'A state-backed reinsurance pool.']] },
  },
  {
    kind: 'major_strike',
    label: 'Major strike',
    weight: (g) => 0.6 + (g.indicators.inflation > 4 ? 1.6 : 0),
    shock: { gdp_growth: -0.2 },
    severity: 'major',
    fallback: { title: 'Nurses and teachers walk out over pay', description: 'Public sector unions have begun indefinite strike action, demanding pay rises to match inflation.', choices: [['Meet the demand', 'Agree an inflation-matching pay deal.'], ['Offer a compromise', 'A smaller rise tied to reform.'], ['Stand firm', 'Refuse and prepare contingency staffing.']] },
  },
  {
    kind: 'corruption_scandal',
    label: 'Corruption scandal',
    weight: (g) => 0.4 + g.gov.yearsInPower * 0.18,
    shock: {},
    severity: 'major',
    fallback: { title: 'Junior minister linked to planning favours', description: 'Leaked emails suggest a junior minister intervened in a planning decision for a party donor.', choices: [['Sack the minister', 'Demand an immediate resignation.'], ['Independent inquiry', 'Set up an inquiry and suspend judgement.'], ['Back the minister', 'Dismiss the story as a smear.']] },
  },
  {
    kind: 'housing_crisis',
    label: 'Housing crisis',
    weight: (g) => (g.indicators.house_prices > 6 ? 2.2 : g.country.tags.includes('housing crisis') ? 1 : 0.3),
    shock: { house_prices: 1.5, emigration: 0.4 },
    severity: 'major',
    fallback: { title: 'Rents hit record as homelessness figures climb', description: 'Average rents are up 11% in a year and the number of families in emergency accommodation has reached a new high.', choices: [['Rent freeze', 'Freeze rents for two years.'], ['Emergency building', 'Fast-track modular social housing.'], ['Planning reform', 'Strip back planning objections for large schemes.']] },
  },
  {
    kind: 'employer_leaving',
    label: 'Major employer leaving',
    weight: (g) => 0.6 + (g.budget.taxes.corporate_tax > g.country.budget.taxes.corporate_tax + 2 ? 1.5 : 0),
    shock: { unemployment: 0.25, gdp_growth: -0.2 },
    severity: 'major',
    fallback: { title: 'Largest regional employer announces closure', description: 'A manufacturer employing 2,400 people says it will move production abroad within 18 months.', choices: [['Rescue package', 'Offer grants and tax breaks to keep it open.'], ['Retraining fund', 'Let it go and invest in the workers.'], ['Find a buyer', 'Broker a sale to a domestic investor.']] },
  },
  {
    kind: 'tariffs',
    label: 'Trade tariffs',
    weight: () => 0.7,
    shock: { gdp_growth: -0.4, inflation: 0.3 },
    severity: 'major',
    fallback: { title: 'Main trading partner slaps tariffs on exports', description: 'A 20% tariff on key exports takes effect next month. Exporters warn of lay-offs.', choices: [['Retaliate', 'Impose matching tariffs.'], ['Negotiate', 'Seek a deal and offer concessions.'], ['Support exporters', 'Compensate affected firms.']] },
  },
  {
    kind: 'tech_boom',
    label: 'Tech boom',
    weight: (g) => (g.country.economy === 'tech' ? 1.2 : 0.4),
    shock: { gdp_growth: 0.7, house_prices: 1 },
    severity: 'minor',
    fallback: { title: 'Tech investment surge creates thousands of jobs', description: 'Three global firms announce major expansions, pushing up wages and demand for housing in the capital.', choices: [['Bank it', 'Let the boom run and save the windfall.'], ['Spread it', 'Push investment to the regions with incentives.'], ['Tax it', 'Levy a digital services tax.']] },
  },
  {
    kind: 'windfall_receipts',
    label: 'Windfall tax receipts',
    weight: (g) => (g.country.tags.includes('tax haven') ? 1.4 : 0.4),
    shock: { deficit: -0.8 },
    severity: 'minor',
    fallback: { title: 'Surprise tax windfall lands in the exchequer', description: 'Corporate tax receipts came in far above forecast, but officials warn much of it may be one-off.', choices: [['Rainy day fund', 'Save it in a sovereign fund.'], ['Pay down debt', 'Retire expensive borrowing.'], ['Spend it', 'Invest in housing and infrastructure now.']] },
  },
  {
    kind: 'celebrity',
    label: 'Celebrity intervention',
    weight: () => 0.6,
    shock: {},
    severity: 'minor',
    fallback: { title: 'National treasure turns on the government', description: 'A beloved broadcaster used a primetime show to attack the government on child poverty. The clip has 4 million views.', choices: [['Invite them in', 'Offer a meeting and listen.'], ['Rebut it', 'Put out the facts and figures.'], ['Ignore it', 'Do not dignify it with a response.']] },
  },
  {
    kind: 'migration_surge',
    label: 'Migration surge',
    weight: (g) => (g.indicators.emigration < -5 ? 0.9 : 0.4),
    shock: { emigration: -1 },
    severity: 'major',
    fallback: { title: 'Asylum arrivals overwhelm reception centres', description: 'Arrivals have tripled in a year and people are sleeping on the streets near the processing centre.', choices: [['Expand capacity', 'Open new reception centres quickly.'], ['Tighten rules', 'Speed up processing and returns.'], ['European solution', 'Push for a burden-sharing deal.']] },
  },
];

/**
 * The year's event kinds: weighted by the country's state, with recent kinds down-weighted,
 * extra system kinds in the pool, frequency scaled by difficulty, and storyline beats
 * (delivery problems, rival, scandal, coalition, old decisions) added or replacing an event.
 */
export function pickEventKinds(g: GameState): PickedKind[] {
  return pickEvents(g, EVENT_KINDS);
}

export async function loadEvents(): Promise<void> {
  if (getGame().events.some((e) => e.year === getGame().year)) return;
  update((s) => prepareYear(s));
  const g = getGame();
  if (g.events.some((e) => e.year === g.year)) return;
  const kinds = pickEventKinds(g);
  const asFallback = () => ({ events: kinds.map((k) => ({ kind: k.kind, title: k.fallback.title, description: k.fallback.description, choices: k.fallback.choices.map(([label, detail]) => ({ label, detail })) })) });
  const { data } = await withFallback(
    () =>
      api<{ events: { kind: string; title: string; description: string; choices: { label: string; detail: string }[] }[] }>('/ext/people/events', {
        context: aiContext(g),
        events: kinds.map((k) => ({ kind: k.kind, label: k.label, severity: k.severity, beat: k.beat ? { story: k.beat.kind, facts: k.beat.facts } : undefined })),
        recent_events: g.events.slice(-6).map((e) => e.title),
        avoid_repeating: [...directorOf(g).history.slice(-12).map((h) => h.title), ...g.events.slice(-8).map((e) => e.title)],
        past_choices: pastChoices(g),
        developing_stories: activeStories(g).map((x) => `${x.title}: ${x.summary}`),
      }),
    asFallback,
  );
  update((s) => {
    if (s.events.some((e) => e.year === s.year)) return;
    const made: GameEvent[] = [];
    kinds.forEach((k, i) => {
      const e = data.events.find((x) => x.kind === k.kind) ?? data.events[i] ?? asFallback().events[i];
      const ev: GameEvent = {
        id: uid('ev'),
        kind: k.kind,
        title: e.title,
        description: e.description,
        severity: k.severity,
        choices: e.choices.slice(0, 3).map((c, j) => ({ id: `c${j}`, label: c.label, detail: c.detail })),
        year: s.year,
        shock: k.shock,
      };
      s.events.push(ev);
      made.push(ev);
    });
    recordEvents(s, made);
  });
}

// ------------------------------------------------------------------ decisions

export interface PendingDecision {
  summary: string;
  source: DecisionReview['source'];
}

/** Everything the player has queued for this year, before the AI splits free text. */
export function pendingDecisions(g: GameState): PendingDecision[] {
  const out: PendingDecision[] = describeBudgetChanges(g.country, g.lastBudget, g.draft.budget).map((d) => ({ summary: d.summary, source: 'budget' as const }));
  for (const ev of g.events.filter((e) => e.year === g.year)) {
    const r = g.draft.responses[ev.id];
    if (!r) continue;
    const choice = ev.choices.find((c) => c.id === r.choiceId);
    const text = r.text?.trim() || (choice ? `${choice.label}: ${choice.detail}` : '');
    if (text) out.push({ summary: `Response to "${ev.title}": ${text}`, source: 'event' });
  }
  return out;
}

export function coalitionPartners(g: GameState) {
  return g.gov.governing.filter((id) => id !== g.playerPartyId).map((id) => ({ party: g.parties.find((p) => p.id === id)!, leader: g.characters.find((c) => c.partyId === id && c.active && c.role !== 'journalist') }));
}

export async function runPreflight(): Promise<void> {
  const g = getGame();
  const pending = pendingDecisions(g);
  const partners = coalitionPartners(g);
  const { data, offline } = await withFallback(
    () =>
      api<{
        decisions: { summary: string; direction: number; cost_bn: number; budget_changes: { key: string; value: number }[] }[];
        advisors: Preflight['advisors'];
        coalition: { party_id: string; demand: string; red_line_breached: boolean }[];
        party_stances: Record<string, 'yes' | 'no' | 'abstain'>;
      }>('/gov/preflight', {
        context: aiContext(g),
        gdp_local_bn: Math.round(gdpLocalBn(g.country)),
        current_budget: g.draft.budget,
        prewritten_decisions: pending,
        free_text: g.draft.text,
        coalition_partners: partners.map((p) => ({ party_id: p.party.id, name: p.party.name, econ: p.party.econ, social: p.party.social, red_lines: p.leader?.redLines ?? [] })),
        parliament: g.parties.map((p) => ({ id: p.id, name: p.name, seats: g.gov.seats[p.id] ?? 0, econ: p.econ, social: p.social, governing: g.gov.governing.includes(p.id) })),
      }),
    () => ({
      decisions: [...pending.map((d) => ({ summary: d.summary, direction: 0, cost_bn: 0, budget_changes: [] })), ...(g.draft.text.trim() ? [{ summary: g.draft.text.trim().slice(0, 140), direction: 0, cost_bn: 0, budget_changes: [] }] : [])],
      advisors: { finance: 'The numbers have not been independently checked this year.', social: 'We could not model the distributional impact in time.', party_whip: 'The parliamentary party will follow the leadership, for now.' },
      coalition: [],
      party_stances: {},
    }),
  );
  update((s) => {
    ensureGovernment(s);
    // free-text budget changes are folded into the draft budget so the panel shows them
    for (const d of data.decisions) {
      for (const bc of d.budget_changes) {
        if ((SPEND_KEYS as string[]).includes(bc.key)) s.draft.budget.spending[bc.key as SpendKey] = clamp(round(bc.value, 2), 0, 30);
        else if (['income_tax', 'corporate_tax', 'vat'].includes(bc.key)) s.draft.budget.taxes[bc.key as TaxKey] = clamp(round(bc.value, 1), 0, 75);
      }
    }
    const vr = currentRound(s);
    const pf: Preflight = {
      decisions: data.decisions.map((d) => ({ summary: d.summary, direction: d.direction, cost_bn: d.cost_bn })),
      advisors: data.advisors,
      coalition: data.coalition.map((c) => ({ partyId: c.party_id, demand: c.demand, redLineBreached: c.red_line_breached })),
      stances: data.party_stances,
      forced: vr.forced,
      overruled: [...vr.overruled],
      vote: { yes: 0, no: 0, abstain: 0, byParty: {}, rebels: 0 },
    };
    s.gov.preflight = pf;
    pf.vote = tally(s, pf);
    pf.advisors.party_whip = whipNote(s, pf.advisors.party_whip);
    s.gov.step = 'review';
  });
  if (offline) addNewsOffline();
}

function addNewsOffline() {
  update((s) => addNews(s, 'Private office', 'AI analysis was unavailable; estimates are rough this year.', 'neutral'));
}

// ------------------------------------------------------------------ signing

interface AnalyseResponse {
  decisions: (Omit<DecisionReview, 'id' | 'year' | 'source'> & { effects: Effect[] })[];
  headlines: string[];
  opposition_attack: string;
  opposition_alternative: string;
  advisor_comments: { finance: string; social: string; party_whip: string };
  broken_pledges: string[];
  leak: { decision_index: number; title: string; story: string; severity: number } | null;
  memory_notes: { character_id: string; note: string }[];
}

function fallbackReview(summary: string, source: DecisionReview['source']): AnalyseResponse['decisions'][number] {
  return {
    summary,
    precedents: [],
    effects: [],
    group_approval: [],
    confidence: 'low',
    review: 'Independent analysis was unavailable, so only the mechanical budget effects have been modelled. Treat the outcome as highly uncertain.',
    winners: [],
    losers: [],
    fiscal_cost_bn: 0,
    score: 0,
  };
}

/** The decision list that actually goes to the AI and into law. */
export function finalDecisions(g: GameState): PendingDecision[] {
  const pf = g.gov.preflight;
  const pending = pendingDecisions(g);
  if (!pf) return pending;
  return pf.decisions.map((d) => {
    const match = pending.find((p) => p.summary === d.summary);
    return { summary: d.summary, source: match?.source ?? (d.summary.startsWith('Response to') ? 'event' : 'text') };
  });
}

export async function signIntoLaw(): Promise<void> {
  const g = getGame();
  const decisions = finalDecisions(g);
  const opp = oppositionLeader(g);
  const vote = g.gov.preflight?.vote;
  const defeated = !!vote && !votePasses(vote);

  let analysis: AnalyseResponse;
  if (decisions.length && !defeated) {
    const res = await withFallback(
      () =>
        api<AnalyseResponse>('/gov/analyse', {
          context: aiContext(g),
          gdp_local_bn: Math.round(gdpLocalBn(g.country)),
          decisions,
          opposition_leader: opp ? charBrief(opp) : undefined,
          outlets: g.newspapers.map((n) => ({ name: n.name, kind: n.kind, slant: n.slant, relationship: n.relationship ?? 0 })),
          avoid_repeating: [...(g.gov.lastResults?.headlines ?? []), ...g.frontPages.map((f) => f.headline), g.gov.lastResults?.oppositionAttack ?? ''].filter(Boolean),
          characters: g.characters.filter((c) => c.active && c.role !== 'colleague').map((c) => ({ id: c.id, name: c.name, role: c.role, title: c.title })),
          pledges: g.gov.pledges.filter((p) => (p.status === 'open' || p.status === 'in_progress')).map((p) => p.text),
        }),
      () => ({
        decisions: decisions.map((d) => fallbackReview(d.summary, d.source)),
        headlines: ['Government pushes ahead with its programme'],
        opposition_attack: 'The opposition says the government has no plan.',
        opposition_alternative: '',
        advisor_comments: { finance: '', social: '', party_whip: '' },
        broken_pledges: [],
        leak: null,
        memory_notes: [],
      }),
    );
    analysis = res.data;
  } else {
    analysis = {
      decisions: [],
      headlines: defeated ? ['Government defeated on its own budget'] : ['A quiet year at the top'],
      opposition_attack: defeated ? 'They cannot even pass their own budget. Call an election.' : 'A government that has run out of ideas.',
      opposition_alternative: '',
      advisor_comments: { finance: '', social: '', party_whip: '' },
      broken_pledges: [],
      leak: null,
      memory_notes: [],
    };
  }
  applyYear(analysis, decisions, defeated);
  // front pages, social feed and every system's AI follow-ups run in parallel, after the numbers are on screen
  const results = getGame().gov.lastResults;
  void Promise.all([loadFlavour(), ...(results ? runAfterSign(results) : [])]);
}

function applyYear(a: AnalyseResponse, decisions: PendingDecision[], defeated: boolean) {
  update((s) => {
    const year = s.year;
    const before = { ...s.indicators };
    const groupsBefore = { ...s.groups };
    const approvalBefore = s.approval;
    const pollsBefore = s.polls.length ? { ...s.polls[s.polls.length - 1].shares } : {};
    const prevBudget = s.lastBudget;
    const budget = defeated ? structuredClone(s.lastBudget) : structuredClone(s.draft.budget);
    const prevRecurring = s.gov.recurring.reduce((t, r) => t + r.pct, 0);
    const notes: string[] = [];

    // 1. record reviews and queue effects
    const reviews: DecisionReview[] = a.decisions.map((d, i) => {
      const src = decisions[i]?.source ?? 'text';
      const effects = d.effects.filter((e) => (INDICATOR_KEYS as string[]).includes(e.indicator)).map((e) => sanitiseEffect(e));
      return {
        id: uid('dec'),
        year,
        summary: d.summary || decisions[i]?.summary || 'Decision',
        source: src,
        precedents: d.precedents.slice(0, 3),
        effects,
        group_approval: d.group_approval.filter((x) => (GROUP_KEYS as string[]).includes(x.group)).map((x) => ({ group: x.group, delta: clamp(Number(x.delta) || 0, -10, 10) })),
        confidence: d.confidence,
        review: d.review,
        winners: d.winners.slice(0, 4),
        losers: d.losers.slice(0, 4),
        fiscal_cost_bn: src === 'budget' ? 0 : clamp(Number(d.fiscal_cost_bn) || 0, -gdpLocalBn(s.country) * 0.03, gdpLocalBn(s.country) * 0.03),
        score: clamp(Number(d.score) || 0, -1, 1),
      };
    });
    for (const r of reviews) {
      for (const e of r.effects) {
        const item: PipelineItem = { id: uid('fx'), decisionId: r.id, summary: r.summary, indicator: e.indicator, delta: e.delta, range: e.range, landsYear: year + e.lag_years };
        s.pipeline.push(item);
      }
      if (Math.abs(r.fiscal_cost_bn) > 0.01) s.gov.recurring.push({ id: r.id, summary: r.summary, pct: round(bnToPct(s.country, r.fiscal_cost_bn), 2) });
    }
    s.decisions.push(...reviews);

    // 2. realise this year's pipeline
    const effects: Partial<Indicators> = {};
    const pieces: Labelled[] = [];
    for (const p of s.pipeline) {
      if (p.landsYear === year && p.realised === undefined) {
        p.realised = realiseEffect(p, s.seed);
        effects[p.indicator] = (effects[p.indicator] ?? 0) + p.realised;
        const fromYear = s.decisions.find((d) => d.id === p.decisionId)?.year ?? year;
        pieces.push({ label: p.summary, indicator: p.indicator, value: p.realised, kind: fromYear < year ? 'delayed' : 'decision', fromYear });
      }
    }
    // 3. event shocks
    const shocks: Partial<Indicators> = {};
    for (const ev of s.events.filter((e) => e.year === year)) {
      for (const [k, v] of Object.entries(ev.shock ?? {})) {
        shocks[k as IndicatorKey] = (shocks[k as IndicatorKey] ?? 0) + (v as number);
        pieces.push({ label: ev.title, indicator: k as IndicatorKey, value: v as number, kind: 'event' });
      }
      const resp = s.draft.responses[ev.id];
      ev.resolved = resp ? { choice: resp.choiceId ?? 'custom', text: resp.text || ev.choices.find((c) => c.id === resp.choiceId)?.label || '' } : { choice: 'none', text: 'No response' };
      if (!resp) notes.push(`You did not respond to "${ev.title}". Silence was noticed.`);
    }

    // 3b. other systems (markets, cabinet, delivery…) add labelled effects
    const ctx = newYearCtx('player', s, { before, prevBudget, budget, reviews, defeated });
    runPre(s, ctx);
    for (const [k, v] of Object.entries(ctx.effects)) effects[k as IndicatorKey] = (effects[k as IndicatorKey] ?? 0) + (v as number);
    for (const [k, v] of Object.entries(ctx.shocks)) shocks[k as IndicatorKey] = (shocks[k as IndicatorKey] ?? 0) + (v as number);
    pieces.push(...ctx.sources);

    // 4. macro step
    const recurring = s.gov.recurring.reduce((t, r) => t + r.pct, 0);
    const stepInput = { country: s.country, prev: before, prevBudget, budget, prevRecurringPct: prevRecurring, recurringPct: recurring, effects, shocks, seed: s.seed, year };
    const after = stepYear(stepInput);
    const causes = indicatorCauses(stepInput, after, pieces);
    s.indicators = after;
    s.budget = budget;
    ctx.after = after;

    // 5. approval
    const decisionDeltas: Partial<Record<GroupKey, number>> = {};
    for (const r of reviews) for (const ga of r.group_approval) decisionDeltas[ga.group] = (decisionDeltas[ga.group] ?? 0) + ga.delta;
    for (const [k, v] of Object.entries(ctx.groupDeltas)) decisionDeltas[k as GroupKey] = (decisionDeltas[k as GroupKey] ?? 0) + (v as number);
    const unanswered = s.events.filter((e) => e.year === year && e.resolved?.choice === 'none').length;
    const flatHits: { label: string; value: number; kind: CauseKind }[] = [];
    if (unanswered) flatHits.push({ label: 'Events you did not respond to', value: unanswered * 1.5, kind: 'event' });
    for (const x of ctx.scandalSources) flatHits.push({ ...x, kind: 'system' });
    let scandalHit = unanswered * 1.5 + ctx.scandalHit;
    let scandal: Scandal | undefined;
    if (a.leak && reviews[a.leak.decision_index]) {
      const rng = makeRng(s.seed, `leak-${year}`);
      if (rng.chance(0.45 + 0.15 * clamp(a.leak.severity, 1, 3))) {
        scandal = { id: uid('sc'), year, title: a.leak.title, story: a.leak.story, severity: clamp(Math.round(a.leak.severity), 1, 3), fromDecision: reviews[a.leak.decision_index].summary };
        s.scandals.push(scandal);
        scandalHit += scandal.severity * 1.5;
        flatHits.push({ label: `Leak: ${scandal.title}`, value: scandal.severity * 1.5, kind: 'event' });
        s.player.ratings.trust = clamp(s.player.ratings.trust - scandal.severity * 2, 5, 95);
        s.timeline.push({ t: s.t, label: String(year), title: scandal.title, detail: scandal.story, kind: 'scandal' });
      }
    }
    // unanswered corruption scandals and defeats hurt more
    const corruption = s.events.find((e) => e.year === year && e.kind === 'corruption_scandal');
    if (corruption && corruption.resolved?.choice === 'c2') {
      scandalHit += 2;
      flatHits.push({ label: 'Backing a minister accused of corruption', value: 2, kind: 'event' });
    }
    if (defeated) {
      scandalHit += 1.5;
      flatHits.push({ label: 'Budget defeated in parliament', value: 1.5, kind: 'politics' });
      s.player.ratings.competence = clamp(s.player.ratings.competence - 5, 5, 95);
      notes.push('Your budget was defeated in parliament. Last year\'s budget rolls over and the opposition smells blood.');
      notes.push(...defeatAftermath(s));
    }
    const mood = economicMood(before, after, prevBudget, budget, s.country.baseline);
    const pp = playerParty(s);
    s.groups = updateGroups({ prev: s.groups, decisionDeltas, mood, party: pp, ratings: s.player.ratings, lean: s.country.publicLean * 0.3, yearsInPower: s.gov.yearsInPower, scandal: scandalHit });
    s.approval = overallApproval(s.groups);
    const approvalAfterUpdate = s.approval;
    for (const r of s.country.regions) s.regions[r.id] = regionApproval(r, s.groups, pp);

    // 6. personal ratings drift with results
    const avgScore = reviews.length ? reviews.reduce((t, r) => t + r.score, 0) / reviews.length : 0;
    const econ = (after.gdp_growth - before.gdp_growth) * 0.8 - (after.unemployment - before.unemployment) * 1.5;
    s.player.ratings.competence = clamp(round(s.player.ratings.competence + avgScore * 4 + clamp(econ, -4, 4), 1), 5, 95);
    s.player.ratings.recognition = clamp(s.player.ratings.recognition + 1, 0, 99);

    // 7. pledges
    const broken: string[] = [];
    for (const p of s.gov.pledges) {
      if ((p.status === 'open' || p.status === 'in_progress') && a.broken_pledges.some((b) => similar(b, p.text))) {
        p.status = 'broken';
        broken.push(p.text);
      }
    }
    if (broken.length) {
      s.player.ratings.trust = clamp(s.player.ratings.trust - 4 * broken.length, 5, 95);
      s.approval = round(s.approval - 1.5 * broken.length, 1);
    }

    // 8. coalition and party
    notes.push(...settleCoalitionAndParty(s, defeated));

    // 8b. other systems react to the year's outcome
    runPost(s, ctx);
    notes.push(...ctx.notes);
    causes.approval = approvalCauses({
      approvalBefore,
      approvalAfterUpdate,
      approvalFinal: s.approval,
      decisions: [
        ...reviews.map((r) => ({ label: r.summary, kind: 'decision' as const, deltas: Object.fromEntries(r.group_approval.map((x) => [x.group, x.delta])) })),
        ...ctx.approvalSources.map((x) => ({ label: x.label, kind: 'system' as const, deltas: x.deltas })),
      ],
      mood,
      flat: flatHits,
      post: [...(broken.length ? [{ label: `Broken promise${broken.length > 1 ? 's' : ''}`, value: -1.5 * broken.length, kind: 'politics' as const }] : []), ...ctx.postApproval.map((x) => ({ ...x, kind: 'system' as const }))],
    });

    // 9. memories
    for (const m of a.memory_notes) remember(s, m.character_id, `${year}: ${m.note}`);
    const opp = oppositionLeader(s);
    if (opp && reviews[0]) remember(s, opp.id, `${year}: ${s.player.name} chose to ${reviews[0].summary.toLowerCase()}`);

    // 10. polls and history
    s.momentum = Object.fromEntries(Object.entries(s.momentum).map(([k, v]) => [k, round(v * 0.6, 3)]));
    const shares = normaliseShares(rawShares(pollContext(s)));
    s.polls.push({ label: String(year), t: s.t, shares, approval: s.approval });
    s.history.push({ year, indicators: { ...after }, approval: s.approval, groups: { ...s.groups }, polls: shares, ratings: { ...s.player.ratings }, inPower: true, causes });
    s.memberSupportHistory.push({ t: s.t, members: s.career.memberSupport, mps: s.career.mpSupport });
    s.career.memberSupport = clamp(round(s.career.memberSupport + (s.approval - 40) * 0.2, 1), 5, 95);
    s.career.mpSupport = clamp(round(s.career.mpSupport + (s.approval - 40) * 0.25 + (s.gov.partyUnity - 50) * 0.05, 1), 5, 95);

    // 11. pressure checks
    const partnerWalks = s.gov.coalitionStability < 20 && s.gov.governing.length > 1;
    if (partnerWalks) {
      const leaving = s.gov.governing.find((id) => id !== s.playerPartyId)!;
      s.gov.governing = s.gov.governing.filter((id) => id !== leaving);
      const lp = s.parties.find((p) => p.id === leaving);
      notes.push(`${lp?.name ?? 'Your coalition partner'} has walked out of government.`);
      s.timeline.push({ t: s.t, label: String(year), title: `${lp?.name} quit the coalition`, detail: 'Red lines were crossed once too often.', kind: 'event' });
      s.gov.coalitionStability = 60;
      if (governingSeats(s) < majorityNeeded(s)) s.gov.confidenceDue = true;
    }
    if (s.approval < 24) s.gov.confidenceDue = true;
    const rng = makeRng(s.seed, `challenge-${year}`);
    const ambitious = rivals(s).sort((x, y) => y.ambition - x.ambition)[0];
    if (ambitious && s.approval < 32 && s.career.mpSupport < 50 && ambitious.ambition > 70 && rng.chance(0.55)) s.gov.challengeDue = true;

    const results: YearResults = {
      year,
      before,
      after,
      approvalBefore,
      approvalAfter: s.approval,
      groupsBefore,
      reviews,
      headlines: a.headlines,
      oppositionAttack: a.opposition_attack,
      oppositionAlternative: a.opposition_alternative,
      frontPages: [],
      pollsBefore,
      pollsAfter: shares,
      scandal,
      brokenPledges: broken,
      notes,
      causes,
    };
    s.gov.lastResults = results;
    s.gov.yearsInPower += 1;
    s.gov.step = 'results';
    s.screen = 'results';
    addNews(s, 'Cabinet', defeated ? 'Budget defeated in parliament.' : `${reviews.length} decision${reviews.length === 1 ? '' : 's'} signed into law.`, defeated ? 'bad' : 'neutral');
  });
}

function similar(a: string, b: string) {
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9 ]/g, '').trim();
  const A = norm(a);
  const B = norm(b);
  return A === B || A.includes(B) || B.includes(A);
}

// ------------------------------------------------------------------ flavour after results

export async function loadFlavour(): Promise<void> {
  const g = getGame();
  const res = g.gov.lastResults;
  if (!res) return;
  const ctx = {
    country: g.country.name,
    year: res.year,
    leader: `${g.player.name}, ${g.office}`,
    party: playerParty(g).name,
    decisions: res.reviews.map((r) => r.summary),
    headlines: res.headlines,
    opposition: res.oppositionAttack,
    scandal: res.scandal ? `${res.scandal.title}: ${res.scandal.story}` : null,
    events: g.events.filter((e) => e.year === res.year).map((e) => `${e.title} (response: ${e.resolved?.text})`),
    indicators_before: res.before,
    indicators_after: res.after,
    approval: { before: res.approvalBefore, after: res.approvalAfter },
  };
  const [pages, social] = await Promise.all([
    withFallback(
      () =>
        api<{ papers: { paper_id: string; headline: string; standfirst: string; body: string; secondary: string[] }[] }>('/flavour/frontpages', {
          ...ctx,
          papers: g.newspapers.map((p) => ({ paper_id: p.id, name: p.name, kind: p.kind, slant: p.slant, style: p.style, relationship: p.relationship ?? 0 })),
          avoid_repeating: [...g.frontPages.map((f) => f.headline), ...g.news.slice(0, 8).map((n) => n.text)],
        }),
      () => ({ papers: g.newspapers.slice(0, 3).map((p, i) => ({ paper_id: p.id, headline: res.headlines[i] ?? res.headlines[0] ?? 'Government unveils its plans', standfirst: '', body: '', secondary: [] })) }),
    ),
    withFallback(
      () => api<{ posts: { name: string; handle: string; persona: string; text: string; stance: 'for' | 'against' | 'mixed' }[] }>('/flavour/social', { ...ctx, count: 10, avoid_repeating: g.feed.slice(0, 12).map((f) => f.text) }),
      () => ({ posts: [] }),
    ),
  ]);
  update((s) => {
    const r = s.gov.lastResults;
    if (!r || r.year !== res.year) return;
    r.frontPages = pages.data.papers.map((p) => {
      const paper = s.newspapers.find((n) => n.id === p.paper_id) ?? s.newspapers[0];
      return { paperId: paper.id, paper: paper.name, slant: paper.slant, headline: p.headline, standfirst: p.standfirst, body: p.body, secondary: p.secondary };
    });
    s.frontPages = r.frontPages;
    const now = Date.now();
    s.feed = [
      ...social.data.posts.map((p, i) => ({ id: uid('post'), name: p.name, handle: p.handle, persona: p.persona, text: p.text, stance: p.stance, likes: Math.round(20 + Math.random() * 1800), t: now - i * 60000 })),
      ...s.feed,
    ].slice(0, 60);
  });
}

// ------------------------------------------------------------------ next year

export function beginNextYear() {
  update((s) => {
    s.year += 1;
    s.t += 2;
    s.lastBudget = structuredClone(s.budget);
    s.draft = { text: '', budget: structuredClone(s.budget), responses: {} };
    s.gov.preflight = undefined;
    s.gov.step = 'briefing';
    s.screen = 'briefing';
    runNewYear(s);
  });
}

/** Effects still to land, grouped by year, for the policy pipeline view. */
export function pipelineAhead(g: GameState) {
  return g.pipeline.filter((p) => p.landsYear >= g.year && p.realised === undefined).sort((a, b) => a.landsYear - b.landsYear);
}

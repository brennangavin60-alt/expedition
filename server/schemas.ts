import { z } from 'zod';

// Lenient primitives: coerce what the model sends, but keep the structure strict.
const num = (d = 0) => z.coerce.number().catch(d);
const str = (d = '') => z.string().catch(d);
const strArr = z.array(z.coerce.string()).catch([]);
/** Keeps valid items of an array, drops malformed ones instead of failing the whole response. */
function list<T extends z.ZodTypeAny>(item: T) {
  return z
    .array(z.unknown())
    .catch([])
    .transform((arr) => arr.map((x) => item.safeParse(x)).filter((r) => r.success).map((r) => (r as { data: z.infer<T> }).data));
}

export const INDICATORS = ['gdp_growth', 'unemployment', 'inflation', 'debt_to_gdp', 'deficit', 'house_prices', 'emigration', 'gini'] as const;
export const GROUPS = ['young', 'pensioners', 'farmers', 'business', 'public_sector', 'renters', 'homeowners', 'students'] as const;
export const SPEND = ['health', 'education', 'housing', 'defence', 'welfare', 'infrastructure', 'climate'] as const;
export const TAXES = ['income_tax', 'corporate_tax', 'vat'] as const;

const precedent = z.object({ country: z.coerce.string(), year: z.coerce.string(), what_happened: z.coerce.string() });
const effect = z.object({
  indicator: z.enum(INDICATORS),
  delta: z.coerce.number(),
  range: z.tuple([z.coerce.number(), z.coerce.number()]).catch([0, 0]),
  lag_years: num(0),
});
const groupDelta = z.object({ group: z.enum(GROUPS), delta: z.coerce.number() });

export const decisionSchema = z.object({
  summary: z.string().min(3),
  precedents: list(precedent),
  effects: list(effect),
  group_approval: list(groupDelta),
  confidence: z.enum(['low', 'medium', 'high']).catch('medium'),
  review: z.string().min(10),
  winners: strArr,
  losers: strArr,
  fiscal_cost_bn: num(0),
  score: num(0),
});

export const analysisSchema = z.object({
  decisions: z.array(decisionSchema).min(1),
  headlines: strArr,
  opposition_attack: str(),
  opposition_alternative: str(),
  advisor_comments: z.object({ finance: str(), social: str(), party_whip: str() }).catch({ finance: '', social: '', party_whip: '' }),
  broken_pledges: strArr,
  leak: z
    .object({ decision_index: num(0), title: z.string(), story: z.string(), severity: num(1) })
    .nullable()
    .catch(null),
  memory_notes: list(z.object({ character_id: z.string(), note: z.string() })),
});

export const reactionSchema = analysisSchema.omit({ decisions: true });

export const preflightSchema = z.object({
  decisions: list(
    z.object({
      summary: z.string(),
      direction: num(0),
      cost_bn: num(0),
      budget_changes: list(z.object({ key: z.enum([...SPEND, ...TAXES]), value: z.coerce.number() })),
    }),
  ),
  advisors: z.object({ finance: str(), social: str(), party_whip: str() }),
  coalition: list(z.object({ party_id: z.string(), demand: z.string(), red_line_breached: z.coerce.boolean().catch(false) })),
  party_stances: z.record(z.string(), z.enum(['yes', 'no', 'abstain']).catch('abstain')).catch({}),
});

export const eventsSchema = z.object({
  events: z
    .array(
      z.object({
        kind: z.string(),
        title: z.string(),
        description: z.string(),
        choices: z.array(z.object({ label: z.string(), detail: str() })).min(2),
      }),
    )
    .min(1),
});

export const frontPagesSchema = z.object({
  papers: z
    .array(
      z.object({
        paper_id: z.string(),
        headline: z.string(),
        standfirst: str(),
        body: str(),
        secondary: strArr,
      }),
    )
    .min(1),
});

export const socialSchema = z.object({
  posts: z
    .array(
      z.object({
        name: z.string(),
        handle: z.string(),
        persona: str(),
        text: z.string(),
        stance: z.enum(['for', 'against', 'mixed']).catch('mixed'),
      }),
    )
    .min(1),
});

export const convTurnSchema = z.object({
  lines: z.array(z.object({ speaker_id: z.string(), text: z.string() })).min(1),
  meter_delta: num(0),
  note: str(),
  done: z.coerce.boolean().catch(false),
});

export const convScoreSchema = z.object({
  overall: num(50),
  verdict: z.string(),
  headline: z.string(),
  deltas: z.object({ trust: num(0), competence: num(0), likeability: num(0), recognition: num(0) }).catch({ trust: 0, competence: 0, likeability: 0, recognition: 0 }),
  approval: num(0),
  best_moment: str(),
  worst_moment: str(),
  favour_delta: num(0),
  deal: z.string().nullable().catch(null),
  /** press conferences: how each reporter's outlet took it, keyed by participant id */
  outlets: list(z.object({ id: z.string(), delta: num(0) })),
});

export const speechSchema = z.object({
  clarity: num(50),
  credibility: num(50),
  overall: num(50),
  verdict: str(),
  best_line: str(),
  weakest_line: str(),
  groups: list(z.object({ group: z.enum(GROUPS), delta: num(0), why: str() })),
  press: list(z.object({ outlet_id: z.string(), quote: z.string(), tone: z.enum(['warm', 'neutral', 'hostile']).catch('neutral') })),
  opposition: str(),
  social: list(z.object({ name: z.string(), handle: z.string(), text: z.string(), stance: z.enum(['for', 'against', 'mixed']).catch('mixed') })),
  citizen: z.object({ id: str(), text: z.string() }).nullable().catch(null),
});

export const worldSchema = z.object({
  characters: list(z.object({ id: z.string(), name: z.string(), personality: str(), voice: str(), red_lines: strArr })),
  newspapers: list(z.object({ id: z.string(), name: z.string(), style: str() })),
  factions: list(z.object({ id: z.string(), name: z.string(), stance: str() })),
  personas: list(z.object({ id: z.string(), bio: z.string() })),
  pledges: strArr,
  backstory: str(),
});

export const customCountrySchema = z.object({
  demonym: z.string(),
  backstory: z.string(),
  summary: z.string(),
  tags: strArr,
  regions: z.array(z.object({ id: z.string(), name: z.string(), pop: z.coerce.number(), lean: z.coerce.number(), urban: z.coerce.number() })).min(3),
  parties: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        short: z.string(),
        color: z.string(),
        econ: z.coerce.number(),
        social: z.coerce.number(),
        share: z.coerce.number(),
        seats: z.coerce.number(),
        blurb: str(),
      }),
    )
    .min(3),
  governing_party_id: z.string(),
  titles: z.object({
    legislature: z.string(),
    legislatureShort: z.string(),
    member: z.string(),
    memberLong: z.string(),
    headOfGov: z.string(),
    financeMinister: z.string(),
    questions: z.string(),
    council: z.string(),
    councillor: z.string(),
    oppositionLeader: z.string(),
    cabinet: z.string(),
    minister: z.string(),
    constituency: z.string(),
  }),
});

export const issueSchema = z.object({
  title: z.string(),
  description: z.string(),
  options: z.array(z.object({ label: z.string(), detail: str() })).min(2),
});

export const issueOutcomeSchema = z.object({
  outcome: z.string(),
  local_support: num(0),
  party_favour: num(0),
  media: num(0),
  trust: num(0),
});

export const postSchema = z.object({
  reach: num(30),
  reception: num(0),
  verdict: z.string(),
  deltas: z.object({ trust: num(0), competence: num(0), likeability: num(0), recognition: num(0) }).catch({ trust: 0, competence: 0, likeability: 0, recognition: 0 }),
  replies: list(z.object({ name: z.string(), handle: z.string(), text: z.string(), stance: z.enum(['for', 'against', 'mixed']).catch('mixed') })),
});

export const careerEventSchema = z.object({
  title: z.string(),
  description: z.string(),
  choices: z
    .array(
      z.object({
        label: z.string(),
        detail: str(),
        effects: z.object({ party_favour: num(0), local_support: num(0), media: num(0), funds: num(0), trust: num(0), competence: num(0), likeability: num(0) }).catch({ party_favour: 0, local_support: 0, media: 0, funds: 0, trust: 0, competence: 0, likeability: 0 }),
      }),
    )
    .min(2),
});

export const legacySchema = z.object({
  grade: z.string(),
  title: z.string(),
  verdict: z.string(),
  best: list(z.object({ summary: z.string(), why: z.string() })),
  worst: list(z.object({ summary: z.string(), why: z.string() })),
  comparisons: list(z.object({ leader: z.string(), country: z.string(), years: str(), comparison: z.string() })),
  versus_history: str(),
  epitaph: z.string(),
});

export const electionFlavourSchema = z.object({
  headline: z.string(),
  commentary: strArr,
  analysis: str(),
});

export const aiGovSchema = z.object({
  decisions: z
    .array(
      z.object({
        summary: z.string(),
        effects: list(effect),
        group_approval: list(groupDelta),
        review: str(),
      }),
    )
    .min(1),
  headline: str(),
});

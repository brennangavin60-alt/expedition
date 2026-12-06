import { Router, type Request, type Response } from 'express';
import { callJson, AiError } from './ai';
import * as S from './schemas';
import { VOICES, scrubStrings } from './style';

const STYLE = `You are part of "Mandate", a serious, grounded political simulation. Write like a sharp political journalist or civil servant: specific, plain English, no clichés, no emoji, no hashtags unless writing a social post. Use the spelling conventions of the country being simulated (American English for the USA, British/Irish English elsewhere). Use the country's correct local political titles exactly as given in the context. All characters are fictional unless explicitly given as historical; never put words in the mouths of real living politicians.`;

const INDICATOR_GUIDE = `Indicator units for effects (delta is the change caused by THIS decision in the year it lands):
- gdp_growth: percentage points of annual real GDP growth (typical decision: ±0.05–0.4, a major reform up to ±1.0)
- unemployment: percentage points of the unemployment rate (typical ±0.1–0.5)
- inflation: percentage points of annual CPI (typical ±0.1–0.6)
- debt_to_gdp: percentage points of GDP, ONLY for one-off balance-sheet events (bank bailout, asset sale). Do not use for ordinary tax/spending changes.
- deficit: percentage points of GDP, ONLY for effects the budget arithmetic cannot see (e.g. compliance gains, behavioural revenue loss). Ordinary tax and spending changes are already computed mechanically by the engine.
- house_prices: percentage points of annual house price growth (typical ±0.5–3)
- emigration: net emigrants per 1,000 residents (typical ±0.2–1.5)
- gini: Gini points on a 0–100 scale (typical ±0.1–0.8)
lag_years: 0 = lands this year, 1–4 = later. Effects that build over time should be split into several entries with different lag_years.
range: [low, high] plausible interval for the delta; it must contain the delta. Be honest about uncertainty: wider ranges when evidence is mixed.`;

const DECISION_SYSTEM = `${STYLE}
You are the independent fiscal and policy council reviewing ONE decision (the "decision" field) taken as part of this year's package ("package" lists the rest, for context only).
- Find 2–3 REAL historical precedents (country, year, what actually happened, one or two sentences with real outcomes). They must be genuine and accurately described; prefer close analogues (e.g. Ireland's 12.5% corporate tax, UK austerity 2010, Sweden's 1990s bank rescue, New Zealand's 1980s reforms, Germany's Hartz reforms, Portugal's 2001 drug decriminalisation). If there is no close match, use the nearest and say how it differs.
- effects: estimate effects on the indicators with honest ranges, informed by the precedents and by THIS country's current situation. 2–6 entries.
- group_approval: how affected voter groups (young, pensioners, farmers, business, public_sector, renters, homeowners, students) react, -10..10. Only groups that care.
- confidence: low / medium / high, reflecting how good the evidence is.
- review: 2–3 sentence plain-English verdict. Never present the outcome as certain.
- winners, losers: 2–3 short phrases each.
- fiscal_cost_bn: annual net cost in local currency billions if source is "text" or "event" and the cost is NOT already a budget panel change; 0 for source "budget". Negative if it raises money.
- score: -1..1, how well the decision fits the country's actual problems and the evidence.
${INDICATOR_GUIDE}`;
const DECISION_SHAPE = `{"summary":"Cut top income tax rate 40% → 35%","precedents":[{"country":"","year":"","what_happened":""}],"effects":[{"indicator":"gdp_growth","delta":0.3,"range":[0.0,0.6],"lag_years":1}],"group_approval":[{"group":"pensioners","delta":-2}],"confidence":"medium","review":"","winners":[""],"losers":[""],"fiscal_cost_bn":0,"score":0.2}`;

const REACTION_SYSTEM = `${STYLE}
The head of government has just signed this year's decisions into law. Write the political reaction:
- headlines: 3 newspaper headlines about the package (different angles).
- opposition_attack: 2–3 sentences in the opposition leader's own voice (character supplied), attacking specific decisions, citing broken pledges or past positions from their memory if relevant.
- opposition_alternative: one or two sentences: what the opposition says it would do instead.
- advisor_comments: finance, social, party_whip one-liners after the fact.
- broken_pledges: exact texts of any of the player's open pledges these decisions break (empty if none).
- leak: if a decision plausibly harms a sensitive service or contradicts a promise (e.g. a health cut that will close wards), a leaked-memo story {decision_index (0-based into decisions), title (headline), story (2 sentences), severity 1–3}; otherwise null. Do not invent a leak for benign decisions.
- memory_notes: short factual notes (max 14 words) for characters who would remember this (by character_id from the characters list).`;
const REACTION_SHAPE = `{"headlines":["","",""],"opposition_attack":"","opposition_alternative":"","advisor_comments":{"finance":"","social":"","party_whip":""},"broken_pledges":[],"leak":null,"memory_notes":[{"character_id":"","note":""}]}`;

type Handler = (body: any) => Promise<unknown>;

function route(router: Router, path: string, handler: Handler) {
  router.post(path, async (req: Request, res: Response) => {
    try {
      const out = await handler(req.body ?? {});
      res.json(scrubStrings(out));
    } catch (err) {
      const status = err instanceof AiError ? err.status : 500;
      const message = err instanceof Error ? err.message : 'Unknown error';
      console.error(`[route] ${path}: ${message}`);
      res.status(status).json({ error: message });
    }
  });
}

const j = (x: unknown) => JSON.stringify(x);

export function aiRoutes(): Router {
  const r = Router();

  // ---------------------------------------------------------------- government
  route(r, '/gov/preflight', async (b) =>
    callJson({
      task: 'preflight',
      tier: 'strong',
      schema: S.preflightSchema,
      system: `${STYLE}
You are the government's private office preparing a decision package for signature. Parse the head of government's instructions into discrete decisions and brief them before they sign.
- Split free text into separate decisions. Budget panel changes and event responses arrive pre-written; keep them as given.
- For every free-text decision that changes a headline tax rate or a spending category, emit budget_changes with the NEW absolute value: taxes as rates in %, spending as % of GDP. Convert money amounts using gdp_local_bn (e.g. adding 2bn when GDP is 500bn adds 0.4 to the category). Use only these keys: ${[...S.SPEND, ...S.TAXES].join(', ')}.
- cost_bn: annual net cost to the exchequer in local currency billions for anything NOT captured by budget_changes (negative if it raises money). 0 otherwise.
- direction: -1 (left/redistributive/statist) to +1 (right/market/fiscally hawkish).
- advisors: three short candid notes (max 2 sentences each). finance = the ${'finance ministry'} on fiscal risk and markets; social = the social policy adviser on who gets hurt or helped; party_whip = the chief whip on how backbenchers and the base will take it.
- coalition: for each coalition partner provided, their demand or reaction in one sentence, and whether any of their red lines is breached.
- party_stances: for each party id in the parliament list, "yes", "no" or "abstain" on the package as a whole, based on ideology and whether they govern.`,
      shape: `{"decisions":[{"summary":"Cut top income tax rate 40% → 35%","direction":0.6,"cost_bn":0,"budget_changes":[{"key":"income_tax","value":35}]}],"advisors":{"finance":"","social":"","party_whip":""},"coalition":[{"party_id":"","demand":"","red_line_breached":false}],"party_stances":{"party-id":"yes"}}`,
      user: b,
    }),
  );

  // The full review is split into one call per decision plus one reaction call, run in parallel:
  // output length dominates latency, so this keeps a big package as quick as a small one.
  route(r, '/gov/analyse', async (b) => {
    const decisions: { summary: string }[] = Array.isArray(b.decisions) ? b.decisions.slice(0, 8) : [];
    if (!decisions.length) throw new AiError('No decisions to analyse', 400);
    const shared = { context: b.context, gdp_local_bn: b.gdp_local_bn, package: decisions.map((d) => d.summary) };
    const [reviews, reaction] = await Promise.all([
      Promise.all(
        decisions.map((d) =>
          callJson({
            task: 'analyse-decision',
            tier: 'strong',
            schema: S.decisionSchema,
            system: DECISION_SYSTEM,
            shape: DECISION_SHAPE,
            user: { ...shared, decision: d },
          }),
        ),
      ),
      callJson({
        task: 'analyse-reaction',
        tier: 'fast',
        schema: S.reactionSchema,
        system: REACTION_SYSTEM,
        shape: REACTION_SHAPE,
        user: { ...shared, decisions, opposition_leader: b.opposition_leader, characters: b.characters, pledges: b.pledges },
      }),
    ]);
    return { decisions: reviews, ...reaction };
  });

  route(r, '/gov/analyse-full', async (b) =>
    callJson({
      task: 'analyse',
      tier: 'strong',
      schema: S.analysisSchema,
      system: `${STYLE}
You are the independent fiscal and policy council reviewing a year's decisions for the simulation. For EACH decision:
- Find 2–3 REAL historical precedents (country, year, what actually happened, one or two sentences with real outcomes). They must be genuine and accurately described; prefer close analogues (e.g. Ireland's 12.5% corporate tax, UK austerity 2010, Sweden's 1990s bank rescue, New Zealand's 1980s reforms, Germany's Hartz reforms, Portugal's 2001 drug decriminalisation). If there is no close match, use the nearest and say how it differs.
- Estimate effects on the indicators with honest ranges, informed by the precedents and by THIS country's current situation.
- group_approval: how each affected voter group (${S.GROUPS.join(', ')}) reacts, -10..10. Only include groups that care.
- confidence: low / medium / high, reflecting how good the evidence is.
- review: 2–3 sentence plain-English verdict. Never present the outcome as certain.
- winners, losers: short phrases.
- fiscal_cost_bn: annual net cost in local currency billions for free-text decisions whose cost is not already in budget_changes; 0 for budget panel items.
- score: -1..1, how well the decision fits the country's actual problems and evidence.
${INDICATOR_GUIDE}
Also return:
- headlines: 3 newspaper headlines about the package.
- opposition_attack: 2–3 sentences in the opposition leader's own voice (character supplied), attacking specific decisions, citing broken pledges or past positions from their memory if relevant.
- opposition_alternative: one or two sentences: what the opposition says it would do instead.
- advisor_comments: finance, social, party_whip one-liners after the fact.
- broken_pledges: exact texts of any of the player's open pledges these decisions break.
- leak: if a decision plausibly harms a sensitive service or contradicts a promise (e.g. a health cut that will close wards), a leaked-memo story {decision_index, title, story (2 sentences), severity 1–3}; otherwise null. Do not invent a leak for benign decisions.
- memory_notes: short factual notes (max 14 words) for characters who would remember this year (opposition leader, rivals, coalition partners, journalists), by character_id.`,
      shape: `{"decisions":[{"summary":"","precedents":[{"country":"","year":"","what_happened":""}],"effects":[{"indicator":"gdp_growth","delta":0.3,"range":[0.0,0.6],"lag_years":1}],"group_approval":[{"group":"pensioners","delta":-2}],"confidence":"medium","review":"","winners":[""],"losers":[""],"fiscal_cost_bn":0,"score":0.2}],"headlines":["","",""],"opposition_attack":"","opposition_alternative":"","advisor_comments":{"finance":"","social":"","party_whip":""},"broken_pledges":[],"leak":null,"memory_notes":[{"character_id":"","note":""}]}`,
      user: b,
    }),
  );

  route(r, '/gov/events', async (b) =>
    callJson({
      task: 'events',
      tier: 'fast',
      schema: S.eventsSchema,
      system: `${STYLE}
Write the events that have just hit the country this year. The engine has already chosen the event kinds and severities from the country's state; you make them concrete, local and believable (real place names, plausible companies or unions without using real company names in a defamatory way, specific numbers). Each event: kind (echo the given kind), title (max 9 words, newsroom style), description (2–3 sentences: what happened and why it matters now), and exactly 3 response choices with a short label (max 6 words) and a one-sentence detail describing the trade-off. Choices should be genuinely different (e.g. intervene / hold the line / something creative), none obviously correct.`,
      shape: `{"events":[{"kind":"","title":"","description":"","choices":[{"label":"","detail":""}]}]}`,
      user: b,
    }),
  );

  route(r, '/gov/ai-year', async (b) =>
    callJson({
      task: 'ai-year',
      tier: 'fast',
      schema: S.aiGovSchema,
      system: `${STYLE}
The player is NOT running the country. Decide what the AI government (party, ideology and leader given) does this year: 2–3 concrete decisions that party would plausibly take given the state of the country. For each give effects on indicators (small and realistic), group_approval as approval of the GOVERNMENT by group, and a one-sentence review. headline: the main political story of the year.
${INDICATOR_GUIDE}`,
      shape: `{"decisions":[{"summary":"","effects":[{"indicator":"unemployment","delta":-0.2,"range":[-0.4,0],"lag_years":0}],"group_approval":[{"group":"renters","delta":3}],"review":""}],"headline":""}`,
      user: b,
    }),
  );

  // ---------------------------------------------------------------- flavour (fast model, cached)
  route(r, '/flavour/frontpages', async (b) =>
    callJson({
      task: 'frontpages',
      tier: 'fast',
      cache: true,
      schema: S.frontPagesSchema,
      system: `${STYLE}
Write tomorrow's front pages for each newspaper given, each in its own editorial slant and house style. Same news, different spin. headline max 10 words (tabloids punchier, shorter), standfirst one sentence, body 3–4 sentences of news copy with specific numbers from the context, secondary: 2 short headlines for other stories on the page.`,
      shape: `{"papers":[{"paper_id":"","headline":"","standfirst":"","body":"","secondary":["",""]}]}`,
      user: b,
    }),
  );

  route(r, '/flavour/social', async (b) =>
    callJson({
      task: 'social',
      tier: 'fast',
      cache: true,
      schema: S.socialSchema,
      system: `${STYLE}
Write short social media posts from ordinary voters reacting to the news given. Each post comes from a distinct, realistic persona (age, job, place) from across the country and the political spectrum; vary tone (angry, wry, hopeful, tired, sarcastic, detailed), length (5–40 words) and register. Lowercase and typos are allowed for some. No emoji. Handles look real (no "@user123"). stance: for / against / mixed relative to the player.`,
      shape: `{"posts":[{"name":"","handle":"@","persona":"34, nurse, Limerick","text":"","stance":"against"}]}`,
      user: b,
    }),
  );

  route(r, '/flavour/election', async (b) =>
    callJson({
      task: 'election',
      tier: 'fast',
      schema: S.electionFlavourSchema,
      system: `${STYLE}
You are the results-night broadcast desk. Given the final election result, write: headline (the story of the night, max 10 words), commentary (8 short lines, max 20 words each, that a presenter would say as results come in, early lines cautious, later lines sharper; reference specific constituencies given), analysis (3 sentences on why it happened).`,
      shape: `{"headline":"","commentary":[""],"analysis":""}`,
      user: b,
    }),
  );

  // ---------------------------------------------------------------- conversations
  route(r, '/conversation/turn', async (b) => {
    const modeRules: Record<string, string> = {
      interview: `A live broadcast interview. The journalist (speaker id given) asks ONE question at a time. If the player's last answer dodged, was vague, contradicted their record or had a weak number, follow up and push on exactly that. Otherwise move to a new angle. Keep questions under 45 words. meter_delta: -10..10 for how the last answer landed with viewers. note: a 6–12 word assessment of the last answer (e.g. "Dodged the costings question again"). Set done=true after about 5 questions, with the journalist closing in one line.`,
      debate: `A televised debate. Speakers: a moderator and AI rival candidates (ids given). After the player's answer: each rival responds in character (1–3 sentences, may attack the player directly using their record), then the moderator asks the next question to the player. meter_delta: -12..12 for the live audience reaction to the player's last answer relative to the rivals. note: 6–12 words on the audience reaction. done=true after about 4 rounds, with the moderator closing.`,
      questions: `The parliamentary questions session (name given in titles.questions). The chair keeps order in one short line when needed. If player_role is "answerer", opposition leaders (ids given) put pointed questions to the player in turn, each ONE question under 60 words, using concrete facts from the context and their memory of the player; follow up on evasions; barracking is allowed in brackets like "[Interruption]". If player_role is "asker", the player is questioning the head of government (id given), who answers defensively in character, then the chair calls the next speaker. meter_delta: -10..10 for how the player's last contribution played in the chamber and with the press gallery. note: 6–12 words. done=true after about 4 exchanges.`,
      focus_group: `A focus group run by the player's pollster. Each panel member (ids given, with bios) reacts honestly and in their own voice to what the player just proposed or asked, 1–3 sentences each, not all of them every time (2–4 speak). They are ordinary people: they misunderstand jargon, ask about cost and fairness, connect it to their own lives, and do not flatter. meter_delta: -10..10 for net panel support for the latest proposal. note: 6–12 words summarising the room. done stays false unless the player says goodbye.`,
      meeting: `A private meeting between the player and a party figure (id given) about party business: favour, positions, deals, factions, leadership manoeuvres. The character pursues their own interests and memory, negotiates, may ask for something in return, may threaten or flatter. Reply in 1–4 sentences. meter_delta: -10..10 for how the relationship moved. note: 6–12 words on where things stand. done=true when an agreement is reached or refused, or after about 5 exchanges.`,
    };
    return callJson({
      task: `conv-${b.mode}`,
      tier: 'strong',
      schema: S.convTurnSchema,
      system: `${STYLE}
${modeRules[b.mode] ?? modeRules.interview}
Stay fully in character for each speaker using their personality, voice and memory. Never speak for the player. Use speaker_id values exactly as given. If the transcript is empty, open the session (introduce briefly, first question).`,
      shape: `{"lines":[{"speaker_id":"","text":""}],"meter_delta":0,"note":"","done":false}`,
      user: b,
    });
  });

  route(r, '/conversation/score', async (b) =>
    callJson({
      task: `score-${b.mode}`,
      tier: 'strong',
      schema: S.convScoreSchema,
      system: `${STYLE}
Judge the player's performance in this ${b.mode} transcript as an impartial panel of political analysts would. overall 0–100. verdict: 2 sentences. headline: how the press will report it (max 12 words). deltas: changes to the player's trust, competence, likeability, recognition (each -8..8; recognition usually rises with exposure). approval: -4..4 change to overall approval. best_moment and worst_moment: quote or paraphrase briefly. favour_delta: for meetings, -15..15 change in standing with that figure/party leadership, else 0. deal: for meetings, a one-sentence summary of any agreement, else null. Be honest: evasive, contradictory, or uncosted answers score badly; specific, candid, well-argued answers score well. Do not reward length.`,
      shape: `{"overall":60,"verdict":"","headline":"","deltas":{"trust":0,"competence":0,"likeability":0,"recognition":0},"approval":0,"best_moment":"","worst_moment":"","favour_delta":0,"deal":null}`,
      user: b,
    }),
  );

  // ---------------------------------------------------------------- world
  route(r, '/world/enrich', async (b) =>
    callJson({
      task: 'world',
      tier: 'fast',
      schema: S.worldSchema,
      system: `${STYLE}
Bring this political world to life. For each character skeleton given (keep ids), write a fictional but culturally fitting name (keep the given name unless it clashes), personality (one sentence: temperament, what drives them, a weakness), voice (how they talk, under 15 words), and for party leaders 2–3 red_lines in coalition talks. For each newspaper (keep ids), a believable fictional masthead name for that country and a one-line house style. For each faction (keep ids), a name and one-line stance. For each focus group persona (keep ids), a two-sentence bio in plain words (life situation, what they care about, how they voted and why). pledges: 3 specific, checkable election pledges the player's party ran on (only if mode is quick or historical, else empty). backstory: leave empty unless asked.`,
      shape: `{"characters":[{"id":"","name":"","personality":"","voice":"","red_lines":[]}],"newspapers":[{"id":"","name":"","style":""}],"factions":[{"id":"","name":"","stance":""}],"personas":[{"id":"","bio":""}],"pledges":[],"backstory":""}`,
      user: b,
    }),
  );

  route(r, '/world/custom-country', async (b) =>
    callJson({
      task: 'custom-country',
      tier: 'strong',
      schema: S.customCountrySchema,
      system: `${STYLE}
Invent a believable fictional country from the player's settings. backstory: 120–170 words of national history and current politics that explains the starting statistics (do not contradict them). summary: one line, max 110 characters. tags: 2–4 from: debt crisis, booming economy, housing crisis, ageing population, high emigration, energy-dependent, post-recession, politically unstable, high inflation, budget surplus, high unemployment, low growth, fragmented parliament, polarised, resource-rich, export powerhouse. regions: 5–7 with fictional names (pop shares summing to 1, lean -1..1, urban 0..1). parties: 4–6 fictional parties with names that feel native to the country, 2–4 letter abbreviations, DISTINCT flat hex colours (avoid purple and neon), econ and social positions -100..100 consistent with the public lean, share (%) summing to ~100, seats summing exactly to the seat total. governing_party_id: the id of the party in power. titles: invent fitting local titles for the legislature and offices, or use plain English ones.`,
      shape: `{"demonym":"","backstory":"","summary":"","tags":[],"regions":[{"id":"","name":"","pop":0.2,"lean":0,"urban":0.5}],"parties":[{"id":"","name":"","short":"","color":"#","econ":0,"social":0,"share":0,"seats":0,"blurb":""}],"governing_party_id":"","titles":{"legislature":"","legislatureShort":"","member":"","memberLong":"","headOfGov":"","financeMinister":"","questions":"","council":"","councillor":"","oppositionLeader":"","cabinet":"","minister":"","constituency":""}}`,
      user: b,
    }),
  );

  route(r, '/legacy', async (b) =>
    callJson({
      task: 'legacy',
      tier: 'strong',
      schema: S.legacySchema,
      system: `${STYLE}
Write the player's political legacy report like a respected historian, fair but unsparing. grade: A+ to F. title: what history will call them (max 6 words, e.g. "The Reluctant Reformer"). verdict: one paragraph (4–6 sentences) referencing specific decisions, elections and numbers. best and worst: up to 3 each, with why. comparisons: 2–3 REAL leaders from history whose record resembles this one, with country, years and the comparison. versus_history: if a historical scenario with "what actually happened" is supplied, 2–3 sentences comparing the player's results to the real outcome; else empty. epitaph: one sentence.`,
      shape: `{"grade":"B","title":"","verdict":"","best":[{"summary":"","why":""}],"worst":[{"summary":"","why":""}],"comparisons":[{"leader":"","country":"","years":"","comparison":""}],"versus_history":"","epitaph":""}`,
      user: b,
    }),
  );

  // ---------------------------------------------------------------- career
  route(r, '/career/issue', async (b) =>
    callJson({
      task: 'issue',
      tier: 'fast',
      schema: S.issueSchema,
      system: `${STYLE}
Generate one real-feeling local constituency issue in the player's home region for a politician at their stage of career (e.g. a hospital emergency department downgrade, a wind farm planning application, a factory announcing closure, a direct-provision centre, a bypass, a school's prefabs, a quarry, a data centre's grid demand). Be concrete: named town or area, numbers, who is on each side. Avoid any issue in recent_issues. description 2–3 sentences. 3 options: positions the player can take, each with a one-sentence trade-off.`,
      shape: `{"title":"","description":"","options":[{"label":"","detail":""}]}`,
      user: b,
    }),
  );

  route(r, '/career/issue-outcome', async (b) =>
    callJson({
      task: 'issue-outcome',
      tier: 'fast',
      schema: S.issueOutcomeSchema,
      system: `${STYLE}
The player took a position on a local issue (or wrote their own). Judge the political consequences honestly given their party, beliefs and region. outcome: 2 sentences describing what happened next locally. local_support -10..10, party_favour -8..8 (does the party line agree?), media -5..10 attention, trust -5..5 (consistency with their stated beliefs).`,
      shape: `{"outcome":"","local_support":0,"party_favour":0,"media":0,"trust":0}`,
      user: b,
    }),
  );

  route(r, '/career/post', async (b) =>
    callJson({
      task: 'post',
      tier: 'fast',
      schema: S.postSchema,
      system: `${STYLE}
The player wrote a social media post. Score it as a sharp digital strategist would. reach 0–100 (how far it travels: clarity, hook, timeliness, controversy), reception -10..10 (net sentiment), verdict: one sentence of candid feedback. deltas for trust, competence, likeability, recognition each -5..5. replies: 4 realistic replies from varied voters (no emoji), stance relative to the player. Gaffes, cruelty, or obvious falsehoods should backfire.`,
      shape: `{"reach":40,"reception":2,"verdict":"","deltas":{"trust":0,"competence":0,"likeability":0,"recognition":1},"replies":[{"name":"","handle":"@","text":"","stance":"for"}]}`,
      user: b,
    }),
  );

  route(r, '/career/event', async (b) =>
    callJson({
      task: 'career-event',
      tier: 'fast',
      schema: S.careerEventSchema,
      system: `${STYLE}
Generate one event in the player's political career this season, fitting their current rung, party, and relationships (e.g. the party leader asks them to defend an unpopular policy on radio, a rival briefs against them, a local newspaper digs into a donor, a union offers an endorsement with strings, a colleague asks for support in a selection fight). 3 choices, each with effects: party_favour -10..10, local_support -8..8, media -5..10, funds (thousands) -10..15, trust/competence/likeability -5..5. Trade-offs, not obvious answers.`,
      shape: `{"title":"","description":"","choices":[{"label":"","detail":"","effects":{"party_favour":0,"local_support":0,"media":0,"funds":0,"trust":0,"competence":0,"likeability":0}}]}`,
      user: b,
    }),
  );

  return r;
}

export { j };

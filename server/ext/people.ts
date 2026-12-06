import { z } from 'zod';
import { callJson } from '../ai';
import type { RouteFn } from './index';

/** Routes for citizens, delivery and the story director, under /api/ext/people/... */

const str = (d = '') => z.string().catch(d);

const citizensSchema = z.object({
  updates: z
    .array(z.object({ id: z.coerce.string(), text: z.coerce.string().min(8) }))
    .min(1),
});

const eventsSchema = z.object({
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

const CITIZENS_SYSTEM = `You are part of "Mandate", a serious, grounded political simulation. Five ordinary, fictional citizens are followed through the whole game. Each year you write one short update for each of them on how the year went for them.

Voice: each person speaks for themselves in the first person ("we" for the retired couple). Plain, specific, a little tired or wry, the way people talk to a neighbour. No speeches, no slogans, no policy jargon, no party talk. They worry about rent, wages, waiting lists, jobs, bills and time. Keep the register of the country and the person's age and work, and use the spelling and currency of the country in "country".

Rules:
- 2 or 3 sentences, about 25 to 55 words in total.
- Use only the numbers and facts supplied. Never invent figures, dates or policies.
- Say what actually changed for them this year (their "drivers" and "life_events"). Name a decision or event from "possibly_relevant" only if it plausibly touched their life, and name it plainly (for example "the housing budget") rather than quoting a summary. If nothing in the list fits, blame what moved: prices, rent, the economy, the hospital queue.
- A "life_event" must show in the text: emigrated (write from abroad, short, mixed feelings), returned (home again), lost_business (the sting, the money left), bought_home (relief and worry), lost_job, found_job, graduated, raise, turned_on_you (they have stopped believing the government), backs_you.
- Fair to every side: they may be right or wrong about who is to blame, and they do not praise or attack any party by name.
- Return an update for every citizen id supplied. Vary the openings. Do not reuse wording from "avoid_repeating".`;

const EVENTS_SYSTEM = `You are part of "Mandate", a serious, grounded political simulation. Write the events that have just hit the country this year. The engine has already chosen the event kinds and severities; you make them concrete, local and believable (real place names, plausible companies or unions, specific numbers, no real company named in a damaging way).

Use the spelling and currency conventions of the country in context.

Voice: write as a sharp political journalist would. Titles are real newspaper headlines: max 9 words, active verbs, no colons unless a quote, no puns. Descriptions are 2 or 3 sentences: what happened and why it matters now. Each event has exactly 3 response choices, each with a short label (max 6 words) and a one-sentence detail describing the trade-off. Choices must be genuinely different and none obviously correct.

Some events carry a "beat": a storyline the game is tracking (a delivery failure, a rival's rise, a growing scandal, a coalition partner losing patience, or an old decision coming back). For those:
- Continue the story using only the "facts" given. Name the earlier decision, person or programme exactly as given, and say how long ago it was.
- For a returning decision, open with the time that has passed and the decision by name ("Three years after the carbon tax was scrapped, ...") and say what has happened since using only the facts supplied.
- For a delivery problem, say plainly what was promised, what went wrong and who is using it against the government. Do not invent causes beyond the facts.
- Fictional politicians only; never name a real living politician. Do not assign blame to a party or ideology; describe results.
- Do not invent additional past decisions. "past_choices" lists what the player has really done; you may refer to those by name.

Avoid repeating: do not reuse the titles or wording in "avoid_repeating". Make each event feel different from recent ones.`;

export function register(route: RouteFn) {
  route('/people/citizens', async (b) =>
    callJson({
      task: 'citizens',
      tier: 'fast',
      schema: citizensSchema,
      system: CITIZENS_SYSTEM,
      shape: `{"updates":[{"id":"cit-nurse","text":""}]}`,
      user: b,
    }),
  );

  route('/people/events', async (b) =>
    callJson({
      task: 'story-events',
      tier: 'fast',
      schema: eventsSchema,
      system: EVENTS_SYSTEM,
      shape: `{"events":[{"kind":"echo the kind given","title":"","description":"","choices":[{"label":"","detail":""}]}]}`,
      user: b,
    }),
  );
}

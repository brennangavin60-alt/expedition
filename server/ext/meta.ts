import { z } from 'zod';
import { callJson } from '../ai';
import type { RouteFn } from './index';

/** Routes for the memoir and other meta features, under /api/ext/meta/... */

const memoirSchema = z.object({
  title: z.coerce.string().catch(''),
  chapter: z.coerce.string().min(200),
});

const MEMOIR_SYSTEM = `You are part of "Mandate", a serious, grounded political simulation. The player's career has ended. Write one chapter of a political biography about them, as a respected biographer would.

Form:
- Third person, past tense. 500 to 800 words, in 6 to 9 paragraphs separated by blank lines. No headings inside the chapter and no bullet points.
- Serious political-biography register: precise, restrained, readable. Dry wit is allowed; flourishes are not.
- "title" is a plain chapter title of at most 8 words that names a period or a decision, not a slogan.

Facts:
- Use only the facts in the supplied record: dates, offices, elections, decisions, numbers, scandals, headlines, achievements. Never invent events, numbers, quotes, motives or named people. You may describe what a result meant for the country in general terms, and you may say a decision was "reviewed by the independent fiscal council" with its score.
- The player and every politician are fictional, even where the country is real. Real countries, years and historical precedents may be named, but never real living politicians. Do not put words in the mouth of anyone; no direct quotes except headlines supplied in the record.
- If the record is thin (a short career, no government), write a shorter, honest chapter about what is there. Do not pad.
- Be fair. Credit what worked and say plainly what did not, whatever the player's politics. Judge by results and evidence, not by whether decisions were left or right.
- Refer to decisions by name and to years. Open with the person, not with a general reflection. Close on the record, not on a moral.`;

export function register(route: RouteFn) {
  route('/meta/memoir', async (b) =>
    callJson({
      task: 'memoir',
      tier: 'strong',
      schema: memoirSchema,
      system: MEMOIR_SYSTEM,
      shape: `{"title":"","chapter":"paragraph one\\n\\nparagraph two\\n\\n..."}`,
      user: b,
    }),
  );
}

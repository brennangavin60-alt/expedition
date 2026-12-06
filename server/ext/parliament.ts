import { z } from 'zod';
import { callJson } from '../ai';
import { GROUPS, INDICATORS } from '../schemas';
import type { RouteFn } from './index';

const STYLE = `You are part of "Mandate", a serious, grounded political simulation. Use the spelling of the country in the context and its exact local political titles. All characters are fictional; never put words in the mouths of real living politicians.`;

const dir = z.enum(['up', 'down', 'flat']).catch('flat');
const size = z.enum(['small', 'moderate', 'large']).catch('small');

const whatIfSchema = z.object({
  summary: z.string().catch(''),
  confidence: z.enum(['low', 'medium', 'high']).catch('low'),
  indicators: z
    .array(z.object({ indicator: z.enum(INDICATORS), direction: dir, size, note: z.coerce.string().catch('') }))
    .catch([])
    .transform((a) => a.slice(0, 8)),
  groups: z
    .array(z.object({ group: z.enum(GROUPS), direction: dir, size, note: z.coerce.string().catch('') }))
    .catch([])
    .transform((a) => a.slice(0, 6)),
  risks: z
    .array(z.coerce.string())
    .catch([])
    .transform((a) => a.slice(0, 4)),
});

const reactionSchema = z.object({ line: z.string().min(2).max(300) });

const adviceSchema = z.object({
  advice: z
    .array(z.object({ key: z.coerce.string(), stance: z.enum(['support', 'caution', 'oppose']).catch('caution'), line: z.coerce.string().catch('') }))
    .catch([])
    .transform((a) => a.slice(0, 12)),
});

/** Routes for the parliament and cabinet feature, under /api/ext/parliament/... */
export function register(route: RouteFn) {
  route('/parliament/whatif', async (b) =>
    callJson({
      task: 'parliament-whatif',
      tier: 'fast',
      schema: whatIfSchema,
      system: `${STYLE}
You are the Treasury's modelling unit giving the head of government a quick preview of this year's package before it is signed. This is an estimate, not a forecast.
- summary: two plain sentences on what the package will mostly do over three years and what it risks.
- indicators: one entry per indicator the package moves noticeably (skip the rest). direction is up, down or flat for the indicator's own value (not good or bad). size is small, moderate or large over three years. note: one short sentence with the mechanism. The "engine" field holds the simulator's own projection; agree with it unless you can say specifically why it misses something, and say so in the note.
- groups: up to five voter groups (young, pensioners, farmers, business, public_sector, renters, homeowners, students) that clearly gain (up) or lose (down) approval of the government. One short sentence each.
- risks: up to three delivery or political risks, one sentence each. Mention delivery risk when a decision needs new state capacity.
- confidence: low, medium or high. Use low when decisions are vague or untested. Do not quote statistics you are not sure of.`,
      shape: `{"summary":"","confidence":"low","indicators":[{"indicator":"deficit","direction":"up","size":"small","note":""}],"groups":[{"group":"renters","direction":"up","size":"moderate","note":""}],"risks":[""]}`,
      user: b,
      temperature: 0.4,
    }),
  );

  route('/parliament/reaction', async (b) =>
    callJson({
      task: 'parliament-reaction',
      tier: 'fast',
      schema: reactionSchema,
      system: `${STYLE}
A backbench MP in the head of government's own party answers a whip's approach before an important vote. Write ONE line of speech in the MP's own voice (see "rebel": personality, voice, faction). Rules:
- 8 to 28 words. Plain, specific, a real person talking in the lobby, not a speech.
- Match the "outcome": won = agrees, with a condition or a warning; refused = turns the offer down and says why; softened = still not convinced but will not vote against; removed = defiant after losing the whip.
- "action" is what the player did: deal (promised something), concession (watered the package down), capital (called in a favour), whip (threatened to remove the whip).
- Refer to the package only in general terms from "package". No clichés, no invented statistics, no exclamation marks. Do not repeat the lines in "avoid_repeating".`,
      shape: `{"line":""}`,
      user: b,
      temperature: 0.9,
    }),
  );

  route('/parliament/cabinet-line', async (b) =>
    callJson({
      task: 'cabinet-line',
      tier: 'fast',
      schema: reactionSchema,
      system: `${STYLE}
A cabinet reshuffle has just happened. Write ONE line the minister ("minister": personality, voice, faction) says on the spot, in their own voice. Rules:
- 6 to 22 words. A real person reacting at the cabinet table or on the way out, not a statement.
- "kind": appointed = taking the post (pleased, wary, or already setting a condition); sacked = leaving it (hurt, cold, or quietly threatening). Their "loyalty" (0-100) and "ambition" (0-100) colour the tone.
- Mention the department by name only if natural. No clichés, no invented statistics, no exclamation marks.`,
      shape: `{"line":""}`,
      user: b,
      temperature: 0.9,
    }),
  );

  route('/parliament/cabinet-advice', async (b) =>
    callJson({
      task: 'cabinet-advice',
      tier: 'fast',
      schema: adviceSchema,
      system: `${STYLE}
The cabinet meets before the head of government signs this year's package ("package"). Each minister in "ministers" gives their advice in ONE short line, in their own voice, from their department's point of view.
- 8 to 24 words each. Specific to the package and their department. Plain speech, not a briefing note.
- "stance": support, caution or oppose, consistent with their "lean" (how far the package is from their own views) and "loyalty".
- Use only figures given in the context. No clichés, no exclamation marks. Return one entry per minister with the same "key".`,
      shape: `{"advice":[{"key":"finance","stance":"caution","line":""}]}`,
      user: b,
      temperature: 0.7,
    }),
  );
}

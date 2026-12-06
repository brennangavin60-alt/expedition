import { z } from 'zod';
import { callJson } from '../ai';
import type { RouteFn } from './index';

const noteSchema = z.object({ note: z.string().min(20).max(900) });

const NOTE_SYSTEM = `You are a senior Treasury civil servant writing a short private note to the head of government on the long-run outlook.
Voice: dry, precise, understated. Short sentences. You state what the numbers say and what they depend on, never what the minister should want. No advocacy for any party or ideology.
Rules for this note:
- 3 to 5 sentences, under 110 words, no headings, no lists.
- Use only the figures supplied in "outlook". Do not invent statistics, dates, studies or comparisons with real countries.
- Name the one or two settings in "drivers" that matter most, in plain words.
- Say plainly which results look fine now and fade later, if the data show that.
- Say what is uncertain: the ranges are 10th to 90th percentile of simulated futures.
- Do not use phrases like "it is worth noting", "going forward" or "moving forward".`;

const NOTE_SHAPE = `{"note":"Debt looks manageable for the first three years. By 2045 ..."}`;

/** Routes for the economy feature, under /api/ext/economy/... */
export function register(route: RouteFn) {
  route('/economy/outlook-note', async (body) => {
    const outlook = {
      country: String(body.country ?? '').slice(0, 60),
      horizon_years: Number(body.horizon) || 20,
      flags: Array.isArray(body.flags) ? body.flags.slice(0, 6).map((f: any) => ({ tone: String(f.tone ?? ''), title: String(f.title ?? '').slice(0, 160), detail: String(f.detail ?? '').slice(0, 400), drivers: Array.isArray(f.drivers) ? f.drivers.slice(0, 3).map((d: unknown) => String(d).slice(0, 200)) : [] })) : [],
      numbers: typeof body.numbers === 'object' && body.numbers ? body.numbers : {},
    };
    return callJson({
      task: 'economy.outlook-note',
      tier: 'fast',
      cache: true,
      system: NOTE_SYSTEM,
      user: { outlook, avoid_repeating: Array.isArray(body.avoid_repeating) ? body.avoid_repeating.slice(0, 4) : [] },
      schema: noteSchema,
      shape: NOTE_SHAPE,
    });
  });
}

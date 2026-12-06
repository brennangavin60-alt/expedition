import crypto from 'node:crypto';
import OpenAI from 'openai';
import type { z } from 'zod';
import { FAIRNESS_RULES, WRITING_RULES } from './style';

export type Tier = 'fast' | 'strong';

const MODELS: Record<Tier, string> = {
  fast: process.env.MANDATE_FAST_MODEL || 'gpt-5.4-mini',
  strong: process.env.MANDATE_STRONG_MODEL || 'gpt-5.5',
};
const FALLBACK_MODEL = process.env.MANDATE_FALLBACK_MODEL || 'gpt-4.1-mini';

let client: OpenAI | null = null;
function getClient(): OpenAI {
  if (!process.env.OPENAI_API_KEY) throw new AiError('The server has no OPENAI_API_KEY configured.', 503);
  // retries are handled below (and once more by the browser), so the SDK must not add its own
  client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0 });
  return client;
}

/** Per-attempt limits; kept below the browser's own timeouts (22s / 45s). */
const ATTEMPT_MS: Record<Tier, number> = { fast: 18_000, strong: 40_000 };
const SLOW_MS = 8_000;

/** Session tallies, exposed on /api/health for the settings page. */
export const stats = { calls: 0, ok: 0, failed: 0, slow: 0, cacheHits: 0 };

export class AiError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

// ---- small LRU cache for repeatable calls
const CACHE_MAX = 400;
const CACHE_TTL = 60 * 60 * 1000;
const cache = new Map<string, { at: number; value: unknown }>();
function cacheGet(key: string) {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (Date.now() - hit.at > CACHE_TTL) {
    cache.delete(key);
    return undefined;
  }
  cache.delete(key);
  cache.set(key, hit);
  return hit.value;
}
function cacheSet(key: string, value: unknown) {
  cache.set(key, { at: Date.now(), value });
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
}

export interface JsonCall<S extends z.ZodTypeAny> {
  task: string;
  tier: Tier;
  system: string;
  user: unknown;
  schema: S;
  cache?: boolean;
  /** extra lines appended to the system prompt describing the JSON shape */
  shape: string;
  temperature?: number;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '');
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error('Response was not JSON');
  }
}

async function complete(model: string, tier: Tier, messages: OpenAI.Chat.ChatCompletionMessageParam[]): Promise<string> {
  const isReasoning = /^gpt-5|^o\d/.test(model);
  const res = await getClient().chat.completions.create(
    {
      model,
      messages,
      response_format: { type: 'json_object' },
      ...(isReasoning ? { reasoning_effort: (tier === 'strong' ? 'low' : 'none') as 'low' } : { temperature: 0.8 }),
    },
    { timeout: ATTEMPT_MS[tier] },
  );
  return res.choices[0]?.message?.content ?? '';
}

/** Calls the model for strict JSON, validates it, and retries once with the validation error if it fails. */
export async function callJson<S extends z.ZodTypeAny>(call: JsonCall<S>): Promise<z.infer<S>> {
  const userText = typeof call.user === 'string' ? call.user : JSON.stringify(call.user);
  const key = call.cache ? crypto.createHash('sha256').update(`${call.task}|${call.tier}|${call.system}|${userText}`).digest('hex') : '';
  if (key) {
    const hit = cacheGet(key);
    if (hit) {
      stats.cacheHits++;
      return hit as z.infer<S>;
    }
  }
  stats.calls++;
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: 'system', content: `${call.system}\n\n${FAIRNESS_RULES}\n\n${WRITING_RULES}\n\nRespond with a single JSON object only, no prose outside it. Shape:\n${call.shape}` },
    { role: 'user', content: userText },
  ];
  let lastError = '';
  const started = Date.now();
  for (let attempt = 0; attempt < 2; attempt++) {
    let text = '';
    const t0 = Date.now();
    try {
      text = await complete(MODELS[call.tier], call.tier, messages);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // a quick rejection (unknown model, bad params) gets one try on the plain model;
      // a timeout does not, or the player would wait twice as long
      if (Date.now() - t0 > ATTEMPT_MS[call.tier] * 0.5 || Date.now() - started > ATTEMPT_MS[call.tier]) {
        stats.failed++;
        console.warn(`[ai] ${call.task} gave up after ${Date.now() - started}ms: ${msg}`);
        throw new AiError(`AI request failed: ${msg}`, 504);
      }
      try {
        text = await complete(FALLBACK_MODEL, call.tier, messages);
      } catch {
        stats.failed++;
        console.warn(`[ai] ${call.task} failed on both models: ${msg}`);
        throw new AiError(`AI request failed: ${msg}`);
      }
    }
    try {
      const parsed = call.schema.safeParse(extractJson(text));
      if (parsed.success) {
        if (key) cacheSet(key, parsed.data);
        const ms = Date.now() - started;
        stats.ok++;
        if (ms > SLOW_MS) {
          stats.slow++;
          console.warn(`[ai] SLOW ${call.task} ${call.tier} ${ms}ms${attempt ? ' (after a validation retry)' : ''}`);
        } else console.log(`[ai] ${call.task} ${call.tier} ok ${ms}ms${attempt ? ' (retry)' : ''}`);
        return parsed.data;
      }
      lastError = parsed.error.issues
        .slice(0, 6)
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ');
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'invalid JSON';
    }
    // only repair the JSON if there is time left inside the browser's budget
    if (Date.now() - started > ATTEMPT_MS[call.tier] * 0.5) break;
    messages.push({ role: 'assistant', content: text.slice(0, 6000) }, { role: 'user', content: `That JSON failed validation (${lastError}). Return the corrected JSON object only, matching the shape exactly.` });
  }
  stats.failed++;
  console.warn(`[ai] ${call.task} failed validation: ${lastError}`);
  throw new AiError(`AI returned invalid data: ${lastError}`);
}

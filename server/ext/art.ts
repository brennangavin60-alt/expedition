import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import OpenAI from 'openai';
import { Router } from 'express';
import { AiError } from '../ai';
import type { RouteFn } from './index';

/** AI portraits of fictional people and newspaper photos, cached on disk, under /api/ext/art/... */

const DIR = path.resolve(process.cwd(), '.cache/art');
const MODEL = process.env.MANDATE_IMAGE_MODEL || 'gpt-image-2';
const TIMEOUT_MS = 60_000;
const MAX_IMAGES = 150;
const MAX_CONCURRENT = 2;

let client: OpenAI | null = null;
function getClient(): OpenAI {
  if (!process.env.OPENAI_API_KEY) throw new AiError('Image generation is not configured on the server.', 503);
  client ??= new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0 });
  return client;
}

let generated = 0;
let running = 0;
const waiting: (() => void)[] = [];
const inflight = new Map<string, Promise<void>>();

async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await fn();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

const clean = (v: unknown, max = 60) => (typeof v === 'string' ? v.replace(/[^\p{L}\p{N} ,.'&-]/gu, '').trim().slice(0, max) : '');
const hashOf = (o: unknown) => crypto.createHash('sha1').update(JSON.stringify(o)).digest('hex');
const fileOf = (hash: string) => path.join(DIR, `${hash}.png`);

async function ensure(hash: string, prompt: string): Promise<void> {
  if (fs.existsSync(fileOf(hash))) return;
  let job = inflight.get(hash);
  if (!job) {
    job = slot(async () => {
      if (generated >= MAX_IMAGES) throw new AiError('The image budget for this server session is used up.', 503);
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
      try {
        const res = await getClient().images.generate({ model: MODEL, prompt, size: '1024x1024', quality: 'low', n: 1 } as any, { signal: ctrl.signal });
        const b64 = (res as { data?: { b64_json?: string }[] }).data?.[0]?.b64_json;
        if (!b64) throw new AiError('The image service returned no image.', 502);
        await fs.promises.mkdir(DIR, { recursive: true });
        await fs.promises.writeFile(fileOf(hash), Buffer.from(b64, 'base64'));
        generated++;
      } catch (err) {
        if (err instanceof AiError) throw err;
        console.error(`[art] generation failed: ${(err as { status?: number })?.status ?? ''} ${(err as Error)?.message?.slice(0, 160)}`);
        throw new AiError('Could not generate the image.', 503);
      } finally {
        clearTimeout(timer);
      }
    }).finally(() => inflight.delete(hash));
    inflight.set(hash, job);
  }
  await job;
}

const KINDS: Record<string, string> = {
  politician: 'a politician',
  journalist: 'a journalist',
  citizen: 'an ordinary member of the public',
  minister: 'a government minister',
  foreign_leader: 'a foreign head of government',
};

function portraitPrompt(b: Record<string, unknown>): string {
  const kind = KINDS[String(b.kind)] ?? KINDS.citizen;
  const age = Number.isFinite(Number(b.age)) && Number(b.age) > 0 ? ` around ${Math.round(Number(b.age) / 5) * 5} years old` : '';
  const gender = b.gender === 'woman' ? ' woman' : b.gender === 'man' ? ' man' : ' person';
  const role = clean(b.role) ? `, working as: ${clean(b.role)}` : '';
  const country = clean(b.country) ? ` Appearance and clothing should fit someone from ${clean(b.country)}.` : '';
  return `A black-and-white studio head-and-shoulders press photograph of ${kind}${age}${gender}${role}.${country} Ordinary, believable, entirely fictional person, facing the camera with a natural expression, soft side lighting, plain mid-grey background. No text, no logos, no flags, no watermark. Must not resemble any real public figure.`;
}

function photoPrompt(topic: string): string {
  return `A black-and-white documentary newspaper photograph illustrating this news story: "${topic}". Show the scene only: places, objects, crowds seen from a distance. No identifiable faces in close-up, no text, no signs with words, no logos, no flags. Grainy photojournalism look, high contrast.`;
}

const reply = (hash: string) => ({ url: `/api/ext/art/file/${hash}` });

export function register(route: RouteFn) {
  route('/art/portrait', async (b) => {
    const kind = String(b.kind);
    if (!(kind in KINDS)) throw new AiError('Unknown portrait kind.', 400);
    const seed = clean(b.seed, 80);
    if (!seed) throw new AiError('A seed is required.', 400);
    const prompt = portraitPrompt(b);
    const hash = hashOf({ t: 'portrait', seed, prompt });
    await ensure(hash, prompt);
    return reply(hash);
  });
  route('/art/photo', async (b) => {
    const topic = clean(b.topic, 200);
    if (!topic) throw new AiError('A topic is required.', 400);
    const hash = hashOf({ t: 'photo', topic: topic.toLowerCase(), seed: clean(b.seed, 80) });
    await ensure(hash, photoPrompt(topic));
    return reply(hash);
  });
}

/** Cached image files, mounted ahead of the rate limiter because a screen may load many at once. */
export function artFiles(): Router {
  const r = Router();
  r.get('/:hash', (req, res) => {
    const hash = req.params.hash;
    if (!/^[0-9a-f]{40}$/.test(hash) || !fs.existsSync(fileOf(hash))) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.type('png').sendFile(fileOf(hash), { dotfiles: 'allow' });
  });
  return r;
}

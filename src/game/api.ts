import { getSettings, useUsage } from './settings';

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const DEV = Boolean(import.meta.env?.DEV);
const SLOW_MS = 8000;

/** Routes that do heavy reasoning get longer before we give up on them. */
const LONG = /^\/(gov\/(analyse|preflight|ai-year)|legacy|memoir|world\/(custom-country|enrich)|ext\/(manifesto|elections))/;
const timeoutFor = (path: string) => (LONG.test(path) ? 45_000 : 22_000);

/**
 * Demo responses, registered by the demo module. Return undefined to fall through to the
 * caller's offline fallback.
 */
type DemoResolver = (path: string, body: any) => unknown | undefined | Promise<unknown | undefined>;
let demoResolver: DemoResolver | null = null;
export const setDemoResolver = (fn: DemoResolver) => (demoResolver = fn);
export const isDemo = () => getSettings().demo;

async function once<T>(path: string, body: unknown, signal: AbortSignal | undefined, timeout: number): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new DOMException('timeout', 'TimeoutError')), timeout);
  const onAbort = () => ctrl.abort(signal?.reason);
  signal?.addEventListener('abort', onAbort);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctrl.signal });
  } catch {
    throw new ApiError(ctrl.signal.aborted && !signal?.aborted ? 'The AI took too long to answer.' : 'Could not reach the game server.', 0);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

/**
 * POST to an AI route on our own backend. The API key never leaves the server.
 * Times out, retries once on a timeout, network error or server error, then throws so the
 * caller's fallback takes over. In demo mode no request is made at all.
 */
export async function api<T>(path: string, body: unknown, opts: { signal?: AbortSignal; timeout?: number } = {}): Promise<T> {
  const usage = useUsage.getState();
  if (isDemo()) {
    usage.bump('demo');
    const hit = await demoResolver?.(path, body);
    // a short pause so loading states read naturally
    await new Promise((r) => setTimeout(r, 350 + Math.random() * 400));
    if (hit !== undefined) return structuredClone(hit) as T;
    throw new ApiError('Demo mode: no recorded response for this request.', 0);
  }
  usage.bump('calls', path);
  const timeout = opts.timeout ?? timeoutFor(path);
  const started = performance.now();
  try {
    let out: T;
    try {
      out = await once<T>(path, body, opts.signal, timeout);
    } catch (e) {
      // 4xx other than rate limits will fail the same way again
      if (opts.signal?.aborted || (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429)) throw e;
      if (DEV) console.warn(`[ai] ${path} failed, retrying once:`, (e as Error).message);
      // the retry gets a shorter leash so the worst case stays bounded
      out = await once<T>(path, body, opts.signal, Math.round(timeout * 0.6));
    }
    const ms = performance.now() - started;
    if (ms > SLOW_MS) {
      usage.bump('slow');
      if (DEV) console.warn(`[ai] slow call ${path}: ${Math.round(ms)}ms`);
    }
    return out;
  } catch (e) {
    usage.bump('failures');
    if (DEV) console.error(`[ai] ${path} failed after retry:`, (e as Error).message);
    throw e;
  }
}

/** Runs an AI call and falls back to offline content if it fails, so the game never stalls. */
export async function withFallback<T>(fn: () => Promise<T>, fallback: () => T, onError?: (e: unknown) => void): Promise<{ data: T; offline: boolean }> {
  try {
    return { data: await fn(), offline: false };
  } catch (e) {
    useUsage.getState().bump('fallbacks');
    if (DEV) console.warn('[ai] using fallback:', e instanceof Error ? e.message : e);
    onError?.(e);
    return { data: fallback(), offline: true };
  }
}

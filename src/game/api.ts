export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** POST to an AI route on our own backend. The API key never leaves the server. */
export async function api<T>(path: string, body: unknown, opts: { signal?: AbortSignal } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: opts.signal,
    });
  } catch {
    throw new ApiError('Could not reach the game server.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

/** Runs an AI call and falls back to offline content if it fails, so the game never stalls. */
export async function withFallback<T>(fn: () => Promise<T>, fallback: () => T, onError?: (e: unknown) => void): Promise<{ data: T; offline: boolean }> {
  try {
    return { data: await fn(), offline: false };
  } catch (e) {
    console.warn('[ai] falling back', e);
    onError?.(e);
    return { data: fallback(), offline: true };
  }
}

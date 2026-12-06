import path from 'node:path';
import fs from 'node:fs';
import express, { type NextFunction, type Request, type Response } from 'express';
import { aiRoutes } from './routes';
import { extRoutes, artFiles } from './ext';
import { stats } from './ai';

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '600kb' }));

// Basic per-IP rate limiting: a short burst window and a longer hourly budget.
const WINDOWS = [
  { ms: 60_000, max: Number(process.env.RATE_PER_MINUTE || 40) },
  { ms: 60 * 60_000, max: Number(process.env.RATE_PER_HOUR || 600) },
];
const hits = new Map<string, number[]>();
function rateLimit(req: Request, res: Response, next: NextFunction) {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < WINDOWS[WINDOWS.length - 1].ms);
  for (const w of WINDOWS) {
    const n = list.filter((t) => now - t < w.ms).length;
    if (n >= w.max) {
      const retry = Math.ceil(w.ms / 1000);
      res.setHeader('Retry-After', String(retry));
      res.status(429).json({ error: 'Too many AI requests. Take a breath and try again shortly.' });
      return;
    }
  }
  list.push(now);
  hits.set(ip, list);
  next();
}
setInterval(() => {
  const cutoff = Date.now() - WINDOWS[WINDOWS.length - 1].ms;
  for (const [ip, list] of hits) if (!list.some((t) => t > cutoff)) hits.delete(ip);
}, 10 * 60_000).unref();

app.get('/api/health', (_req, res) => {
  // never echo the key or any part of it; only whether one is configured
  res.json({ ok: true, ai: Boolean(process.env.OPENAI_API_KEY), stats });
});
// feature routes live in server/ext/*, one file per feature, mounted under /api/ext
app.use('/api/ext/art/file', artFiles());
app.use('/api/ext', rateLimit, extRoutes());
app.use('/api', rateLimit, aiRoutes());

const dist = path.resolve(process.cwd(), 'dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

// In dev the API sits behind Vite's proxy on its own port; hosts often set PORT for the web server, so ignore it there.
const port = Number(process.env.API_PORT || (process.env.NODE_ENV === 'production' ? process.env.PORT || 8080 : 8787));
app.listen(port, () => console.log(`[mandate] api listening on :${port}${process.env.OPENAI_API_KEY ? '' : ' (no OPENAI_API_KEY: AI features will use offline fallbacks)'}`));

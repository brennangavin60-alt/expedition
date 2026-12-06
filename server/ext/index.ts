import { Router, type Request, type Response } from 'express';
import { AiError } from '../ai';
import * as economy from './economy';
import * as parliament from './parliament';
import * as people from './people';
import * as elections from './elections';
import * as media from './media';
import * as world from './world';
import * as meta from './meta';
import * as art from './art';

export { artFiles } from './art';

export type Handler = (body: any) => Promise<unknown>;
export type RouteFn = (path: string, handler: Handler) => void;

/** Feature routes, mounted at /api/ext. Each feature module owns its own paths, e.g. /economy/outlook. */
export function extRoutes(): Router {
  const r = Router();
  const route: RouteFn = (path, handler) => {
    r.post(path, async (req: Request, res: Response) => {
      try {
        res.json(await handler(req.body ?? {}));
      } catch (err) {
        const status = err instanceof AiError ? err.status : 500;
        const message = err instanceof Error ? err.message : 'Unknown error';
        console.error(`[ext] ${path}: ${message}`);
        res.status(status).json({ error: message });
      }
    });
  };
  for (const m of [economy, parliament, people, elections, media, world, meta, art]) m.register(route);
  return r;
}

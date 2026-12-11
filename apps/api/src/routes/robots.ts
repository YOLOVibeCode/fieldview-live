/**
 * robots.txt for the API host (api.fieldview.live and every other API host).
 *
 * The API is not a website: nothing on it should be crawled or indexed.
 * Mounted before every other router so no auth or rate limiter sits in front.
 */

import express, { type Request, type Response, type Router } from 'express';

export const API_ROBOTS_TXT = 'User-agent: *\nDisallow: /\n';

export function createRobotsRouter(): Router {
  const router = express.Router();
  router.get('/robots.txt', (_req: Request, res: Response) => {
    res.status(200).type('text/plain').set('Cache-Control', 'public, max-age=86400').send(API_ROBOTS_TXT);
  });
  return router;
}

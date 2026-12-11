import { readFileSync } from 'node:fs';
import path from 'node:path';

import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { API_ROBOTS_TXT, createRobotsRouter } from '../robots';

/** Same front-of-stack middleware the server runs before its routes. */
function appLikeServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: ['https://fieldview.live'], credentials: true, optionsSuccessStatus: 200 }));
  app.use(express.json());
  app.use('/', createRobotsRouter());
  return app;
}

describe('API robots.txt', () => {
  it('tells every crawler to stay out, as plain text', async () => {
    const res = await request(appLikeServer()).get('/robots.txt').set('Host', 'api.fieldview.live');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
    expect(res.text).toBe('User-agent: *\nDisallow: /\n');
    expect(API_ROBOTS_TXT).toBe(res.text);
  });

  it('answers on any API host without auth or cookies', async () => {
    for (const host of ['api.fieldview.live', 'api-uat.fieldview.live', 'api-production.up.railway.app']) {
      const res = await request(appLikeServer()).get('/robots.txt').set('Host', host);
      expect(res.status).toBe(200);
      expect(res.text).toContain('Disallow: /');
    }
  });

  it('is mounted before every other router in the server, so no auth or rate limit sits in front', () => {
    const server = readFileSync(path.resolve(__dirname, '../../server.ts'), 'utf8');
    const firstRoute = server.search(/app\.use\('\/(api)?/);
    const robots = server.indexOf("app.use('/', createRobotsRouter())");
    expect(robots).toBeGreaterThan(-1);
    // Only the Twilio webhook router (path-scoped to /api/webhooks) is mounted earlier.
    const before = server.slice(0, robots).match(/app\.use\('[^']*'/g) ?? [];
    expect(before).toEqual(["app.use('/api/webhooks'"]);
    expect(firstRoute).toBeLessThanOrEqual(robots);
  });
});

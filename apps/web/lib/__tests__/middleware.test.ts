// @vitest-environment node
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

import { config, middleware } from '../../middleware';

function robotsHeader(url: string): string | null {
  return middleware(new NextRequest(url)).headers.get('x-robots-tag');
}

describe('middleware X-Robots-Tag', () => {
  it('marks team and kid game pages noindex, nofollow on every host', () => {
    for (const host of ['https://fieldview.live', 'https://www.fieldview.live', 'https://uat.fieldview.live', 'http://localhost:4300']) {
      for (const p of ['/direct/tchs', '/direct/tchs/soccer-20261212', '/lite/tchs', '/watch/denton/diablos/ABC', '/stream/tok', '/play/pid', '/game/123', '/tchs', '/denton/diablos']) {
        expect(robotsHeader(`${host}${p}`), `${host}${p}`).toBe('noindex, nofollow');
      }
    }
  });

  it('leaves the home, schools, guide, sign-up and policy pages indexable', () => {
    for (const p of ['/', '/schools', '/coaches', '/coaches/one-game-night', '/guides/how-to-live-stream-youth-sports', '/owners/register', '/privacy', '/terms', '/sms']) {
      expect(robotsHeader(`https://fieldview.live${p}`), p).toBeNull();
    }
  });

  it('runs on pages but not on Next assets, API routes or files', () => {
    const re = new RegExp(`^${config.matcher[0]}$`);
    expect(re.test('/direct/tchs')).toBe(true);
    expect(re.test('/denton/diablos')).toBe(true);
    expect(re.test('/_next/static/chunks/main.js')).toBe(false);
    expect(re.test('/api/health')).toBe(false);
    expect(re.test('/robots.txt')).toBe(false);
  });
});

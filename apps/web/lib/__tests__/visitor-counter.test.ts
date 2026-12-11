import { describe, expect, it } from 'vitest';

import {
  COUNTED_PATHS,
  COUNTER_DOMAINS,
  COUNTER_SCRIPT_SRC,
  COUNTER_WEBSITE_ID,
  counterBeforeSend,
  isCountedPath,
} from '../visitor-counter';

describe('visitor counter settings', () => {
  it('points at the Noctusoft counter and counts only the production domains', () => {
    expect(COUNTER_SCRIPT_SRC).toBe('https://pulse.noctusoft.com/p');
    expect(COUNTER_WEBSITE_ID).toBe('81844b34-3ac3-4571-a89c-b436e835c016');
    expect(COUNTER_DOMAINS.split(',')).toEqual(['fieldview.live', 'www.fieldview.live']);
  });

  it('counts the public marketing pages and coach sign-up', () => {
    for (const p of ['/', '/schools', '/guides/how-to-live-stream-youth-sports', '/privacy', '/terms', '/sms', '/owners/register']) {
      expect(isCountedPath(p), p).toBe(true);
    }
    expect(isCountedPath('/schools/')).toBe(true);
    expect(isCountedPath('/schools?utm_source=google')).toBe(true);
    expect(COUNTED_PATHS).toContain('/owners/register');
  });

  it("never counts children's game pages, sign-in or admin areas", () => {
    for (const p of [
      '/watch/abc',
      '/direct/acme-u12',
      '/lite/acme-u12',
      '/stream/abc',
      '/play/abc',
      '/game/123',
      '/acme/u12',
      '/tchs/varsity',
      '/owners/dashboard',
      '/superadmin',
      '/account',
      '/checkout/abc',
      '/login',
    ]) {
      expect(isCountedPath(p), p).toBe(false);
    }
    expect(isCountedPath(null)).toBe(false);
    expect(isCountedPath('')).toBe(false);
  });
});

describe('counterBeforeSend', () => {
  it('passes page views and events from counted pages', () => {
    const payload = { url: '/schools?utm_campaign=fieldview-coaches', website: 'x' };
    expect(counterBeforeSend('event', payload)).toBe(payload);
    const full = { url: 'https://fieldview.live/' };
    expect(counterBeforeSend('event', full)).toBe(full);
  });

  it('drops anything sent from a team page, even after in-app navigation from the home page', () => {
    expect(counterBeforeSend('event', { url: '/watch/abc' })).toBe(false);
    expect(counterBeforeSend('event', { url: 'https://fieldview.live/acme/u12' })).toBe(false);
    expect(counterBeforeSend('event', { name: 'signup-click' })).toBe(false);
  });
});

import { describe, expect, it, vi } from 'vitest';

vi.mock('../prisma', () => ({ prisma: {} }));

import { claimWatchLinkSend } from '../direct-watch-link';

const MIN = 60 * 1000;

describe('claimWatchLinkSend', () => {
  it('lets the first email go and holds repeats for five minutes', () => {
    const t0 = 1_000_000;
    expect(claimWatchLinkSend('ds-a', 'parent@example.com', t0)).toBe(true);
    expect(claimWatchLinkSend('ds-a', 'parent@example.com', t0 + 1 * MIN)).toBe(false);
    expect(claimWatchLinkSend('ds-a', 'PARENT@example.com ', t0 + 4 * MIN)).toBe(false);
    expect(claimWatchLinkSend('ds-a', 'parent@example.com', t0 + 5 * MIN)).toBe(true);
  });

  it('counts each stream and each address separately', () => {
    const t0 = 2_000_000;
    expect(claimWatchLinkSend('ds-b', 'one@example.com', t0)).toBe(true);
    expect(claimWatchLinkSend('ds-b', 'two@example.com', t0)).toBe(true);
    expect(claimWatchLinkSend('ds-c', 'one@example.com', t0)).toBe(true);
  });
});

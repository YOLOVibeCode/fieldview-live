import { describe, expect, it } from 'vitest';

import {
  MAGIC_LINK_GENERIC_MESSAGE,
  MagicLinkConsumeSchema,
  MagicLinkRequestSchema,
} from '../ownerMagicLink';

describe('MagicLinkRequestSchema', () => {
  it('lowercases the email', () => {
    const parsed = MagicLinkRequestSchema.parse({ email: 'Coach@Example.com' });
    expect(parsed.email).toBe('coach@example.com');
  });

  it('rejects an invalid email', () => {
    expect(MagicLinkRequestSchema.safeParse({ email: 'not-an-email' }).success).toBe(false);
  });
});

describe('MagicLinkConsumeSchema', () => {
  it('accepts a token', () => {
    expect(MagicLinkConsumeSchema.parse({ token: 'abc' })).toEqual({ token: 'abc' });
  });

  it('rejects an empty token', () => {
    expect(MagicLinkConsumeSchema.safeParse({ token: '' }).success).toBe(false);
  });
});

describe('MAGIC_LINK_GENERIC_MESSAGE', () => {
  it('does not say whether the email has an account', () => {
    expect(MAGIC_LINK_GENERIC_MESSAGE.toLowerCase()).toContain('if an account exists');
  });
});

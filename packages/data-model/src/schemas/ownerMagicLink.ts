import { z } from 'zod';

/** Same answer whether or not the email has an account. */
export const MAGIC_LINK_GENERIC_MESSAGE =
  'If an account exists with that email, you will receive a sign-in link shortly.';

export const OWNER_MAGIC_LINK_PATH = '/owners/magic-link';

export const MAGIC_LINK_EXPIRY_MINUTES = 15;
export const MAGIC_LINK_MAX_PER_EMAIL_PER_HOUR = 3;

export const MagicLinkRequestSchema = z.object({
  email: z.string().email('Please enter a valid email address').toLowerCase().trim(),
});

export type MagicLinkRequest = z.infer<typeof MagicLinkRequestSchema>;

export const MagicLinkConsumeSchema = z.object({
  token: z.string().min(1, 'Token is required').max(200),
});

export type MagicLinkConsume = z.infer<typeof MagicLinkConsumeSchema>;

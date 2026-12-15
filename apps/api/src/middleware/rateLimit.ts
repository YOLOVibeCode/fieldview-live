/**
 * Rate Limiting Middleware
 * 
 * Configures rate limits for different API endpoints.
 */

import type { Request } from 'express';
import rateLimit, { ipKeyGenerator, type Options } from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';

import { redisClient } from '../lib/redis';

/**
 * Create a rate limiter with specified options.
 * Uses Redis store in production, in-memory fallback for development.
 */
function createRateLimiter(options: Partial<Options>): ReturnType<typeof rateLimit> {
  const useRedis = process.env.REDIS_URL && process.env.NODE_ENV === 'production';
  
  const rateLimitOptions: Partial<Options> = {
    ...options,
  };
  
  if (useRedis) {
    // RedisStore for production - works across multiple instances
    // rate-limit-redis requires sendCommand function for ioredis
    rateLimitOptions.store = new RedisStore({
      // @ts-expect-error - rate-limit-redis types don't match ioredis call signature exactly
      sendCommand: (...args: string[]) => {
        return redisClient.call(...(args as [string, ...string[]])) as Promise<string | number | Buffer | null>;
      },
      prefix: 'rl:',
    });
  }
  // If not using Redis, default in-memory store is used
  
  return rateLimit(rateLimitOptions);
}

/**
 * SMS Rate Limit: 10 requests per phone per minute
 * Uses phone number from request body (From field) for key generation
 */
export const smsRateLimit = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 10,
  message: 'Too many SMS requests, please try again later.',
  keyGenerator: (req: Request) => {
    // Use phone number from request body for SMS endpoints
    const phone = (req.body as { From?: string })?.From || 'unknown';
    return `sms:${phone}`;
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Checkout Rate Limit: 5 requests per IP per minute
 */
export const checkoutRateLimit = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 5,
  message: 'Too many checkout requests, please try again later.',
  keyGenerator: (req: Request) => ipKeyGenerator(req.ip || 'unknown'),
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Access-link Rate Limit: 5 requests per IP per 15 minutes.
 * Each request can send an email, so keep it tight.
 */
export const accessLinkRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many access link requests, please try again later.',
  keyGenerator: (req: Request) => ipKeyGenerator(req.ip || 'unknown'),
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Watch Rate Limit: 20 requests per IP per minute
 */
export const watchRateLimit = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 20,
  message: 'Too many watch requests, please try again later.',
  keyGenerator: (req: Request) => ipKeyGenerator(req.ip || 'unknown'),
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Admin Rate Limit: 100 requests per IP per minute
 */
export const adminRateLimit = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 100,
  message: 'Too many admin requests, please try again later.',
  keyGenerator: (req: Request) => ipKeyGenerator(req.ip || 'unknown'),
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Live stream search: 10 per stream admin per minute.
 * Each request calls the owner's camera platform, so keep it modest.
 */
export const liveStreamSearchRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 10,
  message: 'Too many live stream searches, please wait a moment.',
  keyGenerator: (req: Request) => `live-streams:${req.admin?.slug ?? ipKeyGenerator(req.ip || 'unknown')}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Connecting a camera source: 5 attempts per owner per 15 minutes.
 * Each attempt is a real sign-in on the camera platform with the owner's password.
 */
export const cameraSourceConnectRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: 'Too many connection attempts, please try again later.',
  keyGenerator: (req: Request) =>
    `camera-connect:${(req as { ownerAccountId?: string }).ownerAccountId ?? ipKeyGenerator(req.ip || 'unknown')}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Asking for a phone link code (adding a phone, or a new code): 10 per owner account per
 * 15 minutes, room for a coach adding a few helpers at once.
 * Each new code brings a fresh set of tries, so codes cannot be asked for without limit.
 * The refusal has the shape of every other API error, so the page can show its message.
 */
export const coachTextLinkRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: {
    error: { code: 'RATE_LIMIT', message: 'Too many link attempts, please try again later.' },
  },
  keyGenerator: (req: Request) =>
    `coach-text-link:${(req as { ownerAccountId?: string }).ownerAccountId ?? ipKeyGenerator(req.ip || 'unknown')}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Inviting or re-inviting a co-owner: 10 per owner account per hour. Each one sends an email
 * to someone the coach typed in.
 */
export const ownerInviteRateLimit = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: {
    error: { code: 'RATE_LIMIT', message: 'Too many invitations, please try again later.' },
  },
  keyGenerator: (req: Request) =>
    `owner-invite:${(req as { ownerAccountId?: string }).ownerAccountId ?? ipKeyGenerator(req.ip || 'unknown')}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Asking for a password reset link: 5 per IP per 15 minutes. Each request can send an email.
 * (The service also allows 3 links per email per hour, without saying so to the caller.)
 */
export const passwordResetRequestRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: {
    error: { code: 'RATE_LIMIT', message: 'Too many password reset requests, please try again later.' },
  },
  keyGenerator: (req: Request) => `password-reset:${ipKeyGenerator(req.ip || 'unknown')}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Asking for an owner sign-in link: 5 per IP per 15 minutes.
 */
export const magicLinkRequestRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: {
    error: { code: 'RATE_LIMIT', message: 'Too many sign-in link requests, please try again later.' },
  },
  keyGenerator: (req: Request) => `magic-link:${ipKeyGenerator(req.ip || 'unknown')}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Using an owner sign-in link: 20 per IP per 15 minutes.
 */
export const magicLinkConsumeRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: {
    error: { code: 'RATE_LIMIT', message: 'Too many attempts, please try again later.' },
  },
  keyGenerator: (req: Request) => `magic-link-consume:${ipKeyGenerator(req.ip || 'unknown')}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Checking or using a password reset link: 20 per IP per 15 minutes.
 */
export const passwordResetTokenRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: {
    error: { code: 'RATE_LIMIT', message: 'Too many attempts, please try again later.' },
  },
  keyGenerator: (req: Request) => `password-reset-token:${ipKeyGenerator(req.ip || 'unknown')}`,
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Game event report: 6 per viewer per minute (~1 per 10s average)
 */
export const gameEventRateLimit = createRateLimiter({
  windowMs: 60 * 1000,
  max: 6,
  message: 'Too many event reports, please wait a moment.',
  keyGenerator: (req: Request) => {
    const viewerId = (req as { viewerId?: string }).viewerId || ipKeyGenerator(req.ip || 'unknown');
    return `game-event:${viewerId}`;
  },
  standardHeaders: true,
  legacyHeaders: false,
});

/**
 * Authentication Middleware
 * 
 * JWT authentication for owner endpoints.
 * Session authentication for admin endpoints (to be implemented).
 */

import type { Request, Response, NextFunction } from 'express';

import { ForbiddenError, UnauthorizedError } from '../lib/errors';
import { verifyToken } from '../lib/jwt';
import { findOwnerLogin } from '../lib/owner-login';
import { isOwnerLevel } from '../lib/owner-roles';

export interface AuthRequest extends Request {
  userId?: string;
  ownerAccountId?: string;
  /** The email of the login the token was issued to. One account can have several logins. */
  ownerEmail?: string;
  /** The OwnerUser the token was issued to. */
  ownerUserId?: string;
  /** That login's stored role (owner_admin, owner_manager, association_admin, association_operator). */
  ownerRole?: string;
  adminUserId?: string;
  role?: string;
}

/**
 * Owner JWT Authentication Middleware
 *
 * Validates the token, then checks the login it names is still active. A token lives for
 * days, so without that check a co-owner who was removed could keep acting until it expired.
 * Attaches the account, the login's email, its id and its role.
 */
export function requireOwnerAuth(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Bearer token required'));
  }

  const token = authHeader.substring(7); // Remove 'Bearer ' prefix

  // Verify token using JWT library directly (simpler for middleware)
  const payload = verifyToken(token);
  if (!payload) {
    return next(new UnauthorizedError('Invalid or expired token'));
  }

  void (async () => {
    try {
      const login = await findOwnerLogin(payload.email);
      // A removed, not-yet-accepted or moved login must not act on the account any more.
      if (!login || login.status !== 'active' || login.ownerAccountId !== payload.ownerAccountId) {
        return next(new UnauthorizedError('Invalid or expired token'));
      }

      req.ownerAccountId = payload.ownerAccountId;
      req.ownerEmail = payload.email;
      req.ownerUserId = login.id;
      req.ownerRole = login.role;
      next();
    } catch (error) {
      // Fail closed: if the login cannot be checked, the request does not go through.
      next(error);
    }
  })();
}

/**
 * Owner-only routes (payouts, prices, earnings, people). Use after requireOwnerAuth.
 * Managers can schedule games, set stream links and run the scoreboard, but not these.
 */
export function requireOwnerLevel(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): void {
  if (!isOwnerLevel(req.ownerRole)) {
    return next(new ForbiddenError('Only an owner of this account can do that'));
  }
  next();
}

/** Body fields that set what a viewer pays. Only an Owner may send them. */
const MONEY_FIELDS = ['paywallEnabled', 'priceInCents', 'paywallMessage', 'allowSavePayment', 'priceCents', 'accessMode'] as const;

/**
 * Routes a Manager may use for games and stream links, but where a price or paywall in the body
 * is an Owner's call. Put it before body validation, so defaults filled in later are not mistaken
 * for something the caller sent. Use after requireOwnerAuth.
 */
export function forbidManagerMoneyFields(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): void {
  if (isOwnerLevel(req.ownerRole)) {
    return next();
  }
  const body = req.body as Record<string, unknown> | undefined;
  const touchesMoney = body != null && MONEY_FIELDS.some((field) => body[field] !== undefined);
  if (touchesMoney) {
    return next(new ForbiddenError('Only an owner of this account can change prices or the paywall'));
  }
  next();
}

/**
 * Admin Session Authentication Middleware
 * 
 * Validates session cookie and MFA (if required).
 * TODO: Implement session verification
 */
export function requireAdminAuth(
  _req: AuthRequest,
  _res: Response,
  next: NextFunction
): void {
  // TODO: Verify session cookie
  // TODO: Check MFA if required for action

  // For now, scaffold returns 401
  return next(new UnauthorizedError('Admin session required'));
}

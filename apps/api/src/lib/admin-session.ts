/**
 * Platform-admin session tokens (SupportAdmin / SuperAdmin console).
 *
 * A signed JWT, so a session can't be made up from an admin's account id.
 * Audience, issuer and `typ` keep every other FieldView JWT (owner logins,
 * stream-admin unlocks, viewer tokens), which may share JWT_SECRET, from being
 * accepted as an admin session.
 */

import jwt from 'jsonwebtoken';

const AUDIENCE = 'fieldview-admin';
const ISSUER = 'fieldview-api';
const TYP = 'admin_session';
const DEV_SECRET = 'dev-admin-session-secret';

function sessionSecret(): string | null {
  const secret = process.env.ADMIN_SESSION_SECRET || process.env.JWT_SECRET;
  if (secret) return secret;
  return process.env.NODE_ENV === 'production' ? null : DEV_SECRET;
}

function ttl(): string {
  return process.env.ADMIN_SESSION_TTL || '12h';
}

export function signAdminSession(adminAccountId: string): string {
  const secret = sessionSecret();
  if (!secret) throw new Error('Admin session secret is not configured');
  return jwt.sign({ typ: TYP }, secret, {
    subject: adminAccountId,
    audience: AUDIENCE,
    issuer: ISSUER,
    expiresIn: ttl(),
  } as jwt.SignOptions);
}

export function verifyAdminSession(token: string): { adminAccountId: string } | null {
  const secret = sessionSecret();
  if (!secret || !token) return null;
  try {
    const claims = jwt.verify(token, secret, {
      audience: AUDIENCE,
      issuer: ISSUER,
      algorithms: ['HS256'],
    }) as jwt.JwtPayload;
    if (claims.typ !== TYP || typeof claims.sub !== 'string' || !claims.sub) return null;
    return { adminAccountId: claims.sub };
  } catch {
    return null;
  }
}

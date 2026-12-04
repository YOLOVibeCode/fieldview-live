import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { signAdminSession, verifyAdminSession } from '../admin-session';

const SECRET = 'test-admin-session-secret';

describe('admin session tokens', () => {
  const saved = { ...process.env };

  beforeEach(() => {
    process.env.ADMIN_SESSION_SECRET = SECRET;
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    process.env = { ...saved };
  });

  it('round-trips the admin account id', () => {
    const token = signAdminSession('admin-123');
    expect(verifyAdminSession(token)).toEqual({ adminAccountId: 'admin-123' });
  });

  it('rejects the old unsigned format, which anyone could forge', () => {
    expect(verifyAdminSession('admin_session_admin-123_1700000000000')).toBeNull();
  });

  it('rejects a token signed with another secret', () => {
    const forged = jwt.sign({ typ: 'admin_session' }, 'attacker-secret', {
      subject: 'admin-123',
      audience: 'fieldview-admin',
      issuer: 'fieldview-api',
    });
    expect(verifyAdminSession(forged)).toBeNull();
  });

  it('rejects other FieldView JWTs signed with the same secret (owner or stream-admin tokens)', () => {
    process.env.JWT_SECRET = SECRET;
    const ownerToken = jwt.sign({ ownerAccountId: 'admin-123', email: 'x@y.z' }, SECRET);
    const streamAdmin = jwt.sign({ slug: 'team', role: 'admin' }, SECRET, { subject: 'admin-123' });
    expect(verifyAdminSession(ownerToken)).toBeNull();
    expect(verifyAdminSession(streamAdmin)).toBeNull();
  });

  it('rejects an expired session', () => {
    const expired = jwt.sign({ typ: 'admin_session' }, SECRET, {
      subject: 'admin-123',
      audience: 'fieldview-admin',
      issuer: 'fieldview-api',
      expiresIn: -10,
    });
    expect(verifyAdminSession(expired)).toBeNull();
  });

  it('falls back to JWT_SECRET when ADMIN_SESSION_SECRET is not set', () => {
    delete process.env.ADMIN_SESSION_SECRET;
    process.env.JWT_SECRET = 'jwt-fallback';
    const token = signAdminSession('admin-9');
    expect(verifyAdminSession(token)).toEqual({ adminAccountId: 'admin-9' });
  });

  it('refuses to sign or verify in production without a secret', () => {
    delete process.env.ADMIN_SESSION_SECRET;
    delete process.env.JWT_SECRET;
    process.env.NODE_ENV = 'production';
    expect(() => signAdminSession('admin-1')).toThrow(/secret/i);
    expect(verifyAdminSession('anything')).toBeNull();
  });
});

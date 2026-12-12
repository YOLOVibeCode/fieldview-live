/**
 * Co-owners of one account: who is on it, inviting people, changing their level, removing them.
 *
 * - Two levels: Owner (everything, including payouts, prices and people) and Manager (games,
 *   stream links, scoreboard). See lib/owner-roles.ts.
 * - An account always keeps at least one active Owner. Every change that could break that takes a
 *   row lock on the account's logins, so two owners stepping down at the same moment cannot both win.
 * - An invited person is a login with status 'invited' and a password nobody knows. They become
 *   'active' when they set a password from the emailed link (PasswordResetService.confirmReset).
 * - Removing a login disables it. The row stays, so history keeps its author and the person can be
 *   invited again.
 */

import crypto from 'crypto';

import type { Prisma, PrismaClient } from '@prisma/client';

import type { AuthEmailService } from '../lib/authEmailService';
import { BadRequestError, ConflictError, NotFoundError } from '../lib/errors';
import { logger } from '../lib/logger';
import { isOwnerLevel, levelOfRole, roleForLevel, type OwnerLevel } from '../lib/owner-roles';
import { hashPassword } from '../lib/password';
import type { IPasswordResetTokenRepository } from '../repositories/IPasswordResetTokenRepository';

export const MAX_LOGINS_PER_ACCOUNT = 10;
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;

export interface TeamMember {
  id: string;
  email: string;
  role: string;
  level: OwnerLevel;
  status: 'active' | 'invited';
  createdAt: Date;
  lastLoginAt: Date | null;
  /** True for the login making the request. */
  isYou: boolean;
}

export interface InviteInput {
  email: string;
  level: OwnerLevel;
}

export interface InviteResult {
  member: TeamMember;
  /** False when the login was created but the email could not be sent; they can use "Forgot password". */
  emailSent: boolean;
}

type LoginRow = {
  id: string;
  ownerAccountId: string;
  email: string;
  role: string;
  status: string;
  createdAt: Date;
  lastLoginAt: Date | null;
};

type Tx = Prisma.TransactionClient;
type TokenStore = Pick<IPasswordResetTokenRepository, 'create' | 'invalidateAllForUser' | 'findByUserId'>;
type InviteMailer = Pick<AuthEmailService, 'sendOwnerInviteEmail'>;

function toMember(row: LoginRow, currentUserId: string | null): TeamMember {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    level: levelOfRole(row.role) ?? 'manager',
    status: row.status === 'invited' ? 'invited' : 'active',
    createdAt: row.createdAt,
    lastLoginAt: row.lastLoginAt,
    isYou: row.id === currentUserId,
  };
}

/** Another active Owner exists besides this login. An invited Owner does not count: they cannot act yet. */
function hasOtherActiveOwner(logins: LoginRow[], exceptId: string): boolean {
  return logins.some((l) => l.id !== exceptId && l.status === 'active' && isOwnerLevel(l.role));
}

export class OwnerTeamService {
  constructor(
    private prisma: PrismaClient,
    private tokens: TokenStore,
    private mailer: InviteMailer,
    private now: () => Date = () => new Date(),
  ) {}

  async list(accountId: string, currentUserId: string): Promise<TeamMember[]> {
    const logins = await this.prisma.ownerUser.findMany({
      where: { ownerAccountId: accountId },
      orderBy: { createdAt: 'asc' },
    });
    return logins.filter((l) => l.status !== 'disabled').map((l) => toMember(l, currentUserId));
  }

  async invite(accountId: string, invitedByEmail: string, input: InviteInput): Promise<InviteResult> {
    const email = input.email.trim().toLowerCase();

    const { login, account } = await this.prisma.$transaction(async (tx) => {
      await this.lockAccountLogins(tx, accountId);
      const account = await this.requireAccount(tx, accountId);
      const logins = await tx.ownerUser.findMany({ where: { ownerAccountId: accountId } });
      if (logins.filter((l) => l.status !== 'disabled').length >= MAX_LOGINS_PER_ACCOUNT) {
        throw new BadRequestError(`An account can have up to ${MAX_LOGINS_PER_ACCOUNT} logins. Remove one first.`);
      }

      const role = roleForLevel(account.type, input.level);
      const passwordHash = await hashPassword(crypto.randomBytes(32).toString('hex'));
      const existing = await tx.ownerUser.findFirst({ where: { email: { equals: email, mode: 'insensitive' } } });

      if (existing && existing.ownerAccountId !== accountId) {
        throw new ConflictError('That email already has a FieldView login on another account. Use a different email.');
      }
      if (existing && existing.status !== 'disabled') {
        throw new ConflictError(
          existing.status === 'invited'
            ? 'That person was already invited. Resend the invitation instead.'
            : 'That person is already on this account.',
        );
      }

      try {
        const login = existing
          ? await tx.ownerUser.update({ where: { id: existing.id }, data: { role, status: 'invited', passwordHash } })
          : await tx.ownerUser.create({
              data: { ownerAccountId: accountId, email, passwordHash, role, status: 'invited' },
            });
        return { login, account };
      } catch (error) {
        if ((error as { code?: string }).code === 'P2002') {
          throw new ConflictError('That email already has a FieldView login.');
        }
        throw error;
      }
    });

    const emailSent = await this.sendInvite(login, account.name, invitedByEmail, input.level);
    logger.info({ accountId, userId: login.id, level: input.level, emailSent }, 'Co-owner invited');
    return { member: toMember(login, null), emailSent };
  }

  async resendInvite(accountId: string, userId: string, invitedByEmail: string): Promise<{ emailSent: boolean }> {
    const [login, account] = await Promise.all([
      this.prisma.ownerUser.findMany({ where: { ownerAccountId: accountId } }).then((ls) => ls.find((l) => l.id === userId)),
      this.prisma.ownerAccount.findUnique({ where: { id: accountId }, select: { name: true } }),
    ]);
    if (!login || !account) {
      throw new NotFoundError('Login not found');
    }
    if (login.status !== 'invited') {
      throw new BadRequestError('That person has already accepted, or was removed.');
    }

    const recent = await this.tokens.findByUserId(login.id, 'owner_user');
    const newest = Math.max(0, ...recent.map((t) => t.createdAt.getTime()));
    if (this.now().getTime() - newest < RESEND_COOLDOWN_MS) {
      throw new ConflictError('An invitation was just sent. Wait a minute before sending another.');
    }

    // Only the newest link works.
    await this.tokens.invalidateAllForUser(login.id, 'owner_user');
    const level = levelOfRole(login.role) ?? 'manager';
    const emailSent = await this.sendInvite(login, account.name, invitedByEmail, level);
    return { emailSent };
  }

  async changeLevel(accountId: string, userId: string, level: OwnerLevel, actingUserId: string): Promise<TeamMember> {
    const member = await this.prisma.$transaction(async (tx) => {
      await this.lockAccountLogins(tx, accountId);
      const account = await this.requireAccount(tx, accountId);
      const logins = await tx.ownerUser.findMany({ where: { ownerAccountId: accountId } });
      const target = logins.find((l) => l.id === userId && l.status !== 'disabled');
      if (!target) {
        throw new NotFoundError('Login not found');
      }

      const demoting = level === 'manager' && isOwnerLevel(target.role) && target.status === 'active';
      if (demoting && !hasOtherActiveOwner(logins, target.id)) {
        throw new ConflictError('An account needs at least one owner. Make someone else an owner first.');
      }

      const updated = await tx.ownerUser.update({
        where: { id: target.id },
        data: { role: roleForLevel(account.type, level) },
      });
      return toMember(updated, actingUserId);
    });
    logger.info({ accountId, userId, level, actingUserId }, 'Co-owner level changed');
    return member;
  }

  async remove(accountId: string, userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockAccountLogins(tx, accountId);
      const logins = await tx.ownerUser.findMany({ where: { ownerAccountId: accountId } });
      const target = logins.find((l) => l.id === userId && l.status !== 'disabled');
      if (!target) {
        throw new NotFoundError('Login not found');
      }
      if (target.status === 'active' && isOwnerLevel(target.role) && !hasOtherActiveOwner(logins, target.id)) {
        throw new ConflictError('An account needs at least one owner. Make someone else an owner before removing this one.');
      }
      await tx.ownerUser.update({ where: { id: target.id }, data: { status: 'disabled' } });
    });
    // Any invitation link still out there is dead too.
    await this.tokens.invalidateAllForUser(userId, 'owner_user');
    logger.info({ accountId, userId }, 'Co-owner removed');
  }

  /** Serialises changes to one account's logins, so the last-Owner check cannot race. */
  private async lockAccountLogins(tx: Tx, accountId: string): Promise<void> {
    await tx.$queryRaw`SELECT "id" FROM "OwnerUser" WHERE "ownerAccountId" = ${accountId}::uuid FOR UPDATE`;
  }

  private async requireAccount(tx: Tx, accountId: string): Promise<{ id: string; type: string; name: string }> {
    const account = await tx.ownerAccount.findUnique({
      where: { id: accountId },
      select: { id: true, type: true, name: true },
    });
    if (!account) {
      throw new NotFoundError('Account not found');
    }
    return account;
  }

  /** Makes the 7-day link and emails it. Never throws: a failed email must not undo the invitation. */
  private async sendInvite(login: LoginRow, accountName: string, invitedBy: string, level: OwnerLevel): Promise<boolean> {
    const rawToken = crypto.randomBytes(32).toString('hex');
    await this.tokens.create({
      tokenHash: crypto.createHash('sha256').update(rawToken).digest('hex'),
      userType: 'owner_user',
      userId: login.id,
      email: login.email,
      expiresAt: new Date(this.now().getTime() + INVITE_TTL_MS),
    });
    try {
      await this.mailer.sendOwnerInviteEmail({ to: login.email, token: rawToken, accountName, invitedBy, level });
      return true;
    } catch (error) {
      logger.error({ error, userId: login.id }, 'Failed to send co-owner invitation email');
      return false;
    }
  }
}

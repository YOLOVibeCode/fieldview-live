/**
 * The one lookup the owner middleware does on every request: is this email still an active login,
 * and on which account, with what role.
 */

import { prisma } from './prisma';

export interface OwnerLoginRecord {
  id: string;
  ownerAccountId: string;
  role: string;
  status: string;
}

export function findOwnerLogin(email: string): Promise<OwnerLoginRecord | null> {
  return prisma.ownerUser.findUnique({
    where: { email },
    select: { id: true, ownerAccountId: true, role: true, status: true },
  });
}

-- Coach Terms of Service consent at sign-up. Empty on existing logins.
ALTER TABLE "OwnerUser" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3);
ALTER TABLE "OwnerUser" ADD COLUMN "termsVersion" TEXT;

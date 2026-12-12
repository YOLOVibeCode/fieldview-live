-- CreateTable: OwnerLoginToken
CREATE TABLE "OwnerLoginToken" (
    "id" UUID NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "ownerUserId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ipAddress" TEXT,
    "userAgent" TEXT,

    CONSTRAINT "OwnerLoginToken_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OwnerLoginToken_tokenHash_key" ON "OwnerLoginToken"("tokenHash");
CREATE INDEX "OwnerLoginToken_tokenHash_idx" ON "OwnerLoginToken"("tokenHash");
CREATE INDEX "OwnerLoginToken_email_idx" ON "OwnerLoginToken"("email");
CREATE INDEX "OwnerLoginToken_ownerUserId_idx" ON "OwnerLoginToken"("ownerUserId");
CREATE INDEX "OwnerLoginToken_expiresAt_idx" ON "OwnerLoginToken"("expiresAt");

ALTER TABLE "OwnerLoginToken" ADD CONSTRAINT "OwnerLoginToken_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "OwnerUser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

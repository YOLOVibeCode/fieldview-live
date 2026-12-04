-- Platform fee set by a super admin instead of hardcoded 10%.
CREATE TABLE "PlatformConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "platformFeeBps" INTEGER NOT NULL DEFAULT 1000,
    "updatedByAdminId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformConfig_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "OwnerAccount" ADD COLUMN "platformFeeBpsOverride" INTEGER;
ALTER TABLE "Purchase" ADD COLUMN "platformFeeBps" INTEGER;

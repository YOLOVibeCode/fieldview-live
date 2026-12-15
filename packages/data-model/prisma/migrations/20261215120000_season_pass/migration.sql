-- Season pass: a team page can sell one purchase that opens every game until the season ends.
ALTER TABLE "DirectStream" ADD COLUMN "seasonPassEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "DirectStream" ADD COLUMN "seasonPassPriceInCents" INTEGER;
ALTER TABLE "DirectStream" ADD COLUMN "seasonStartsAt" TIMESTAMP(3);
ALTER TABLE "DirectStream" ADD COLUMN "seasonEndsAt" TIMESTAMP(3);
ALTER TABLE "DirectStream" ADD COLUMN "seasonLabel" VARCHAR(80);

-- A purchase can be a season pass; game tickets already bought are credited toward it.
ALTER TABLE "Purchase" ADD COLUMN "seasonPass" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Purchase" ADD COLUMN "seasonCreditCents" INTEGER NOT NULL DEFAULT 0;

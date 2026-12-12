-- A game's optional end time, and home/away accent colors (a team page's are the defaults).
ALTER TABLE "DirectStreamEvent" ADD COLUMN "scheduledEndAt" TIMESTAMP(3);
ALTER TABLE "DirectStreamEvent" ADD COLUMN "scoreboardHomeAccentColor" TEXT;
ALTER TABLE "DirectStreamEvent" ADD COLUMN "scoreboardAwayAccentColor" TEXT;
ALTER TABLE "DirectStream" ADD COLUMN "scoreboardHomeAccentColor" TEXT;
ALTER TABLE "DirectStream" ADD COLUMN "scoreboardAwayAccentColor" TEXT;

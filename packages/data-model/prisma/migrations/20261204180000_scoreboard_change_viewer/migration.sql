-- Who made each scoreboard change, when it was a signed-in viewer.
ALTER TABLE "ScoreboardChange" ADD COLUMN "viewerIdentityId" UUID;

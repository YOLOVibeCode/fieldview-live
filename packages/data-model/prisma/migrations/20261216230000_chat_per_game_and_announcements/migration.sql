-- Chat per game: each message remembers the game page it was sent on (NULL = the team page's own chat).
-- Every statement is guarded, so a retry after a partial run is safe.
-- The link is cleared when its game page goes (SET NULL), the same as the link to the team
-- page: deleting a team page for good keeps its chat rows, as the delete routes report.
ALTER TABLE "GameChatMessage" ADD COLUMN IF NOT EXISTS "directStreamEventId" UUID;

CREATE INDEX IF NOT EXISTS "GameChatMessage_gameId_directStreamEventId_createdAt_idx"
  ON "GameChatMessage"("gameId", "directStreamEventId", "createdAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'GameChatMessage_directStreamEventId_fkey'
  ) THEN
    ALTER TABLE "GameChatMessage"
      ADD CONSTRAINT "GameChatMessage_directStreamEventId_fkey"
      FOREIGN KEY ("directStreamEventId") REFERENCES "DirectStreamEvent"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Announcements from FieldView (super admin), shown on every team and game page.
CREATE TABLE IF NOT EXISTS "PlatformAnnouncement" (
    "id" UUID NOT NULL,
    "message" VARCHAR(500) NOT NULL,
    "createdByAdminId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "PlatformAnnouncement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PlatformAnnouncement_endedAt_expiresAt_idx" ON "PlatformAnnouncement"("endedAt", "expiresAt");
CREATE INDEX IF NOT EXISTS "PlatformAnnouncement_createdAt_idx" ON "PlatformAnnouncement"("createdAt");

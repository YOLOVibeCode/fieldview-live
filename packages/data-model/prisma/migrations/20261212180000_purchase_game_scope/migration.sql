-- A purchase can be for one game. Older purchases (null) stay good for the whole team page.
ALTER TABLE "Purchase" ADD COLUMN "directStreamEventId" UUID;
ALTER TABLE "Purchase" ADD CONSTRAINT "Purchase_directStreamEventId_fkey" FOREIGN KEY ("directStreamEventId") REFERENCES "DirectStreamEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Purchase_directStreamEventId_idx" ON "Purchase"("directStreamEventId");

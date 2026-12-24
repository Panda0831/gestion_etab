-- Ajout de l'isolation par établissement sur les discussions
ALTER TABLE "discussion" ADD COLUMN "etablissement_id" UUID;

-- Rétro-renseignement depuis les membres existants
UPDATE "discussion" d
SET "etablissement_id" = u."etablissement_id"
FROM "discussion_membre" dm
JOIN "utilisateur" u ON u."id" = dm."utilisateur_id"
WHERE dm."discussion_id" = d."id" AND d."etablissement_id" IS NULL;

-- Suppression des discussions orphelines (sans membre ni établissement identifiable)
DELETE FROM "discussion" WHERE "etablissement_id" IS NULL;

ALTER TABLE "discussion" ALTER COLUMN "etablissement_id" SET NOT NULL;

-- CreateIndex
CREATE INDEX "idx_discussion_etab_type" ON "discussion"("etablissement_id", "type");

-- AddForeignKey
ALTER TABLE "discussion" ADD CONSTRAINT "discussion_etablissement_id_fkey" FOREIGN KEY ("etablissement_id") REFERENCES "etablissement"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Unicité d'un pointage par professeur et par jour + index sur la date de pointage

-- Dédupliquer les pointages existants avant de poser l'index unique :
-- on conserve la ligne la plus récente (created_at puis id pour départager à égalité).
DELETE FROM "pointage" p
USING "pointage" doublon
WHERE p."professeur_id" = doublon."professeur_id"
  AND p."date_pointage" = doublon."date_pointage"
  AND (
    p."created_at" < doublon."created_at"
    OR (p."created_at" = doublon."created_at" AND p."id" < doublon."id")
  );

-- CreateIndex
CREATE UNIQUE INDEX "pointage_professeur_id_date_pointage_key" ON "pointage"("professeur_id", "date_pointage");

-- CreateIndex
CREATE INDEX "idx_pointage_date_pointage" ON "pointage"("date_pointage");

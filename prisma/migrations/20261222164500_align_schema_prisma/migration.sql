-- DropForeignKey
ALTER TABLE "club_evenement_membre" DROP CONSTRAINT "club_evenement_membre_eleve_id_fkey";

-- DropIndex
DROP INDEX "club_evenement_membre_club_evenement_id_eleve_id_key";

-- AlterTable
ALTER TABLE "club_evenement_membre" DROP COLUMN "eleve_id",
ADD COLUMN     "utilisateur_id" UUID NOT NULL;

-- AlterTable
ALTER TABLE "eleve" ADD COLUMN     "motif_refus" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "club_evenement_membre_club_evenement_id_utilisateur_id_key" ON "club_evenement_membre"("club_evenement_id", "utilisateur_id");

-- AddForeignKey
ALTER TABLE "club_evenement_membre" ADD CONSTRAINT "club_evenement_membre_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateur"("id") ON DELETE CASCADE ON UPDATE CASCADE;

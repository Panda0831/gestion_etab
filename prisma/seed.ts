import "dotenv/config";
import {
  PrismaClient,
  RoleUtilisateur,
  Sexe,
  StatutInscription,
  TypeEtablissement,
} from "@prisma/client";
import * as bcrypt from "bcryptjs";

/**
 * Seed de référence et de démonstration (EduGest).
 *
 * Garanties :
 * - idempotent : chaque entité est identifiée par une clé stable (upsert ou recherche métier) ;
 * - non destructif : ne supprime rien et ne modifie aucun enregistrement existant
 *   (les mots de passe et paramètres modifiés après le premier seed sont conservés).
 *
 * Variables d'environnement optionnelles :
 * - DATABASE_URL               : URL PostgreSQL (obligatoire, chargée depuis .env)
 * - SEED_DEFAULT_PASSWORD      : mot de passe initial des comptes créés (défaut : EduGest@2026)
 * - SEED_ETABLISSEMENT_NOM     : nom de l'établissement de démonstration (défaut : Lycée EduGest (Démonstration))
 * - SEED_ANNEE_SCOLAIRE        : année scolaire des classes de démonstration (défaut : année en cours au format AAAA-AAAA+1)
 */

const prisma = new PrismaClient();

const ETABLISSEMENT_EMAIL =
  process.env.SEED_ETABLISSEMENT_EMAIL || "contact@demo.edugest.mg";
const ETABLISSEMENT_NOM =
  process.env.SEED_ETABLISSEMENT_NOM || "Lycée EduGest (Démonstration)";
const MOT_DE_PASSE_INITIAL =
  process.env.SEED_DEFAULT_PASSWORD || "EduGest@2026";

function anneeScolaireCourante(): string {
  const maintenant = new Date();
  const annee =
    maintenant.getMonth() >= 8
      ? maintenant.getFullYear()
      : maintenant.getFullYear() - 1;
  return `${annee}-${annee + 1}`;
}

const ANNEE_SCOLAIRE =
  process.env.SEED_ANNEE_SCOLAIRE || anneeScolaireCourante();

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL est manquante : définissez-la dans .env ou dans l’environnement.",
    );
  }

  console.log("Démarrage du seed de référence EduGest…");

  // 1. Établissement de démonstration (clé unique : email)
  const etablissement = await prisma.etablissement.upsert({
    where: { email: ETABLISSEMENT_EMAIL },
    update: {},
    create: {
      nom: ETABLISSEMENT_NOM,
      type: TypeEtablissement.LYCEE,
      email: ETABLISSEMENT_EMAIL,
      adresse: "Antananarivo, Madagascar",
      telephone: "+261200000000",
      tarifs: { fraisInscription: 150000, fraisReinscription: 100000 },
      actif: true,
    },
  });
  console.log(`  ✓ Établissement : ${etablissement.nom} (${etablissement.id})`);

  // 2. Paramètres de notation par défaut
  await prisma.parametreNotation.upsert({
    where: { etablissementId: etablissement.id },
    update: {},
    create: {
      etablissementId: etablissement.id,
      typeEtablissement: TypeEtablissement.LYCEE,
      mode: "DEFAUT",
      regleCalcul: { seuilRattrapage: 10 },
      seuilRattrapage: 10,
    },
  });
  console.log(
    "  ✓ Paramètres de notation (mode DÉFAUT, seuil de rattrapage 10)",
  );

  // 3. Niveaux scolaires
  const niveauxRef = [
    { nom: "6ème", cycle: "COLLEGE", ordre: 1 },
    { nom: "5ème", cycle: "COLLEGE", ordre: 2 },
    { nom: "4ème", cycle: "COLLEGE", ordre: 3 },
    { nom: "3ème", cycle: "COLLEGE", ordre: 4 },
    { nom: "Seconde", cycle: "LYCEE", ordre: 5 },
    { nom: "Première", cycle: "LYCEE", ordre: 6 },
    { nom: "Terminale", cycle: "LYCEE", ordre: 7 },
  ];
  const niveauxParNom = new Map<string, string>();
  for (const n of niveauxRef) {
    const niveau = await prisma.niveau.upsert({
      where: {
        etablissementId_nom: { etablissementId: etablissement.id, nom: n.nom },
      },
      update: {},
      create: {
        etablissementId: etablissement.id,
        nom: n.nom,
        cycle: n.cycle,
        ordre: n.ordre,
      },
    });
    niveauxParNom.set(n.nom, niveau.id);
  }
  console.log(`  ✓ ${niveauxRef.length} niveaux (6ème → Terminale)`);

  // 4. Matières de référence
  const matieresRef = [
    { nom: "Mathématiques", code: "MATH", coefficient: 4 },
    { nom: "Français", code: "FR", coefficient: 4 },
    { nom: "Physique-Chimie", code: "PC", coefficient: 3 },
    { nom: "Sciences de la Vie et de la Terre", code: "SVT", coefficient: 2 },
    { nom: "Histoire-Géographie", code: "HG", coefficient: 2 },
    { nom: "Anglais", code: "ANG", coefficient: 2 },
  ];
  const matieresParCode = new Map<string, string>();
  for (const m of matieresRef) {
    const matiere = await prisma.matiere.upsert({
      where: {
        etablissementId_code: {
          etablissementId: etablissement.id,
          code: m.code,
        },
      },
      update: {},
      create: {
        etablissementId: etablissement.id,
        nom: m.nom,
        code: m.code,
        coefficient: m.coefficient,
      },
    });
    matieresParCode.set(m.code, matiere.id);
  }
  console.log(`  ✓ ${matieresRef.length} matières de référence`);

  // 5. Classes de démonstration (pas de contrainte unique globale : recherche métier avant création)
  async function assurerClasse(
    nom: string,
    niveauNom: string,
  ): Promise<string> {
    const niveauId = niveauxParNom.get(niveauNom)!;
    const existante = await prisma.classe.findFirst({
      where: { niveauId, nom, anneeScolaire: ANNEE_SCOLAIRE },
      select: { id: true },
    });
    if (existante) return existante.id;
    const creee = await prisma.classe.create({
      data: { niveauId, nom, anneeScolaire: ANNEE_SCOLAIRE, effectif: 0 },
    });
    return creee.id;
  }
  const classe6AId = await assurerClasse("6ème A", "6ème");
  await assurerClasse("Terminale C", "Terminale");
  console.log(`  ✓ Classes 6ème A et Terminale C (${ANNEE_SCOLAIRE})`);

  // 6. Comptes utilisateurs : un par rôle (mot de passe haché en bcrypt comme auth.service.ts)
  const motDePasseHache = await bcrypt.hash(MOT_DE_PASSE_INITIAL, 10);
  const comptes = [
    {
      email: "directeur@demo.edugest.mg",
      role: RoleUtilisateur.DIRECTEUR,
      nom: "Rakoto",
      prenom: "Jean",
      telephone: "+261340000001",
    },
    {
      email: "secretaire@demo.edugest.mg",
      role: RoleUtilisateur.SECRETAIRE,
      nom: "Rasoa",
      prenom: "Claire",
      telephone: "+261340000002",
    },
    {
      email: "comptable@demo.edugest.mg",
      role: RoleUtilisateur.COMPTABLE,
      nom: "Randria",
      prenom: "Marc",
      telephone: "+261340000003",
    },
    {
      email: "professeur@demo.edugest.mg",
      role: RoleUtilisateur.PROFESSEUR,
      nom: "Rabe",
      prenom: "Paul",
      telephone: "+261340000004",
    },
    {
      email: "eleve@demo.edugest.mg",
      role: RoleUtilisateur.ELEVE,
      nom: "Ravelo",
      prenom: "Soa",
      telephone: "+261340000005",
    },
    {
      email: "parent@demo.edugest.mg",
      role: RoleUtilisateur.PARENT,
      nom: "Rakotomalala",
      prenom: "Naina",
      telephone: "+261340000006",
    },
  ];

  const utilisateursParRole = new Map<RoleUtilisateur, string>();
  for (const c of comptes) {
    const user = await prisma.utilisateur.upsert({
      where: {
        etablissementId_email: {
          etablissementId: etablissement.id,
          email: c.email,
        },
      },
      update: {}, // Ne jamais réinitialiser le mot de passe d'un compte existant
      create: {
        etablissementId: etablissement.id,
        email: c.email,
        motDePasse: motDePasseHache,
        nom: c.nom,
        prenom: c.prenom,
        telephone: c.telephone,
        role: c.role,
        actif: true,
      },
    });
    utilisateursParRole.set(c.role, user.id);
  }
  console.log(
    `  ✓ ${comptes.length} comptes utilisateurs (DIRECTEUR, SECRETAIRE, COMPTABLE, PROFESSEUR, ELEVE, PARENT)`,
  );

  // 7. Profil Parent et profil Élève rattachés
  const parentUtilisateurId = utilisateursParRole.get(RoleUtilisateur.PARENT)!;
  const parentProfil = await prisma.parent.upsert({
    where: { utilisateurId: parentUtilisateurId },
    update: {},
    create: { utilisateurId: parentUtilisateurId, profession: "Ingénieur" },
  });

  const eleveUtilisateurId = utilisateursParRole.get(RoleUtilisateur.ELEVE)!;
  const matriculeDemo = "DEMO-2026-0001";
  await prisma.eleve.upsert({
    where: { utilisateurId: eleveUtilisateurId },
    update: {},
    create: {
      utilisateurId: eleveUtilisateurId,
      matricule: matriculeDemo,
      classeId: classe6AId,
      parentId: parentProfil.id,
      sexe: Sexe.F,
      dateNaissance: new Date("2014-05-12T00:00:00.000Z"),
      lieuNaissance: "Antananarivo",
      statutInscription: StatutInscription.INSCRIT,
    },
  });
  console.log(
    `  ✓ Profils Parent et Élève rattachés (matricule ${matriculeDemo}, 6ème A)`,
  );

  // 8. Affectation du professeur de démonstration aux Mathématiques
  const professeurId = utilisateursParRole.get(RoleUtilisateur.PROFESSEUR)!;
  const mathId = matieresParCode.get("MATH")!;
  await prisma.professeurMatiere.upsert({
    where: { professeurId_matiereId: { professeurId, matiereId: mathId } },
    update: {},
    create: { professeurId, matiereId: mathId },
  });
  console.log("  ✓ Affectation professeur ↔ Mathématiques");

  console.log("\nSeed terminé avec succès.");
  if (process.env.SEED_DEFAULT_PASSWORD) {
    console.log(
      "Comptes de démonstration prêts (@demo.edugest.mg) : mot de passe initial = valeur de SEED_DEFAULT_PASSWORD.",
    );
  } else {
    console.log(
      `Comptes de démonstration prêts (@demo.edugest.mg) avec le mot de passe initial par défaut : ${MOT_DE_PASSE_INITIAL}`,
    );
  }
  console.log(
    "(En production, définissez SEED_DEFAULT_PASSWORD ou changez ces mots de passe immédiatement après connexion.)",
  );
}

main()
  .catch((error: unknown) => {
    console.error(
      "Échec du seed :",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

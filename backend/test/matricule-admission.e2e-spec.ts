import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RoleUtilisateur, TypeEtablissement } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { buildValidationPipe } from '../src/common/validation/validation-messages';
import { configureSecuriteHttp } from '../src/common/security/security-config';

process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public';

function verifierContratErreur(
  body: Record<string, unknown>,
  statusAttendu: number,
) {
  expect(Object.keys(body).sort()).toEqual([
    'error',
    'message',
    'path',
    'statusCode',
    'timestamp',
  ]);
  expect(body.statusCode).toBe(statusAttendu);
  expect(new Date(body.timestamp as string).toISOString()).toBe(body.timestamp);
}

describe('Matricule automatique et validation/refus d’admission (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const annee = new Date().getFullYear();
  const formatMatricule = new RegExp(`^MAT-${annee}-\\d{5}$`);

  let etabAId = '';
  let etabBId = '';
  let classeAId = '';
  let classeBId = '';
  let niveauAId = '';
  let niveauBId = '';

  const tousLesUserIds: string[] = [];
  const eleveIdsSuivis: string[] = [];
  const tokens: Record<string, string> = {};

  const creerUtilisateur = async (
    etablissementId: string,
    role: RoleUtilisateur,
    tag: string,
  ) => {
    const u = await prisma.utilisateur.create({
      data: {
        etablissementId,
        email: `${tag}.${suffix}@matricule-e2e.mg`,
        motDePasse: await bcrypt.hash('MotDePasse123!', 10),
        nom: `Nom${tag}`,
        prenom: `Prenom${tag}`,
        role,
      },
    });
    tousLesUserIds.push(u.id);
    return u;
  };

  const login = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, motDePasse: 'MotDePasse123!' });
    expect(res.status).toBe(201);
    return res.body.accessToken as string;
  };

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureSecuriteHttp(app);
    app.useGlobalPipes(buildValidationPipe());
    await app.init();
    await app.listen(0);

    prisma = app.get(PrismaService);

    const [etabA, etabB] = await Promise.all([
      prisma.etablissement.create({
        data: { nom: `Etab Mat A ${suffix}`, type: TypeEtablissement.LYCEE },
      }),
      prisma.etablissement.create({
        data: { nom: `Etab Mat B ${suffix}`, type: TypeEtablissement.LYCEE },
      }),
    ]);
    etabAId = etabA.id;
    etabBId = etabB.id;

    const [nivA, nivB] = await Promise.all([
      prisma.niveau.create({
        data: { etablissementId: etabAId, nom: '6ème' },
      }),
      prisma.niveau.create({
        data: { etablissementId: etabBId, nom: '6ème' },
      }),
    ]);
    niveauAId = nivA.id;
    niveauBId = nivB.id;

    const [cA, cB] = await Promise.all([
      prisma.classe.create({
        data: {
          niveauId: niveauAId,
          nom: '6ème A',
          anneeScolaire: '2026-2027',
        },
      }),
      prisma.classe.create({
        data: {
          niveauId: niveauBId,
          nom: '6ème B',
          anneeScolaire: '2026-2027',
        },
      }),
    ]);
    classeAId = cA.id;
    classeBId = cB.id;

    const [dirA, secA, profA, parentA, secB] = await Promise.all([
      creerUtilisateur(etabAId, RoleUtilisateur.DIRECTEUR, 'dirA'),
      creerUtilisateur(etabAId, RoleUtilisateur.SECRETAIRE, 'secA'),
      creerUtilisateur(etabAId, RoleUtilisateur.PROFESSEUR, 'profA'),
      creerUtilisateur(etabAId, RoleUtilisateur.PARENT, 'parentA'),
      creerUtilisateur(etabBId, RoleUtilisateur.SECRETAIRE, 'secB'),
    ]);

    tokens.dirA = await login(dirA.email);
    tokens.secA = await login(secA.email);
    tokens.profA = await login(profA.email);
    tokens.parentA = await login(parentA.email);
    tokens.secB = await login(secB.email);
  });

  afterAll(async () => {
    if (prisma) {
      const eleves = await prisma.eleve.findMany({
        where: { utilisateurId: { in: tousLesUserIds } },
        select: { id: true },
      });
      const eleveIds = [
        ...new Set([...eleveIdsSuivis, ...eleves.map((e) => e.id)]),
      ];

      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { entiteId: { in: eleveIds } },
            { utilisateurId: { in: tousLesUserIds } },
          ],
        },
      });
      await prisma.eleve.deleteMany({
        where: { utilisateurId: { in: tousLesUserIds } },
      });
      await prisma.utilisateur.deleteMany({
        where: { id: { in: tousLesUserIds } },
      });
      await prisma.classe.deleteMany({
        where: { id: { in: [classeAId, classeBId].filter(Boolean) } },
      });
      await prisma.niveau.deleteMany({
        where: { id: { in: [niveauAId, niveauBId].filter(Boolean) } },
      });
      await prisma.etablissement.deleteMany({
        where: { id: { in: [etabAId, etabBId].filter(Boolean) } },
      });
    }
    await app?.close();
  });

  it('1. crée un dossier sans matricule fourni : serveur attribue MAT-année-00001, statut EN_ATTENTE forcé, aucun hash', async () => {
    const userEleve = await creerUtilisateur(
      etabAId,
      RoleUtilisateur.ELEVE,
      'el0',
    );

    const res = await request(app.getHttpServer()).post('/eleve').send({
      utilisateurId: userEleve.id,
      matricule: '3350',
      statutInscription: 'INSCRIT',
    });

    expect(res.status).toBe(201);
    eleveIdsSuivis.push(res.body.id);
    expect(res.body.matricule).toBe(`MAT-${annee}-00001`);
    expect(res.body.matricule).not.toBe('3350');
    expect(res.body.statutInscription).toBe('EN_ATTENTE');
    expect(res.body.utilisateur.motDePasse).toBeUndefined();
  });

  it('2. les établissements ont des séquences indépendantes (B démarre à 00001 aussi)', async () => {
    const userEleveB = await creerUtilisateur(
      etabBId,
      RoleUtilisateur.ELEVE,
      'elB0',
    );
    const res = await request(app.getHttpServer())
      .post('/eleve')
      .send({ utilisateurId: userEleveB.id, classeId: classeBId })
      .expect(201);

    eleveIdsSuivis.push(res.body.id);
    expect(res.body.matricule).toBe(`MAT-${annee}-00001`);
  });

  it('3. concurrence réelle : 12 créations simultanées produisent 12 matricules distincts et consécutifs sans verrou mort', async () => {
    const comptes = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        creerUtilisateur(etabAId, RoleUtilisateur.ELEVE, `conc${i}`),
      ),
    );

    const reponses = await Promise.all(
      comptes.map((u) =>
        request(app.getHttpServer())
          .post('/eleve')
          .send({ utilisateurId: u.id, classeId: classeAId }),
      ),
    );

    for (const r of reponses) {
      expect(r.status).toBe(201);
      eleveIdsSuivis.push(r.body.id);
      expect(r.body.matricule).toMatch(formatMatricule);
      expect(r.body.matricule).not.toBe('3350');
    }

    const matricules = reponses.map((r) => r.body.matricule as string);
    expect(new Set(matricules).size).toBe(12);

    const sequences = matricules
      .map((m) => Number.parseInt(m.split('-')[2], 10))
      .sort((a, b) => a - b);
    expect(sequences[0]).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < sequences.length; i++) {
      expect(sequences[i]).toBe(sequences[i - 1] + 1);
    }
  });

  it('4. sécurise la création publique : rôle ELEVE obligatoire (400), doublon (409), classe d’autre établissement (400)', async () => {
    const prof = await prisma.utilisateur.findFirstOrThrow({
      where: { id: { in: tousLesUserIds }, role: RoleUtilisateur.PROFESSEUR },
    });
    const r1 = await request(app.getHttpServer())
      .post('/eleve')
      .send({ utilisateurId: prof.id });
    expect(r1.status).toBe(400);
    verifierContratErreur(r1.body, 400);

    // Doublon sur un élève déjà inscrit (premier test)
    const eleveExistant = await prisma.eleve.findFirstOrThrow({
      where: { utilisateurId: { in: tousLesUserIds } },
    });
    const r2 = await request(app.getHttpServer())
      .post('/eleve')
      .send({ utilisateurId: eleveExistant.utilisateurId });
    expect(r2.status).toBe(409);
    verifierContratErreur(r2.body, 409);

    const uCible = await creerUtilisateur(
      etabAId,
      RoleUtilisateur.ELEVE,
      'classeInvalide',
    );
    const r3 = await request(app.getHttpServer())
      .post('/eleve')
      .send({ utilisateurId: uCible.id, classeId: classeBId });
    expect(r3.status).toBe(400);
    verifierContratErreur(r3.body, 400);
  });

  it('5. validation d’admission : exige une classe du même établissement, conserve le matricule, bloque le doublon', async () => {
    const u = await creerUtilisateur(etabAId, RoleUtilisateur.ELEVE, 'val1');
    const creation = await request(app.getHttpServer())
      .post('/eleve')
      .send({ utilisateurId: u.id })
      .expect(201);
    const eleveId = creation.body.id as string;
    eleveIdsSuivis.push(eleveId);
    const matriculeInitial = creation.body.matricule as string;

    // Élève refusé en attente par un non-admin
    const interdit = await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/valider`)
      .set(auth(tokens.parentA))
      .send({ classeId: classeAId });
    expect(interdit.status).toBe(403);
    verifierContratErreur(interdit.body, 403);

    // Classe d'un autre établissement → 404
    const mauvaiseClasse = await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/valider`)
      .set(auth(tokens.dirA))
      .send({ classeId: classeBId });
    expect(mauvaiseClasse.status).toBe(404);
    verifierContratErreur(mauvaiseClasse.body, 404);

    // Validation nominale avec classe du même établissement
    const ok = await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/valider`)
      .set(auth(tokens.dirA))
      .send({ classeId: classeAId });
    expect(ok.status).toBe(201);
    expect(ok.body.statutInscription).toBe('INSCRIT');
    expect(ok.body.classeId).toBe(classeAId);
    expect(ok.body.motifRefus).toBeNull();
    expect(ok.body.matricule).toBe(matriculeInitial);
    expect(ok.body.utilisateur.motDePasse).toBeUndefined();

    // Double validation → 400 (contrat 5 clés)
    const doublon = await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/valider`)
      .set(auth(tokens.dirA))
      .send({ classeId: classeAId });
    expect(doublon.status).toBe(400);
    verifierContratErreur(doublon.body, 400);
  });

  it('6. remplace à la validation un ancien matricule "3350" présent en base (rôle SECRETAIRE)', async () => {
    const u = await creerUtilisateur(etabAId, RoleUtilisateur.ELEVE, 'legacy');
    const legacy = await prisma.eleve.create({
      data: {
        utilisateurId: u.id,
        matricule: '3350',
        statutInscription: 'EN_ATTENTE',
      },
    });
    eleveIdsSuivis.push(legacy.id);

    const res = await request(app.getHttpServer())
      .post(`/eleve/${legacy.id}/valider`)
      .set(auth(tokens.secA))
      .send({ classeId: classeAId });

    expect(res.status).toBe(201);
    expect(res.body.matricule).not.toBe('3350');
    expect(res.body.matricule).toMatch(formatMatricule);
  });

  it('7. refus motivé : rôles, motif obligatoire non vide, trim, statut NON_INSCRIT et anti-contournement par PATCH', async () => {
    const u = await creerUtilisateur(etabAId, RoleUtilisateur.ELEVE, 'refus1');
    const creation = await request(app.getHttpServer())
      .post('/eleve')
      .send({ utilisateurId: u.id })
      .expect(201);
    const eleveId = creation.body.id as string;
    eleveIdsSuivis.push(eleveId);

    // Rôle non autorisé → 403
    const interdit = await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/refuser`)
      .set(auth(tokens.parentA))
      .send({ motif: 'Motif quelconque' });
    expect(interdit.status).toBe(403);
    verifierContratErreur(interdit.body, 403);

    // Motif absent → 400 libellé français
    const absent = await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/refuser`)
      .set(auth(tokens.dirA))
      .send({});
    expect(absent.status).toBe(400);
    verifierContratErreur(absent.body, 400);
    expect(JSON.stringify(absent.body.message)).toContain('motif du refus');

    // Motif composé uniquement d'espaces → 400
    const espaces = await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/refuser`)
      .set(auth(tokens.dirA))
      .send({ motif: '     ' });
    expect(espaces.status).toBe(400);
    verifierContratErreur(espaces.body, 400);

    // Refus nominal
    const ok = await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/refuser`)
      .set(auth(tokens.dirA))
      .send({ motif: '  Certificat de scolarité manquant  ' });
    expect(ok.status).toBe(201);
    expect(ok.body.statutInscription).toBe('NON_INSCRIT');
    expect(ok.body.motifRefus).toBe('Certificat de scolarité manquant');

    // PATCH générique ne peut pas contourner le refus ni forger un motif
    const patch = await request(app.getHttpServer())
      .patch(`/eleve/${eleveId}`)
      .set(auth(tokens.dirA))
      .send({
        statutInscription: 'INSCRIT',
        motifRefus: 'Effacé',
        matricule: 'X',
      });
    expect(patch.status).toBe(200);

    const enBase = await prisma.eleve.findUniqueOrThrow({
      where: { id: eleveId },
    });
    expect(enBase.statutInscription).toBe('NON_INSCRIT');
    expect(enBase.motifRefus).toBe('Certificat de scolarité manquant');
    expect(enBase.matricule).toBe(creation.body.matricule);

    // Ni re-validation ni second refus possibles
    const revalider = await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/valider`)
      .set(auth(tokens.dirA))
      .send({ classeId: classeAId });
    expect(revalider.status).toBe(400);
    verifierContratErreur(revalider.body, 400);
  });

  it('8. isolation inter-établissements : refus/validation/patch croisés → 404, listes scopées et sans motDePasse', async () => {
    const eleveA = await prisma.eleve.findFirstOrThrow({
      where: {
        utilisateur: { etablissementId: etabAId },
        statutInscription: 'EN_ATTENTE',
      },
    });

    const crossValider = await request(app.getHttpServer())
      .post(`/eleve/${eleveA.id}/valider`)
      .set(auth(tokens.secB))
      .send({ classeId: classeBId });
    expect(crossValider.status).toBe(404);
    verifierContratErreur(crossValider.body, 404);

    const crossRefuser = await request(app.getHttpServer())
      .post(`/eleve/${eleveA.id}/refuser`)
      .set(auth(tokens.secB))
      .send({ motif: 'Tentative inter-école' });
    expect(crossRefuser.status).toBe(404);
    verifierContratErreur(crossRefuser.body, 404);

    const crossPatch = await request(app.getHttpServer())
      .patch(`/eleve/${eleveA.id}`)
      .set(auth(tokens.secB))
      .send({ lieuNaissance: 'Hack' });
    expect(crossPatch.status).toBe(404);

    // GET /eleve/admissions ignore un etablissementId de requête pointant vers un autre établissement
    const admissionsB = await request(app.getHttpServer())
      .get('/eleve/admissions')
      .query({ etablissementId: etabAId })
      .set(auth(tokens.secB))
      .expect(200);
    expect(
      admissionsB.body.every(
        (a: { email: string }) =>
          typeof a.email === 'string' && a.email.endsWith('.mg'),
      ),
    ).toBe(true);
    expect(admissionsB.body.length).toBeGreaterThan(0);
    const idsAdmissionsB = admissionsB.body.map((a: { id: string }) => a.id);
    const dossiersAdmissionsB = await prisma.eleve.findMany({
      where: { id: { in: idsAdmissionsB } },
      include: { utilisateur: { select: { etablissementId: true } } },
    });
    expect(dossiersAdmissionsB).toHaveLength(idsAdmissionsB.length);
    for (const dossier of dossiersAdmissionsB) {
      expect(dossier.utilisateur.etablissementId).toBe(etabBId);
    }

    // GET /eleve ne renvoie que les élèves de l'établissement du JWT, sans motDePasse
    const listeA = await request(app.getHttpServer())
      .get('/eleve')
      .query({ limit: 100 })
      .set(auth(tokens.profA))
      .expect(200);
    expect(listeA.body.data.length).toBeGreaterThan(0);
    for (const e of listeA.body.data) {
      expect(e.utilisateur.etablissementId).toBe(etabAId);
      expect(e.utilisateur.motDePasse).toBeUndefined();
    }

    // Admissions réservé à la direction / secrétariat
    const profInterdit = await request(app.getHttpServer())
      .get('/eleve/admissions')
      .set(auth(tokens.profA));
    expect(profInterdit.status).toBe(403);
    verifierContratErreur(profInterdit.body, 403);
  });
});

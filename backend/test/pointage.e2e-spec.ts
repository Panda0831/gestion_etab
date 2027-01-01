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

function verifierAucunMotDePasse(valeur: unknown): void {
  if (Array.isArray(valeur)) {
    for (const item of valeur) verifierAucunMotDePasse(item);
    return;
  }
  if (valeur && typeof valeur === 'object') {
    for (const [cle, sousValeur] of Object.entries(valeur)) {
      expect(cle).not.toBe('motDePasse');
      verifierAucunMotDePasse(sousValeur);
    }
  }
}

/** Compare deux heures exprimées sur la base TIME 1970-01-01 (écart absolu en secondes). */
function ecartSecondesHeure(isoTime: string, reference: Date): number {
  const heurePointee = new Date(isoTime);
  const [h, m, s] = reference
    .toISOString()
    .slice(11, 19)
    .split(':')
    .map(Number);
  const secondesRef = h * 3600 + m * 60 + s;
  const secondesPointees =
    heurePointee.getUTCHours() * 3600 +
    heurePointee.getUTCMinutes() * 60 +
    heurePointee.getUTCSeconds();
  const brut = Math.abs(secondesPointees - secondesRef);
  return Math.min(brut, 24 * 3600 - brut);
}

describe('Pointage des professeurs (e2e PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  let etabAId = '';
  let etabBId = '';
  let pointageB1Id = '';
  let pointageJ4ProfA2Id = '';

  const users: Record<string, { id: string; email: string }> = {};
  const tokens: Record<string, string> = {};
  const idsUtilisateursCrees: string[] = [];

  const dates = {
    aujourdhui: new Date().toISOString().slice(0, 10),
    hier: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10),
    avantHier: new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10),
    j3: new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10),
    j4: new Date(Date.now() - 4 * 86_400_000).toISOString().slice(0, 10),
  };

  let ancienneLimiteEnv: string | undefined;

  const login = async (email: string): Promise<string> => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, motDePasse: 'MotDePasse123!' });
    expect(res.status).toBe(201);
    return res.body.accessToken as string;
  };

  const auth = (cle: string) => ({
    Authorization: `Bearer ${tokens[cle]}`,
  });

  beforeAll(async () => {
    ancienneLimiteEnv = process.env.POINTAGE_HEURE_LIMITE_ARRIVEE;
    delete process.env.POINTAGE_HEURE_LIMITE_ARRIVEE;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<App>();
    configureSecuriteHttp(app);
    app.useGlobalPipes(buildValidationPipe());
    await app.init();
    await app.listen(0);

    prisma = app.get(PrismaService);

    const [etabA, etabB] = await Promise.all([
      prisma.etablissement.create({
        data: {
          nom: `Etab Pointage A ${suffix}`,
          type: TypeEtablissement.LYCEE,
        },
      }),
      prisma.etablissement.create({
        data: {
          nom: `Etab Pointage B ${suffix}`,
          type: TypeEtablissement.COLLEGE,
        },
      }),
    ]);
    etabAId = etabA.id;
    etabBId = etabB.id;

    const motDePasseHash = await bcrypt.hash('MotDePasse123!', 10);
    const specifications: Array<{
      cle: string;
      etablissementId: string;
      role: RoleUtilisateur;
      nom: string;
      prenom: string;
    }> = [
      {
        cle: 'dirA',
        etablissementId: etabAId,
        role: RoleUtilisateur.DIRECTEUR,
        nom: 'DirecteurA',
        prenom: 'Paul',
      },
      {
        cle: 'secA',
        etablissementId: etabAId,
        role: RoleUtilisateur.SECRETAIRE,
        nom: 'SecretaireA',
        prenom: 'Claire',
      },
      {
        cle: 'profA1',
        etablissementId: etabAId,
        role: RoleUtilisateur.PROFESSEUR,
        nom: 'Rakoto',
        prenom: 'Andry',
      },
      {
        cle: 'profA2',
        etablissementId: etabAId,
        role: RoleUtilisateur.PROFESSEUR,
        nom: 'Rabe',
        prenom: 'Lova',
      },
      {
        cle: 'profB1',
        etablissementId: etabBId,
        role: RoleUtilisateur.PROFESSEUR,
        nom: 'Externe',
        prenom: 'Soa',
      },
      {
        cle: 'eleveA',
        etablissementId: etabAId,
        role: RoleUtilisateur.ELEVE,
        nom: 'EleveA',
        prenom: 'Tino',
      },
    ];

    for (const spec of specifications) {
      const u = await prisma.utilisateur.create({
        data: {
          etablissementId: spec.etablissementId,
          email: `${spec.cle}.${suffix}@pointage-e2e.mg`,
          motDePasse: motDePasseHash,
          nom: spec.nom,
          prenom: spec.prenom,
          role: spec.role,
        },
      });
      users[spec.cle] = { id: u.id, email: u.email };
      idsUtilisateursCrees.push(u.id);
    }

    for (const cle of ['dirA', 'secA', 'profA1', 'profA2', 'eleveA']) {
      tokens[cle] = await login(users[cle].email);
    }

    // Pointage appartenant à l'établissement B (créé directement en base pour les tests cross-tenant)
    const pointageB = await prisma.pointage.create({
      data: {
        professeurId: users.profB1.id,
        datePointage: new Date(`${dates.hier}T00:00:00.000Z`),
        heureArrivee: new Date('1970-01-01T07:00:00.000Z'),
        statut: 'PRESENT',
      },
    });
    pointageB1Id = pointageB.id;

    // Pointage de profA2 à J-4 pour tester les conflits de changement de date
    const pointageJ4 = await prisma.pointage.create({
      data: {
        professeurId: users.profA2.id,
        datePointage: new Date(`${dates.j4}T00:00:00.000Z`),
        heureArrivee: new Date('1970-01-01T07:00:00.000Z'),
        statut: 'PRESENT',
      },
    });
    pointageJ4ProfA2Id = pointageJ4.id;
  });

  afterAll(async () => {
    if (ancienneLimiteEnv === undefined) {
      delete process.env.POINTAGE_HEURE_LIMITE_ARRIVEE;
    } else {
      process.env.POINTAGE_HEURE_LIMITE_ARRIVEE = ancienneLimiteEnv;
    }
    if (prisma) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { utilisateurId: { in: idsUtilisateursCrees } },
            { entiteId: { in: idsUtilisateursCrees } },
          ],
        },
      });
      await prisma.pointage.deleteMany({
        where: { professeurId: { in: idsUtilisateursCrees } },
      });
      await prisma.utilisateur.deleteMany({
        where: { id: { in: idsUtilisateursCrees } },
      });
      await prisma.etablissement.deleteMany({
        where: { id: { in: [etabAId, etabBId].filter(Boolean) } },
      });
    }
    await app?.close();
  });

  describe('1. Authentification et contrôle d’accès par rôle', () => {
    it('renvoie 401 au format 5 clés sans jeton JWT', async () => {
      const resGet = await request(app.getHttpServer()).get('/pointage');
      expect(resGet.status).toBe(401);
      verifierContratErreur(resGet.body, 401);

      const resPost = await request(app.getHttpServer())
        .post('/pointage')
        .send({ professeurId: users.profA1.id, datePointage: dates.hier });
      expect(resPost.status).toBe(401);
      verifierContratErreur(resPost.body, 401);

      const resMoi = await request(app.getHttpServer()).get('/pointage/moi');
      expect(resMoi.status).toBe(401);
    });

    it('renvoie 403 au format 5 clés à un ELEVE sur les routes pointage', async () => {
      const appels = [
        () => request(app.getHttpServer()).get('/pointage').set(auth('eleveA')),
        () =>
          request(app.getHttpServer())
            .post('/pointage')
            .set(auth('eleveA'))
            .send({ professeurId: users.profA1.id, datePointage: dates.j3 }),
        () =>
          request(app.getHttpServer()).get('/pointage/moi').set(auth('eleveA')),
        () =>
          request(app.getHttpServer())
            .post('/pointage/moi/arrivee')
            .set(auth('eleveA'))
            .send({}),
        () =>
          request(app.getHttpServer())
            .patch(`/pointage/${pointageJ4ProfA2Id}`)
            .set(auth('eleveA'))
            .send({ statut: 'ABSENT' }),
        () =>
          request(app.getHttpServer())
            .delete(`/pointage/${pointageJ4ProfA2Id}`)
            .set(auth('eleveA')),
      ];
      for (const appel of appels) {
        const res = await appel();
        expect(res.status).toBe(403);
        verifierContratErreur(res.body, 403);
      }
    });

    it('interdit à un professeur la liste globale, la création manuelle et la suppression (403)', async () => {
      const liste = await request(app.getHttpServer())
        .get('/pointage')
        .set(auth('profA1'));
      expect(liste.status).toBe(403);
      verifierContratErreur(liste.body, 403);

      const creation = await request(app.getHttpServer())
        .post('/pointage')
        .set(auth('profA1'))
        .send({ professeurId: users.profA1.id, datePointage: dates.j3 });
      expect(creation.status).toBe(403);

      const suppression = await request(app.getHttpServer())
        .delete(`/pointage/${pointageJ4ProfA2Id}`)
        .set(auth('secA'));
      expect(suppression.status).toBe(403);
      verifierContratErreur(suppression.body, 403);
    });
  });

  describe('2. Auto-pointage du professeur (/pointage/moi)', () => {
    it('refuse le départ sans arrivée du jour (404 au format 5 clés)', async () => {
      const res = await request(app.getHttpServer())
        .post('/pointage/moi/depart')
        .set(auth('profA1'))
        .send({});
      expect(res.status).toBe(404);
      verifierContratErreur(res.body, 404);
    });

    it('enregistre l’arrivée à l’heure serveur (200, anti-triche sur le body envoyé)', async () => {
      const avant = new Date();
      const res = await request(app.getHttpServer())
        .post('/pointage/moi/arrivee')
        .set(auth('profA1'))
        .send({
          heureArrivee: '03:00',
          datePointage: dates.j4,
          statut: 'PRESENT',
        });
      const apres = new Date();

      expect(res.status).toBe(200);
      expect(res.body.professeurId).toBe(users.profA1.id);
      expect(res.body.datePointage).toBe(`${dates.aujourdhui}T00:00:00.000Z`);
      expect(res.body.heureArrivee.slice(0, 10)).toBe('1970-01-01');
      expect(res.body.heureDepart).toBeNull();
      expect(ecartSecondesHeure(res.body.heureArrivee, avant)).toBeLessThan(
        120,
      );
      expect(ecartSecondesHeure(res.body.heureArrivee, apres)).toBeLessThan(
        120,
      );

      // Le statut suit réellement l'heure serveur (heureArrivee > 07:30 => RETARD)
      expect(['PRESENT', 'RETARD']).toContain(res.body.statut);
      verifierAucunMotDePasse(res.body);
      expect(res.body.professeur.email).toBe(users.profA1.email);
    });

    it('refuse une seconde arrivée le même jour (409 au format 5 clés)', async () => {
      const res = await request(app.getHttpServer())
        .post('/pointage/moi/arrivee')
        .set(auth('profA1'))
        .send({});
      expect(res.status).toBe(409);
      verifierContratErreur(res.body, 409);
      expect(res.body.message).toContain('déjà');
    });

    it('GET /pointage/moi ne renvoie que les pointages du professeur connecté', async () => {
      const moi = await request(app.getHttpServer())
        .get('/pointage/moi')
        .set(auth('profA1'));
      expect(moi.status).toBe(200);
      expect(moi.body.total).toBe(1);
      expect(moi.body.data).toHaveLength(1);
      expect(moi.body.data[0].professeurId).toBe(users.profA1.id);
      expect(moi.body.page).toBe(1);
      expect(moi.body.limit).toBe(20);
      expect(moi.body.totalPages).toBe(1);
      verifierAucunMotDePasse(moi.body);

      const autre = await request(app.getHttpServer())
        .get('/pointage/moi')
        .set(auth('profA2'));
      expect(autre.status).toBe(200);
      expect(autre.body.total).toBe(1); // Uniquement le pointage J-4 créé en beforeAll
      expect(autre.body.data[0].professeurId).toBe(users.profA2.id);
    });

    it('enregistre le départ (200) puis refuse un second départ (400)', async () => {
      const depart = await request(app.getHttpServer())
        .post('/pointage/moi/depart')
        .set(auth('profA1'))
        .send({});
      expect(depart.status).toBe(200);
      expect(depart.body.heureDepart).not.toBeNull();
      expect(depart.body.heureDepart.slice(0, 10)).toBe('1970-01-01');

      const departMs = new Date(depart.body.heureDepart).getTime();
      const arriveeMs = new Date(depart.body.heureArrivee).getTime();
      expect(departMs).toBeGreaterThanOrEqual(arriveeMs);

      const secondDepart = await request(app.getHttpServer())
        .post('/pointage/moi/depart')
        .set(auth('profA1'))
        .send({});
      expect(secondDepart.status).toBe(400);
      verifierContratErreur(secondDepart.body, 400);
    });
  });

  describe('3. Création manuelle par la direction / le secrétariat et règles métier', () => {
    it('enregistre un pointage PRESENT (07:15 / 16:30) pour le secrétaire et normalise les dates', async () => {
      const res = await request(app.getHttpServer())
        .post('/pointage')
        .set(auth('secA'))
        .send({
          professeurId: users.profA2.id,
          datePointage: dates.hier,
          heureArrivee: '07:15',
          heureDepart: '16:30',
        });
      expect(res.status).toBe(201);
      expect(res.body.statut).toBe('PRESENT');
      expect(res.body.datePointage).toBe(`${dates.hier}T00:00:00.000Z`);
      expect(res.body.heureArrivee).toBe('1970-01-01T07:15:00.000Z');
      expect(res.body.heureDepart).toBe('1970-01-01T16:30:00.000Z');
      verifierAucunMotDePasse(res.body);
    });

    it('refuse le doublon (même professeur, même jour, même en ISO complet) avec 409', async () => {
      const res = await request(app.getHttpServer())
        .post('/pointage')
        .set(auth('dirA'))
        .send({
          professeurId: users.profA2.id,
          datePointage: `${dates.hier}T18:45:00.000Z`,
          heureArrivee: '07:00',
        });
      expect(res.status).toBe(409);
      verifierContratErreur(res.body, 409);
    });

    it('calcule automatiquement RETARD quand heureArrivee dépasse 07:30 (et respecte une limite personnalisée)', async () => {
      const retard = await request(app.getHttpServer())
        .post('/pointage')
        .set(auth('dirA'))
        .send({
          professeurId: users.profA2.id,
          datePointage: dates.avantHier,
          heureArrivee: '08:45',
        });
      expect(retard.status).toBe(201);
      expect(retard.body.statut).toBe('RETARD');
      expect(retard.body.heureDepart).toBeNull();

      process.env.POINTAGE_HEURE_LIMITE_ARRIVEE = '09:00';
      try {
        const custom = await request(app.getHttpServer())
          .post('/pointage')
          .set(auth('dirA'))
          .send({
            professeurId: users.profA1.id,
            datePointage: dates.j3,
            heureArrivee: '08:20',
          });
        expect(custom.status).toBe(201);
        expect(custom.body.statut).toBe('PRESENT');
      } finally {
        delete process.env.POINTAGE_HEURE_LIMITE_ARRIVEE;
      }
    });

    it('respecte le statut ABSENT explicite même avec une heure d’arrivée tardive', async () => {
      const res = await request(app.getHttpServer())
        .post('/pointage')
        .set(auth('dirA'))
        .send({
          professeurId: users.profA2.id,
          datePointage: dates.j3,
          heureArrivee: '09:10',
          statut: 'ABSENT',
        });
      expect(res.status).toBe(201);
      expect(res.body.statut).toBe('ABSENT');
    });

    it('renvoie 404 pour un professeur d’un autre établissement et 400 pour un non-professeur', async () => {
      const crossTenant = await request(app.getHttpServer())
        .post('/pointage')
        .set(auth('dirA'))
        .send({ professeurId: users.profB1.id, datePointage: dates.j3 });
      expect(crossTenant.status).toBe(404);
      verifierContratErreur(crossTenant.body, 404);

      const nonProf = await request(app.getHttpServer())
        .post('/pointage')
        .set(auth('dirA'))
        .send({ professeurId: users.secA.id, datePointage: dates.j3 });
      expect(nonProf.status).toBe(400);
      verifierContratErreur(nonProf.body, 400);
    });

    it('renvoie 400 pour départ < arrivée, heure invalide ou plage de dates incohérente', async () => {
      const intervalle = await request(app.getHttpServer())
        .post('/pointage')
        .set(auth('dirA'))
        .send({
          professeurId: users.profA2.id,
          datePointage: dates.j4,
          heureArrivee: '10:00',
          heureDepart: '09:00',
        });
      expect(intervalle.status).toBe(400);
      verifierContratErreur(intervalle.body, 400);

      const heureInvalide = await request(app.getHttpServer())
        .post('/pointage')
        .set(auth('dirA'))
        .send({
          professeurId: users.profA2.id,
          datePointage: dates.j4,
          heureDepart: '25:70',
        });
      expect(heureInvalide.status).toBe(400);
      verifierContratErreur(heureInvalide.body, 400);

      const plage = await request(app.getHttpServer())
        .get('/pointage')
        .query({ dateDebut: dates.hier, dateFin: dates.avantHier })
        .set(auth('dirA'));
      expect(plage.status).toBe(400);
      verifierContratErreur(plage.body, 400);
    });
  });

  describe('4. Listes filtrées, pagination, historique par professeur et isolation', () => {
    it('GET /pointage scope à l’établissement du JWT et n’expose aucun motDePasse', async () => {
      const res = await request(app.getHttpServer())
        .get('/pointage')
        .set(auth('dirA'));
      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(typeof res.body.total).toBe('number');
      expect(res.body.total).toBe(res.body.data.length);
      for (const item of res.body.data) {
        expect(item.professeur.etablissementId).toBe(etabAId);
        expect(item.professeurId).not.toBe(users.profB1.id);
      }
      verifierAucunMotDePasse(res.body);
      expect(JSON.stringify(res.body)).not.toContain('$2');
    });

    it('filtre par statut, date exacte, plage de dates et professeurId', async () => {
      const parStatut = await request(app.getHttpServer())
        .get('/pointage')
        .query({ statut: 'RETARD' })
        .set(auth('dirA'));
      expect(parStatut.status).toBe(200);
      expect(parStatut.body.total).toBeGreaterThanOrEqual(1);
      for (const item of parStatut.body.data) {
        expect(item.statut).toBe('RETARD');
      }

      const parDate = await request(app.getHttpServer())
        .get('/pointage')
        .query({ date: dates.hier })
        .set(auth('dirA'));
      expect(parDate.status).toBe(200);
      expect(parDate.body.total).toBe(1);
      expect(parDate.body.data[0].professeurId).toBe(users.profA2.id);

      const parPlage = await request(app.getHttpServer())
        .get('/pointage')
        .query({ dateDebut: dates.avantHier, dateFin: dates.hier })
        .set(auth('dirA'));
      expect(parPlage.status).toBe(200);
      expect(parPlage.body.total).toBe(2);

      const parProf = await request(app.getHttpServer())
        .get('/pointage')
        .query({ professeurId: users.profA2.id })
        .set(auth('dirA'));
      expect(parProf.status).toBe(200);
      for (const item of parProf.body.data) {
        expect(item.professeurId).toBe(users.profA2.id);
      }
    });

    it('pagine correctement et valide les query params (limit > 100, page <= 0, professeurId non UUID)', async () => {
      const page2 = await request(app.getHttpServer())
        .get('/pointage')
        .query({ page: '2', limit: '2' })
        .set(auth('dirA'));
      expect(page2.status).toBe(200);
      expect(page2.body.page).toBe(2);
      expect(page2.body.limit).toBe(2);
      expect(page2.body.data.length).toBeLessThanOrEqual(2);

      for (const query of [
        { limit: '101' },
        { page: '0' },
        { professeurId: 'invalide' },
      ]) {
        const res = await request(app.getHttpServer())
          .get('/pointage')
          .query(query)
          .set(auth('dirA'));
        expect(res.status).toBe(400);
        verifierContratErreur(res.body, 400);
      }
    });

    it('GET /pointage/professeur/:professeurId liste l’historique d’un professeur de l’établissement et 404 pour un autre établissement', async () => {
      const ok = await request(app.getHttpServer())
        .get(`/pointage/professeur/${users.profA2.id}`)
        .set(auth('secA'));
      expect(ok.status).toBe(200);
      expect(ok.body.total).toBeGreaterThanOrEqual(3);
      for (const item of ok.body.data) {
        expect(item.professeurId).toBe(users.profA2.id);
      }

      const crossTenant = await request(app.getHttpServer())
        .get(`/pointage/professeur/${users.profB1.id}`)
        .set(auth('dirA'));
      expect(crossTenant.status).toBe(404);
      verifierContratErreur(crossTenant.body, 404);
    });
  });

  describe('5. Consultation individuelle, modification PATCH et suppression DELETE', () => {
    let pointageProfA2HierId = '';

    beforeAll(async () => {
      const p = await prisma.pointage.findFirst({
        where: {
          professeurId: users.profA2.id,
          datePointage: new Date(`${dates.hier}T00:00:00.000Z`),
        },
      });
      pointageProfA2HierId = p!.id;
    });

    it('GET /pointage/:id autorise le titulaire, refuse un collègue professeur (404) et isole les établissements (404)', async () => {
      const propre = await request(app.getHttpServer())
        .get(`/pointage/${pointageProfA2HierId}`)
        .set(auth('profA2'));
      expect(propre.status).toBe(200);
      expect(propre.body.id).toBe(pointageProfA2HierId);
      verifierAucunMotDePasse(propre.body);

      const autreProf = await request(app.getHttpServer())
        .get(`/pointage/${pointageProfA2HierId}`)
        .set(auth('profA1'));
      expect(autreProf.status).toBe(404);
      verifierContratErreur(autreProf.body, 404);

      const crossTenant = await request(app.getHttpServer())
        .get(`/pointage/${pointageB1Id}`)
        .set(auth('dirA'));
      expect(crossTenant.status).toBe(404);
      verifierContratErreur(crossTenant.body, 404);

      const idInvalide = await request(app.getHttpServer())
        .get('/pointage/pas-un-uuid')
        .set(auth('dirA'));
      expect(idInvalide.status).toBe(400);
      verifierContratErreur(idInvalide.body, 400);
    });

    it('PATCH /pointage/:id met à jour statut et heure de départ, ignore professeurId et vérifie la cohérence des heures', async () => {
      // Créer d'abord une arrivée tardive sur un jour libre (J-5) via PATCH sur le pointage J-4
      const cible = await request(app.getHttpServer())
        .patch(`/pointage/${pointageJ4ProfA2Id}`)
        .set(auth('secA'))
        .send({ statut: 'RETARD', heureArrivee: '08:10' });
      expect(cible.status).toBe(200);
      expect(cible.body.statut).toBe('RETARD');

      // La direction corrige manuellement le statut en PRESENT : respecté même avec arrivée 08:10
      const corrige = await request(app.getHttpServer())
        .patch(`/pointage/${pointageJ4ProfA2Id}`)
        .set(auth('dirA'))
        .send({ statut: 'PRESENT', professeurId: users.profB1.id });
      expect(corrige.status).toBe(200);
      expect(corrige.body.statut).toBe('PRESENT');
      expect(corrige.body.professeurId).toBe(users.profA2.id);

      // Heure de départ cohérente acceptée
      const avecDepart = await request(app.getHttpServer())
        .patch(`/pointage/${pointageJ4ProfA2Id}`)
        .set(auth('secA'))
        .send({ heureDepart: '17:15' });
      expect(avecDepart.status).toBe(200);
      expect(avecDepart.body.heureDepart).toBe('1970-01-01T17:15:00.000Z');

      // Heure de départ antérieure à 08:10 refusée (400)
      const departInvalide = await request(app.getHttpServer())
        .patch(`/pointage/${pointageJ4ProfA2Id}`)
        .set(auth('secA'))
        .send({ heureDepart: '07:00' });
      expect(departInvalide.status).toBe(400);
      verifierContratErreur(departInvalide.body, 400);

      // Déplacement de date en collision avec un pointage existant (hier) -> 409
      const collision = await request(app.getHttpServer())
        .patch(`/pointage/${pointageJ4ProfA2Id}`)
        .set(auth('dirA'))
        .send({ datePointage: dates.hier });
      expect(collision.status).toBe(409);
      verifierContratErreur(collision.body, 409);

      // Modification interdite à un professeur (403)
      const interdit = await request(app.getHttpServer())
        .patch(`/pointage/${pointageJ4ProfA2Id}`)
        .set(auth('profA2'))
        .send({ statut: 'PRESENT' });
      expect(interdit.status).toBe(403);
    });

    it('DELETE /pointage/:id isole les établissements puis supprime définitivement pour le directeur', async () => {
      const crossTenant = await request(app.getHttpServer())
        .delete(`/pointage/${pointageB1Id}`)
        .set(auth('dirA'));
      expect(crossTenant.status).toBe(404);
      verifierContratErreur(crossTenant.body, 404);

      const supprime = await request(app.getHttpServer())
        .delete(`/pointage/${pointageJ4ProfA2Id}`)
        .set(auth('dirA'));
      expect(supprime.status).toBe(200);
      verifierAucunMotDePasse(supprime.body);

      const verif = await request(app.getHttpServer())
        .get(`/pointage/${pointageJ4ProfA2Id}`)
        .set(auth('dirA'));
      expect(verif.status).toBe(404);
    });
  });
});

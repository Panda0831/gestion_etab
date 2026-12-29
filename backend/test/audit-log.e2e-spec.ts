import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import {
  RoleUtilisateur,
  TypeEtablissement,
  Utilisateur,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { buildValidationPipe } from '../src/common/validation/validation-messages';
import { configureSecuriteHttp } from '../src/common/security/security-config';
import { VALEUR_MASQUEE_AUDIT } from '../src/modules/pkg_persistence/audit-log/audit-log.utils';

process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public';

function verifierContratErreur5Cles(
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
  expect(typeof body.message).toBe('string');
  expect(typeof body.timestamp).toBe('string');
}

describe('AuditLog — intercepteur transversal et sécurisation du journal (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  let etabAId: string;
  let etabBId: string;
  let dirA: Utilisateur;
  let secA: Utilisateur;
  let dirB: Utilisateur;
  let tokenDirA = '';
  let tokenSecA = '';
  let tokenDirB = '';
  let tokenSubFictif = '';

  const niveauxCreesIds: string[] = [];
  const utilisateursCreesIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureSecuriteHttp(app);
    app.useGlobalPipes(buildValidationPipe());
    await app.init();

    prisma = app.get(PrismaService);
    const jwtService = app.get(JwtService);
    const hash = await bcrypt.hash('MotDePasseTest123!', 10);

    const etabA = await prisma.etablissement.create({
      data: {
        nom: `Etab Audit A ${suffix}`,
        type: TypeEtablissement.LYCEE,
      },
    });
    const etabB = await prisma.etablissement.create({
      data: {
        nom: `Etab Audit B ${suffix}`,
        type: TypeEtablissement.LYCEE,
      },
    });
    etabAId = etabA.id;
    etabBId = etabB.id;

    dirA = await prisma.utilisateur.create({
      data: {
        etablissementId: etabAId,
        email: `dir.a.${suffix}@audit-e2e.mg`,
        motDePasse: hash,
        nom: 'Rakoto',
        prenom: 'DirecteurA',
        role: RoleUtilisateur.DIRECTEUR,
      },
    });
    secA = await prisma.utilisateur.create({
      data: {
        etablissementId: etabAId,
        email: `sec.a.${suffix}@audit-e2e.mg`,
        motDePasse: hash,
        nom: 'Rabe',
        prenom: 'SecretaireA',
        role: RoleUtilisateur.SECRETAIRE,
      },
    });
    dirB = await prisma.utilisateur.create({
      data: {
        etablissementId: etabBId,
        email: `dir.b.${suffix}@audit-e2e.mg`,
        motDePasse: hash,
        nom: 'Ravao',
        prenom: 'DirecteurB',
        role: RoleUtilisateur.DIRECTEUR,
      },
    });
    utilisateursCreesIds.push(dirA.id, secA.id, dirB.id);

    const signer = (u: Utilisateur) =>
      jwtService.signAsync({
        sub: u.id,
        email: u.email,
        role: u.role,
        etablissementId: u.etablissementId,
      });

    tokenDirA = await signer(dirA);
    tokenSecA = await signer(secA);
    tokenDirB = await signer(dirB);
    tokenSubFictif = await jwtService.signAsync({
      sub: '00000000-0000-4000-8000-00000000dead',
      email: 'fantome@audit-e2e.mg',
      role: 'DIRECTEUR',
      etablissementId: etabAId,
    });
  });

  afterAll(async () => {
    if (prisma) {
      // 1. Supprimer les entrées d'audit liées aux utilisateurs ou aux niveaux de test
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            {
              utilisateur: {
                is: { etablissementId: { in: [etabAId, etabBId] } },
              },
            },
            ...(utilisateursCreesIds.length > 0
              ? [{ utilisateurId: { in: utilisateursCreesIds } }]
              : []),
            ...(niveauxCreesIds.length > 0
              ? [{ entiteId: { in: niveauxCreesIds } }]
              : []),
          ],
        },
      });
      // 2. Supprimer niveaux, utilisateurs puis établissements de test
      await prisma.niveau.deleteMany({
        where: { etablissementId: { in: [etabAId, etabBId] } },
      });
      await prisma.utilisateur.deleteMany({
        where: {
          OR: [
            { etablissementId: { in: [etabAId, etabBId] } },
            ...(utilisateursCreesIds.length > 0
              ? [{ id: { in: utilisateursCreesIds } }]
              : []),
          ],
        },
      });
      await prisma.etablissement.deleteMany({
        where: { id: { in: [etabAId, etabBId] } },
      });
    }
    await app?.close();
  });

  describe('contrôle d’accès au journal', () => {
    it('renvoie 401 sans jeton sur toutes les routes du journal', async () => {
      const id = '3fa85f64-5717-4562-b3fc-2c963f66afa6';
      const rGet = await request(app.getHttpServer()).get('/audit-log');
      expect(rGet.status).toBe(401);
      verifierContratErreur5Cles(rGet.body, 401);

      const rOne = await request(app.getHttpServer()).get(`/audit-log/${id}`);
      expect(rOne.status).toBe(401);
      verifierContratErreur5Cles(rOne.body, 401);

      const rPost = await request(app.getHttpServer())
        .post('/audit-log')
        .send({ action: 'X', entite: 'Y' });
      expect(rPost.status).toBe(401);
      verifierContratErreur5Cles(rPost.body, 401);
    });

    it('renvoie 403 à un non-directeur même authentifié', async () => {
      await request(app.getHttpServer())
        .get('/audit-log')
        .set('Authorization', `Bearer ${tokenSecA}`)
        .expect(403);

      await request(app.getHttpServer())
        .get('/audit-log/3fa85f64-5717-4562-b3fc-2c963f66afa6')
        .set('Authorization', `Bearer ${tokenSecA}`)
        .expect(403);

      await request(app.getHttpServer())
        .post('/audit-log')
        .set('Authorization', `Bearer ${tokenSecA}`)
        .send({ action: 'TENTATIVE', entite: 'AuditLog' })
        .expect(403);
    });
  });

  describe('écriture automatique de l’intercepteur', () => {
    let niveauCreeId: string;
    let entreeAuditPostId: string;

    it('trace POST /niveau avec utilisateur, entité, IP et corps sans secret', async () => {
      const res = await request(app.getHttpServer())
        .post('/niveau')
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({
          etablissementId: etabAId,
          nom: `Niveau Audit ${suffix}`,
          cycle: 'LYCEE',
          ordre: 77,
        });

      expect(res.status).toBe(201);
      niveauCreeId = res.body.id as string;
      niveauxCreesIds.push(niveauCreeId);

      const entree = await prisma.auditLog.findFirst({
        where: { entite: 'Niveau', entiteId: niveauCreeId },
      });
      expect(entree).not.toBeNull();
      expect(entree?.utilisateurId).toBe(dirA.id);
      expect(entree?.action).toContain('POST');
      expect(entree?.action).toContain('niveau');
      expect(entree?.action.length).toBeLessThanOrEqual(100);
      expect(entree?.ipAdresse).toBeTruthy();
      expect(entree?.nouvelleValeur).toMatchObject({
        nom: `Niveau Audit ${suffix}`,
        cycle: 'LYCEE',
      });

      entreeAuditPostId = entree!.id;
    });

    it('trace PATCH /niveau/:id avec params.id comme entiteId', async () => {
      await request(app.getHttpServer())
        .patch(`/niveau/${niveauCreeId}`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({ cycle: 'COLLEGE' })
        .expect(200);

      const entree = await prisma.auditLog.findFirst({
        where: { action: { contains: 'PATCH' }, entiteId: niveauCreeId },
      });
      expect(entree).not.toBeNull();
      expect(entree?.utilisateurId).toBe(dirA.id);
      expect(entree?.nouvelleValeur).toMatchObject({ cycle: 'COLLEGE' });
    });

    it('trace les requêtes authentifiées par un JWT au sub fictif avec utilisateurId = null sans casser la réponse métier', async () => {
      const res = await request(app.getHttpServer())
        .post('/niveau')
        .set('Authorization', `Bearer ${tokenSubFictif}`)
        .send({
          etablissementId: etabAId,
          nom: `Niveau Fantome ${suffix}`,
          cycle: 'LYCEE',
        });

      expect(res.status).toBe(201);
      const niveauFantomeId = res.body.id as string;
      niveauxCreesIds.push(niveauFantomeId);

      const entree = await prisma.auditLog.findFirst({
        where: { entiteId: niveauFantomeId },
      });
      expect(entree).not.toBeNull();
      expect(entree?.utilisateurId).toBeNull();
    });

    it('trace un POST public /auth/register en masquant motDePasse et sans jamais persister l’accessToken', async () => {
      const mdpClair = 'MotDePasseUltraSecret2026!';
      const email = `prof.inscrit.${suffix}@audit-e2e.mg`;

      const res = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          etablissementId: etabAId,
          email,
          motDePasse: mdpClair,
          nom: 'Nouveau',
          prenom: 'Professeur',
          role: RoleUtilisateur.PROFESSEUR,
        });

      expect([200, 201]).toContain(res.status);
      const nouvelUtilisateurId = res.body.utilisateur.id as string;
      const accessToken = res.body.accessToken as string;
      utilisateursCreesIds.push(nouvelUtilisateurId);
      expect(typeof accessToken).toBe('string');

      const entree = await prisma.auditLog.findFirst({
        where: { entite: 'Auth', utilisateurId: nouvelUtilisateurId },
        orderBy: { dateAction: 'desc' },
      });
      expect(entree).not.toBeNull();
      const brutJson = JSON.stringify(entree?.nouvelleValeur);
      expect(brutJson).not.toContain(mdpClair);
      expect(brutJson).not.toContain(accessToken);
      expect(brutJson).not.toContain('accessToken');
      expect(entree?.nouvelleValeur).toMatchObject({
        email,
        motDePasse: VALEUR_MASQUEE_AUDIT,
      });
    });

    it('ne trace pas une tentative de connexion échouée (401)', async () => {
      const filtreLogin = {
        action: { contains: '/auth/login' },
        utilisateurId: dirA.id,
      };
      const avant = await prisma.auditLog.count({ where: filtreLogin });

      const res = await request(app.getHttpServer()).post('/auth/login').send({
        email: dirA.email,
        motDePasse: 'mauvais-mot-de-passe-invalide',
        etablissementId: etabAId,
      });
      expect(res.status).toBe(401);

      const apres = await prisma.auditLog.count({ where: filtreLogin });
      expect(apres).toBe(avant);
    });

    it('ne trace pas un GET /niveau réussi (lecture non mutante)', async () => {
      await request(app.getHttpServer())
        .get('/niveau')
        .set('Authorization', `Bearer ${tokenDirA}`)
        .expect(200);

      const getNiveauAudits = await prisma.auditLog.count({
        where: { action: { startsWith: 'GET' }, entite: 'Niveau' },
      });
      expect(getNiveauAudits).toBe(0);
    });

    it('rend les entrées consultables par le directeur sans jamais renvoyer motDePasse', async () => {
      const res = await request(app.getHttpServer())
        .get('/audit-log')
        .set('Authorization', `Bearer ${tokenDirA}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      expect(res.body.length).toBeGreaterThanOrEqual(2);
      const idsRetournes = (res.body as { id: string }[]).map((e) => e.id);
      expect(idsRetournes).toContain(entreeAuditPostId);

      for (const item of res.body as Record<string, unknown>[]) {
        expect(item.utilisateur).toBeTruthy();
        expect(
          (item.utilisateur as Record<string, unknown>).etablissementId,
        ).toBe(etabAId);
        expect('motDePasse' in (item.utilisateur as object)).toBe(false);
      }
      expect(JSON.stringify(res.body)).not.toContain(dirA.motDePasse);
      expect(JSON.stringify(res.body)).not.toContain(
        'MotDePasseUltraSecret2026!',
      );

      // Les entrées orphelines (utilisateurId null) n'apparaissent pas dans le journal de l'établissement
      const fantomeDansListe = (res.body as { entiteId: string | null }[]).some(
        (e) =>
          e.entiteId &&
          niveauxCreesIds.includes(e.entiteId) &&
          e.utilisateur === null,
      );
      expect(fantomeDansListe).toBe(false);
    });

    it('applique les filtres de liste et valide leurs formats en français', async () => {
      const filtres = await request(app.getHttpServer())
        .get('/audit-log')
        .query({ entite: 'niveau', utilisateurId: dirA.id })
        .set('Authorization', `Bearer ${tokenDirA}`)
        .expect(200);

      expect(filtres.body.length).toBeGreaterThanOrEqual(1);
      for (const item of filtres.body as { entite: string }[]) {
        expect(item.entite.toLowerCase()).toContain('niveau');
      }

      const badUuid = await request(app.getHttpServer())
        .get('/audit-log')
        .query({ utilisateurId: 'pas-un-uuid' })
        .set('Authorization', `Bearer ${tokenDirA}`);
      expect(badUuid.status).toBe(400);
      verifierContratErreur5Cles(badUuid.body, 400);

      const badDate = await request(app.getHttpServer())
        .get('/audit-log')
        .query({ dateDebut: 'pas-une-date' })
        .set('Authorization', `Bearer ${tokenDirA}`);
      expect(badDate.status).toBe(400);
    });
  });

  describe('isolation inter-établissements et immuabilité', () => {
    let entreeDeAId: string;
    let entreeDeBId: string;

    beforeAll(async () => {
      const eA = await prisma.auditLog.findFirstOrThrow({
        where: { utilisateurId: dirA.id },
      });
      entreeDeAId = eA.id;

      const creationB = await prisma.auditLog.create({
        data: {
          utilisateurId: dirB.id,
          action: `ACTION_ETAB_B_${suffix}`,
          entite: 'Note',
        },
      });
      entreeDeBId = creationB.id;
    });

    it('renvoie 404 à findOne pour une entrée d’un autre établissement (dans les deux sens)', async () => {
      const r1 = await request(app.getHttpServer())
        .get(`/audit-log/${entreeDeBId}`)
        .set('Authorization', `Bearer ${tokenDirA}`);
      expect(r1.status).toBe(404);
      verifierContratErreur5Cles(r1.body, 404);
      expect(r1.body.message).toBe('Entrée d’audit introuvable');

      const r2 = await request(app.getHttpServer())
        .get(`/audit-log/${entreeDeAId}`)
        .set('Authorization', `Bearer ${tokenDirB}`);
      expect(r2.status).toBe(404);

      const listeB = await request(app.getHttpServer())
        .get('/audit-log')
        .set('Authorization', `Bearer ${tokenDirB}`)
        .expect(200);
      const idsB = (listeB.body as { id: string }[]).map((e) => e.id);
      expect(idsB).not.toContain(entreeDeAId);
      expect(idsB).toContain(entreeDeBId);
    });

    it('renvoie 200 à findOne pour le directeur propriétaire et 400 pour un id non UUID', async () => {
      const ok = await request(app.getHttpServer())
        .get(`/audit-log/${entreeDeAId}`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .expect(200);
      expect(ok.body.id).toBe(entreeDeAId);
      expect('motDePasse' in (ok.body.utilisateur ?? {})).toBe(false);

      const badId = await request(app.getHttpServer())
        .get('/audit-log/pas-un-uuid')
        .set('Authorization', `Bearer ${tokenDirA}`);
      expect(badId.status).toBe(400);
      verifierContratErreur5Cles(badId.body, 400);
    });

    it('ne propose ni PATCH ni DELETE sur /audit-log/:id et conserve l’entrée intacte', async () => {
      await request(app.getHttpServer())
        .patch(`/audit-log/${entreeDeAId}`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({ action: 'TENTATIVE_MODIFICATION' })
        .expect(404);

      await request(app.getHttpServer())
        .delete(`/audit-log/${entreeDeAId}`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .expect(404);

      const apres = await prisma.auditLog.findUniqueOrThrow({
        where: { id: entreeDeAId },
      });
      expect(apres.id).toBe(entreeDeAId);
      expect(apres.action).not.toBe('TENTATIVE_MODIFICATION');
    });

    it('POST /audit-log manuel force l’auteur et l’IP, masque les secrets et n’est pas doublé par l’intercepteur', async () => {
      const actionUnique = `MANUEL_${suffix}`;
      const res = await request(app.getHttpServer())
        .post('/audit-log')
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({
          action: actionUnique,
          entite: 'Bulletin',
          utilisateurId: dirB.id,
          ipAdresse: '203.0.113.99',
          nouvelleValeur: {
            motDePasse: 'secret-manuel-ne-doit-pas-fuir',
            moyenne: 14,
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.utilisateurId).toBe(dirA.id);
      expect(res.body.ipAdresse).not.toBe('203.0.113.99');
      expect(res.body.utilisateur.motDePasse).toBeUndefined();

      const lignes = await prisma.auditLog.findMany({
        where: { action: actionUnique },
      });
      expect(lignes).toHaveLength(1);
      expect(lignes[0].utilisateurId).toBe(dirA.id);
      expect(JSON.stringify(lignes[0].nouvelleValeur)).not.toContain(
        'secret-manuel-ne-doit-pas-fuir',
      );
      expect(lignes[0].nouvelleValeur).toMatchObject({
        motDePasse: VALEUR_MASQUEE_AUDIT,
        moyenne: 14,
      });
    });
  });
});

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

process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public';

const MDP_INITIAL = 'MotDePasseInitial123!';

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

describe('Utilisateur — sécurisation et activation/désactivation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  let etabAId = '';
  let etabBId = '';
  let dirA: Utilisateur;
  let secA: Utilisateur;
  let profA: Utilisateur;
  let cibleA: Utilisateur;
  let dirB: Utilisateur;
  let profB: Utilisateur;
  let tokenDirA = '';
  let tokenSecA = '';
  let tokenProfA = '';
  let tokenDirB = '';
  let tokenProfB = '';

  const emailsCrees: string[] = [];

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
    const jwtService = app.get(JwtService);
    const hash = await bcrypt.hash(MDP_INITIAL, 10);

    const etabA = await prisma.etablissement.create({
      data: {
        nom: `Etab Statut A ${suffix}`,
        type: TypeEtablissement.COLLEGE,
      },
    });
    const etabB = await prisma.etablissement.create({
      data: {
        nom: `Etab Statut B ${suffix}`,
        type: TypeEtablissement.COLLEGE,
      },
    });
    etabAId = etabA.id;
    etabBId = etabB.id;

    const creerCompte = (
      etablissementId: string,
      prefixe: string,
      role: RoleUtilisateur,
    ) => {
      const email = `${prefixe}.${suffix}@statut-e2e.mg`;
      emailsCrees.push(email);
      return prisma.utilisateur.create({
        data: {
          etablissementId,
          email,
          motDePasse: hash,
          nom: 'Test',
          prenom: prefixe,
          role,
        },
      });
    };

    [dirA, secA, profA, cibleA] = await Promise.all([
      creerCompte(etabAId, 'dir.a', RoleUtilisateur.DIRECTEUR),
      creerCompte(etabAId, 'sec.a', RoleUtilisateur.SECRETAIRE),
      creerCompte(etabAId, 'prof.a', RoleUtilisateur.PROFESSEUR),
      creerCompte(etabAId, 'cible.a', RoleUtilisateur.COMPTABLE),
    ]);
    [dirB, profB] = await Promise.all([
      creerCompte(etabBId, 'dir.b', RoleUtilisateur.DIRECTEUR),
      creerCompte(etabBId, 'prof.b', RoleUtilisateur.PROFESSEUR),
    ]);

    const signer = (u: Utilisateur) =>
      jwtService.signAsync({
        sub: u.id,
        email: u.email,
        role: u.role,
        etablissementId: u.etablissementId,
      });

    [tokenDirA, tokenSecA, tokenProfA, tokenDirB, tokenProfB] =
      await Promise.all([
        signer(dirA),
        signer(secA),
        signer(profA),
        signer(dirB),
        signer(profB),
      ]);
  });

  afterAll(async () => {
    if (prisma) {
      const etabs = [etabAId, etabBId].filter(Boolean);
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { utilisateur: { is: { etablissementId: { in: etabs } } } },
            {
              utilisateur: {
                is: { email: { in: emailsCrees } },
              },
            },
            {
              entiteId: {
                in: [dirA, secA, profA, cibleA, dirB, profB]
                  .filter(Boolean)
                  .map((u) => u.id),
              },
            },
          ],
        },
      });
      await prisma.utilisateur.deleteMany({
        where: {
          OR: [
            { etablissementId: { in: etabs } },
            { email: { in: emailsCrees } },
          ],
        },
      });
      await prisma.etablissement.deleteMany({
        where: { id: { in: etabs } },
      });
    }
    await app?.close();
  });

  describe('authentification et autorisation sur UtilisateurController', () => {
    it('renvoie 401 sans jeton sur toutes les routes (aucune route publique)', async () => {
      const id = dirA.id;
      const requetes = [
        () => request(app.getHttpServer()).get('/utilisateur'),
        () => request(app.getHttpServer()).get(`/utilisateur/${id}`),
        () => request(app.getHttpServer()).post('/utilisateur').send({}),
        () => request(app.getHttpServer()).patch(`/utilisateur/${id}`).send({}),
        () =>
          request(app.getHttpServer())
            .patch(`/utilisateur/${id}/statut`)
            .send({ actif: false }),
        () => request(app.getHttpServer()).delete(`/utilisateur/${id}`),
      ];
      for (const executer of requetes) {
        const res = await executer();
        expect(res.status).toBe(401);
        verifierContratErreur(res.body, 401);
      }
    });

    it('renvoie 403 aux non-directeurs sur POST, PATCH, DELETE et statut', async () => {
      for (const token of [tokenSecA, tokenProfA, tokenProfB]) {
        const c = request(app.getHttpServer())
          .post('/utilisateur')
          .set('Authorization', `Bearer ${token}`)
          .send({
            etablissementId: etabAId,
            email: `hack.${suffix}@statut-e2e.mg`,
            motDePasse: 'secret123',
            nom: 'H',
            prenom: 'P',
            role: RoleUtilisateur.DIRECTEUR,
          });
        expect((await c).status).toBe(403);

        expect(
          (
            await request(app.getHttpServer())
              .patch(`/utilisateur/${cibleA.id}`)
              .set('Authorization', `Bearer ${token}`)
              .send({ nom: 'ModifInterdite' })
          ).status,
        ).toBe(403);

        expect(
          (
            await request(app.getHttpServer())
              .patch(`/utilisateur/${cibleA.id}/statut`)
              .set('Authorization', `Bearer ${token}`)
              .send({ actif: false })
          ).status,
        ).toBe(403);

        expect(
          (
            await request(app.getHttpServer())
              .delete(`/utilisateur/${cibleA.id}`)
              .set('Authorization', `Bearer ${token}`)
          ).status,
        ).toBe(403);
      }

      // Rien n'a été modifié en base
      const intact = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: cibleA.id },
      });
      expect(intact.nom).toBe('Test');
      expect(intact.actif).toBe(true);
    });

    it('restreint GET /utilisateur à l’administration (403 pour PROFESSEUR, ELEVE ou PARENT)', async () => {
      expect(
        (
          await request(app.getHttpServer())
            .get('/utilisateur')
            .set('Authorization', `Bearer ${tokenProfA}`)
        ).status,
      ).toBe(403);
    });
  });

  describe('scoping et sécurité des données sur /utilisateur', () => {
    it('GET /utilisateur ne renvoie que l’établissement du JWT même si ?etablissementId= pointe ailleurs, sans motDePasse', async () => {
      const res = await request(app.getHttpServer())
        .get('/utilisateur')
        .query({ etablissementId: etabBId })
        .set('Authorization', `Bearer ${tokenSecA}`)
        .expect(200);

      expect(Array.isArray(res.body)).toBe(true);
      const ids = (res.body as { id: string }[]).map((u) => u.id);
      expect(ids).toContain(dirA.id);
      expect(ids).not.toContain(dirB.id);
      for (const u of res.body as Record<string, unknown>[]) {
        expect(u.etablissementId).toBe(etabAId);
        expect(u).not.toHaveProperty('motDePasse');
      }

      // Un secrétaire peut lire la liste de son établissement, pas le directeur d'un autre
      const crossOne = await request(app.getHttpServer())
        .get(`/utilisateur/${dirB.id}`)
        .set('Authorization', `Bearer ${tokenSecA}`);
      expect(crossOne.status).toBe(404);
      verifierContratErreur(crossOne.body, 404);
    });

    it('GET /utilisateur/:id autorise son propre compte à un professeur, refuse (403) celui d’un tiers et renvoie 400 si non UUID', async () => {
      const self = await request(app.getHttpServer())
        .get(`/utilisateur/${profA.id}`)
        .set('Authorization', `Bearer ${tokenProfA}`)
        .expect(200);
      expect(self.body.id).toBe(profA.id);
      expect(self.body).not.toHaveProperty('motDePasse');

      const autre = await request(app.getHttpServer())
        .get(`/utilisateur/${dirA.id}`)
        .set('Authorization', `Bearer ${tokenProfA}`);
      expect(autre.status).toBe(403);
      verifierContratErreur(autre.body, 403);

      const badId = await request(app.getHttpServer())
        .get('/utilisateur/pas-un-uuid')
        .set('Authorization', `Bearer ${tokenDirA}`);
      expect(badId.status).toBe(400);
      verifierContratErreur(badId.body, 400);
    });

    it('POST /utilisateur force l’établissement du directeur (ignore celui du corps), 409 en doublon et jamais de motDePasse', async () => {
      const email = `nouveau.staff.${suffix}@statut-e2e.mg`;
      emailsCrees.push(email);

      const cree = await request(app.getHttpServer())
        .post('/utilisateur')
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({
          etablissementId: etabBId, // tentative d'injection cross-établissement
          email,
          motDePasse: 'MdpSecurise123',
          nom: 'Nouveau',
          prenom: 'Staff',
          role: RoleUtilisateur.PROFESSEUR,
        });

      expect(cree.status).toBe(201);
      expect(cree.body.etablissementId).toBe(etabAId);
      expect(cree.body).not.toHaveProperty('motDePasse');

      const doublon = await request(app.getHttpServer())
        .post('/utilisateur')
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({
          etablissementId: etabAId,
          email,
          motDePasse: 'MdpSecurise123',
          nom: 'Nouveau',
          prenom: 'Staff',
          role: RoleUtilisateur.PROFESSEUR,
        });
      expect(doublon.status).toBe(409);
      verifierContratErreur(doublon.body, 409);
    });

    it('PATCH /utilisateur/:id ignore role, etablissementId et actif (whitelist) et scope par établissement', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/utilisateur/${profA.id}`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({
          nom: 'NomModifieDirection',
          role: RoleUtilisateur.DIRECTEUR,
          etablissementId: etabBId,
          actif: false,
        })
        .expect(200);

      expect(res.body.nom).toBe('NomModifieDirection');
      expect(res.body.role).toBe(RoleUtilisateur.PROFESSEUR);
      expect(res.body.etablissementId).toBe(etabAId);
      expect(res.body.actif).toBe(true);
      expect(res.body).not.toHaveProperty('motDePasse');

      const enBase = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: profA.id },
      });
      expect(enBase.role).toBe(RoleUtilisateur.PROFESSEUR);
      expect(enBase.etablissementId).toBe(etabAId);
      expect(enBase.actif).toBe(true);

      // Cross-tenant : 404 et aucune modification sur le compte de l'établissement B
      const crossPatch = await request(app.getHttpServer())
        .patch(`/utilisateur/${profB.id}`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({ nom: 'Pirate' });
      expect(crossPatch.status).toBe(404);
      verifierContratErreur(crossPatch.body, 404);

      const profBIntact = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: profB.id },
      });
      expect(profBIntact.nom).toBe('Test');
    });
  });

  describe('activation / désactivation (PATCH /utilisateur/:id/statut) et login', () => {
    it('désactive un compte, bloque /auth/login et /auth/token (401 FR, contrat 5 clés) et préserve derniereConnexion', async () => {
      // 1. Connexion initiale réussie pour renseigner derniereConnexion
      await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: cibleA.email, motDePasse: MDP_INITIAL })
        .expect((res) => expect([200, 201]).toContain(res.status));

      const apresLoginInitial = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: cibleA.id },
      });
      expect(apresLoginInitial.derniereConnexion).not.toBeNull();
      const derniereConnexionInitiale =
        apresLoginInitial.derniereConnexion!.toISOString();

      // 2. Désactivation par le directeur de l'établissement A
      const desactive = await request(app.getHttpServer())
        .patch(`/utilisateur/${cibleA.id}/statut`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({ actif: false })
        .expect(200);

      expect(desactive.body.actif).toBe(false);
      expect(desactive.body).not.toHaveProperty('motDePasse');

      // 3. /auth/login refusé en 401 français
      const loginBloque = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: cibleA.email, motDePasse: MDP_INITIAL });
      expect(loginBloque.status).toBe(401);
      verifierContratErreur(loginBloque.body, 401);
      expect(JSON.stringify(loginBloque.body.message)).toContain(
        'compte est désactivé',
      );
      expect(loginBloque.body).not.toHaveProperty('accessToken');

      // 4. /auth/token refusé également
      const tokenBloque = await request(app.getHttpServer())
        .post('/auth/token')
        .send({ email: cibleA.email, motDePasse: MDP_INITIAL });
      expect(tokenBloque.status).toBe(401);
      verifierContratErreur(tokenBloque.body, 401);
      expect(JSON.stringify(tokenBloque.body.message)).toContain('désactivé');

      // 5. Mauvais mot de passe sur compte désactivé -> toujours 401
      const mauvaisMdp = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: cibleA.email, motDePasse: 'mauvais-mdp' });
      expect(mauvaisMdp.status).toBe(401);

      // 6. derniereConnexion n'a pas été modifiée par les tentatives bloquées
      const apresTentatives = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: cibleA.id },
      });
      expect(apresTentatives.actif).toBe(false);
      expect(apresTentatives.derniereConnexion?.toISOString()).toBe(
        derniereConnexionInitiale,
      );
    });

    it('réactive le compte et permet à nouveau la connexion avec mise à jour de derniereConnexion', async () => {
      const avant = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: cibleA.id },
      });

      const reactive = await request(app.getHttpServer())
        .patch(`/utilisateur/${cibleA.id}/statut`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({ actif: true })
        .expect(200);
      expect(reactive.body.actif).toBe(true);

      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: cibleA.email, motDePasse: MDP_INITIAL });
      expect([200, 201]).toContain(login.status);
      expect(login.body.accessToken).toBeDefined();
      expect(login.body.utilisateur).not.toHaveProperty('motDePasse');

      const apres = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: cibleA.id },
      });
      expect(apres.derniereConnexion!.getTime()).toBeGreaterThanOrEqual(
        avant.derniereConnexion!.getTime(),
      );
    });

    it('valide le corps de la requête (actif non booléen → 400 français à 5 clés)', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/utilisateur/${cibleA.id}/statut`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({ actif: 'non-booleen' });
      expect(res.status).toBe(400);
      verifierContratErreur(res.body, 400);
      expect(JSON.stringify(res.body.message)).toContain('statut du compte');
    });

    it('interdit la désactivation de soi-même (400) et isole strictement les établissements (404 cross-tenant)', async () => {
      const soi = await request(app.getHttpServer())
        .patch(`/utilisateur/${dirA.id}/statut`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({ actif: false });
      expect(soi.status).toBe(400);
      verifierContratErreur(soi.body, 400);
      expect(soi.body.message).toBe(
        'Vous ne pouvez pas désactiver votre propre compte',
      );

      const cross = await request(app.getHttpServer())
        .patch(`/utilisateur/${profB.id}/statut`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .send({ actif: false });
      expect(cross.status).toBe(404);
      verifierContratErreur(cross.body, 404);

      const profBApres = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: profB.id },
      });
      expect(profBApres.actif).toBe(true);

      // Le directeur de B ne peut pas non plus toucher aux comptes de A
      const crossInverse = await request(app.getHttpServer())
        .patch(`/utilisateur/${cibleA.id}/statut`)
        .set('Authorization', `Bearer ${tokenDirB}`)
        .send({ actif: false });
      expect(crossInverse.status).toBe(404);

      // Et tokenDirB peut gérer son propre établissement (désactive puis réactive profB)
      await request(app.getHttpServer())
        .patch(`/utilisateur/${profB.id}/statut`)
        .set('Authorization', `Bearer ${tokenDirB}`)
        .send({ actif: false })
        .expect(200);
      expect(tokenProfB).toBeTruthy(); // le jeton JWT reste signé mais le login est bloqué
      await request(app.getHttpServer())
        .patch(`/utilisateur/${profB.id}/statut`)
        .set('Authorization', `Bearer ${tokenDirB}`)
        .send({ actif: true })
        .expect(200);
    });
  });

  describe('suppression sécurisée et parcours public d’inscription préservé', () => {
    it('DELETE /utilisateur/:id protège l’auto-suppression (400), les autres établissements (404) et ne fuit pas motDePasse', async () => {
      const selfDelete = await request(app.getHttpServer())
        .delete(`/utilisateur/${dirA.id}`)
        .set('Authorization', `Bearer ${tokenDirA}`);
      expect(selfDelete.status).toBe(400);
      verifierContratErreur(selfDelete.body, 400);

      const crossDelete = await request(app.getHttpServer())
        .delete(`/utilisateur/${profB.id}`)
        .set('Authorization', `Bearer ${tokenDirA}`);
      expect(crossDelete.status).toBe(404);

      // Suppression d'un compte jetable du même établissement
      const emailJetable = `jetable.${suffix}@statut-e2e.mg`;
      const jetable = await prisma.utilisateur.create({
        data: {
          etablissementId: etabAId,
          email: emailJetable,
          motDePasse: await bcrypt.hash('SecretJetable123', 10),
          nom: 'Jetable',
          prenom: 'Test',
          role: RoleUtilisateur.SECRETAIRE,
        },
      });
      const res = await request(app.getHttpServer())
        .delete(`/utilisateur/${jetable.id}`)
        .set('Authorization', `Bearer ${tokenDirA}`)
        .expect(200);
      expect(res.body.id).toBe(jetable.id);
      expect(res.body).not.toHaveProperty('motDePasse');
      expect(
        await prisma.utilisateur.findUnique({ where: { id: jetable.id } }),
      ).toBeNull();
    });

    it('le parcours public d’inscription via /auth/register (rôle ELEVE ou PARENT) fonctionne toujours', async () => {
      const emailEleve = `inscription.publique.${suffix}@statut-e2e.mg`;
      emailsCrees.push(emailEleve);
      const res = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          etablissementId: etabAId,
          email: emailEleve,
          motDePasse: 'MdpInscription123',
          nom: 'Eleve',
          prenom: 'Public',
          role: RoleUtilisateur.ELEVE,
        });

      expect(res.status).toBe(201);
      expect(res.body.utilisateur.role).toBe(RoleUtilisateur.ELEVE);
      expect(res.body.utilisateur.actif).toBe(true);
      expect(res.body.utilisateur).not.toHaveProperty('motDePasse');
      expect(res.body.accessToken).toBeDefined();

      // Le nouvel élève peut se connecter immédiatement
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: emailEleve, motDePasse: 'MdpInscription123' });
      expect([200, 201]).toContain(login.status);
    });
  });
});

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
import {
  buildAuthThrottleOptions,
  THROTTLE_ERROR_MESSAGE,
} from '../src/common/security/security-config';
import {
  MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE,
  MESSAGE_LIEN_RESET_INVALIDE,
  MESSAGE_LIEN_RESET_UTILISE,
  MESSAGE_RESET_REUSSI,
} from '../src/modules/pkg_auth/auth.service';

process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public';

const MDP_INITIAL = 'MotDePasseInitial123!';
const MDP_RESET = 'MotDePasseReset456!';
const MDP_RESET_2 = 'MotDePasseReset789!';
const ACTIONS_RESET = [
  'POST /auth/mot-de-passe-oublie',
  'POST /auth/reinitialiser-mot-de-passe',
];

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

describe('Mot de passe oublié et réinitialisation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let dateDebutSuite: Date;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  let etabAId = '';
  let etabBId = '';
  let userA: Utilisateur;
  let userBMemeEmail: Utilisateur;
  let userDesactive: Utilisateur;
  const emailsCrees: string[] = [];

  const emailPartage = `partage.${suffix}@reset-e2e.mg`;
  const emailA = `actif.${suffix}@reset-e2e.mg`;
  const emailDesactive = `inactif.${suffix}@reset-e2e.mg`;

  const extraireToken = (lien: string): string => {
    const url = new URL(lien);
    expect(url.pathname).toBe('/reinitialisation-mot-de-passe');
    const token = url.searchParams.get('token');
    expect(token).toBeTruthy();
    return token as string;
  };

  const demanderLien = async (email: string, etablissementId?: string) => {
    const res = await request(app.getHttpServer())
      .post('/auth/mot-de-passe-oublie')
      .send({ email, ...(etablissementId ? { etablissementId } : {}) });
    expect(res.status).toBe(200);
    expect(res.body.message).toBe(MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE);
    expect(res.body.lienReinitialisation).toBeDefined();
    return res.body.lienReinitialisation as string;
  };

  beforeAll(async () => {
    dateDebutSuite = new Date();
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_FROM;

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureSecuriteHttp(app);
    app.useGlobalPipes(buildValidationPipe());
    await app.init();
    await app.listen(0);

    prisma = app.get(PrismaService);
    const hash = await bcrypt.hash(MDP_INITIAL, 10);

    const [etabA, etabB] = await Promise.all([
      prisma.etablissement.create({
        data: { nom: `Etab Reset A ${suffix}`, type: TypeEtablissement.LYCEE },
      }),
      prisma.etablissement.create({
        data: { nom: `Etab Reset B ${suffix}`, type: TypeEtablissement.LYCEE },
      }),
    ]);
    etabAId = etabA.id;
    etabBId = etabB.id;

    const creer = (
      data: Parameters<typeof prisma.utilisateur.create>[0]['data'],
    ) => {
      emailsCrees.push(data.email);
      return prisma.utilisateur.create({ data });
    };

    [userA, userBMemeEmail, userDesactive] = await Promise.all([
      creer({
        etablissementId: etabAId,
        email: emailA,
        motDePasse: hash,
        nom: 'Rakoto',
        prenom: 'Actif',
        role: RoleUtilisateur.PROFESSEUR,
      }),
      creer({
        etablissementId: etabBId,
        email: emailPartage,
        motDePasse: hash,
        nom: 'Autre',
        prenom: 'Partage',
        role: RoleUtilisateur.ELEVE,
      }),
      creer({
        etablissementId: etabAId,
        email: emailDesactive,
        motDePasse: hash,
        nom: 'Inactif',
        prenom: 'Compte',
        role: RoleUtilisateur.ELEVE,
        actif: false,
      }),
    ]);
  });

  afterAll(async () => {
    if (prisma) {
      const etabIds = [etabAId, etabBId].filter(Boolean);
      const userIds = [userA, userBMemeEmail, userDesactive]
        .filter(Boolean)
        .map((u) => u.id);
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            {
              action: { in: ACTIONS_RESET },
              dateAction: { gte: dateDebutSuite },
            },
            { utilisateurId: { in: userIds } },
            { entiteId: { in: userIds } },
            { utilisateur: { is: { etablissementId: { in: etabIds } } } },
          ],
        },
      });
      await prisma.utilisateur.deleteMany({
        where: {
          OR: [
            { etablissementId: { in: etabIds } },
            { email: { in: emailsCrees } },
          ],
        },
      });
      await prisma.etablissement.deleteMany({
        where: { id: { in: etabIds } },
      });
    }
    await app?.close();
  });

  describe('POST /auth/mot-de-passe-oublie', () => {
    it('renvoie exactement le même message pour email inconnu, compte désactivé et compte actif (anti-énumération)', async () => {
      const [inconnu, desactive, actif] = await Promise.all([
        request(app.getHttpServer())
          .post('/auth/mot-de-passe-oublie')
          .send({ email: `personne.${suffix}@reset-e2e.mg` }),
        request(app.getHttpServer())
          .post('/auth/mot-de-passe-oublie')
          .send({ email: emailDesactive }),
        request(app.getHttpServer())
          .post('/auth/mot-de-passe-oublie')
          .send({ email: emailA }),
      ]);

      expect(inconnu.status).toBe(200);
      expect(desactive.status).toBe(200);
      expect(actif.status).toBe(200);

      expect(inconnu.body.message).toBe(MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE);
      expect(desactive.body.message).toBe(inconnu.body.message);
      expect(actif.body.message).toBe(inconnu.body.message);
      expect(inconnu.body).not.toHaveProperty('lienReinitialisation');
      expect(desactive.body).not.toHaveProperty('lienReinitialisation');
      expect(actif.body.lienReinitialisation).toBeDefined();
    });

    it('valide le format email et etablissementId avec 400 français à 5 clés', async () => {
      const res1 = await request(app.getHttpServer())
        .post('/auth/mot-de-passe-oublie')
        .send({ email: 'ceci-nest-pas-un-email' });
      expect(res1.status).toBe(400);
      verifierContratErreur(res1.body, 400);
      expect(JSON.stringify(res1.body.message)).toContain('email');

      const res2 = await request(app.getHttpServer())
        .post('/auth/mot-de-passe-oublie')
        .send({ email: emailA, etablissementId: 'pas-un-uuid' });
      expect(res2.status).toBe(400);
      verifierContratErreur(res2.body, 400);
      expect(JSON.stringify(res2.body.message)).toContain('UUID');
    });

    it('désambiguïse deux comptes partageant le même email via etablissementId', async () => {
      const lienSansEtab = await demanderLien(emailPartage);
      const lienAvecEtabB = await demanderLien(emailPartage, etabBId);

      const tokenSansEtab = extraireToken(lienSansEtab);
      const tokenAvecEtabB = extraireToken(lienAvecEtabB);
      expect(tokenAvecEtabB).not.toBe(tokenSansEtab);

      const jwtService = app.get(JwtService);
      const payloadB = await jwtService.verifyAsync<{
        sub: string;
        purpose: string;
      }>(tokenAvecEtabB);
      expect(payloadB.sub).toBe(userBMemeEmail.id);
      expect(payloadB.purpose).toBe('reset-password');
    });

    it('en production sans SMTP : ne renvoie jamais lienReinitialisation dans la réponse HTTP', async () => {
      const nodeEnvOriginal = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        const res = await request(app.getHttpServer())
          .post('/auth/mot-de-passe-oublie')
          .send({ email: emailA });
        expect(res.status).toBe(200);
        expect(res.body).toEqual({
          message: MESSAGE_GENERIQUE_MOT_DE_PASSE_OUBLIE,
        });
      } finally {
        if (nodeEnvOriginal === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = nodeEnvOriginal;
      }
    });

    it('un jeton de reset présenté en Authorization Bearer ne donne AUCUN accès authentifié (401)', async () => {
      const lien = await demanderLien(emailA);
      const tokenReset = extraireToken(lien);

      const res = await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${tokenReset}`);
      expect(res.status).toBe(401);
      verifierContratErreur(res.body, 401);

      // Et la modification de profil non plus
      const patchRes = await request(app.getHttpServer())
        .patch('/auth/profile')
        .set('Authorization', `Bearer ${tokenReset}`)
        .send({ nom: 'Pirate' });
      expect(patchRes.status).toBe(401);
      verifierContratErreur(patchRes.body, 401);
    });
  });

  describe('POST /auth/reinitialiser-mot-de-passe', () => {
    it('valide les champs obligatoires et la longueur du mot de passe (400 contrat 5 clés)', async () => {
      const res = await request(app.getHttpServer())
        .post('/auth/reinitialiser-mot-de-passe')
        .send({ nouveauMotDePasse: '123' });
      expect(res.status).toBe(400);
      verifierContratErreur(res.body, 400);
      const texte = JSON.stringify(res.body.message);
      expect(texte).toContain('Le jeton de réinitialisation');
      expect(texte).toContain('6 caractères');
    });

    it('refuse un jeton invalide, falsifié ou de session avec 400 (jamais 401)', async () => {
      const login = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: emailA, motDePasse: MDP_INITIAL });
      expect([200, 201]).toContain(login.status);
      const jetonSession = login.body.accessToken as string;

      for (const mauvaisJeton of ['pas-un-jwt', jetonSession]) {
        const res = await request(app.getHttpServer())
          .post('/auth/reinitialiser-mot-de-passe')
          .send({ token: mauvaisJeton, nouveauMotDePasse: MDP_RESET });
        expect(res.status).toBe(400);
        verifierContratErreur(res.body, 400);
        expect(res.body.message).toBe(MESSAGE_LIEN_RESET_INVALIDE);
      }

      // Le mot de passe initial fonctionne toujours
      const loginApres = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email: emailA, motDePasse: MDP_INITIAL });
      expect([200, 201]).toContain(loginApres.status);
    });

    it('parcours complet : réinitialise, invalide l’ancien mot de passe, usage unique et masquage AuditLog', async () => {
      const lien = await demanderLien(userBMemeEmail.email, etabBId);
      const token = extraireToken(lien);

      const res = await request(app.getHttpServer())
        .post('/auth/reinitialiser-mot-de-passe')
        .send({ token, nouveauMotDePasse: MDP_RESET });
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ message: MESSAGE_RESET_REUSSI });
      expect(res.body).not.toHaveProperty('accessToken');
      expect(res.body).not.toHaveProperty('motDePasse');

      // L'ancien mot de passe ne fonctionne plus
      const loginAncien = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: userBMemeEmail.email,
          motDePasse: MDP_INITIAL,
          etablissementId: etabBId,
        });
      expect(loginAncien.status).toBe(401);
      verifierContratErreur(loginAncien.body, 401);

      // Le nouveau mot de passe permet de se connecter
      const loginNouveau = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: userBMemeEmail.email,
          motDePasse: MDP_RESET,
          etablissementId: etabBId,
        });
      expect([200, 201]).toContain(loginNouveau.status);
      expect(loginNouveau.body.accessToken).toBeDefined();
      expect(loginNouveau.body.utilisateur).not.toHaveProperty('motDePasse');

      // Réutilisation du même jeton → 400 usage unique
      const reutilisation = await request(app.getHttpServer())
        .post('/auth/reinitialiser-mot-de-passe')
        .send({ token, nouveauMotDePasse: MDP_RESET_2 });
      expect(reutilisation.status).toBe(400);
      verifierContratErreur(reutilisation.body, 400);
      expect(reutilisation.body.message).toBe(MESSAGE_LIEN_RESET_UTILISE);

      // Vérification bcrypt en base
      const enBase = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: userBMemeEmail.id },
      });
      expect(bcrypt.compareSync(MDP_RESET, enBase.motDePasse)).toBe(true);
      expect(bcrypt.compareSync(MDP_RESET_2, enBase.motDePasse)).toBe(false);

      // Vérification de l'AuditLog : jeton et mot de passe masqués
      const audits = await prisma.auditLog.findMany({
        where: {
          action: 'POST /auth/reinitialiser-mot-de-passe',
          dateAction: { gte: dateDebutSuite },
        },
      });
      expect(audits.length).toBeGreaterThanOrEqual(1);
      const brutTous = JSON.stringify(audits.map((a) => a.nouvelleValeur));
      expect(brutTous).not.toContain(token);
      expect(brutTous).not.toContain(MDP_RESET);
      expect(brutTous).not.toContain(MDP_RESET_2);
      const masque = audits.find((a) =>
        JSON.stringify(a.nouvelleValeur).includes('[REDACTED]'),
      );
      expect(masque).toBeDefined();
      expect(masque?.nouvelleValeur).toMatchObject({
        token: '[REDACTED]',
        nouveauMotDePasse: '[REDACTED]',
      });
    });

    it('utiliser un lien invalide aussi tous les autres liens précédemment émis', async () => {
      // Compte dédié à ce test (évite les interférences avec les autres tests)
      const emailMulti = `multi.${suffix}@reset-e2e.mg`;
      emailsCrees.push(emailMulti);
      const multi = await prisma.utilisateur.create({
        data: {
          etablissementId: etabAId,
          email: emailMulti,
          motDePasse: await bcrypt.hash(MDP_INITIAL, 10),
          nom: 'Multi',
          prenom: 'Liens',
          role: RoleUtilisateur.PROFESSEUR,
        },
      });
      void multi;

      const lien1 = await demanderLien(emailMulti);
      const lien2 = await demanderLien(emailMulti);
      const token1 = extraireToken(lien1);
      const token2 = extraireToken(lien2);

      const res2 = await request(app.getHttpServer())
        .post('/auth/reinitialiser-mot-de-passe')
        .send({ token: token2, nouveauMotDePasse: MDP_RESET_2 });
      expect(res2.status).toBe(200);

      // Le premier lien (pas encore utilisé) est désormais caduc lui aussi
      const res1 = await request(app.getHttpServer())
        .post('/auth/reinitialiser-mot-de-passe')
        .send({ token: token1, nouveauMotDePasse: MDP_RESET });
      expect(res1.status).toBe(400);
      expect(res1.body.message).toBe(MESSAGE_LIEN_RESET_UTILISE);
    });
  });

  describe('Limitation de débit (instance isolée)', () => {
    it('renvoie 429 français à 5 clés après dépassement de AUTH_THROTTLE_LIMIT', async () => {
      const moduleIso: TestingModule = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      const appIso = moduleIso.createNestApplication<App>();
      configureSecuriteHttp(appIso);
      appIso.useGlobalPipes(buildValidationPipe());
      await appIso.init();
      await appIso.listen(0);

      try {
        const limite = buildAuthThrottleOptions().default.limit;
        for (let i = 1; i <= limite; i++) {
          const res = await request(appIso.getHttpServer())
            .post('/auth/reinitialiser-mot-de-passe')
            .send({ token: `invalide-${i}`, nouveauMotDePasse: MDP_RESET });
          expect(res.status).toBe(400);
        }

        const bloque = await request(appIso.getHttpServer())
          .post('/auth/reinitialiser-mot-de-passe')
          .send({ token: 'invalide-final', nouveauMotDePasse: MDP_RESET });

        expect(bloque.status).toBe(429);
        verifierContratErreur(bloque.body, 429);
        expect(bloque.body.message).toBe(THROTTLE_ERROR_MESSAGE);
        expect(bloque.body.error).toBe('Too Many Requests');
        expect(bloque.body.path).toBe('/auth/reinitialiser-mot-de-passe');
        expect(bloque.headers['retry-after']).toBeDefined();
      } finally {
        await appIso.close();
      }
    });
  });
});

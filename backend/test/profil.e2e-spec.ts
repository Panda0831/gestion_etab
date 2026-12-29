import { INestApplication } from '@nestjs/common';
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
const MDP_NOUVEAU = 'NouveauMotDePasse456!';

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

describe('Profil utilisateur — PATCH /auth/profile et /auth/password (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  let etabAId = '';
  let etabBId = '';
  let profA: Utilisateur;
  let eleveA: Utilisateur;
  let dirB: Utilisateur;
  let hashInitial = '';
  let tokenProfA = '';
  let tokenEleveA = '';
  const emailsCrees: string[] = [];

  const login = async (email: string, motDePasse: string) =>
    request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, motDePasse });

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
    hashInitial = await bcrypt.hash(MDP_INITIAL, 10);

    const [etabA, etabB] = await Promise.all([
      prisma.etablissement.create({
        data: {
          nom: `Etab Profil A ${suffix}`,
          type: TypeEtablissement.LYCEE,
        },
      }),
      prisma.etablissement.create({
        data: {
          nom: `Etab Profil B ${suffix}`,
          type: TypeEtablissement.LYCEE,
        },
      }),
    ]);
    etabAId = etabA.id;
    etabBId = etabB.id;

    const creerCompte = (
      etablissementId: string,
      prefixe: string,
      role: RoleUtilisateur,
      telephone?: string,
    ) => {
      const email = `${prefixe}.${suffix}@profil-e2e.mg`;
      emailsCrees.push(email);
      return prisma.utilisateur.create({
        data: {
          etablissementId,
          email,
          motDePasse: hashInitial,
          nom: 'Initial',
          prenom: prefixe,
          telephone,
          role,
        },
      });
    };

    [profA, eleveA, dirB] = await Promise.all([
      creerCompte(etabAId, 'prof', RoleUtilisateur.PROFESSEUR, '+261340000001'),
      creerCompte(etabAId, 'eleve', RoleUtilisateur.ELEVE),
      creerCompte(etabBId, 'dirb', RoleUtilisateur.DIRECTEUR),
    ]);

    const loginProf = await login(profA.email, MDP_INITIAL);
    expect([200, 201]).toContain(loginProf.status);
    tokenProfA = loginProf.body.accessToken;

    const loginEleve = await login(eleveA.email, MDP_INITIAL);
    expect([200, 201]).toContain(loginEleve.status);
    tokenEleveA = loginEleve.body.accessToken;
  });

  afterAll(async () => {
    if (prisma) {
      const etabIds = [etabAId, etabBId].filter(Boolean);
      const utilisateurIds = [profA, eleveA, dirB]
        .filter(Boolean)
        .map((u) => u.id);
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { utilisateurId: { in: utilisateurIds } },
            { entiteId: { in: utilisateurIds } },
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

  describe('PATCH /auth/profile', () => {
    it('exige un jeton JWT valide (401 + contrat 5 clés)', async () => {
      const sansToken = await request(app.getHttpServer())
        .patch('/auth/profile')
        .send({ nom: 'SansToken' });
      expect(sansToken.status).toBe(401);
      verifierContratErreur(sansToken.body, 401);

      const mauvaisToken = await request(app.getHttpServer())
        .patch('/auth/profile')
        .set('Authorization', 'Bearer jeton.invalide')
        .send({ nom: 'MauvaisToken' });
      expect(mauvaisToken.status).toBe(401);
      verifierContratErreur(mauvaisToken.body, 401);
    });

    it('met à jour nom, prenom et telephone du compte connecté et ne renvoie jamais motDePasse', async () => {
      const res = await request(app.getHttpServer())
        .patch('/auth/profile')
        .set('Authorization', `Bearer ${tokenProfA}`)
        .send({
          nom: 'Rabe',
          prenom: 'Paul',
          telephone: '+261 34 99 88 77',
        });

      expect(res.status).toBe(200);
      expect(res.body.nom).toBe('Rabe');
      expect(res.body.prenom).toBe('Paul');
      expect(res.body.telephone).toBe('+261 34 99 88 77');
      expect(res.body.email).toBe(profA.email);
      expect(res.body.role).toBe(RoleUtilisateur.PROFESSEUR);
      expect(res.body).not.toHaveProperty('motDePasse');

      const enBase = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: profA.id },
      });
      expect(enBase.nom).toBe('Rabe');
      expect(enBase.prenom).toBe('Paul');
      expect(enBase.telephone).toBe('+261 34 99 88 77');
    });

    it('ignore role, email, etablissementId, motDePasse et actif envoyés dans le corps (whitelist + service)', async () => {
      const avant = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: profA.id },
      });

      const res = await request(app.getHttpServer())
        .patch('/auth/profile')
        .set('Authorization', `Bearer ${tokenProfA}`)
        .send({
          nom: 'NomAutorise',
          role: RoleUtilisateur.DIRECTEUR,
          email: 'pirate@autre-ecole.mg',
          etablissementId: etabBId,
          motDePasse: 'MotDePasseInjecte123',
          actif: false,
        });

      expect(res.status).toBe(200);
      expect(res.body.nom).toBe('NomAutorise');
      expect(res.body.role).toBe(RoleUtilisateur.PROFESSEUR);
      expect(res.body.email).toBe(profA.email);
      expect(res.body.etablissementId).toBe(etabAId);
      expect(res.body.actif).toBe(true);
      expect(res.body).not.toHaveProperty('motDePasse');

      const apres = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: profA.id },
      });
      expect(apres.role).toBe(RoleUtilisateur.PROFESSEUR);
      expect(apres.email).toBe(profA.email);
      expect(apres.etablissementId).toBe(etabAId);
      expect(apres.actif).toBe(true);
      expect(apres.motDePasse).toBe(avant.motDePasse);
      expect(bcrypt.compareSync(MDP_INITIAL, apres.motDePasse)).toBe(true);
    });

    it('modifie uniquement son propre compte (jamais celui d’un autre via userId dans le corps)', async () => {
      const res = await request(app.getHttpServer())
        .patch('/auth/profile')
        .set('Authorization', `Bearer ${tokenEleveA}`)
        .send({ nom: 'EleveModifie', userId: profA.id, id: profA.id });

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(eleveA.id);
      expect(res.body.nom).toBe('EleveModifie');

      const profEnBase = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: profA.id },
      });
      expect(profEnBase.nom).toBe('NomAutorise');

      const eleveEnBase = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: eleveA.id },
      });
      expect(eleveEnBase.nom).toBe('EleveModifie');
    });

    it('permet d’effacer le téléphone avec une chaîne vide (stocké à null)', async () => {
      const res = await request(app.getHttpServer())
        .patch('/auth/profile')
        .set('Authorization', `Bearer ${tokenEleveA}`)
        .send({ telephone: '' });

      expect(res.status).toBe(200);
      expect(res.body.telephone).toBeNull();
    });

    it('rejette les valeurs invalides (nom vide, prenom non chaîne) en 400 français à 5 clés sans rien modifier', async () => {
      const avant = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: eleveA.id },
      });

      const res = await request(app.getHttpServer())
        .patch('/auth/profile')
        .set('Authorization', `Bearer ${tokenEleveA}`)
        .send({ nom: '', prenom: 12345 });

      expect(res.status).toBe(400);
      verifierContratErreur(res.body, 400);
      expect(Array.isArray(res.body.message)).toBe(true);
      expect(JSON.stringify(res.body.message)).toContain('Le nom');
      expect(JSON.stringify(res.body.message)).toContain('Le prénom');

      const apres = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: eleveA.id },
      });
      expect(apres.nom).toBe(avant.nom);
      expect(apres.prenom).toBe(avant.prenom);
    });
  });

  describe('PATCH /auth/password', () => {
    it('exige un jeton JWT valide (401 + contrat 5 clés)', async () => {
      const res = await request(app.getHttpServer())
        .patch('/auth/password')
        .send({
          motDePasseActuel: MDP_INITIAL,
          nouveauMotDePasse: MDP_NOUVEAU,
        });
      expect(res.status).toBe(401);
      verifierContratErreur(res.body, 401);
    });

    it('refuse un motDePasseActuel erroné avec 400 (pas 401) et conserve le mot de passe en base', async () => {
      const res = await request(app.getHttpServer())
        .patch('/auth/password')
        .set('Authorization', `Bearer ${tokenEleveA}`)
        .send({
          motDePasseActuel: 'CeN estPasLeBon123!',
          nouveauMotDePasse: MDP_NOUVEAU,
        });

      expect(res.status).toBe(400);
      verifierContratErreur(res.body, 400);
      expect(res.body.message).toBe('Le mot de passe actuel est incorrect');
      expect(res.body).not.toHaveProperty('motDePasse');
      expect(res.body).not.toHaveProperty('accessToken');

      // L’ancien mot de passe fonctionne toujours
      const loginAncien = await login(eleveA.email, MDP_INITIAL);
      expect([200, 201]).toContain(loginAncien.status);
    });

    it('valide la longueur minimale du nouveau mot de passe (400 message français)', async () => {
      const res = await request(app.getHttpServer())
        .patch('/auth/password')
        .set('Authorization', `Bearer ${tokenEleveA}`)
        .send({
          motDePasseActuel: MDP_INITIAL,
          nouveauMotDePasse: '123',
        });

      expect(res.status).toBe(400);
      verifierContratErreur(res.body, 400);
      expect(JSON.stringify(res.body.message)).toContain(
        'Le nouveau mot de passe',
      );
      expect(JSON.stringify(res.body.message)).toContain('6 caractères');
    });

    it('change le mot de passe (200), masque l’audit, invalide l’ancien mot de passe et conserve le JWT courant valide', async () => {
      const res = await request(app.getHttpServer())
        .patch('/auth/password')
        .set('Authorization', `Bearer ${tokenProfA}`)
        .send({
          motDePasseActuel: MDP_INITIAL,
          nouveauMotDePasse: MDP_NOUVEAU,
        });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        message: 'Mot de passe modifié avec succès',
      });

      // Le jeton JWT déjà émis reste utilisable jusqu'à expiration
      const profilAvecAncienJwt = await request(app.getHttpServer())
        .get('/auth/profile')
        .set('Authorization', `Bearer ${tokenProfA}`);
      expect(profilAvecAncienJwt.status).toBe(200);

      // L'ancien mot de passe ne permet plus de se connecter
      const loginAncien = await login(profA.email, MDP_INITIAL);
      expect(loginAncien.status).toBe(401);
      verifierContratErreur(loginAncien.body, 401);

      // Le nouveau mot de passe permet de se connecter
      const loginNouveau = await login(profA.email, MDP_NOUVEAU);
      expect([200, 201]).toContain(loginNouveau.status);
      expect(loginNouveau.body.accessToken).toBeDefined();
      tokenProfA = loginNouveau.body.accessToken;

      // Vérification en base : hash bcrypt différent du hash initial
      const enBase = await prisma.utilisateur.findUniqueOrThrow({
        where: { id: profA.id },
      });
      expect(enBase.motDePasse).not.toBe(hashInitial);
      expect(bcrypt.compareSync(MDP_NOUVEAU, enBase.motDePasse)).toBe(true);

      // Vérification de l'AuditLog : les mots de passe sont masqués
      const audits = await prisma.auditLog.findMany({
        where: {
          utilisateurId: profA.id,
          action: { contains: '/auth/password' },
        },
        orderBy: { dateAction: 'desc' },
      });
      expect(audits.length).toBeGreaterThanOrEqual(1);
      const entree = audits[0];
      expect(entree.nouvelleValeur).toMatchObject({
        motDePasseActuel: '[REDACTED]',
        nouveauMotDePasse: '[REDACTED]',
      });
      const brut = JSON.stringify(entree.nouvelleValeur);
      expect(brut).not.toContain(MDP_INITIAL);
      expect(brut).not.toContain(MDP_NOUVEAU);
    });

    it('refuse un nouveau mot de passe identique à l’actuel (400)', async () => {
      const res = await request(app.getHttpServer())
        .patch('/auth/password')
        .set('Authorization', `Bearer ${tokenProfA}`)
        .send({
          motDePasseActuel: MDP_NOUVEAU,
          nouveauMotDePasse: MDP_NOUVEAU,
        });
      expect(res.status).toBe(400);
      verifierContratErreur(res.body, 400);
      expect(res.body.message).toBe(
        'Le nouveau mot de passe doit être différent du mot de passe actuel',
      );
    });
  });
});

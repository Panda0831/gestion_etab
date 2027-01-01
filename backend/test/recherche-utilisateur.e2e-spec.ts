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
  expect(typeof body.error).toBe('string');
  expect(typeof body.path).toBe('string');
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

describe('Recherche et filtres des utilisateurs / personnel (e2e PostgreSQL)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  let etabAId = '';
  let etabBId = '';

  const ids: Record<string, string> = {};
  const tokens: Record<string, string> = {};
  const tousLesIdsUsers: string[] = [];

  const auth = (cle: string) => ({
    Authorization: `Bearer ${tokens[cle]}`,
  });

  const lister = async (
    query: Record<string, string> = {},
    cleToken = 'dirA',
  ) => {
    const res = await request(app.getHttpServer())
      .get('/utilisateur')
      .query(query)
      .set(auth(cleToken));
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    verifierAucunMotDePasse(res.body);
    for (const u of res.body) {
      expect(u.etablissementId).toBe(etabAId);
    }
    return res.body as Array<{
      id: string;
      nom: string;
      prenom: string;
      email: string;
      telephone?: string;
      role: RoleUtilisateur;
      actif: boolean;
      etablissementId: string;
    }>;
  };

  const login = async (email: string): Promise<string> => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, motDePasse: 'MotDePasse123!' });
    expect(res.status).toBe(201);
    return res.body.accessToken as string;
  };

  beforeAll(async () => {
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
          nom: `Etab Recherche A ${suffix}`,
          type: TypeEtablissement.LYCEE,
        },
      }),
      prisma.etablissement.create({
        data: {
          nom: `Etab Recherche B ${suffix}`,
          type: TypeEtablissement.COLLEGE,
        },
      }),
    ]);
    etabAId = etabA.id;
    etabBId = etabB.id;

    const hash = await bcrypt.hash('MotDePasse123!', 10);
    const specs: Array<{
      cle: string;
      etablissementId: string;
      emailLocal: string;
      nom: string;
      prenom: string;
      telephone: string;
      role: RoleUtilisateur;
      actif: boolean;
    }> = [
      {
        cle: 'dirA',
        etablissementId: etabAId,
        emailLocal: 'dir',
        nom: 'Rakoto',
        prenom: 'Henri',
        telephone: '0320000001',
        role: RoleUtilisateur.DIRECTEUR,
        actif: true,
      },
      {
        cle: 'secA',
        etablissementId: etabAId,
        emailLocal: 'sec',
        nom: 'Ramanantsoa',
        prenom: 'Lala',
        telephone: '0320000002',
        role: RoleUtilisateur.SECRETAIRE,
        actif: true,
      },
      {
        cle: 'compA',
        etablissementId: etabAId,
        emailLocal: 'comp',
        nom: 'Rajaonah',
        prenom: 'Soa',
        telephone: '0333333333',
        role: RoleUtilisateur.COMPTABLE,
        actif: true,
      },
      {
        cle: 'profA1',
        etablissementId: etabAId,
        emailLocal: 'prof1',
        nom: 'Rakoto',
        prenom: 'Jean',
        telephone: '0341111111',
        role: RoleUtilisateur.PROFESSEUR,
        actif: true,
      },
      {
        cle: 'profA2',
        etablissementId: etabAId,
        emailLocal: 'prof2',
        nom: 'Rabe',
        prenom: 'Marie',
        telephone: '0342222222',
        role: RoleUtilisateur.PROFESSEUR,
        actif: false,
      },
      {
        cle: 'eleveA',
        etablissementId: etabAId,
        emailLocal: 'eleve',
        nom: 'Andria',
        prenom: 'Tino',
        telephone: '0345555555',
        role: RoleUtilisateur.ELEVE,
        actif: true,
      },
      {
        cle: 'profB1',
        etablissementId: etabBId,
        emailLocal: 'profB',
        nom: 'Rakoto',
        prenom: 'Externe',
        telephone: '0349999999',
        role: RoleUtilisateur.PROFESSEUR,
        actif: true,
      },
    ];

    for (const s of specs) {
      const u = await prisma.utilisateur.create({
        data: {
          etablissementId: s.etablissementId,
          email: `${s.emailLocal}.${suffix}@recherche-e2e.mg`,
          motDePasse: hash,
          nom: s.nom,
          prenom: s.prenom,
          telephone: s.telephone,
          role: s.role,
          actif: s.actif,
        },
      });
      ids[s.cle] = u.id;
      tousLesIdsUsers.push(u.id);
    }

    for (const cle of ['dirA', 'secA', 'compA', 'profA1', 'eleveA']) {
      const local = specs.find((s) => s.cle === cle)!.emailLocal;
      tokens[cle] = await login(`${local}.${suffix}@recherche-e2e.mg`);
    }
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { utilisateurId: { in: tousLesIdsUsers } },
            { entiteId: { in: tousLesIdsUsers } },
          ],
        },
      });
      await prisma.utilisateur.deleteMany({
        where: { id: { in: tousLesIdsUsers } },
      });
      await prisma.etablissement.deleteMany({
        where: { id: { in: [etabAId, etabBId].filter(Boolean) } },
      });
    }
    await app?.close();
  });

  describe('1. Contrôle d’accès et isolation par établissement', () => {
    it('renvoie 401 sans jeton JWT (contrat d’erreur à 5 clés)', async () => {
      const res = await request(app.getHttpServer())
        .get('/utilisateur')
        .query({ search: 'rakoto', role: 'PROFESSEUR' });
      expect(res.status).toBe(401);
      verifierContratErreur(res.body, 401);
    });

    it('renvoie 403 à PROFESSEUR et à ELEVE même avec des paramètres de recherche', async () => {
      for (const cle of ['profA1', 'eleveA']) {
        const res = await request(app.getHttpServer())
          .get('/utilisateur')
          .query({ search: 'rakoto', role: 'PROFESSEUR' })
          .set(auth(cle));
        expect(res.status).toBe(403);
        verifierContratErreur(res.body, 403);
      }
    });

    it('autorise DIRECTEUR, SECRETAIRE et COMPTABLE', async () => {
      for (const cle of ['dirA', 'secA', 'compA']) {
        const users = await lister({}, cle);
        expect(users).toHaveLength(6);
      }
    });

    it('sans filtre, renvoie uniquement les utilisateurs de l’établissement du JWT sans motDePasse', async () => {
      const users = await lister();
      expect(users.map((u) => u.id).sort()).toEqual(
        ['dirA', 'secA', 'compA', 'profA1', 'profA2', 'eleveA']
          .map((k) => ids[k])
          .sort(),
      );
      expect(users.map((u) => u.id)).not.toContain(ids.profB1);
      expect(JSON.stringify(users)).not.toContain('$2');
    });

    it('ignore tout paramètre etablissementId fourni par le client (scoping JWT strict)', async () => {
      const users = await lister({
        etablissementId: etabBId,
        role: 'PROFESSEUR',
      });
      expect(users).toHaveLength(2);
      for (const u of users) {
        expect(u.etablissementId).toBe(etabAId);
        expect(u.id).not.toBe(ids.profB1);
      }
    });
  });

  describe('2. Filtres role, roles et actif', () => {
    it('filtre par role=PROFESSEUR sans inclure les autres rôles ni les autres établissements', async () => {
      const users = await lister({ role: 'PROFESSEUR' });
      expect(users.map((u) => u.id).sort()).toEqual(
        [ids.profA1, ids.profA2].sort(),
      );
      for (const u of users) expect(u.role).toBe('PROFESSEUR');
    });

    it('filtre par roles CSV (PROFESSEUR,SECRETAIRE) et donne priorité à roles sur role', async () => {
      const users = await lister({
        roles: 'PROFESSEUR,SECRETAIRE',
        role: 'ELEVE',
      });
      expect(users.map((u) => u.id).sort()).toEqual(
        [ids.profA1, ids.profA2, ids.secA].sort(),
      );
    });

    it('filtre par actif=false (comptes désactivés uniquement) et actif=true', async () => {
      const inactifs = await lister({ actif: 'false' });
      expect(inactifs).toHaveLength(1);
      expect(inactifs[0].id).toBe(ids.profA2);
      expect(inactifs[0].actif).toBe(false);

      const actifs = await lister({ actif: 'true' });
      expect(actifs).toHaveLength(5);
      for (const u of actifs) expect(u.actif).toBe(true);
    });

    it('combine role et actif (PROFESSEUR actif uniquement -> profA1)', async () => {
      const users = await lister({ role: 'PROFESSEUR', actif: 'true' });
      expect(users).toHaveLength(1);
      expect(users[0].id).toBe(ids.profA1);
    });
  });

  describe('3. Recherche textuelle search (nom, prénom, email, téléphone, insensible casse)', () => {
    it('recherche par nom insensible à la casse sans sortir de l’établissement', async () => {
      for (const terme of ['rakoto', 'RAKOTO', 'RaKoTo', '  rakoto  ']) {
        const users = await lister({ search: terme });
        expect(users.map((u) => u.id).sort()).toEqual(
          [ids.dirA, ids.profA1].sort(),
        );
      }
    });

    it('recherche par prénom, par email partiel et par numéro de téléphone', async () => {
      const parPrenom = await lister({ search: 'marie' });
      expect(parPrenom.map((u) => u.id)).toEqual([ids.profA2]);

      const parEmail = await lister({ search: `prof2.${suffix}` });
      expect(parEmail.map((u) => u.id)).toEqual([ids.profA2]);

      const parTelephone = await lister({ search: '0341111' });
      expect(parTelephone.map((u) => u.id)).toEqual([ids.profA1]);
    });

    it('combine search, role et actif et renvoie [] quand aucun résultat ne correspond', async () => {
      const trouve = await lister({
        search: 'rakoto',
        role: 'PROFESSEUR',
        actif: 'true',
      });
      expect(trouve.map((u) => u.id)).toEqual([ids.profA1]);

      const vide = await lister({
        search: 'rakoto',
        role: 'PROFESSEUR',
        actif: 'false',
      });
      expect(vide).toEqual([]);
    });

    it('accepte un search de exactement 100 caractères (limite haute inclusive)', async () => {
      const terme100 = 'a'.repeat(100);
      const res = await request(app.getHttpServer())
        .get('/utilisateur')
        .query({ search: terme100 })
        .set(auth('dirA'));
      expect(res.status).toBe(200);
      expect(res.body).toEqual([]);
    });
  });

  describe('4. Validation des paramètres de requête (400 en français, 5 clés)', () => {
    it.each([
      [
        { actif: 'oui' },
        'Le statut du compte doit être une valeur booléenne (true ou false)',
      ],
      [
        { actif: '1' },
        'Le statut du compte doit être une valeur booléenne (true ou false)',
      ],
      [
        { search: 'a'.repeat(101) },
        'Le terme de recherche doit contenir au plus 100 caractères',
      ],
    ])(
      'rejette %p avec 400 et message français attendu',
      async (query, message) => {
        const res = await request(app.getHttpServer())
          .get('/utilisateur')
          .query(query as Record<string, string>)
          .set(auth('dirA'));
        expect(res.status).toBe(400);
        verifierContratErreur(res.body, 400);
        expect(res.body.message).toContain(message);
      },
    );

    it('rejette role, roles et search non valides avec 400 et messages traduits en français', async () => {
      const cas = [
        { role: 'SUPER_ADMIN' },
        { roles: 'PROFESSEUR,ROLE_FANTAISISTE' },
      ];
      for (const query of cas) {
        const res = await request(app.getHttpServer())
          .get('/utilisateur')
          .query(query)
          .set(auth('dirA'));
        expect(res.status).toBe(400);
        verifierContratErreur(res.body, 400);
        const messages: string[] = Array.isArray(res.body.message)
          ? res.body.message
          : [String(res.body.message)];
        expect(messages.length).toBeGreaterThan(0);
        for (const m of messages) {
          expect(m).not.toMatch(/must be|should not/i);
        }
      }
    });
  });
});

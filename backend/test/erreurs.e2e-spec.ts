import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { buildValidationPipe } from '../src/common/validation/validation-messages';
import { configureSecuriteHttp } from '../src/common/security/security-config';
import { MESSAGE_JSON_INVALIDE_FR } from '../src/common/filters/http-exception.filter';
import { setupSwagger } from '../src/swagger.config';

process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public';

interface CorpsErreur {
  statusCode: number;
  message: string | string[];
  error: string;
  timestamp: string;
  path: string;
  stack?: unknown;
}

const UUID_INEXISTANT = '00000000-0000-4000-8000-000000000099';

function expectFormatErreur(
  body: CorpsErreur,
  statusCode: number,
  error: string,
  path: string,
) {
  expect(Object.keys(body).sort()).toEqual([
    'error',
    'message',
    'path',
    'statusCode',
    'timestamp',
  ]);
  expect(body.statusCode).toBe(statusCode);
  expect(body.error).toBe(error);
  expect(body.path).toBe(path);
  expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
  expect(body.stack).toBeUndefined();
}

describe('Normalisation de la gestion d’erreurs (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let tokenDirecteur: string;
  let utilisateurExistant: {
    email: string;
    etablissementId: string;
    role: string;
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureSecuriteHttp(app);
    app.useGlobalPipes(buildValidationPipe());
    setupSwagger(app);
    await app.init();

    prisma = app.get(PrismaService);
    const etablissement = await prisma.etablissement.findFirst();
    if (!etablissement) {
      throw new Error(
        'Aucun établissement en base : exécuter npm run prisma:seed avant les tests e2e',
      );
    }

    utilisateurExistant = (await prisma.utilisateur.findFirst({
      where: { etablissementId: etablissement.id },
      select: { email: true, etablissementId: true, role: true },
    })) ?? {
      email: 'directeur@demo.edugest.mg',
      etablissementId: etablissement.id,
      role: 'DIRECTEUR',
    };

    tokenDirecteur = await app.get(JwtService).signAsync({
      sub: '00000000-0000-4000-8000-000000000001',
      email: 'directeur-e2e@demo.edugest.mg',
      role: 'DIRECTEUR',
      etablissementId: etablissement.id,
    });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('404 route inconnue : 404 normalisé et message français (pas de « Cannot GET »)', async () => {
    const res = await request(app.getHttpServer())
      .get('/route-qui-nexiste-pas-e2e')
      .expect(404);

    expectFormatErreur(
      res.body,
      404,
      'Not Found',
      '/route-qui-nexiste-pas-e2e',
    );
    expect(res.body.message).toBe(
      'La ressource demandée est introuvable (GET /route-qui-nexiste-pas-e2e).',
    );
    expect(JSON.stringify(res.body)).not.toContain('Cannot GET');
  });

  it('401 sans jeton : message « Token manquant » au format normalisé', async () => {
    const res = await request(app.getHttpServer())
      .get('/auth/profile')
      .expect(401);

    expectFormatErreur(res.body, 401, 'Unauthorized', '/auth/profile');
    expect(res.body.message).toBe('Token manquant');
  });

  it('401 jeton invalide : message français conservé', async () => {
    const res = await request(app.getHttpServer())
      .get('/auth/profile')
      .set('Authorization', 'Bearer jeton-invalide-xyz')
      .expect(401);

    expectFormatErreur(res.body, 401, 'Unauthorized', '/auth/profile');
    expect(res.body.message).toBe('Token invalide ou expiré');
  });

  it('401 identifiants invalides sur /auth/login', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'personne-inconnue-erreurs@demo.edugest.mg',
        motDePasse: 'MotDePasseErrone123!',
      })
      .expect(401);

    expectFormatErreur(res.body, 401, 'Unauthorized', '/auth/login');
    expect(res.body.message).toBe('Email ou mot de passe invalide');
  });

  it('400 validation DTO (class-validator) : tableau de messages en français et format uniforme', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'adresse-invalide',
        motDePasse: '',
        etablissementId: 'pas-uuid',
      })
      .expect(400);

    expectFormatErreur(res.body, 400, 'Bad Request', '/auth/login');
    expect(Array.isArray(res.body.message)).toBe(true);
    const messages = res.body.message as string[];
    expect(messages).toContain(
      'L’adresse email doit être une adresse email valide',
    );
    expect(messages).toContain('Le mot de passe ne doit pas être vide');
    expect(messages.join(' ')).not.toMatch(/must be|should not/i);
  });

  it('400 JSON syntaxiquement invalide : message FR précis sans fuite du corps brut (pas 500)', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "secret-interne@demo.mg", INVALID_JSON')
      .expect(400);

    expectFormatErreur(res.body, 400, 'Bad Request', '/auth/login');
    expect(res.body.message).toBe(MESSAGE_JSON_INVALIDE_FR);
    expect(JSON.stringify(res.body)).not.toContain('INVALID_JSON');
    expect(JSON.stringify(res.body)).not.toContain('secret-interne');
  });

  it('400 paramètre d’URL mal encodé (%FF) : traduit depuis « Failed to decode param »', async () => {
    const res = await request(app.getHttpServer())
      .get('/parent/%FF')
      .set('Authorization', `Bearer ${tokenDirecteur}`)
      .expect(400);

    expect(res.body.statusCode).toBe(400);
    expect(res.body.error).toBe('Bad Request');
    expect(res.body.message).toBe(
      'Un paramètre de l’URL est mal encodé ou invalide.',
    );
  });

  it('413 corps JSON supérieur à la limite body-parser (100 ko) sur route publique : pas un 500', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/token')
      .set('Content-Type', 'application/json')
      .send({ email: 'volume@demo.mg', motDePasse: 'x'.repeat(150 * 1024) })
      .expect(413);

    expectFormatErreur(res.body, 413, 'Payload Too Large', '/auth/token');
    expect(res.body.message).toBe(
      'Le corps de la requête dépasse la taille maximale autorisée.',
    );
  });

  it('403 rôle non autorisé : message métier de RolesGuard préservé', async () => {
    const tokenEleve = await app.get(JwtService).signAsync({
      sub: '00000000-0000-4000-8000-000000000002',
      email: 'eleve-e2e@demo.edugest.mg',
      role: 'ELEVE',
      etablissementId: utilisateurExistant.etablissementId,
    });

    const res = await request(app.getHttpServer())
      .get('/eleve/mes-enfants')
      .set('Authorization', `Bearer ${tokenEleve}`)
      .expect(403);

    expectFormatErreur(res.body, 403, 'Forbidden', '/eleve/mes-enfants');
    expect(res.body.message).toBe('Accès réservé aux rôles : PARENT');
  });

  it('404 ressource métier inexistante (UUID valide) : message du service préservé', async () => {
    const res = await request(app.getHttpServer())
      .get(`/parent/${UUID_INEXISTANT}`)
      .set('Authorization', `Bearer ${tokenDirecteur}`)
      .expect(404);

    expectFormatErreur(
      res.body,
      404,
      'Not Found',
      `/parent/${UUID_INEXISTANT}`,
    );
    expect(res.body.message).toBe(
      `Parent avec ID ${UUID_INEXISTANT} non trouvé`,
    );
  });

  it('400 identifiant UUID mal formé : erreur Prisma P2023 normalisée au lieu d’un 500', async () => {
    const res = await request(app.getHttpServer())
      .get('/parent/pas-un-uuid-valide')
      .set('Authorization', `Bearer ${tokenDirecteur}`)
      .expect(400);

    expectFormatErreur(
      res.body,
      400,
      'Bad Request',
      '/parent/pas-un-uuid-valide',
    );
    expect(res.body.message).toBe(
      'Le format d’un identifiant ou d’une valeur transmise est invalide.',
    );
    expect(JSON.stringify(res.body)).not.toContain('Prisma');
    expect(JSON.stringify(res.body)).not.toContain('Inconsistent column');
  });

  it('409 conflit métier (email déjà inscrit à l’inscription) : message FR et aucune écriture', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        etablissementId: utilisateurExistant.etablissementId,
        email: utilisateurExistant.email,
        motDePasse: 'MotDePasseValide123!',
        nom: 'Test',
        prenom: 'Conflit',
        role: utilisateurExistant.role,
      })
      .expect(409);

    expectFormatErreur(res.body, 409, 'Conflict', '/auth/register');
    expect(res.body.message).toBe('Un utilisateur avec cet email existe déjà');
  });

  it('expose Swagger sans erreur malgré la présence du filtre global', async () => {
    await request(app.getHttpServer()).get('/api').expect(200);
    const res = await request(app.getHttpServer()).get('/api-json').expect(200);
    expect(res.body.paths['/auth/login']).toBeDefined();
    expect(res.body.components.schemas.ApiErrorResponseDto).toBeDefined();
  });
});

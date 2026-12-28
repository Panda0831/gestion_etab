import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { buildValidationPipe } from '../src/common/validation/validation-messages';
import { configureSecuriteHttp } from '../src/common/security/security-config';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureSecuriteHttp(app);
    app.useGlobalPipes(buildValidationPipe());
    await app.init();
  });

  it('/ (GET) -> 401 sans authentification', () => {
    return request(app.getHttpServer()).get('/').expect(401);
  });

  it('/auth/login (POST) -> 400 avec messages de validation intégralement en français', async () => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({
        email: 'pas-une-adresse',
        motDePasse: '',
        etablissementId: 'abc',
      })
      .expect(400);

    const messages: string[] = Array.isArray(res.body.message)
      ? res.body.message
      : [res.body.message];

    expect(messages).toContain(
      'L’adresse email doit être une adresse email valide',
    );
    expect(messages).toContain('Le mot de passe ne doit pas être vide');
    expect(messages).toContain(
      'L’identifiant de l’établissement doit être un identifiant UUID valide',
    );
    expect(messages.join(' ')).not.toMatch(/must be|should not/i);
  });

  afterAll(async () => {
    await app.close();
  });
});

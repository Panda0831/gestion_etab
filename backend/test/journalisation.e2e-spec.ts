import {
  Body,
  Controller,
  Get,
  INestApplication,
  Logger as NestCommonLogger,
  MiddlewareConsumer,
  Module,
  NestModule,
  Post,
  RequestMethod,
} from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { IsNotEmpty, IsString } from 'class-validator';
import { Logger, LoggerModule, PinoLogger } from 'nestjs-pino';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { buildValidationPipe } from '../src/common/validation/validation-messages';
import { configureSecuriteHttp } from '../src/common/security/security-config';
import { GlobalHttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import {
  buildPinoHttpOptions,
  MASQUE_VALEUR_SENSIBLE,
} from '../src/common/logging/logging.config';
import { RequestContextMiddleware } from '../src/common/logging/request-context.middleware';
import { getRequestId } from '../src/common/logging/request-context';

process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public';

const REGEX_UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function verifierEnTeteCorrelation(
  headers: Record<string, unknown>,
  valeurAttendue?: string,
) {
  const id = headers['x-request-id'];
  expect(typeof id).toBe('string');
  expect(String(id).length).toBeGreaterThan(0);
  if (valeurAttendue !== undefined) {
    expect(id).toBe(valeurAttendue);
  }
  return String(id);
}

describe('Journalisation structurée et X-Request-Id sur AppModule (e2e)', () => {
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

  afterAll(async () => {
    await app?.close();
  });

  it('pose un UUID X-Request-Id sur une réponse 401 sans toucher au format d’erreur', async () => {
    const res = await request(app.getHttpServer()).get('/');

    expect(res.status).toBe(401);
    expect(verifierEnTeteCorrelation(res.headers)).toMatch(REGEX_UUID_V4);
    expect(Object.keys(res.body).sort()).toEqual([
      'error',
      'message',
      'path',
      'statusCode',
      'timestamp',
    ]);
  });

  it('propage un x-request-id entrant valide sur les réponses 401, 400 et 404', async () => {
    const res401 = await request(app.getHttpServer())
      .get('/')
      .set('x-request-id', 'client-trace-e2e.001');
    expect(res401.status).toBe(401);
    verifierEnTeteCorrelation(res401.headers, 'client-trace-e2e.001');

    const res400 = await request(app.getHttpServer())
      .post('/auth/login')
      .set('x-request-id', 'client-validation-400')
      .send({});
    expect(res400.status).toBe(400);
    verifierEnTeteCorrelation(res400.headers, 'client-validation-400');

    const res404 = await request(app.getHttpServer())
      .get('/route-inexistante-journalisation')
      .set('x-request-id', 'client-notfound-404');
    expect(res404.status).toBe(404);
    verifierEnTeteCorrelation(res404.headers, 'client-notfound-404');
  });

  it('remplace un x-request-id contenant des caractères non sûrs par un UUID', async () => {
    const brut = 'identifiant non sûr <script>alert(1)</script>';
    const res = await request(app.getHttpServer())
      .get('/')
      .set('x-request-id', brut);

    const idRetourne = verifierEnTeteCorrelation(res.headers);
    expect(idRetourne).not.toBe(brut);
    expect(idRetourne).toMatch(REGEX_UUID_V4);
  });

  it('autorise et expose X-Request-Id en CORS pour les clients navigateur', async () => {
    const preflight = await request(app.getHttpServer())
      .options('/auth/login')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'x-request-id,content-type');

    expect(preflight.status).toBeLessThan(300);
    expect(String(preflight.headers['access-control-allow-headers'])).toContain(
      'X-Request-Id',
    );

    const res = await request(app.getHttpServer())
      .get('/')
      .set('Origin', 'http://localhost:5173');
    expect(String(res.headers['access-control-expose-headers'])).toContain(
      'X-Request-Id',
    );
  });
});

class DtoSondeLog {
  @IsString({ message: 'Le nom doit être une chaîne de caractères' })
  @IsNotEmpty({ message: 'Le nom est obligatoire' })
  nom!: string;
}

const lignesLogs: Record<string, unknown>[] = [];

@Controller('sonde-journalisation')
class SondeJournalisationController {
  constructor(private readonly logger: PinoLogger) {}

  @Get('ok')
  ok() {
    this.logger.info(
      {
        motDePasse: 'mdp-handler-ultra-secret',
        imbrication: { accessToken: 'token-ultra-secret-123' },
      },
      'Opération métier tracée',
    );
    return { requestId: getRequestId() };
  }

  @Post('valider')
  valider(@Body() _dto: DtoSondeLog) {
    return { valide: true };
  }

  @Get('erreur')
  erreur(): never {
    throw new Error('SQL panne interne motDePasse=secret-sql-interne');
  }
}

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: [
        buildPinoHttpOptions({ NODE_ENV: 'test', LOG_LEVEL: 'info' }),
        {
          write: (chunk: string) => {
            lignesLogs.push(JSON.parse(chunk) as Record<string, unknown>);
          },
        },
      ],
    }),
  ],
  controllers: [SondeJournalisationController],
  providers: [
    {
      provide: APP_FILTER,
      useClass: GlobalHttpExceptionFilter,
    },
  ],
})
class ModuleSondeJournalisation implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestContextMiddleware)
      .forRoutes({ path: '*', method: RequestMethod.ALL });
  }
}

describe('Corrélation de bout en bout dans les logs JSON Pino (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [ModuleSondeJournalisation],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useLogger(app.get(Logger));
    app.useGlobalPipes(buildValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    NestCommonLogger.overrideLogger();
  });

  beforeEach(() => {
    lignesLogs.length = 0;
  });

  it('corrèle le contexte métier, les logs applicatifs et le log HTTP de fin de requête, en masquant les secrets', async () => {
    const res = await request(app.getHttpServer())
      .get('/sonde-journalisation/ok?motDePasse=secret-dans-url')
      .set('x-request-id', 'corr-e2e-business-1');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ requestId: 'corr-e2e-business-1' });
    verifierEnTeteCorrelation(res.headers, 'corr-e2e-business-1');

    await new Promise((resolve) => setTimeout(resolve, 30));

    const logMetier = lignesLogs.find(
      (l) => l.msg === 'Opération métier tracée',
    );
    expect(logMetier).toBeDefined();
    expect(logMetier?.reqId).toBe('corr-e2e-business-1');
    expect(logMetier?.motDePasse).toBe(MASQUE_VALEUR_SENSIBLE);
    expect(
      (logMetier?.imbrication as Record<string, unknown>)?.accessToken,
    ).toBe(MASQUE_VALEUR_SENSIBLE);

    const logHttp = lignesLogs.find((l) => l.msg === 'request completed');
    expect(logHttp).toBeDefined();
    expect(logHttp?.level).toBe(30);
    expect(logHttp?.reqId).toBe('corr-e2e-business-1');
    expect((logHttp?.req as Record<string, unknown>)?.id).toBe(
      'corr-e2e-business-1',
    );
    expect((logHttp?.req as Record<string, unknown>)?.url).toBe(
      '/sonde-journalisation/ok',
    );
    expect((logHttp?.res as Record<string, unknown>)?.statusCode).toBe(200);

    const toutLeFlux = JSON.stringify(lignesLogs);
    expect(toutLeFlux).not.toContain('mdp-handler-ultra-secret');
    expect(toutLeFlux).not.toContain('token-ultra-secret-123');
    expect(toutLeFlux).not.toContain('secret-dans-url');
  });

  it('journalise une requête 400 en warn avec le requestId corrélé', async () => {
    const res = await request(app.getHttpServer())
      .post('/sonde-journalisation/valider')
      .set('x-request-id', 'corr-e2e-400')
      .send({ nom: '' });

    expect(res.status).toBe(400);
    verifierEnTeteCorrelation(res.headers, 'corr-e2e-400');

    await new Promise((resolve) => setTimeout(resolve, 30));

    const logHttp = lignesLogs.find((l) => l.msg === 'request completed');
    expect(logHttp).toBeDefined();
    expect(logHttp?.level).toBe(40);
    expect(logHttp?.reqId).toBe('corr-e2e-400');
    expect((logHttp?.res as Record<string, unknown>)?.statusCode).toBe(400);
  });

  it('conserve le contrat d’erreur 5xx à 5 clés tout en journalisant le détail corrélé côté serveur', async () => {
    const res = await request(app.getHttpServer())
      .get('/sonde-journalisation/erreur')
      .set('x-request-id', 'corr-e2e-500');

    expect(res.status).toBe(500);
    verifierEnTeteCorrelation(res.headers, 'corr-e2e-500');
    expect(Object.keys(res.body).sort()).toEqual([
      'error',
      'message',
      'path',
      'statusCode',
      'timestamp',
    ]);
    expect(res.body.message).toBe(
      'Une erreur interne est survenue. Veuillez réessayer plus tard.',
    );
    expect(JSON.stringify(res.body)).not.toContain('secret-sql-interne');

    await new Promise((resolve) => setTimeout(resolve, 30));

    const logsErreur = lignesLogs.filter((l) => l.level === 50);
    expect(logsErreur.length).toBeGreaterThanOrEqual(1);
    const fluxErreur = JSON.stringify(logsErreur);
    expect(fluxErreur).toContain('secret-sql-interne');
    expect(fluxErreur).toContain('corr-e2e-500');
  });
});

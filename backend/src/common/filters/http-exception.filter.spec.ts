import {
  BadRequestException,
  ArgumentsHost,
  ConflictException,
  HttpException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ThrottlerException } from '@nestjs/throttler';
import { WsException } from '@nestjs/websockets';
import { Prisma } from '@prisma/client';
import { MulterError } from 'multer';
import {
  construireCorpsErreur,
  estMessageJsonInvalide,
  GlobalHttpExceptionFilter,
  mapperCodeMulter,
  mapperCodePrisma,
  MESSAGE_ERREUR_INTERNE_FR,
  MESSAGE_JSON_INVALIDE_FR,
  messageRepliHttp,
  normaliserErreurExterneHttp,
  normaliserErreurMulter,
  normaliserErreurPrisma,
  normaliserHttpException,
  raisonHttp,
  resoudreErreur,
  traduireMessageTechniqueHttp,
} from './http-exception.filter';
import { THROTTLE_ERROR_MESSAGE } from '../security/security-config';
import { executerAvecContexteRequete } from '../logging/request-context';

const CLIENT_VERSION = '5.22.0';

interface MockHttpResponse {
  headersSent: boolean;
  status: jest.Mock;
  json: jest.Mock;
  end: jest.Mock;
}

function creerHostHttp(
  req: { originalUrl?: string; url?: string; method?: string } = {
    originalUrl: '/ressource',
    method: 'POST',
  },
  responseOverrides: Partial<MockHttpResponse> = {},
) {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const end = jest.fn();
  const response: MockHttpResponse = {
    headersSent: false,
    status,
    json,
    end,
    ...responseOverrides,
  };

  const host = {
    getType: jest.fn().mockReturnValue('http'),
    switchToHttp: () => ({
      getResponse: () => response,
      getRequest: () => req,
    }),
    switchToWs: jest.fn(),
  } as unknown as ArgumentsHost;

  return { host, response, json, status, end };
}

describe('GlobalHttpExceptionFilter et fonctions de normalisation', () => {
  describe('messageRepliHttp et raisonHttp', () => {
    it('fournit un message de repli français pour les statuts connus', () => {
      expect(messageRepliHttp(400)).toMatch(/invalides/);
      expect(messageRepliHttp(429)).toBe(
        'Trop de requêtes effectuées, veuillez patienter avant de réessayer.',
      );
      expect(messageRepliHttp(503)).toMatch(/indisponible/);
    });

    it('utilise le message interne générique pour un statut 5xx inconnu', () => {
      expect(messageRepliHttp(599)).toBe(MESSAGE_ERREUR_INTERNE_FR);
    });

    it('utilise un repli 4xx générique pour un statut 4xx inconnu', () => {
      expect(messageRepliHttp(418)).toBe('La requête n’a pas pu être traitée.');
    });

    it('raisonHttp retourne les raisons HTTP canoniques et leurs replis', () => {
      expect(raisonHttp(413)).toBe('Payload Too Large');
      expect(raisonHttp(409)).toBe('Conflict');
      expect(raisonHttp(506)).toBe('Variant Also Negotiates');
      expect(raisonHttp(599, '  Echec Personnalisé  ')).toBe(
        'Echec Personnalisé',
      );
      expect(raisonHttp(599)).toBe('Error');
    });
  });

  describe('estMessageJsonInvalide et traduireMessageTechniqueHttp', () => {
    it('reconnaît les principaux messages SyntaxError de JSON.parse (V8)', () => {
      const cas = [
        'Unexpected token } in JSON at position 5',
        'Unexpected end of JSON input',
        "Expected property name or '}' in JSON at position 1",
        '"foo" is not valid JSON',
        'Bad control character in string literal in JSON at position 3',
        'Bad escaped character in JSON at position 4',
        'Bad Unicode escape in JSON at position 7',
        'No number after minus sign in JSON at position 2',
        'Unexpected number in JSON at position 8',
        'Unexpected string in JSON at position 8',
        'Unterminated string in JSON at position 9',
      ];
      for (const msg of cas) {
        expect(estMessageJsonInvalide(msg)).toBe(true);
        expect(traduireMessageTechniqueHttp(msg, 400)).toBe(
          MESSAGE_JSON_INVALIDE_FR,
        );
      }
      expect(estMessageJsonInvalide('Le montant est invalide')).toBe(false);
    });

    it('ne divulgue jamais de message interne pour les statuts 5xx', () => {
      expect(
        traduireMessageTechniqueHttp(
          'Error: connect ECONNREFUSED 10.0.0.2:5432 at TCPConnectWrap',
          500,
        ),
      ).toBe(MESSAGE_ERREUR_INTERNE_FR);
      expect(traduireMessageTechniqueHttp('détail métier interne', 502)).toBe(
        messageRepliHttp(502),
      );
    });

    it('remplace les messages vides ou blancs par le repli du statut', () => {
      expect(traduireMessageTechniqueHttp('', 400)).toBe(messageRepliHttp(400));
      expect(traduireMessageTechniqueHttp('   ', 401)).toBe(
        messageRepliHttp(401),
      );
    });

    it('traduit les erreurs d’URL, Multer, body-parser et JWT connues', () => {
      expect(
        traduireMessageTechniqueHttp("Failed to decode param '%FF'", 400),
      ).toBe('Un paramètre de l’URL est mal encodé ou invalide.');

      const cas: Array<[string, number, string]> = [
        ['request entity too large', 413, messageRepliHttp(413)],
        [
          'PayloadTooLargeError: request entity too large',
          413,
          messageRepliHttp(413),
        ],
        [
          'File too large',
          400,
          'Le fichier dépasse la taille maximale autorisée.',
        ],
        [
          'Too many files',
          400,
          'Trop de fichiers ont été envoyés dans cette requête.',
        ],
        [
          'Too few files',
          400,
          'Le nombre de fichiers envoyés est insuffisant.',
        ],
        [
          'Unexpected field',
          400,
          'Un champ de fichier inattendu a été envoyé.',
        ],
        [
          'Unexpected file field',
          400,
          'Un champ de fichier inattendu a été envoyé.',
        ],
        [
          'jwt malformed',
          401,
          'Votre jeton de session est invalide. Veuillez vous reconnecter.',
        ],
        [
          'jwt expired',
          401,
          'Votre session a expiré. Veuillez vous reconnecter.',
        ],
        [
          'jwt not active',
          401,
          'Votre jeton de session n’est pas encore actif.',
        ],
      ];
      for (const [entree, status, attendu] of cas) {
        expect(traduireMessageTechniqueHttp(entree, status)).toBe(attendu);
      }
    });

    it('traduit « Cannot METHOD /url » sans exposer les paramètres de query string', () => {
      expect(
        traduireMessageTechniqueHttp(
          'Cannot GET /eleve/inconnu?token=secret123',
          404,
        ),
      ).toBe('La ressource demandée est introuvable (GET /eleve/inconnu).');
      expect(
        traduireMessageTechniqueHttp('Cannot DELETE /cours/abc', 404),
      ).toBe('La ressource demandée est introuvable (DELETE /cours/abc).');
      expect(traduireMessageTechniqueHttp('Cannot GET ?page=1', 404)).toBe(
        'La ressource demandée est introuvable (GET /).',
      );
    });

    it('traduit les libellés HTTP génériques anglais et conserve les messages métier FR', () => {
      expect(traduireMessageTechniqueHttp('Bad Request', 400)).toBe(
        messageRepliHttp(400),
      );
      expect(traduireMessageTechniqueHttp('Not Found', 404)).toBe(
        messageRepliHttp(404),
      );
      expect(
        traduireMessageTechniqueHttp(
          'ThrottlerException: Too Many Requests',
          429,
        ),
      ).toBe(messageRepliHttp(429));
      expect(traduireMessageTechniqueHttp('Internal server error', 500)).toBe(
        MESSAGE_ERREUR_INTERNE_FR,
      );

      const metier = 'Un utilisateur avec cet email existe déjà';
      expect(traduireMessageTechniqueHttp(metier, 409)).toBe(metier);
      expect(traduireMessageTechniqueHttp(`  ${metier}  `, 409)).toBe(metier);
    });
  });

  describe('mapperCodePrisma', () => {
    it('mappe les codes Prisma courants vers des codes HTTP cohérents', () => {
      expect(mapperCodePrisma('P2002')?.status).toBe(409);
      expect(mapperCodePrisma('P2003')?.status).toBe(409);
      expect(mapperCodePrisma('P2001')?.status).toBe(404);
      expect(mapperCodePrisma('P2025')?.status).toBe(404);
      expect(mapperCodePrisma('P2023')?.status).toBe(400);
      expect(mapperCodePrisma('P2000')?.status).toBe(400);
      expect(mapperCodePrisma('P2005')?.status).toBe(400);
      expect(mapperCodePrisma('P2006')?.status).toBe(400);
      expect(mapperCodePrisma('P2007')?.status).toBe(400);
      expect(mapperCodePrisma('P2014')?.status).toBe(409);
      expect(mapperCodePrisma('P2034')?.status).toBe(409);
      for (const code of ['P2002', 'P2003', 'P2023', 'P2034']) {
        expect(String(mapperCodePrisma(code)?.message)).not.toMatch(
          /constraint failed|Inconsistent|Prisma/i,
        );
      }
      expect(mapperCodePrisma('P1001')).toBeNull();
    });
  });

  describe('mapperCodeMulter et normaliserErreurMulter', () => {
    it('mappe LIMIT_FILE_SIZE en 413 et les autres codes Multer en 400', () => {
      const en413 = mapperCodeMulter('LIMIT_FILE_SIZE');
      expect(en413.status).toBe(413);
      expect(en413.message).toBe(
        'Le fichier dépasse la taille maximale autorisée.',
      );

      const codes400 = [
        'LIMIT_FILE_COUNT',
        'LIMIT_UNEXPECTED_FILE',
        'LIMIT_FIELD_COUNT',
        'LIMIT_PART_COUNT',
        'LIMIT_FIELD_KEY',
        'LIMIT_FIELD_VALUE',
        'LIMIT_FIELD_NESTING',
        'LIMIT_FIELD_ARRAY_INDEX',
        'MISSING_FIELD_NAME',
        'STREAM_DESTROYED',
        'INVALID_FIELD_NAME',
        'CODE_INCONNU',
      ];
      for (const code of codes400) {
        const res = mapperCodeMulter(code);
        expect(res.status).toBe(400);
        expect(typeof res.message).toBe('string');
        expect(String(res.message).length).toBeGreaterThan(10);
      }
    });

    it('reconnaît une instance MulterError ou une erreur au format MulterError', () => {
      const instance = new MulterError('LIMIT_FILE_SIZE', 'fichier');
      expect(normaliserErreurMulter(instance)?.status).toBe(413);

      const canard = { name: 'MulterError', code: 'LIMIT_FIELD_NESTING' };
      expect(normaliserErreurMulter(canard)?.status).toBe(400);

      expect(normaliserErreurMulter(new Error('autre'))).toBeNull();
      expect(normaliserErreurMulter({ name: 'Autre', code: 1 })).toBeNull();
    });
  });

  describe('normaliserHttpException', () => {
    it('conserve une chaîne de message métier et l’objet error associé', () => {
      const res = normaliserHttpException(
        new BadRequestException('Le montant doit être positif'),
      );
      expect(res).toMatchObject({
        status: 400,
        message: 'Le montant doit être positif',
        errorBrut: 'Bad Request',
      });
      expect(res.detailServeur).toBeUndefined();
    });

    it('nettoie, traduit et déduplique les tableaux de messages (validation DTO)', () => {
      const exc = new BadRequestException([
        'L’adresse email doit être une adresse email valide',
        'Le mot de passe ne doit pas être vide',
        'L’adresse email doit être une adresse email valide',
        '',
        '   ',
        'Bad Request',
      ]);
      const res = normaliserHttpException(exc);
      expect(res.message).toEqual([
        'L’adresse email doit être une adresse email valide',
        'Le mot de passe ne doit pas être vide',
        messageRepliHttp(400),
      ]);
    });

    it('retombe sur un message de repli si le tableau est vide ou sans chaîne exploitable', () => {
      expect(normaliserHttpException(new BadRequestException([])).message).toBe(
        messageRepliHttp(400),
      );
      expect(
        normaliserHttpException(
          new BadRequestException([123, null] as unknown as string[]),
        ).message,
      ).toBe(messageRepliHttp(400));
    });

    it('traduit les messages par défaut anglais des exceptions Nest', () => {
      expect(normaliserHttpException(new NotFoundException()).message).toBe(
        messageRepliHttp(404),
      );
      expect(
        normaliserHttpException(new HttpException('Not Found', 404)).message,
      ).toBe(messageRepliHttp(404));
      expect(
        normaliserHttpException(new HttpException('Bad Request', 400)).message,
      ).toBe(messageRepliHttp(400));
    });

    it('gère les réponses HttpException non standards (objet sans message, null)', () => {
      expect(
        normaliserHttpException(new HttpException({ code: 'X' }, 422)).message,
      ).toBe(messageRepliHttp(422));
      expect(
        normaliserHttpException(
          new HttpException(null as unknown as string, 400),
        ).message,
      ).toBe(messageRepliHttp(400));
    });

    it('masque les messages de 5xx mais conserve le détail pour les logs serveur', () => {
      const res = normaliserHttpException(
        new InternalServerErrorException(
          'SQLSTATE connection failed for user postgres',
        ),
      );
      expect(res.status).toBe(500);
      expect(res.message).toBe(MESSAGE_ERREUR_INTERNE_FR);
      expect(res.detailServeur).toContain('SQLSTATE connection failed');
    });

    it('préserve le message français de ThrottlerException (429)', () => {
      const res = normaliserHttpException(
        new ThrottlerException(THROTTLE_ERROR_MESSAGE),
      );
      expect(res.status).toBe(429);
      expect(res.message).toBe(THROTTLE_ERROR_MESSAGE);
    });
  });

  describe('normaliserErreurPrisma', () => {
    it('traduit une instance réelle de PrismaClientKnownRequestError mappée', () => {
      const err = new Prisma.PrismaClientKnownRequestError(
        'Unique constraint failed on the fields: (`email`)',
        {
          code: 'P2002',
          clientVersion: CLIENT_VERSION,
          meta: { target: ['email'] },
        },
      );
      const res = normaliserErreurPrisma(err);
      expect(res?.status).toBe(409);
      expect(String(res?.message)).not.toContain('Unique constraint failed');
      expect(res?.detailServeur).toBeUndefined();
    });

    it('transforme un code Prisma non mappé en 500 générique avec détail serveur', () => {
      const err = new Prisma.PrismaClientKnownRequestError(
        'Can’t reach database server at db.internal:5432',
        { code: 'P1001', clientVersion: CLIENT_VERSION },
      );
      const res = normaliserErreurPrisma(err);
      expect(res?.status).toBe(500);
      expect(res?.message).toBe(MESSAGE_ERREUR_INTERNE_FR);
      expect(res?.detailServeur).toContain('P1001');
      expect(res?.detailServeur).toContain('db.internal');
    });

    it('reconnaît les erreurs Prisma par leur constructeur (plusieurs copies de @prisma/client)', () => {
      const duckConnue = {
        constructor: { name: 'PrismaClientKnownRequestError' },
        code: 'P2025',
      };
      expect(normaliserErreurPrisma(duckConnue)?.status).toBe(404);

      const duckValidation = {
        constructor: { name: 'PrismaClientValidationError' },
      };
      const resVal = normaliserErreurPrisma(duckValidation);
      expect(resVal?.status).toBe(400);
      expect(resVal?.detailServeur).toBeDefined();

      const duckFuture = {
        constructor: { name: 'PrismaClientNouvelleErreur' },
      };
      expect(normaliserErreurPrisma(duckFuture)?.status).toBe(500);
    });

    it('gère PrismaClientValidationError réel et les autres classes d’erreur Prisma', () => {
      const validation = new Prisma.PrismaClientValidationError(
        'Unknown argument foo',
        { clientVersion: CLIENT_VERSION },
      );
      expect(normaliserErreurPrisma(validation)?.status).toBe(400);

      const inconnue = new Prisma.PrismaClientUnknownRequestError(
        'raw query fail',
        {
          clientVersion: CLIENT_VERSION,
        },
      );
      expect(normaliserErreurPrisma(inconnue)?.status).toBe(500);

      const init = new Prisma.PrismaClientInitializationError(
        'invalid credentials',
        CLIENT_VERSION,
      );
      expect(normaliserErreurPrisma(init)?.status).toBe(500);

      const panic = new Prisma.PrismaClientRustPanicError(
        'engine panic',
        CLIENT_VERSION,
      );
      expect(normaliserErreurPrisma(panic)?.status).toBe(500);
    });

    it('retourne null pour une erreur non Prisma', () => {
      expect(normaliserErreurPrisma(new Error('simple'))).toBeNull();
      expect(normaliserErreurPrisma('chaine')).toBeNull();
      expect(normaliserErreurPrisma(null)).toBeNull();
    });
  });

  describe('normaliserErreurExterneHttp (body-parser / http-errors / URIError)', () => {
    it('rejette les valeurs non objet', () => {
      expect(normaliserErreurExterneHttp('json cassé')).toBeNull();
      expect(normaliserErreurExterneHttp(null)).toBeNull();
      expect(normaliserErreurExterneHttp(undefined)).toBeNull();
      expect(normaliserErreurExterneHttp(42)).toBeNull();
    });

    it('traduit les erreurs de parsing JSON, encodage, paramètres et taille de corps', () => {
      expect(
        normaliserErreurExterneHttp({
          status: 400,
          type: 'entity.parse.failed',
          message: 'corps brut secret',
        }),
      ).toEqual({
        status: 400,
        message: MESSAGE_JSON_INVALIDE_FR,
      });

      expect(
        normaliserErreurExterneHttp({
          status: 413,
          type: 'parameters.too.many',
        })?.message,
      ).toMatch(/Trop de paramètres/);

      expect(
        normaliserErreurExterneHttp({
          statusCode: 413,
          type: 'entity.too.large',
        }),
      ).toEqual({ status: 413, message: messageRepliHttp(413) });
      expect(normaliserErreurExterneHttp({ status: 413 })?.status).toBe(413);

      expect(
        normaliserErreurExterneHttp({
          type: 'charset.unsupported',
          status: 415,
        })?.status,
      ).toBe(415);
      expect(
        normaliserErreurExterneHttp({ type: 'encoding.unsupported' })?.status,
      ).toBe(415);
      expect(normaliserErreurExterneHttp({ status: 415 })?.status).toBe(415);
    });

    it('gère les autres statuts 4xx http-errors sans exposer le message brut ni les 5xx externes', () => {
      expect(normaliserErreurExterneHttp({ status: 408 })).toEqual({
        status: 408,
        message: messageRepliHttp(408),
      });
      expect(
        normaliserErreurExterneHttp({
          status: 404,
          message: 'Cannot find module /etc/passwd',
        }),
      ).toEqual({ status: 404, message: messageRepliHttp(404) });

      expect(
        normaliserErreurExterneHttp({ statusCode: 500, message: 'boom' }),
      ).toBeNull();
      expect(
        normaliserErreurExterneHttp({ status: 399, message: 'non' }),
      ).toBeNull();
      expect(normaliserErreurExterneHttp({ status: '400' })).toBeNull();
      expect(normaliserErreurExterneHttp(new Error('plain'))).toBeNull();
    });

    it('traduit URIError en 400 explicite', () => {
      expect(
        normaliserErreurExterneHttp(new URIError('URI malformed')),
      ).toEqual({
        status: 400,
        message: 'Un paramètre de l’URL est mal encodé ou invalide.',
      });
    });
  });

  describe('resoudreErreur et construireCorpsErreur', () => {
    it('donne la priorité aux HttpException puis résout les erreurs spécifiques et inconnues', () => {
      expect(
        resoudreErreur(new ConflictException('Déjà existant')),
      ).toMatchObject({
        status: 409,
        message: 'Déjà existant',
      });
      expect(resoudreErreur(new MulterError('LIMIT_FILE_COUNT')).status).toBe(
        400,
      );

      const generique = resoudreErreur(
        new Error('stack secrète C:\\app\\server.js'),
      );
      expect(generique.status).toBe(500);
      expect(generique.message).toBe(MESSAGE_ERREUR_INTERNE_FR);
      expect(generique.detailServeur).toContain('stack secrète');

      const chaine = resoudreErreur('erreur texte');
      expect(chaine.status).toBe(500);
      expect(chaine.detailServeur).toBe('erreur texte');
    });

    it('construit un corps JSON strictement conforme à ApiErrorResponseDto', () => {
      const corps = construireCorpsErreur(
        { status: 404, message: 'Introuvable' },
        '/parent/123',
      );
      expect(Object.keys(corps).sort()).toEqual([
        'error',
        'message',
        'path',
        'statusCode',
        'timestamp',
      ]);
      expect(corps).toMatchObject({
        statusCode: 404,
        message: 'Introuvable',
        error: 'Not Found',
        path: '/parent/123',
      });
      expect(new Date(corps.timestamp).toISOString()).toBe(corps.timestamp);
    });
  });

  describe('méthode catch du filtre (HTTP, headersSent, WebSocket, RPC)', () => {
    let filter: GlobalHttpExceptionFilter;
    let logSpy: jest.SpyInstance;

    beforeEach(() => {
      filter = new GlobalHttpExceptionFilter();
      logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    });

    afterEach(() => {
      logSpy.mockRestore();
    });

    it('répond avec status(code).json(corps) sans appeler logger.error pour un 4xx', () => {
      const { host, status, json } = creerHostHttp({
        originalUrl: '/auth/login?redirect=/',
        url: '/auth/login',
        method: 'POST',
      });

      filter.catch(new BadRequestException(['Email invalide']), host);

      expect(status).toHaveBeenCalledTimes(1);
      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledTimes(1);
      const corps = json.mock.calls[0][0] as Record<string, unknown>;
      expect(corps.statusCode).toBe(400);
      expect(corps.error).toBe('Bad Request');
      expect(corps.path).toBe('/auth/login?redirect=/');
      expect(typeof corps.timestamp).toBe('string');
      expect(logSpy).not.toHaveBeenCalled();
    });

    it('journalise côté serveur les 5xx sans jamais les renvoyer au client', () => {
      const { host, status, json } = creerHostHttp({
        originalUrl: '/bulletin/generer',
        method: 'GET',
      });

      filter.catch(
        new Error('SQL secret password=postgres123 at /home/denver/app.ts:12'),
        host,
      );

      expect(status).toHaveBeenCalledWith(500);
      const corps = json.mock.calls[0][0] as Record<string, unknown>;
      expect(corps.message).toBe(MESSAGE_ERREUR_INTERNE_FR);
      expect(JSON.stringify(corps)).not.toContain('postgres123');
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(String(logSpy.mock.calls[0][0])).toContain('postgres123');
    });

    it('inclut le requestId du contexte dans le log 5xx sans l’ajouter au corps JSON', () => {
      const { host, status, json } = creerHostHttp({
        originalUrl: '/bulletin/generer',
        method: 'GET',
      });

      executerAvecContexteRequete('corr-test-500', () => {
        filter.catch(new Error('panne interne'), host);
      });

      expect(status).toHaveBeenCalledWith(500);
      const corps = json.mock.calls[0][0] as Record<string, unknown>;
      expect(Object.keys(corps).sort()).toEqual([
        'error',
        'message',
        'path',
        'statusCode',
        'timestamp',
      ]);
      expect(JSON.stringify(corps)).not.toContain('corr-test-500');
      expect(logSpy).toHaveBeenCalledTimes(1);
      expect(String(logSpy.mock.calls[0][0])).toContain('corr-test-500');
      expect(String(logSpy.mock.calls[0][0])).toContain('panne interne');
    });

    it('utilise le repli url ou « / » pour path et « HTTP » si method est absente', () => {
      const a = creerHostHttp({ url: '/fallback' });
      filter.catch(new NotFoundException(), a.host);
      expect((a.json.mock.calls[0][0] as { path: string }).path).toBe(
        '/fallback',
      );

      const b = creerHostHttp({});
      filter.catch(
        new HttpException('boom', 500, { cause: new Error('cause X') }),
        b.host,
      );
      expect((b.json.mock.calls[0][0] as { path: string }).path).toBe('/');
      expect(logSpy).toHaveBeenCalledTimes(1);

      // Cas où detailServeur est absent sur un 5xx (entrée construite manuellement improbable) couvert via HttpException objet
      const c = creerHostHttp({ url: '/objet' });
      filter.catch(new HttpException({ foo: 'bar' }, 502), c.host);
      expect(c.status).toHaveBeenCalledWith(502);
      expect(logSpy).toHaveBeenCalledTimes(2);
      expect(String(logSpy.mock.calls[1][0])).toContain('"foo":"bar"');
    });

    it('termine la réponse sans la réécrire si les en-têtes ont déjà été envoyés', () => {
      const { host, status, json, end } = creerHostHttp(
        { originalUrl: '/stream' },
        { headersSent: true },
      );
      filter.catch(new InternalServerErrorException('erreur tardive'), host);
      expect(end).toHaveBeenCalledTimes(1);
      expect(status).not.toHaveBeenCalled();
      expect(json).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
    });

    it('en contexte WebSocket émet l’événement exception comme le filtre natif Nest', () => {
      const emit = jest.fn();
      const switchToHttp = jest.fn();
      const host = {
        getType: () => 'ws',
        switchToWs: () => ({ getClient: () => ({ emit }) }),
        switchToHttp,
      } as unknown as ArgumentsHost;

      filter.catch(new WsException('Discussion introuvable'), host);
      expect(emit).toHaveBeenLastCalledWith('exception', {
        status: 'error',
        message: 'Discussion introuvable',
      });

      filter.catch(new WsException({ code: 403, message: 'Interdit' }), host);
      expect(emit).toHaveBeenLastCalledWith('exception', {
        code: 403,
        message: 'Interdit',
      });

      filter.catch(new WsException(42 as unknown as string), host);
      expect(emit).toHaveBeenLastCalledWith('exception', {
        status: 'error',
        message: '42',
      });

      filter.catch(new WsException(new Error('ws boom')), host);
      expect(emit).toHaveBeenLastCalledWith('exception', {
        status: 'error',
        message: 'Une erreur est survenue.',
      });
      expect(switchToHttp).not.toHaveBeenCalled();
    });

    it('en contexte WebSocket convertit une erreur non WsException en réponse générique sans fuite', () => {
      const emit = jest.fn();
      const host = {
        getType: () => 'ws',
        switchToWs: () => ({ getClient: () => ({ emit }) }),
      } as unknown as ArgumentsHost;

      filter.catch(new Error('secret token leak'), host);
      expect(emit).toHaveBeenCalledWith('exception', {
        status: 'error',
        message: MESSAGE_ERREUR_INTERNE_FR,
      });
      expect(logSpy).toHaveBeenCalledTimes(1);

      filter.catch('chaine non error', host);
      expect(emit).toHaveBeenCalledTimes(2);
      expect(logSpy).toHaveBeenCalledTimes(2);
    });

    it('ignore silencieusement les autres contextes non HTTP (rpc)', () => {
      const status = jest.fn();
      const host = {
        getType: () => 'rpc',
        switchToHttp: () => ({ getResponse: () => ({ status }) }),
      } as unknown as ArgumentsHost;

      filter.catch(new BadRequestException('x'), host);
      expect(status).not.toHaveBeenCalled();
      expect(logSpy).not.toHaveBeenCalled();
    });
  });
});

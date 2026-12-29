import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { AuditLogService, SELECT_UTILISATEUR_AUDIT } from './audit-log.service';
import { CreateAuditLogDto } from './dto/create-audit-log.dto';
import { VALEUR_MASQUEE_AUDIT } from './audit-log.utils';

const ETAB_A = '11111111-1111-4111-8111-111111111111';
const ETAB_B = '22222222-2222-4222-8222-222222222222';
const USER_A = '33333333-3333-4333-8333-333333333333';
const USER_AUTRE = '44444444-4444-4444-8444-444444444444';
const LOG_ID = '55555555-5555-4555-8555-555555555555';
const ENTITE_ID = '66666666-6666-4666-8666-666666666666';

describe('AuditLogService', () => {
  let service: AuditLogService;
  let prisma: {
    utilisateur: { findUnique: jest.Mock };
    auditLog: {
      create: jest.Mock;
      findMany: jest.Mock;
      findFirst: jest.Mock;
      findUnique: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
    };
  };

  beforeEach(() => {
    prisma = {
      utilisateur: {
        findUnique: jest.fn().mockResolvedValue({ id: USER_A }),
      },
      auditLog: {
        create: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ id: LOG_ID, ...data }),
          ),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
    };
    service = new AuditLogService(prisma as unknown as PrismaService);
  });

  describe('immuabilité et sélection utilisateur sûre', () => {
    it('n’expose aucune méthode de modification ou suppression du journal', () => {
      expect('update' in service).toBe(false);
      expect('remove' in service).toBe(false);
      expect('delete' in service).toBe(false);
      expect('patch' in service).toBe(false);
    });

    it('ne sélectionne jamais motDePasse dans les relations utilisateur', () => {
      expect(SELECT_UTILISATEUR_AUDIT).toEqual({
        id: true,
        nom: true,
        prenom: true,
        email: true,
        role: true,
        etablissementId: true,
      });
      expect('motDePasse' in SELECT_UTILISATEUR_AUDIT).toBe(false);
    });
  });

  describe('create', () => {
    const dtoBase: CreateAuditLogDto = {
      action: 'NOTE_UPDATE',
      entite: 'Note',
    };

    it('crée une entrée en bornant les chaînes, en masquant les secrets JSON et en incluant l’utilisateur sûr', async () => {
      const dto: CreateAuditLogDto = {
        action: 'A'.repeat(150),
        entite: 'E'.repeat(80),
        entiteId: ENTITE_ID,
        ancienneValeur: { motDePasse: 'ancien-secret', valeur: 1 },
        nouvelleValeur: { password: 'nouveau-secret', valeur: 2 },
      };

      const resultat = await service.create(dto, {
        utilisateurId: USER_A,
        ipAdresse: 'b'.repeat(60),
      });

      const appel = prisma.auditLog.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
        include: unknown;
      };
      expect(appel.data.action).toHaveLength(100);
      expect(appel.data.entite).toHaveLength(50);
      expect(appel.data.entiteId).toBe(ENTITE_ID);
      expect(appel.data.utilisateurId).toBe(USER_A);
      expect(appel.data.ipAdresse).toHaveLength(45);
      expect(appel.data.ancienneValeur).toEqual({
        motDePasse: VALEUR_MASQUEE_AUDIT,
        valeur: 1,
      });
      expect(appel.data.nouvelleValeur).toEqual({
        password: VALEUR_MASQUEE_AUDIT,
        valeur: 2,
      });
      expect(JSON.stringify(appel.data)).not.toContain('ancien-secret');
      expect(JSON.stringify(appel.data)).not.toContain('nouveau-secret');
      expect(appel.include).toEqual({
        utilisateur: { select: SELECT_UTILISATEUR_AUDIT },
      });
      expect(resultat.id).toBe(LOG_ID);
    });

    it('force utilisateurId et ipAdresse fournis par options en ignorant ceux du DTO', async () => {
      await service.create(
        {
          ...dtoBase,
          utilisateurId: USER_AUTRE,
          ipAdresse: '8.8.8.8',
        },
        { utilisateurId: USER_A, ipAdresse: '10.0.0.5' },
      );

      const appel = prisma.auditLog.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data.utilisateurId).toBe(USER_A);
      expect(appel.data.ipAdresse).toBe('10.0.0.5');
      expect(prisma.utilisateur.findUnique).toHaveBeenCalledWith({
        where: { id: USER_A },
        select: { id: true },
      });
    });

    it('force utilisateurId à null quand options.utilisateurId vaut null', async () => {
      await service.create(
        { ...dtoBase, utilisateurId: USER_AUTRE },
        { utilisateurId: null },
      );
      const appel = prisma.auditLog.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data.utilisateurId).toBeNull();
    });

    it('utilise dto.utilisateurId et dto.ipAdresse quand options est absent ou partiel', async () => {
      await service.create({
        ...dtoBase,
        utilisateurId: USER_A,
        ipAdresse: '172.16.0.1',
      });
      let appel = prisma.auditLog.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data.utilisateurId).toBe(USER_A);
      expect(appel.data.ipAdresse).toBe('172.16.0.1');

      await service.create(
        { ...dtoBase, utilisateurId: USER_AUTRE },
        { ipAdresse: undefined },
      );
      appel = prisma.auditLog.create.mock.calls[1][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data.utilisateurId).toBe(USER_AUTRE);
      expect(appel.data.ipAdresse).toBeNull();
    });

    it('met utilisateurId à null si le compte n’existe pas en base ou n’est pas un UUID', async () => {
      prisma.utilisateur.findUnique.mockResolvedValueOnce(null);
      await service.create(
        { ...dtoBase, utilisateurId: USER_AUTRE },
        { utilisateurId: USER_AUTRE },
      );
      let appel = prisma.auditLog.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data.utilisateurId).toBeNull();

      prisma.utilisateur.findUnique.mockClear();
      await service.create(dtoBase, { utilisateurId: 'non-uuid' });
      appel = prisma.auditLog.create.mock.calls[1][0] as {
        data: Record<string, unknown>;
      };
      expect(appel.data.utilisateurId).toBeNull();
      expect(prisma.utilisateur.findUnique).not.toHaveBeenCalled();
    });

    it('omet les champs JSON absents du DTO et met entiteId à null si absent', async () => {
      await service.create(dtoBase);
      const appel = prisma.auditLog.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect('ancienneValeur' in appel.data).toBe(false);
      expect('nouvelleValeur' in appel.data).toBe(false);
      expect(appel.data.entiteId).toBeNull();
    });

    it('rejette un entiteId non UUID avec BadRequestException avant toute requête', async () => {
      await expect(
        service.create({ ...dtoBase, entiteId: 'pas-un-uuid' }),
      ).rejects.toThrow(BadRequestException);
      await expect(
        service.create({ ...dtoBase, entiteId: 'pas-un-uuid' }),
      ).rejects.toThrow('Le champ entiteId doit être un UUID valide');
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });
  });

  describe('findAll — scoping établissement et filtres', () => {
    it('scope toujours par utilisateur.etablissementId et borne à 500 entrées triées par date décroissante', async () => {
      await service.findAll(ETAB_A);

      expect(prisma.auditLog.findMany).toHaveBeenCalledWith({
        where: { utilisateur: { is: { etablissementId: ETAB_A } } },
        orderBy: { dateAction: 'desc' },
        take: 500,
        include: { utilisateur: { select: SELECT_UTILISATEUR_AUDIT } },
      });
    });

    it('applique les filtres action, entite (insensibles à la casse), utilisateurId et bornes de dates', async () => {
      await service.findAll(ETAB_A, {
        action: 'eleve',
        entite: 'Note',
        utilisateurId: USER_A,
        dateDebut: '2026-12-01T00:00:00.000Z',
        dateFin: '2026-12-31T23:59:59.999Z',
      });

      const appel = prisma.auditLog.findMany.mock.calls[0][0] as {
        where: Record<string, unknown>;
      };
      expect(appel.where.utilisateur).toEqual({
        is: { etablissementId: ETAB_A },
      });
      expect(appel.where.action).toEqual({
        contains: 'eleve',
        mode: 'insensitive',
      });
      expect(appel.where.entite).toEqual({
        contains: 'Note',
        mode: 'insensitive',
      });
      expect(appel.where.utilisateurId).toBe(USER_A);
      expect(appel.where.dateAction).toEqual({
        gte: new Date('2026-12-01T00:00:00.000Z'),
        lte: new Date('2026-12-31T23:59:59.999Z'),
      });
    });

    it('gère les bornes de dates ouvertes et ignore les dates vides ou espaces', async () => {
      await service.findAll(ETAB_A, {
        dateDebut: '2026-12-01',
        dateFin: '   ',
      });
      let appel = prisma.auditLog.findMany.mock.calls[0][0] as {
        where: { dateAction: Record<string, unknown> };
      };
      expect(appel.where.dateAction.gte).toEqual(new Date('2026-12-01'));
      expect('lte' in appel.where.dateAction).toBe(false);

      await service.findAll(ETAB_A, { dateFin: '2026-12-31' });
      appel = prisma.auditLog.findMany.mock.calls[1][0] as {
        where: { dateAction: Record<string, unknown> };
      };
      expect('gte' in appel.where.dateAction).toBe(false);
      expect(appel.where.dateAction.lte).toEqual(new Date('2026-12-31'));

      await service.findAll(ETAB_A, { dateDebut: '', action: '' });
      const whereSansFiltre = (
        prisma.auditLog.findMany.mock.calls[2][0] as {
          where: Record<string, unknown>;
        }
      ).where;
      expect('dateAction' in whereSansFiltre).toBe(false);
      expect('action' in whereSansFiltre).toBe(false);
    });

    it('rejette un utilisateurId de filtre non UUID avec BadRequestException', async () => {
      await expect(
        service.findAll(ETAB_A, { utilisateurId: 'invalide' }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.auditLog.findMany).not.toHaveBeenCalled();
    });

    it('rejette des dates invalides ou une période inversée avec BadRequestException en français', async () => {
      await expect(
        service.findAll(ETAB_A, { dateDebut: 'pas-une-date' }),
      ).rejects.toThrow(
        'Le filtre dateDebut doit être une date ISO 8601 valide',
      );

      await expect(
        service.findAll(ETAB_A, { dateFin: '2026-13-45' }),
      ).rejects.toThrow('Le filtre dateFin doit être une date ISO 8601 valide');

      await expect(
        service.findAll(ETAB_A, {
          dateDebut: '2026-12-31',
          dateFin: '2026-12-01',
        }),
      ).rejects.toThrow(
        'La date de début doit être antérieure ou égale à la date de fin',
      );
      expect(prisma.auditLog.findMany).not.toHaveBeenCalled();
    });
  });

  describe('findOne — isolation inter-établissements', () => {
    it('rejette un identifiant non UUID avec BadRequestException sans interroger la base', async () => {
      await expect(service.findOne('abc', ETAB_A)).rejects.toThrow(
        BadRequestException,
      );
      expect(prisma.auditLog.findFirst).not.toHaveBeenCalled();
    });

    it('retourne l’entrée uniquement si elle appartient à un utilisateur du même établissement', async () => {
      const entree = {
        id: LOG_ID,
        utilisateur: { id: USER_A, etablissementId: ETAB_A },
      };
      prisma.auditLog.findFirst.mockResolvedValueOnce(entree);

      const res = await service.findOne(LOG_ID, ETAB_A);
      expect(res).toBe(entree);
      expect(prisma.auditLog.findFirst).toHaveBeenCalledWith({
        where: {
          id: LOG_ID,
          utilisateur: { is: { etablissementId: ETAB_A } },
        },
        include: { utilisateur: { select: SELECT_UTILISATEUR_AUDIT } },
      });
    });

    it('lève NotFoundException pour un id inconnu ou rattaché à un autre établissement (cross-tenant)', async () => {
      prisma.auditLog.findFirst.mockResolvedValueOnce(null);
      await expect(service.findOne(LOG_ID, ETAB_A)).rejects.toThrow(
        NotFoundException,
      );

      // Même requête côté établissement B : la clause where Prisma isole ETAB_B
      await service.findOne(LOG_ID, ETAB_B).catch(() => undefined);
      expect(prisma.auditLog.findFirst).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: {
            id: LOG_ID,
            utilisateur: { is: { etablissementId: ETAB_B } },
          },
        }),
      );
    });
  });
});

import { Test, TestingModule } from '@nestjs/testing';
import { Prisma, RoleUtilisateur, StatutPointage } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import type { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { PointageService } from './pointage.service';

const ETAB_A = '11111111-1111-4111-8111-111111111111';
const ETAB_B = '22222222-2222-4222-8222-222222222222';
const PROF_1 = 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d';
const PROF_2 = 'd1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d';
const POINTAGE_ID = 'a1a2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d';

const directeurA: JwtPayload = {
  sub: '99999999-9999-4999-8999-999999999999',
  email: 'dir@ecole-a.mg',
  role: RoleUtilisateur.DIRECTEUR,
  etablissementId: ETAB_A,
};

const professeurUser: JwtPayload = {
  sub: PROF_1,
  email: 'prof1@ecole-a.mg',
  role: RoleUtilisateur.PROFESSEUR,
  etablissementId: ETAB_A,
};

function fabriquerPointage(surcharge: Record<string, unknown> = {}) {
  return {
    id: POINTAGE_ID,
    professeurId: PROF_1,
    datePointage: new Date('2027-01-04T00:00:00.000Z'),
    heureArrivee: new Date('1970-01-01T07:15:00.000Z'),
    heureDepart: null,
    statut: StatutPointage.PRESENT,
    createdAt: new Date('2027-01-04T07:15:00.000Z'),
    professeur: {
      id: PROF_1,
      nom: 'Rakoto',
      prenom: 'Jean',
      email: 'prof1@ecole-a.mg',
      role: RoleUtilisateur.PROFESSEUR,
      telephone: '0340000000',
      etablissementId: ETAB_A,
    },
    ...surcharge,
  };
}

function fabriquerErreurP2002() {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint', {
    code: 'P2002',
    clientVersion: '5.22.0',
  });
}

describe('PointageService', () => {
  let service: PointageService;
  let prisma: {
    utilisateur: { findFirst: jest.Mock };
    pointage: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      create: jest.Mock;
      update: jest.Mock;
      delete: jest.Mock;
      count: jest.Mock;
    };
  };

  beforeEach(async () => {
    prisma = {
      utilisateur: { findFirst: jest.fn() },
      pointage: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
        count: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PointageService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<PointageService>(PointageService);
    delete process.env.POINTAGE_HEURE_LIMITE_ARRIVEE;
  });

  afterEach(() => {
    delete process.env.POINTAGE_HEURE_LIMITE_ARRIVEE;
  });

  describe('create', () => {
    beforeEach(() => {
      prisma.utilisateur.findFirst.mockResolvedValue({
        id: PROF_1,
        role: RoleUtilisateur.PROFESSEUR,
      });
      prisma.pointage.findFirst.mockResolvedValue(null);
      prisma.pointage.create.mockImplementation(({ data }) =>
        Promise.resolve(fabriquerPointage({ ...data })),
      );
    });

    it('crée un pointage à l’heure avec PRESENT par défaut et dates normalisées UTC', async () => {
      const res = await service.create(
        {
          professeurId: PROF_1,
          datePointage: '2027-01-04T15:00:00.000Z',
          heureArrivee: '1970-01-01T07:20:00.000Z',
        },
        directeurA,
      );

      expect(res.statut).toBe(StatutPointage.PRESENT);
      expect(prisma.pointage.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            professeurId: PROF_1,
            datePointage: new Date('2027-01-04T00:00:00.000Z'),
            heureArrivee: new Date('1970-01-01T07:20:00.000Z'),
            heureDepart: null,
            statut: StatutPointage.PRESENT,
          }),
          include: {
            professeur: {
              select: expect.not.objectContaining({ motDePasse: true }),
            },
          },
        }),
      );
      const selectPasse =
        prisma.pointage.create.mock.calls[0][0].include.professeur.select;
      expect(Object.keys(selectPasse).sort()).toEqual([
        'email',
        'etablissementId',
        'id',
        'nom',
        'prenom',
        'role',
        'telephone',
      ]);
      expect(prisma.utilisateur.findFirst).toHaveBeenCalledWith({
        where: { id: PROF_1, etablissementId: ETAB_A },
        select: { id: true, role: true },
      });
    });

    it('calcule RETARD quand l’heure d’arrivée dépasse POINTAGE_HEURE_LIMITE_ARRIVEE', async () => {
      const res = await service.create(
        {
          professeurId: PROF_1,
          datePointage: '2027-01-04',
          heureArrivee: '1970-01-01T07:31:00.000Z',
        },
        directeurA,
      );
      expect(res.statut).toBe(StatutPointage.RETARD);
    });

    it('respecte une heure limite configurable (08:15) et le statut ABSENT explicite', async () => {
      process.env.POINTAGE_HEURE_LIMITE_ARRIVEE = '08:15';

      const avantLimite = await service.create(
        {
          professeurId: PROF_1,
          datePointage: '2027-01-04',
          heureArrivee: '1970-01-01T08:00:00.000Z',
        },
        directeurA,
      );
      expect(avantLimite.statut).toBe(StatutPointage.PRESENT);

      const absent = await service.create(
        {
          professeurId: PROF_1,
          datePointage: '2027-01-05',
          heureArrivee: '1970-01-01T09:00:00.000Z',
          statut: StatutPointage.ABSENT,
        },
        directeurA,
      );
      expect(absent.statut).toBe(StatutPointage.ABSENT);
    });

    it('rejette un départ antérieur à l’arrivée avec 400 sans écrire en base', async () => {
      await expect(
        service.create(
          {
            professeurId: PROF_1,
            datePointage: '2027-01-04',
            heureArrivee: '1970-01-01T08:00:00.000Z',
            heureDepart: '1970-01-01T07:59:00.000Z',
          },
          directeurA,
        ),
      ).rejects.toThrow(
        'L’heure de départ doit être postérieure ou égale à l’heure d’arrivée',
      );
      expect(prisma.pointage.create).not.toHaveBeenCalled();
    });

    it('accepte une heure de départ égale à l’heure d’arrivée', async () => {
      const res = await service.create(
        {
          professeurId: PROF_1,
          datePointage: '2027-01-04',
          heureArrivee: '1970-01-01T08:00:00.000Z',
          heureDepart: '1970-01-01T08:00:00.000Z',
        },
        directeurA,
      );
      expect(res.heureDepart?.toISOString()).toBe('1970-01-01T08:00:00.000Z');
    });

    it('lève 404 si le professeur est hors de l’établissement du JWT', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.create(
          { professeurId: PROF_1, datePointage: '2027-01-04' },
          directeurA,
        ),
      ).rejects.toThrow('Professeur introuvable dans cet établissement');
      expect(prisma.pointage.create).not.toHaveBeenCalled();
    });

    it('lève 400 si l’utilisateur ciblé n’a pas le rôle PROFESSEUR', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce({
        id: PROF_1,
        role: RoleUtilisateur.SECRETAIRE,
      });
      await expect(
        service.create(
          { professeurId: PROF_1, datePointage: '2027-01-04' },
          directeurA,
        ),
      ).rejects.toThrow('L’utilisateur indiqué n’a pas le rôle professeur');
      expect(prisma.pointage.create).not.toHaveBeenCalled();
    });

    it('lève 409 si un pointage existe déjà pour ce professeur à cette date', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce({ id: POINTAGE_ID });
      await expect(
        service.create(
          { professeurId: PROF_1, datePointage: '2027-01-04' },
          directeurA,
        ),
      ).rejects.toThrow('Un pointage existe déjà');
      expect(prisma.pointage.create).not.toHaveBeenCalled();
    });

    it('traduit P2002 (conflit concurrent) en 409 et propage les autres erreurs', async () => {
      prisma.pointage.create.mockRejectedValueOnce(fabriquerErreurP2002());
      await expect(
        service.create(
          { professeurId: PROF_1, datePointage: '2027-01-04' },
          directeurA,
        ),
      ).rejects.toThrow('Un pointage existe déjà');

      prisma.pointage.create.mockRejectedValueOnce(new Error('panne DB'));
      await expect(
        service.create(
          { professeurId: PROF_1, datePointage: '2027-01-04' },
          directeurA,
        ),
      ).rejects.toThrow('panne DB');
    });
  });

  describe('findAll', () => {
    it('scope toujours par l’établissement du JWT, pagine (20 par défaut) et ne sélectionne pas motDePasse', async () => {
      prisma.pointage.findMany.mockResolvedValueOnce([fabriquerPointage()]);
      prisma.pointage.count.mockResolvedValueOnce(45);

      const res = await service.findAll(directeurA);

      expect(res).toEqual({
        data: [expect.objectContaining({ id: POINTAGE_ID })],
        total: 45,
        page: 1,
        limit: 20,
        totalPages: 3,
      });
      const appelFindMany = prisma.pointage.findMany.mock.calls[0][0];
      expect(appelFindMany.where).toEqual({
        professeur: { etablissementId: ETAB_A },
      });
      expect(appelFindMany.skip).toBe(0);
      expect(appelFindMany.take).toBe(20);
      expect(
        appelFindMany.include.professeur.select.motDePasse,
      ).toBeUndefined();
      expect(appelFindMany.include.professeur.select.id).toBe(true);
    });

    it('applique les filtres professeurId, statut et date exacte', async () => {
      prisma.pointage.findMany.mockResolvedValueOnce([]);
      prisma.pointage.count.mockResolvedValueOnce(0);

      await service.findAll(directeurA, {
        professeurId: PROF_2,
        statut: StatutPointage.RETARD,
        date: '2027-01-05',
        page: 2,
        limit: 5,
      });

      const appel = prisma.pointage.findMany.mock.calls[0][0];
      expect(appel.where).toEqual({
        statut: StatutPointage.RETARD,
        datePointage: new Date('2027-01-05T00:00:00.000Z'),
        professeur: { etablissementId: ETAB_A },
        professeurId: PROF_2,
      });
      expect(appel.skip).toBe(5);
      expect(appel.take).toBe(5);
    });

    it('applique une plage dateDebut/dateFin et donne priorité à date', async () => {
      prisma.pointage.findMany.mockResolvedValue([]);
      prisma.pointage.count.mockResolvedValue(0);

      await service.findAll(directeurA, {
        dateDebut: '2027-01-01',
        dateFin: '2027-01-31',
      });
      expect(
        prisma.pointage.findMany.mock.calls[0][0].where.datePointage,
      ).toEqual({
        gte: new Date('2027-01-01T00:00:00.000Z'),
        lte: new Date('2027-01-31T00:00:00.000Z'),
      });

      await service.findAll(directeurA, {
        date: '2027-01-10',
        dateDebut: '2027-01-01',
        dateFin: '2027-01-31',
      });
      expect(
        prisma.pointage.findMany.mock.calls[1][0].where.datePointage,
      ).toEqual(new Date('2027-01-10T00:00:00.000Z'));
    });

    it('rejette une plage de dates inversée avec 400 et borne page/limit en interne', async () => {
      await expect(
        service.findAll(directeurA, {
          dateDebut: '2027-02-10',
          dateFin: '2027-02-01',
        }),
      ).rejects.toThrow(
        'La date de début doit être antérieure ou égale à la date de fin',
      );

      prisma.pointage.findMany.mockResolvedValueOnce([]);
      prisma.pointage.count.mockResolvedValueOnce(0);
      await service.findAll(directeurA, {
        page: Number.NaN,
        limit: 999,
      });
      const appel = prisma.pointage.findMany.mock.calls[0][0];
      expect(appel.skip).toBe(0);
      expect(appel.take).toBe(100);
    });
  });

  describe('findMoi', () => {
    it('ne retourne que les pointages de l’utilisateur connecté même si query.professeurId vise autrui', async () => {
      prisma.pointage.findMany.mockResolvedValueOnce([]);
      prisma.pointage.count.mockResolvedValueOnce(0);

      await service.findMoi(professeurUser, { professeurId: PROF_2 });

      const appel = prisma.pointage.findMany.mock.calls[0][0];
      expect(appel.where.professeurId).toBe(PROF_1);
      expect(appel.where.professeur).toEqual({ etablissementId: ETAB_A });
    });

    it('applique les filtres par défaut sans query et chaque borne de période prise isolément', async () => {
      prisma.pointage.findMany.mockResolvedValue([]);
      prisma.pointage.count.mockResolvedValue(0);

      await service.findMoi(professeurUser);
      expect(prisma.pointage.findMany.mock.calls[0][0].where).toEqual({
        professeur: { etablissementId: ETAB_A },
        professeurId: PROF_1,
      });

      await service.findAll(directeurA, { dateDebut: '2027-01-10' });
      expect(prisma.pointage.findMany.mock.calls[1][0].where).toEqual({
        professeur: { etablissementId: ETAB_A },
        datePointage: { gte: new Date('2027-01-10T00:00:00.000Z') },
      });

      await service.findAll(directeurA, { dateFin: '2027-01-20' });
      expect(prisma.pointage.findMany.mock.calls[2][0].where).toEqual({
        professeur: { etablissementId: ETAB_A },
        datePointage: { lte: new Date('2027-01-20T00:00:00.000Z') },
      });
    });
  });

  describe('findByProfesseur', () => {
    it('rejette un identifiant non UUID avec 400 sans requête base', async () => {
      await expect(
        service.findByProfesseur('pas-uuid', directeurA),
      ).rejects.toThrow('Identifiant professeur invalide');
      expect(prisma.utilisateur.findFirst).not.toHaveBeenCalled();
    });

    it('lève 404 si le professeur appartient à un autre établissement', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.findByProfesseur(PROF_1, directeurA),
      ).rejects.toThrow('Professeur introuvable');
      expect(prisma.pointage.findMany).not.toHaveBeenCalled();
    });

    it('retourne l’historique paginé du professeur de l’établissement', async () => {
      prisma.utilisateur.findFirst.mockResolvedValueOnce({
        id: PROF_1,
        role: RoleUtilisateur.PROFESSEUR,
      });
      prisma.pointage.findMany.mockResolvedValueOnce([fabriquerPointage()]);
      prisma.pointage.count.mockResolvedValueOnce(1);

      const res = await service.findByProfesseur(PROF_1, directeurA, {
        limit: 10,
      });
      expect(res.total).toBe(1);
      expect(res.limit).toBe(10);
      expect(prisma.pointage.findMany.mock.calls[0][0].where.professeurId).toBe(
        PROF_1,
      );
    });
  });

  describe('findOne', () => {
    it('rejette un id non UUID avec 400', async () => {
      await expect(service.findOne('invalide', directeurA)).rejects.toThrow(
        'Identifiant de pointage invalide',
      );
      expect(prisma.pointage.findFirst).not.toHaveBeenCalled();
    });

    it('retourne un pointage de l’établissement pour la direction', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(fabriquerPointage());
      const res = await service.findOne(POINTAGE_ID, directeurA);
      expect(res.id).toBe(POINTAGE_ID);
      expect(prisma.pointage.findFirst.mock.calls[0][0].where).toEqual({
        id: POINTAGE_ID,
        professeur: { etablissementId: ETAB_A },
      });
    });

    it('restreint un professeur à ses propres pointages (where professeurId = sub) et lève 404 sinon', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.findOne(POINTAGE_ID, professeurUser),
      ).rejects.toThrow('Pointage introuvable');
      expect(prisma.pointage.findFirst.mock.calls[0][0].where).toEqual({
        id: POINTAGE_ID,
        professeur: { etablissementId: ETAB_A },
        professeurId: PROF_1,
      });
    });

    it('lève 404 pour un pointage d’un autre établissement (cross-tenant)', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.findOne(POINTAGE_ID, {
          ...directeurA,
          etablissementId: ETAB_B,
        }),
      ).rejects.toThrow('Pointage introuvable');
    });
  });

  describe('update', () => {
    it('met à jour l’heure de départ en conservant le statut existant', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(fabriquerPointage());
      prisma.pointage.update.mockImplementation(({ data }) =>
        Promise.resolve(fabriquerPointage({ ...data })),
      );

      const res = await service.update(
        POINTAGE_ID,
        { heureDepart: '16:45' },
        directeurA,
      );
      expect(res.heureDepart?.toISOString()).toBe('1970-01-01T16:45:00.000Z');
      expect(prisma.pointage.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: POINTAGE_ID },
          data: expect.objectContaining({
            heureDepart: new Date('1970-01-01T16:45:00.000Z'),
            statut: StatutPointage.PRESENT,
          }),
        }),
      );
    });

    it('efface les deux heures en base lorsque heureArrivee et heureDepart valent null', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(
        fabriquerPointage({
          heureDepart: new Date('1970-01-01T16:45:00.000Z'),
          statut: StatutPointage.RETARD,
        }),
      );
      prisma.pointage.update.mockImplementation(({ data }) =>
        Promise.resolve(fabriquerPointage({ ...data })),
      );

      const res = await service.update(
        POINTAGE_ID,
        { heureArrivee: null, heureDepart: null },
        directeurA,
      );

      expect(res.heureArrivee).toBeNull();
      expect(res.heureDepart).toBeNull();
      expect(res.statut).toBe(StatutPointage.PRESENT);
      expect(prisma.pointage.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            heureArrivee: null,
            heureDepart: null,
            statut: StatutPointage.PRESENT,
          }),
        }),
      );
    });

    it('respecte le statut explicitement corrigé par la direction même si l’heure existante est tardive', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(
        fabriquerPointage({
          heureArrivee: new Date('1970-01-01T08:45:00.000Z'),
          statut: StatutPointage.RETARD,
        }),
      );
      prisma.pointage.update.mockImplementation(({ data }) =>
        Promise.resolve(fabriquerPointage({ ...data })),
      );

      const res = await service.update(
        POINTAGE_ID,
        { statut: StatutPointage.PRESENT },
        directeurA,
      );
      expect(res.statut).toBe(StatutPointage.PRESENT);
    });

    it('recalcule le statut quand l’heure d’arrivée change sans statut explicite', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(fabriquerPointage());
      prisma.pointage.update.mockImplementation(({ data }) =>
        Promise.resolve(fabriquerPointage({ ...data })),
      );

      const res = await service.update(
        POINTAGE_ID,
        { heureArrivee: '1970-01-01T08:10:00.000Z' },
        directeurA,
      );
      expect(res.statut).toBe(StatutPointage.RETARD);
    });

    it('rejette une heure de départ antérieure à l’arrivée existante (400) sans update', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(fabriquerPointage());
      await expect(
        service.update(
          POINTAGE_ID,
          { heureDepart: '1970-01-01T06:00:00.000Z' },
          directeurA,
        ),
      ).rejects.toThrow('L’heure de départ doit être postérieure');
      expect(prisma.pointage.update).not.toHaveBeenCalled();
    });

    it('vérifie l’anti-doublon lors d’un changement de datePointage (excludeId présent)', async () => {
      prisma.pointage.findFirst
        .mockResolvedValueOnce(fabriquerPointage())
        .mockResolvedValueOnce({ id: 'autre-pointage' });

      await expect(
        service.update(POINTAGE_ID, { datePointage: '2027-01-05' }, directeurA),
      ).rejects.toThrow('Un pointage existe déjà');
      expect(prisma.pointage.findFirst.mock.calls[1][0].where).toEqual({
        professeurId: PROF_1,
        datePointage: new Date('2027-01-05T00:00:00.000Z'),
        id: { not: POINTAGE_ID },
      });
      expect(prisma.pointage.update).not.toHaveBeenCalled();
    });

    it('traduit P2002 sur update en 409', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(fabriquerPointage());
      prisma.pointage.update.mockRejectedValueOnce(fabriquerErreurP2002());
      await expect(
        service.update(POINTAGE_ID, { datePointage: '2027-01-05' }, directeurA),
      ).rejects.toThrow('Un pointage existe déjà');
    });
  });

  describe('remove', () => {
    it('supprime un pointage existant de l’établissement et renvoie sans motDePasse', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(fabriquerPointage());
      prisma.pointage.delete.mockResolvedValueOnce(fabriquerPointage());

      const res = await service.remove(POINTAGE_ID, directeurA);
      expect(res.id).toBe(POINTAGE_ID);
      expect(res.professeur).not.toHaveProperty('motDePasse');
      expect(prisma.pointage.delete).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: POINTAGE_ID } }),
      );
    });

    it('lève 404 sans supprimer quand le pointage est hors établissement', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(null);
      await expect(service.remove(POINTAGE_ID, directeurA)).rejects.toThrow(
        'Pointage introuvable',
      );
      expect(prisma.pointage.delete).not.toHaveBeenCalled();
    });
  });

  describe('pointerArriveeMoi (auto-pointage heure serveur)', () => {
    it('enregistre l’arrivée à l’heure serveur (07:00 UTC -> PRESENT) pour user.sub', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(null);
      prisma.pointage.create.mockImplementation(({ data }) =>
        Promise.resolve(fabriquerPointage({ ...data })),
      );

      const maintenant = new Date('2027-01-04T07:00:12.000Z');
      const res = await service.pointerArriveeMoi(professeurUser, maintenant);

      expect(res.statut).toBe(StatutPointage.PRESENT);
      expect(prisma.pointage.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            professeurId: PROF_1,
            datePointage: new Date('2027-01-04T00:00:00.000Z'),
            heureArrivee: new Date('1970-01-01T07:00:12.000Z'),
            heureDepart: null,
            statut: StatutPointage.PRESENT,
          },
          include: expect.any(Object),
        }),
      );
    });

    it('marque RETARD automatiquement après l’heure limite (08:00 UTC)', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(null);
      prisma.pointage.create.mockImplementation(({ data }) =>
        Promise.resolve(fabriquerPointage({ ...data })),
      );

      const res = await service.pointerArriveeMoi(
        professeurUser,
        new Date('2027-01-04T08:00:00.000Z'),
      );
      expect(res.statut).toBe(StatutPointage.RETARD);
    });

    it('lève 409 si l’arrivée du jour est déjà enregistrée, ou en cas de course P2002', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce({ id: POINTAGE_ID });
      await expect(
        service.pointerArriveeMoi(
          professeurUser,
          new Date('2027-01-04T07:00:00.000Z'),
        ),
      ).rejects.toThrow('Vous avez déjà enregistré votre arrivée aujourd’hui');
      expect(prisma.pointage.create).not.toHaveBeenCalled();

      prisma.pointage.findFirst.mockResolvedValueOnce(null);
      prisma.pointage.create.mockRejectedValueOnce(fabriquerErreurP2002());
      await expect(
        service.pointerArriveeMoi(
          professeurUser,
          new Date('2027-01-04T07:00:00.000Z'),
        ),
      ).rejects.toThrow('Un pointage existe déjà');
    });

    it('utilise l’horloge système par défaut quand maintenant n’est pas fourni', async () => {
      jest.useFakeTimers();
      try {
        jest.setSystemTime(new Date('2027-01-04T07:05:09.000Z'));
        prisma.pointage.findFirst.mockResolvedValueOnce(null);
        prisma.pointage.create.mockImplementation(({ data }) =>
          Promise.resolve(fabriquerPointage({ ...data })),
        );

        const res = await service.pointerArriveeMoi(professeurUser);

        expect(res.datePointage).toEqual(new Date('2027-01-04T00:00:00.000Z'));
        expect(res.heureArrivee).toEqual(new Date('1970-01-01T07:05:09.000Z'));
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('pointerDepartMoi (auto-pointage départ)', () => {
    it('utilise l’horloge système par défaut quand maintenant n’est pas fourni', async () => {
      jest.useFakeTimers();
      try {
        jest.setSystemTime(new Date('2027-01-04T16:45:12.000Z'));
        prisma.pointage.findFirst.mockResolvedValueOnce(fabriquerPointage());
        prisma.pointage.update.mockImplementation(({ data }) =>
          Promise.resolve(fabriquerPointage({ ...data })),
        );

        const res = await service.pointerDepartMoi(professeurUser);

        expect(res.heureDepart).toEqual(new Date('1970-01-01T16:45:12.000Z'));
        expect(prisma.pointage.findFirst).toHaveBeenCalledWith({
          where: {
            professeurId: PROF_1,
            datePointage: new Date('2027-01-04T00:00:00.000Z'),
          },
        });
      } finally {
        jest.useRealTimers();
      }
    });

    it('renseigne heureDepart à l’heure serveur et conserve le statut existant', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(
        fabriquerPointage({ statut: StatutPointage.RETARD }),
      );
      prisma.pointage.update.mockImplementation(({ data }) =>
        Promise.resolve(
          fabriquerPointage({ ...data, statut: StatutPointage.RETARD }),
        ),
      );

      const res = await service.pointerDepartMoi(
        professeurUser,
        new Date('2027-01-04T16:30:00.000Z'),
      );

      expect(res.heureDepart?.toISOString()).toBe('1970-01-01T16:30:00.000Z');
      expect(res.statut).toBe(StatutPointage.RETARD);
      expect(prisma.pointage.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: POINTAGE_ID },
          data: { heureDepart: new Date('1970-01-01T16:30:00.000Z') },
        }),
      );
    });

    it('lève 404 si aucune arrivée n’a été enregistrée aujourd’hui', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(null);
      await expect(
        service.pointerDepartMoi(
          professeurUser,
          new Date('2027-01-04T16:30:00.000Z'),
        ),
      ).rejects.toThrow('Aucune arrivée enregistrée aujourd’hui');
      expect(prisma.pointage.update).not.toHaveBeenCalled();
    });

    it('lève 400 si l’heure de départ a déjà été saisie', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(
        fabriquerPointage({
          heureDepart: new Date('1970-01-01T16:00:00.000Z'),
        }),
      );
      await expect(
        service.pointerDepartMoi(
          professeurUser,
          new Date('2027-01-04T17:00:00.000Z'),
        ),
      ).rejects.toThrow('Votre heure de départ a déjà été enregistrée');
      expect(prisma.pointage.update).not.toHaveBeenCalled();
    });

    it('lève 400 si l’heure serveur de départ est antérieure à l’arrivée enregistrée', async () => {
      prisma.pointage.findFirst.mockResolvedValueOnce(
        fabriquerPointage({
          heureArrivee: new Date('1970-01-01T10:00:00.000Z'),
        }),
      );
      await expect(
        service.pointerDepartMoi(
          professeurUser,
          new Date('2027-01-04T08:00:00.000Z'),
        ),
      ).rejects.toThrow('L’heure de départ doit être postérieure');
      expect(prisma.pointage.update).not.toHaveBeenCalled();
    });
  });
});

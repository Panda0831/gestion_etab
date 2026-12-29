import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { RoleUtilisateur, StatutInscription } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { EleveService } from './eleve.service';

describe('EleveService', () => {
  let service: EleveService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  const parentUser: JwtPayload = {
    sub: 'parent-1',
    email: 'parent@example.com',
    role: 'PARENT',
    etablissementId: 'etab-1',
  };
  const directeur: JwtPayload = {
    sub: 'dir-1',
    email: 'dir@example.com',
    role: 'DIRECTEUR',
    etablissementId: 'etab-1',
  };
  const admission = {
    id: 'eleve-1',
    utilisateurId: 'u-eleve-1',
    matricule: 'MAT-2026-00007',
    motifRefus: null,
    statutInscription: 'EN_ATTENTE',
    classeId: null,
    utilisateur: {
      id: 'u-eleve-1',
      etablissementId: 'etab-1',
      nom: 'Dupont',
      prenom: 'Alice',
      role: RoleUtilisateur.ELEVE,
      createdAt: new Date('2026-05-01T10:00:00.000Z'),
    },
  };
  const classe = {
    id: 'classe-1',
    nom: 'Terminale A',
    anneeScolaire: '2026-2027',
    niveau: { id: 'niv-1', etablissementId: 'etab-1' },
  };

  let dernierUpdateMany: Record<string, unknown> | null;

  beforeEach(async () => {
    dernierUpdateMany = null;
    prisma = {
      $executeRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(prisma)),
      utilisateur: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u-eleve-new',
          etablissementId: 'etab-1',
          role: RoleUtilisateur.ELEVE,
        }),
      },
      parent: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'parent-db-1',
          utilisateur: { etablissementId: 'etab-1' },
        }),
      },
      classe: {
        findUnique: jest.fn().mockResolvedValue(classe),
      },
      eleve: {
        findUnique: jest.fn().mockResolvedValue(admission),
        findUniqueOrThrow: jest.fn().mockImplementation(() =>
          Promise.resolve({
            ...admission,
            ...(dernierUpdateMany ?? {}),
            utilisateur: admission.utilisateur,
            classe,
          }),
        ),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'eleve-cree',
            ...data,
            utilisateur: admission.utilisateur,
          }),
        ),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...admission,
            ...data,
            utilisateur: admission.utilisateur,
          }),
        ),
        updateMany: jest.fn().mockImplementation(({ data }) => {
          dernierUpdateMany = data;
          return Promise.resolve({ count: 1 });
        }),
        delete: jest.fn().mockResolvedValue({ id: 'eleve-1' }),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [EleveService, { provide: PrismaService, useValue: prisma }],
    }).compile();

    service = module.get<EleveService>(EleveService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('liste uniquement les enfants du parent dans son établissement', async () => {
    await service.findEnfants(parentUser);

    expect(prisma.eleve.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          parent: { utilisateurId: 'parent-1' },
          utilisateur: { etablissementId: 'etab-1' },
        },
        include: expect.objectContaining({
          classe: expect.objectContaining({
            select: expect.objectContaining({ niveau: expect.anything() }),
          }),
        }),
      }),
    );
  });

  describe('create — matricule automatique et sécurité du parcours public', () => {
    beforeEach(() => {
      prisma.eleve.findUnique.mockResolvedValue(null); // pas de dossier existant
      prisma.classe.findUnique.mockResolvedValue(classe);
    });

    it('génère un matricule automatique en transaction, ignore "3350" et force EN_ATTENTE', async () => {
      prisma.eleve.findMany.mockResolvedValueOnce([
        { matricule: `MAT-${new Date().getFullYear()}-00042` },
      ]);

      const res = await service.create({
        utilisateurId: 'u-eleve-new',
        classeId: 'classe-1',
        matricule: '3350',
        statutInscription: StatutInscription.INSCRIT,
      });

      const annee = new Date().getFullYear();
      expect(res.matricule).toBe(`MAT-${annee}-00043`);
      expect(res.matricule).not.toBe('3350');
      expect(res.statutInscription).toBe(StatutInscription.EN_ATTENTE);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
      expect(prisma.eleve.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            matricule: `MAT-${annee}-00043`,
            statutInscription: StatutInscription.EN_ATTENTE,
          }),
        }),
      );
      expect(
        prisma.eleve.create.mock.calls[0][0].include.utilisateur.select
          .motDePasse,
      ).toBeUndefined();
    });

    it('rejette un utilisateur inconnu (404), non ELEVE (400) ou ayant déjà un dossier (409)', async () => {
      prisma.utilisateur.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.create({ utilisateurId: 'inconnu' }),
      ).rejects.toThrow(NotFoundException);

      prisma.utilisateur.findUnique.mockResolvedValueOnce({
        id: 'u-prof',
        etablissementId: 'etab-1',
        role: RoleUtilisateur.PROFESSEUR,
      });
      await expect(service.create({ utilisateurId: 'u-prof' })).rejects.toThrow(
        BadRequestException,
      );

      prisma.eleve.findUnique.mockResolvedValueOnce({ id: 'deja' });
      await expect(
        service.create({ utilisateurId: 'u-eleve-new' }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuse une classe ou un parent d’un autre établissement', async () => {
      prisma.classe.findUnique.mockResolvedValueOnce({
        ...classe,
        niveau: { ...classe.niveau, etablissementId: 'etab-2' },
      });
      await expect(
        service.create({ utilisateurId: 'u-eleve-new', classeId: 'classe-2' }),
      ).rejects.toThrow(BadRequestException);

      prisma.parent.findUnique.mockResolvedValueOnce({
        id: 'p2',
        utilisateur: { etablissementId: 'etab-2' },
      });
      await expect(
        service.create({
          utilisateurId: 'u-eleve-new',
          parentId: 'p2',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('findAll / findAdmissions — scoping et confidentialité', () => {
    it('findAll filtre par établissement du JWT, borne la pagination et omet motDePasse', async () => {
      await service.findAll(NaN, 500, 'Rak', undefined, undefined, 'etab-1');

      expect(prisma.eleve.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            utilisateur: expect.objectContaining({
              etablissementId: 'etab-1',
            }),
          }),
          skip: 0,
          take: 100,
        }),
      );
      const include = prisma.eleve.findMany.mock.calls[0][0].include;
      expect(include.utilisateur.select.motDePasse).toBeUndefined();
      expect(include.utilisateur.select.nom).toBe(true);
    });

    it('findAll rejette un statut d’inscription invalide (400)', async () => {
      await expect(
        service.findAll(1, 6, undefined, undefined, 'INVALIDE', 'etab-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('findAdmissions impose l’établissement du JWT même si un autre est demandé', async () => {
      prisma.eleve.findMany.mockResolvedValueOnce([
        {
          ...admission,
          dateNaissance: new Date('2010-05-20T00:00:00.000Z'),
          parent: null,
        },
      ]);

      const res = await service.findAdmissions(directeur, 'etab-2');

      expect(prisma.eleve.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            statutInscription: 'EN_ATTENTE',
            utilisateur: { etablissementId: 'etab-1' },
          },
        }),
      );
      expect(res[0]).toMatchObject({
        id: 'eleve-1',
        matricule: 'MAT-2026-00007',
        motifRefus: null,
        statut: 'EN_ATTENTE',
      });
      expect(res[0].createdAt).toBe('2026-05-01T10:00:00.000Z');
    });
  });

  describe('validerInscription', () => {
    it('inscrit l’élève, affecte la classe, efface motifRefus et conserve le matricule auto', async () => {
      const result = await service.validerInscription(
        'eleve-1',
        'classe-1',
        directeur,
      );

      expect(prisma.eleve.updateMany).toHaveBeenCalledWith({
        where: { id: 'eleve-1', statutInscription: 'EN_ATTENTE' },
        data: {
          classeId: 'classe-1',
          statutInscription: StatutInscription.INSCRIT,
          motifRefus: null,
          matricule: 'MAT-2026-00007',
        },
      });
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
      expect(result.statutInscription).toBe(StatutInscription.INSCRIT);
      expect(result.classeId).toBe('classe-1');
      expect(result.message).toBe(
        'Élève inscrit et affecté à la classe Terminale A',
      );
    });

    it('remplace un ancien matricule "3350" par un matricule automatique à la validation', async () => {
      prisma.eleve.findUnique.mockResolvedValueOnce({
        ...admission,
        matricule: '3350',
      });
      prisma.eleve.findMany.mockResolvedValueOnce([]);

      const res = await service.validerInscription(
        'eleve-1',
        'classe-1',
        directeur,
      );

      expect(res.matricule).toBe(`MAT-${new Date().getFullYear()}-00001`);
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    });

    it('refuse une validation concurrente ou une admission déjà traitée (count = 0)', async () => {
      prisma.eleve.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(
        service.validerInscription('eleve-1', 'classe-1', directeur),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuse un élève ou une classe d’un autre établissement (404)', async () => {
      prisma.eleve.findUnique.mockResolvedValueOnce({
        ...admission,
        utilisateur: { ...admission.utilisateur, etablissementId: 'etab-2' },
      });
      await expect(
        service.validerInscription('eleve-1', 'classe-1', directeur),
      ).rejects.toThrow(NotFoundException);

      prisma.classe.findUnique.mockResolvedValueOnce({
        ...classe,
        niveau: { ...classe.niveau, etablissementId: 'etab-2' },
      });
      await expect(
        service.validerInscription('eleve-1', 'classe-1', directeur),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.eleve.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('refuserInscription', () => {
    it('enregistre le motif trimé et passe le statut à NON_INSCRIT', async () => {
      const res = await service.refuserInscription(
        'eleve-1',
        '  Acte de naissance manquant  ',
        directeur,
      );

      expect(prisma.eleve.updateMany).toHaveBeenCalledWith({
        where: { id: 'eleve-1', statutInscription: 'EN_ATTENTE' },
        data: {
          statutInscription: StatutInscription.NON_INSCRIT,
          motifRefus: 'Acte de naissance manquant',
        },
      });
      expect(res.motifRefus).toBe('Acte de naissance manquant');
      expect(res.statutInscription).toBe(StatutInscription.NON_INSCRIT);
    });

    it('exige un motif non vide (400 même si composé d’espaces)', async () => {
      await expect(
        service.refuserInscription('eleve-1', '    ', directeur),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.eleve.updateMany).not.toHaveBeenCalled();
    });

    it('refuse un élève d’un autre établissement (404) ou déjà traité (400)', async () => {
      prisma.eleve.findUnique.mockResolvedValueOnce({
        ...admission,
        utilisateur: { ...admission.utilisateur, etablissementId: 'etab-2' },
      });
      await expect(
        service.refuserInscription('eleve-1', 'Motif valable', directeur),
      ).rejects.toThrow(NotFoundException);

      prisma.eleve.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(
        service.refuserInscription('eleve-1', 'Motif valable', directeur),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findOne / update / remove / findByUserId — périmètre établissement', () => {
    it('findOne masque motDePasse et refuse un élève d’un autre établissement', async () => {
      const found = await service.findOne('eleve-1', 'etab-1');
      expect(found.id).toBe('eleve-1');
      const select =
        prisma.eleve.findUnique.mock.calls[0][0].include.utilisateur.select;
      expect(select.motDePasse).toBeUndefined();

      await expect(service.findOne('eleve-1', 'etab-2')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('update ignore matricule, utilisateurId, statutInscription et motifRefus', async () => {
      await service.update(
        'eleve-1',
        {
          matricule: '3350',
          statutInscription: StatutInscription.INSCRIT,
          motifRefus: 'Pirate',
          lieuNaissance: 'Toamasina',
        },
        'etab-1',
      );
      const data = prisma.eleve.update.mock.calls[0][0].data;
      expect(data).toEqual({ lieuNaissance: 'Toamasina' });
    });

    it('remove et findByUserId respectent l’établissement', async () => {
      await expect(service.remove('eleve-1', 'etab-2')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.eleve.delete).not.toHaveBeenCalled();

      prisma.eleve.findUnique.mockResolvedValueOnce({
        ...admission,
        utilisateur: { ...admission.utilisateur, etablissementId: 'etab-2' },
      });
      await expect(service.findByUserId('u-eleve-1', 'etab-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
});

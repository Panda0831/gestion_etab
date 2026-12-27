import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { EleveService } from './eleve.service';

describe('EleveService', () => {
  let service: EleveService;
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
    statutInscription: 'EN_ATTENTE',
    classeId: null,
    utilisateur: {
      id: 'u-eleve-1',
      etablissementId: 'etab-1',
      nom: 'Dupont',
      prenom: 'Alice',
    },
  };
  const classe = {
    id: 'classe-1',
    nom: 'Terminale A',
    anneeScolaire: '2026-2027',
    niveau: { id: 'niv-1', etablissementId: 'etab-1' },
  };

  beforeEach(async () => {
    prisma = {
      eleve: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue(admission),
        update: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ ...admission, ...data }),
          ),
      },
      classe: {
        findUnique: jest.fn().mockResolvedValue(classe),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EleveService,
        { provide: PrismaService, useValue: prisma },
      ],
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

  describe('validerInscription', () => {
    it('inscrit l’élève et l’affecte à une classe de son établissement', async () => {
      const result = await service.validerInscription('eleve-1', 'classe-1', directeur);

      expect(prisma.eleve.findUnique).toHaveBeenCalledWith({
        where: { id: 'eleve-1' },
        include: { utilisateur: true },
      });
      expect(prisma.classe.findUnique).toHaveBeenCalledWith({
        where: { id: 'classe-1' },
        include: { niveau: true },
      });
      expect(prisma.eleve.update).toHaveBeenCalledWith({
        where: { id: 'eleve-1' },
        data: { classeId: 'classe-1', statutInscription: 'INSCRIT' },
        include: { utilisateur: true, classe: true },
      });
      expect(result.statutInscription).toBe('INSCRIT');
      expect(result.classeId).toBe('classe-1');
      expect(result.message).toBe(
        'Élève inscrit et affecté à la classe Terminale A',
      );
    });

    it('refuse une admission déjà validée', async () => {
      prisma.eleve.findUnique.mockResolvedValue({
        ...admission,
        statutInscription: 'INSCRIT',
      });
      await expect(
        service.validerInscription('eleve-1', 'classe-1', directeur),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.eleve.update).not.toHaveBeenCalled();
    });

    it('refuse un élève ou une classe d’un autre établissement', async () => {
      prisma.eleve.findUnique.mockResolvedValue({
        ...admission,
        utilisateur: { ...admission.utilisateur, etablissementId: 'etab-2' },
      });
      await expect(
        service.validerInscription('eleve-1', 'classe-1', directeur),
      ).rejects.toThrow(NotFoundException);

      prisma.eleve.findUnique.mockResolvedValue(admission);
      prisma.classe.findUnique.mockResolvedValue({
        ...classe,
        niveau: { ...classe.niveau, etablissementId: 'etab-2' },
      });
      await expect(
        service.validerInscription('eleve-1', 'classe-1', directeur),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.eleve.update).not.toHaveBeenCalled();
    });

    it('refuse une classe inexistante ou un élève inexistant', async () => {
      prisma.classe.findUnique.mockResolvedValue(null);
      await expect(
        service.validerInscription('eleve-1', 'classe-1', directeur),
      ).rejects.toThrow(NotFoundException);

      prisma.classe.findUnique.mockResolvedValue(classe);
      prisma.eleve.findUnique.mockResolvedValue(null);
      await expect(
        service.validerInscription('eleve-1', 'classe-1', directeur),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.eleve.update).not.toHaveBeenCalled();
    });
  });
});

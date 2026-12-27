import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { TransactionFinanciereService } from './transaction-financiere.service';

const ETAB = 'etab-1';
const comptable: JwtPayload = {
  sub: 'comptable-1',
  email: 'compta@example.com',
  role: 'COMPTABLE',
  etablissementId: ETAB,
};
const parent: JwtPayload = {
  ...comptable,
  sub: 'parent-1',
  role: 'PARENT',
};
const transaction = {
  id: 'tx-1',
  eleveId: 'eleve-1',
  type: 'ECOLAGE',
  montant: 150000,
  mode: 'MOBILE_MONEY',
  referenceTransaction: 'MVOLA-123',
  statut: 'EN_ATTENTE',
  datePaiement: null,
  dateValidation: null,
  validePar: null,
};

describe('TransactionFinanciereService', () => {
  let service: TransactionFinanciereService;
  let prisma: any;

  beforeEach(async () => {
    prisma = {
      eleve: { findFirst: jest.fn().mockResolvedValue({ id: 'eleve-1' }) },
      transactionFinanciere: {
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'tx-1', ...data }),
        ),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(transaction),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ ...transaction, ...data }),
        ),
        delete: jest.fn().mockResolvedValue(transaction),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TransactionFinanciereService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();

    service = module.get<TransactionFinanciereService>(
      TransactionFinanciereService,
    );
  });

  const dto = {
    eleveId: 'eleve-1',
    type: 'ECOLAGE' as any,
    montant: 150000,
    mode: 'MOBILE_MONEY' as any,
    referenceTransaction: 'MVOLA-123',
    anneeScolaireReinscription: '2026-2027',
  };

  it('enregistre un paiement EN_ATTENTE pour un élève de l’établissement', async () => {
    const result = await service.create(dto, parent);

    expect(prisma.eleve.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'eleve-1',
        utilisateur: { etablissementId: ETAB },
      },
      select: { id: true },
    });
    expect(prisma.transactionFinanciere.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          eleveId: 'eleve-1',
          montant: 150000,
          mode: 'MOBILE_MONEY',
          statut: 'EN_ATTENTE',
          referenceTransaction: 'MVOLA-123',
          anneeScolaireReinscription: '2026-2027',
        }),
      }),
    );
    expect(result.statut).toBe('EN_ATTENTE');
  });

  it('refuse un montant non positif ou un élève hors établissement', async () => {
    await expect(service.create({ ...dto, montant: 0 }, parent)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.transactionFinanciere.create).not.toHaveBeenCalled();

    prisma.eleve.findFirst.mockResolvedValue(null);
    await expect(service.create(dto, parent)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('scope la lecture par établissement et filtre par statut', async () => {
    await service.findAll(comptable, 'EN_ATTENTE' as any);
    expect(prisma.transactionFinanciere.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          eleve: { utilisateur: { etablissementId: ETAB } },
          statut: 'EN_ATTENTE',
        },
        orderBy: { datePaiement: 'desc' },
      }),
    );

    await service.findOne('tx-1', comptable);
    expect(prisma.transactionFinanciere.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'tx-1',
        eleve: { utilisateur: { etablissementId: ETAB } },
      },
      include: expect.any(Object),
    });

    prisma.transactionFinanciere.findFirst.mockResolvedValue(null);
    await expect(service.findOne('tx-1', comptable)).rejects.toThrow(
      NotFoundException,
    );
  });

  it('valide un paiement en attente et trace le comptable', async () => {
    const result = await service.valider('tx-1', comptable);
    const update = prisma.transactionFinanciere.update.mock.calls[0][0].data;

    expect(update.statut).toBe('PAYE');
    expect(update.validePar).toBe('comptable-1');
    expect(update.dateValidation).toBeInstanceOf(Date);
    expect(update.datePaiement).toBeInstanceOf(Date);
    expect(result.statut).toBe('PAYE');
  });

  it('conserve la date de paiement déjà renseignée lors de la validation', async () => {
    const datePaiement = new Date('2026-12-01T10:00:00.000Z');
    prisma.transactionFinanciere.findFirst.mockResolvedValue({
      ...transaction,
      datePaiement,
    });
    await service.valider('tx-1', comptable);
    expect(prisma.transactionFinanciere.update.mock.calls[0][0].data.datePaiement).toBe(
      datePaiement,
    );
  });

  it('refuse de valider un paiement déjà payé, annulé ou de montant nul', async () => {
    prisma.transactionFinanciere.findFirst.mockResolvedValue({
      ...transaction,
      statut: 'PAYE',
    });
    await expect(service.valider('tx-1', comptable)).rejects.toThrow(
      BadRequestException,
    );

    prisma.transactionFinanciere.findFirst.mockResolvedValue({
      ...transaction,
      statut: 'ANNULE',
    });
    await expect(service.valider('tx-1', comptable)).rejects.toThrow(
      BadRequestException,
    );

    prisma.transactionFinanciere.findFirst.mockResolvedValue({
      ...transaction,
      montant: 0,
    });
    await expect(service.valider('tx-1', comptable)).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.transactionFinanciere.update).not.toHaveBeenCalled();
  });

  it('annule uniquement un paiement en attente', async () => {
    const result = await service.annuler('tx-1', comptable);
    expect(prisma.transactionFinanciere.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'tx-1' },
        data: expect.objectContaining({
          statut: 'ANNULE',
          validePar: 'comptable-1',
          dateValidation: expect.any(Date),
        }),
      }),
    );
    expect(result.statut).toBe('ANNULE');

    prisma.transactionFinanciere.findFirst.mockResolvedValue({
      ...transaction,
      statut: 'PAYE',
    });
    await expect(service.annuler('tx-1', comptable)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('interdit de modifier ou supprimer un paiement déjà validé', async () => {
    await service.update('tx-1', { montant: 160000 }, parent);
    expect(prisma.transactionFinanciere.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { montant: 160000 } }),
    );

    await service.remove('tx-1', comptable);
    expect(prisma.transactionFinanciere.delete).toHaveBeenCalledWith({
      where: { id: 'tx-1' },
    });

    prisma.transactionFinanciere.findFirst.mockResolvedValue({
      ...transaction,
      statut: 'PAYE',
    });
    await expect(
      service.update('tx-1', { montant: 160000 }, comptable),
    ).rejects.toThrow(BadRequestException);
    await expect(service.remove('tx-1', comptable)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('rejette un montant nul à la modification', async () => {
    await expect(
      service.update('tx-1', { montant: 0 }, parent),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.transactionFinanciere.update).not.toHaveBeenCalled();
  });
});

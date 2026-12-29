import { Prisma } from '@prisma/client';
import {
  ANCIEN_MATRICULE_FIGE,
  allouerMatriculeDansTransaction,
  estMatriculeAAttribuer,
} from './eleve-matricule.util';

describe('eleve-matricule.util', () => {
  describe('estMatriculeAAttribuer', () => {
    it('détecte l’absence de matricule, les espaces et l’ancien "3350" figé', () => {
      expect(estMatriculeAAttribuer(null)).toBe(true);
      expect(estMatriculeAAttribuer(undefined)).toBe(true);
      expect(estMatriculeAAttribuer('   ')).toBe(true);
      expect(estMatriculeAAttribuer(ANCIEN_MATRICULE_FIGE)).toBe(true);
      expect(estMatriculeAAttribuer(' 3350 ')).toBe(true);
      expect(estMatriculeAAttribuer('MAT-2026-00001')).toBe(false);
      expect(estMatriculeAAttribuer('DEMO-2026-0001')).toBe(false);
    });
  });

  describe('allouerMatriculeDansTransaction', () => {
    it('prend le verrou consultatif AVANT de lire la séquence et formate sur 5 chiffres', async () => {
      const ordreAppels: string[] = [];
      const executeRawMock = jest.fn(() => {
        ordreAppels.push('lock');
        return Promise.resolve([]);
      });
      const findManyMock = jest.fn(() => {
        ordreAppels.push('findMany');
        return Promise.resolve([
          { matricule: 'MAT-2026-00009' },
          { matricule: 'MAT-2026-00125' },
          { matricule: 'MAT-2026-abc' },
          { matricule: 'MAT-2026-00099-suffixe' },
          { matricule: 'MAT-2026-' },
        ]);
      });
      const tx = {
        $executeRaw: executeRawMock,
        eleve: { findMany: findManyMock },
      } as unknown as Prisma.TransactionClient;

      const matricule = await allouerMatriculeDansTransaction(
        tx,
        'etab-uuid-1',
        2026,
      );

      expect(matricule).toBe('MAT-2026-00126');
      expect(ordreAppels).toEqual(['lock', 'findMany']);
      expect(executeRawMock).toHaveBeenCalledTimes(1);
      expect(findManyMock).toHaveBeenCalledWith({
        where: {
          matricule: { startsWith: 'MAT-2026-' },
          utilisateur: { etablissementId: 'etab-uuid-1' },
        },
        select: { matricule: true },
      });
    });

    it('démarre à 00001 sans existant et gère une séquence dépassant 99999', async () => {
      const txVide = {
        $executeRaw: jest.fn().mockResolvedValue([]),
        eleve: { findMany: jest.fn().mockResolvedValue([]) },
      } as unknown as Prisma.TransactionClient;
      await expect(
        allouerMatriculeDansTransaction(txVide, 'e1', 2027),
      ).resolves.toBe('MAT-2027-00001');

      const txGrand = {
        $executeRaw: jest.fn().mockResolvedValue([]),
        eleve: {
          findMany: jest
            .fn()
            .mockResolvedValue([{ matricule: 'MAT-2027-100000' }]),
        },
      } as unknown as Prisma.TransactionClient;
      await expect(
        allouerMatriculeDansTransaction(txGrand, 'e1', 2027),
      ).resolves.toBe('MAT-2027-100001');
    });

    it('utilise l’année courante par défaut', async () => {
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue([]),
        eleve: { findMany: jest.fn().mockResolvedValue([]) },
      } as unknown as Prisma.TransactionClient;
      const annee = new Date().getFullYear();
      await expect(allouerMatriculeDansTransaction(tx, 'e1')).resolves.toBe(
        `MAT-${annee}-00001`,
      );
    });
  });
});

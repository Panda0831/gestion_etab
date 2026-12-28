import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { CoursMediaService } from './cours-media.service';
import { PrismaService } from '../../../prisma/prisma.service';

describe('CoursMediaService — sérialisation JSON (BigInt)', () => {
  const prismaMock = {
    coursMedia: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
  };

  let service: CoursMediaService;

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        CoursMediaService,
        { provide: PrismaService, useValue: prismaMock },
      ],
    }).compile();
    service = moduleRef.get(CoursMediaService);
  });

  it('convertit taille BigInt en chaîne et le corps d’entrée en BigInt', async () => {
    prismaMock.coursMedia.create.mockResolvedValue({
      id: 'm1',
      coursId: 'c1',
      nomFichier: 'doc.pdf',
      type: 'PDF',
      url: 'http://minio/doc.pdf',
      taille: BigInt(245678),
    });

    const result = await service.create({
      coursId: 'c1',
      nomFichier: 'doc.pdf',
      type: 'PDF' as never,
      url: 'http://minio/doc.pdf',
      taille: 245678,
    });

    expect(prismaMock.coursMedia.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ taille: BigInt(245678) }),
    });
    expect(result.taille).toBe('245678');
    expect(() => JSON.stringify(result)).not.toThrow();
  });

  it('sérialise taille null sans erreur dans findAll et remove', async () => {
    prismaMock.coursMedia.findMany.mockResolvedValue([
      { id: 'm1', taille: null },
      { id: 'm2', taille: BigInt(1024) },
    ]);
    const list = await service.findAll();
    expect(list.map((i) => i.taille)).toEqual([null, '1024']);

    prismaMock.coursMedia.findUnique.mockResolvedValue({
      id: 'm1',
      taille: null,
    });
    prismaMock.coursMedia.delete.mockResolvedValue({
      id: 'm1',
      taille: null,
    });
    await expect(service.remove('m1')).resolves.toMatchObject({ id: 'm1' });
  });

  it('lève NotFoundException si le média est introuvable', async () => {
    prismaMock.coursMedia.findUnique.mockResolvedValue(null);
    await expect(service.findOne('inconnu')).rejects.toThrow(NotFoundException);
  });
});

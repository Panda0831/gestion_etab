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

  beforeEach(async () => {
    prisma = {
      eleve: {
        findMany: jest.fn().mockResolvedValue([]),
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
});

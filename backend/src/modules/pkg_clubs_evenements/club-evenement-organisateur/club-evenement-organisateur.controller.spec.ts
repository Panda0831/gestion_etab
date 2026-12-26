import { PrismaService } from '../../../prisma/prisma.service';
import { DiscussionSynchronisationService } from '../../pkg_communication/discussion/discussion-synchronisation.service';
import { Test, TestingModule } from '@nestjs/testing';
import { ClubEvenementOrganisateurController } from './club-evenement-organisateur.controller';
import { ClubEvenementOrganisateurService } from './club-evenement-organisateur.service';

describe('ClubEvenementOrganisateurController', () => {
  let controller: ClubEvenementOrganisateurController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ClubEvenementOrganisateurController],
      providers: [
        ClubEvenementOrganisateurService,
        {
          provide: PrismaService,
          useValue: {},
        },
        {
          provide: DiscussionSynchronisationService,
          useValue: {},
        },
      ],
    }).compile();

    controller = module.get<ClubEvenementOrganisateurController>(
      ClubEvenementOrganisateurController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});

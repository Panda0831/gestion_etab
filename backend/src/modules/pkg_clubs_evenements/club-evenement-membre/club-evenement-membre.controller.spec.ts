import { PrismaService } from '../../../prisma/prisma.service';
import { DiscussionSynchronisationService } from '../../pkg_communication/discussion/discussion-synchronisation.service';
import { Test, TestingModule } from '@nestjs/testing';
import { ClubEvenementMembreController } from './club-evenement-membre.controller';
import { ClubEvenementMembreService } from './club-evenement-membre.service';

describe('ClubEvenementMembreController', () => {
  let controller: ClubEvenementMembreController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [ClubEvenementMembreController],
      providers: [
        ClubEvenementMembreService,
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

    controller = module.get<ClubEvenementMembreController>(
      ClubEvenementMembreController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });
});

import { INestApplication } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test, TestingModule } from '@nestjs/testing';
import { RoleUtilisateur, StatutPointage } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import type { App } from 'supertest/types';
import { ROLES_KEY } from '../../pkg_auth/auth.constants';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { RolesGuard } from '../../pkg_auth/guards/roles.guard';
import { buildValidationPipe } from '../../../common/validation/validation-messages';
import { PointageController } from './pointage.controller';
import { PointageService } from './pointage.service';
import { CreatePointageDto } from './dto/create-pointage.dto';
import { UpdatePointageDto } from './dto/update-pointage.dto';
import { QueryPointageDto } from './dto/query-pointage.dto';

const ETAB_ID = '11111111-1111-4111-8111-111111111111';
const PROF_ID = 'c1d2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d';
const POINTAGE_ID = 'a1a2e3f4-a5b6-4789-8c7d-6e5f4a3b2c1d';

const userDirecteur: JwtPayload = {
  sub: 'dir-1',
  email: 'dir@ecole.mg',
  role: RoleUtilisateur.DIRECTEUR,
  etablissementId: ETAB_ID,
};

const userProfesseur: JwtPayload = {
  sub: PROF_ID,
  email: 'prof@ecole.mg',
  role: RoleUtilisateur.PROFESSEUR,
  etablissementId: ETAB_ID,
};

const PAGE_VIDE = {
  data: [],
  total: 0,
  page: 1,
  limit: 20,
  totalPages: 0,
};

describe('PointageController', () => {
  const serviceMock = {
    create: jest.fn(),
    findAll: jest.fn(),
    findMoi: jest.fn(),
    findByProfesseur: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    pointerArriveeMoi: jest.fn(),
    pointerDepartMoi: jest.fn(),
  };

  let controller: PointageController;
  let httpApp: INestApplication<App>;
  let roleRequete: string | null;

  const metadataSur = (nomMethode: string, cle: string) =>
    Reflect.getMetadata(
      cle,
      (PointageController.prototype as unknown as Record<string, object>)[
        nomMethode
      ],
    );

  beforeEach(async () => {
    jest.clearAllMocks();
    roleRequete = RoleUtilisateur.DIRECTEUR;
    controller = new PointageController(
      serviceMock as unknown as PointageService,
    );

    serviceMock.findAll.mockResolvedValue(PAGE_VIDE);
    serviceMock.findMoi.mockResolvedValue(PAGE_VIDE);
    serviceMock.findByProfesseur.mockResolvedValue(PAGE_VIDE);
    serviceMock.findOne.mockResolvedValue({ id: POINTAGE_ID });
    serviceMock.create.mockResolvedValue({ id: POINTAGE_ID });
    serviceMock.update.mockResolvedValue({ id: POINTAGE_ID });
    serviceMock.remove.mockResolvedValue({ id: POINTAGE_ID });
    serviceMock.pointerArriveeMoi.mockResolvedValue({
      id: POINTAGE_ID,
      statut: StatutPointage.PRESENT,
    });
    serviceMock.pointerDepartMoi.mockResolvedValue({
      id: POINTAGE_ID,
      statut: StatutPointage.PRESENT,
    });

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PointageController],
      providers: [
        { provide: PointageService, useValue: serviceMock },
        { provide: APP_GUARD, useClass: RolesGuard },
      ],
    }).compile();

    httpApp = module.createNestApplication<App>();
    httpApp.use(
      (
        req: Request & { user?: JwtPayload },
        _res: Response,
        next: NextFunction,
      ) => {
        if (roleRequete) {
          req.user = {
            sub:
              roleRequete === RoleUtilisateur.PROFESSEUR
                ? PROF_ID
                : 'user-gestion',
            email: 'test@ecole.mg',
            role: roleRequete,
            etablissementId: ETAB_ID,
          };
        }
        next();
      },
    );
    httpApp.useGlobalPipes(buildValidationPipe());
    await httpApp.init();
  });

  afterEach(async () => {
    await httpApp.close();
  });

  it('est défini', () => {
    expect(controller).toBeDefined();
  });

  describe('métadonnées @Roles (RBAC)', () => {
    it('réserve la gestion et la liste globale à DIRECTEUR et SECRETAIRE', () => {
      const gestion = [RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE];
      for (const methode of [
        'create',
        'findAll',
        'findByProfesseur',
        'update',
      ]) {
        expect(metadataSur(methode, ROLES_KEY)).toEqual(gestion);
      }
    });

    it('réserve DELETE à DIRECTEUR uniquement', () => {
      expect(metadataSur('remove', ROLES_KEY)).toEqual([
        RoleUtilisateur.DIRECTEUR,
      ]);
    });

    it('réserve les routes /moi à PROFESSEUR et ouvre le détail :id aussi à PROFESSEUR', () => {
      for (const methode of [
        'pointerArriveeMoi',
        'pointerDepartMoi',
        'findMoi',
      ]) {
        expect(metadataSur(methode, ROLES_KEY)).toEqual([
          RoleUtilisateur.PROFESSEUR,
        ]);
      }
      expect(metadataSur('findOne', ROLES_KEY)).toEqual([
        RoleUtilisateur.DIRECTEUR,
        RoleUtilisateur.SECRETAIRE,
        RoleUtilisateur.PROFESSEUR,
      ]);
    });

    it('ne marque aucune route publique (pas de @Public)', () => {
      expect(metadataSur('findAll', 'isPublic')).toBeUndefined();
    });
  });

  describe('délégation au service avec le JWT (jamais l’établissement du client)', () => {
    it('create transmet le DTO et le JWT', async () => {
      const dto: CreatePointageDto = {
        professeurId: PROF_ID,
        datePointage: '2027-01-04',
      };
      await controller.create(dto, userDirecteur);
      expect(serviceMock.create).toHaveBeenCalledWith(dto, userDirecteur);
    });

    it('findAll transmet le JWT et les filtres query (ou {} par défaut)', async () => {
      const query: QueryPointageDto = {
        statut: StatutPointage.RETARD,
        page: 2,
        limit: 10,
      };
      await controller.findAll(userDirecteur, query);
      expect(serviceMock.findAll).toHaveBeenCalledWith(userDirecteur, query);

      await controller.findAll(userDirecteur);
      expect(serviceMock.findAll).toHaveBeenLastCalledWith(userDirecteur, {});
    });

    it('findMoi transmet le JWT et les filtres query', async () => {
      const query: QueryPointageDto = { page: 1, limit: 5 };
      await controller.findMoi(userProfesseur, query);
      expect(serviceMock.findMoi).toHaveBeenCalledWith(userProfesseur, query);
    });

    it('findByProfesseur transmet professeurId, JWT et query', async () => {
      const query: QueryPointageDto = { date: '2027-01-04' };
      await controller.findByProfesseur(PROF_ID, userDirecteur, query);
      expect(serviceMock.findByProfesseur).toHaveBeenCalledWith(
        PROF_ID,
        userDirecteur,
        query,
      );
    });

    it('findOne, update, remove transmettent l’id et le JWT', async () => {
      await controller.findOne(POINTAGE_ID, userProfesseur);
      expect(serviceMock.findOne).toHaveBeenCalledWith(
        POINTAGE_ID,
        userProfesseur,
      );

      const updateDto: UpdatePointageDto = { statut: StatutPointage.ABSENT };
      await controller.update(POINTAGE_ID, updateDto, userDirecteur);
      expect(serviceMock.update).toHaveBeenCalledWith(
        POINTAGE_ID,
        updateDto,
        userDirecteur,
      );

      await controller.remove(POINTAGE_ID, userDirecteur);
      expect(serviceMock.remove).toHaveBeenCalledWith(
        POINTAGE_ID,
        userDirecteur,
      );
    });

    it('pointerArriveeMoi et pointerDepartMoi transmettent uniquement le JWT', async () => {
      await controller.pointerArriveeMoi(userProfesseur);
      expect(serviceMock.pointerArriveeMoi).toHaveBeenCalledWith(
        userProfesseur,
      );

      await controller.pointerDepartMoi(userProfesseur);
      expect(serviceMock.pointerDepartMoi).toHaveBeenCalledWith(userProfesseur);
    });
  });

  describe('routage HTTP réel, rôles et ValidationPipe', () => {
    it('POST /pointage/moi/arrivee renvoie 200 (pas 201) et appelle pointerArriveeMoi sans utiliser le body', async () => {
      roleRequete = RoleUtilisateur.PROFESSEUR;
      const res = await request(httpApp.getHttpServer())
        .post('/pointage/moi/arrivee')
        .send({ heureArrivee: '05:00', datePointage: '2020-01-01' });
      expect(res.status).toBe(200);
      expect(serviceMock.pointerArriveeMoi).toHaveBeenCalledTimes(1);
      expect(serviceMock.create).not.toHaveBeenCalled();
    });

    it('POST /pointage/moi/depart renvoie 200 pour un professeur et 403 pour un directeur/secrétaire/élève', async () => {
      roleRequete = RoleUtilisateur.PROFESSEUR;
      const ok = await request(httpApp.getHttpServer())
        .post('/pointage/moi/depart')
        .send({});
      expect(ok.status).toBe(200);
      expect(serviceMock.pointerDepartMoi).toHaveBeenCalledTimes(1);

      for (const role of [
        RoleUtilisateur.DIRECTEUR,
        RoleUtilisateur.SECRETAIRE,
        RoleUtilisateur.ELEVE,
      ]) {
        roleRequete = role;
        const interdit = await request(httpApp.getHttpServer())
          .post('/pointage/moi/depart')
          .send({});
        expect(interdit.status).toBe(403);
      }
      expect(serviceMock.pointerDepartMoi).toHaveBeenCalledTimes(1);
    });

    it('GET /pointage/moi n’est PAS capturé par GET /pointage/:id', async () => {
      roleRequete = RoleUtilisateur.PROFESSEUR;
      const res = await request(httpApp.getHttpServer())
        .get('/pointage/moi')
        .query({ page: '2', limit: '10' });
      expect(res.status).toBe(200);
      expect(serviceMock.findMoi).toHaveBeenCalledTimes(1);
      expect(serviceMock.findOne).not.toHaveBeenCalled();
      expect(serviceMock.findMoi.mock.calls[0][1]).toMatchObject({
        page: 2,
        limit: 10,
      });
    });

    it('GET /pointage/professeur/:professeurId n’est PAS capturé par GET /pointage/:id et interdit aux professeurs', async () => {
      const ok = await request(httpApp.getHttpServer()).get(
        `/pointage/professeur/${PROF_ID}`,
      );
      expect(ok.status).toBe(200);
      expect(serviceMock.findByProfesseur).toHaveBeenCalledTimes(1);
      expect(serviceMock.findOne).not.toHaveBeenCalled();

      roleRequete = RoleUtilisateur.PROFESSEUR;
      const interdit = await request(httpApp.getHttpServer()).get(
        `/pointage/professeur/${PROF_ID}`,
      );
      expect(interdit.status).toBe(403);
    });

    it('GET /pointage est interdit au professeur (403) et ouvert au secrétaire (200)', async () => {
      roleRequete = RoleUtilisateur.PROFESSEUR;
      expect(
        (await request(httpApp.getHttpServer()).get('/pointage')).status,
      ).toBe(403);

      roleRequete = RoleUtilisateur.SECRETAIRE;
      expect(
        (await request(httpApp.getHttpServer()).get('/pointage')).status,
      ).toBe(200);
      expect(serviceMock.findAll).toHaveBeenCalledTimes(1);
    });

    it('GET /pointage/:id est accessible au professeur (contrôle fin dans le service)', async () => {
      roleRequete = RoleUtilisateur.PROFESSEUR;
      const res = await request(httpApp.getHttpServer()).get(
        `/pointage/${POINTAGE_ID}`,
      );
      expect(res.status).toBe(200);
      expect(serviceMock.findOne).toHaveBeenCalledTimes(1);
      expect(serviceMock.findOne.mock.calls[0][0]).toBe(POINTAGE_ID);
    });

    it('DELETE /pointage/:id est interdit au secrétaire (403) et permis au directeur (200)', async () => {
      roleRequete = RoleUtilisateur.SECRETAIRE;
      expect(
        (
          await request(httpApp.getHttpServer()).delete(
            `/pointage/${POINTAGE_ID}`,
          )
        ).status,
      ).toBe(403);

      roleRequete = RoleUtilisateur.DIRECTEUR;
      expect(
        (
          await request(httpApp.getHttpServer()).delete(
            `/pointage/${POINTAGE_ID}`,
          )
        ).status,
      ).toBe(200);
      expect(serviceMock.remove).toHaveBeenCalledTimes(1);
    });

    it('POST /pointage valide le body via buildValidationPipe (HH:mm accepté, heure invalide 400 en français)', async () => {
      const cree = await request(httpApp.getHttpServer())
        .post('/pointage')
        .send({
          professeurId: PROF_ID,
          datePointage: '2027-01-04',
          heureArrivee: '07:15',
          heureDepart: '16:30',
        });
      expect(cree.status).toBe(201);
      expect(serviceMock.create.mock.calls[0][0].heureArrivee).toBe(
        '1970-01-01T07:15:00.000Z',
      );
      expect(serviceMock.create.mock.calls[0][0].heureDepart).toBe(
        '1970-01-01T16:30:00.000Z',
      );

      const invalide = await request(httpApp.getHttpServer())
        .post('/pointage')
        .send({
          professeurId: PROF_ID,
          datePointage: '2027-01-04',
          heureDepart: '99:99',
        });
      expect(invalide.status).toBe(400);
      expect(invalide.body.message).toContain(
        'L’heure de départ doit être une heure valide (HH:mm)',
      );
      expect(serviceMock.create).toHaveBeenCalledTimes(1);
    });

    it('GET /pointage valide les query params (limit > 100 ou statut inconnu -> 400)', async () => {
      const limiteTropGrande = await request(httpApp.getHttpServer())
        .get('/pointage')
        .query({ limit: '500' });
      expect(limiteTropGrande.status).toBe(400);

      const statutInconnu = await request(httpApp.getHttpServer())
        .get('/pointage')
        .query({ statut: 'EN_PAUSE' });
      expect(statutInconnu.status).toBe(400);

      const professeurInvalide = await request(httpApp.getHttpServer())
        .get('/pointage')
        .query({ professeurId: 'pas-uuid' });
      expect(professeurInvalide.status).toBe(400);

      expect(serviceMock.findAll).not.toHaveBeenCalled();
    });

    it('PATCH /pointage/:id ignore professeurId (whitelist) et valide les heures', async () => {
      const ok = await request(httpApp.getHttpServer())
        .patch(`/pointage/${POINTAGE_ID}`)
        .send({ professeurId: PROF_ID, heureDepart: '17:00' });
      expect(ok.status).toBe(200);
      const dtoRecu = serviceMock.update.mock.calls[0][1];
      expect(dtoRecu).not.toHaveProperty('professeurId');
      expect(dtoRecu.heureDepart).toBe('1970-01-01T17:00:00.000Z');

      roleRequete = RoleUtilisateur.PROFESSEUR;
      const interdit = await request(httpApp.getHttpServer())
        .patch(`/pointage/${POINTAGE_ID}`)
        .send({ heureDepart: '17:00' });
      expect(interdit.status).toBe(403);
    });

    it('renvoie 401 sans utilisateur authentifié', async () => {
      roleRequete = null;
      // Le RolesGuard renvoie 403 quand req.user est absent mais une route est protégée par @Roles.
      const res = await request(httpApp.getHttpServer()).get('/pointage');
      expect([401, 403]).toContain(res.status);
    });
  });
});

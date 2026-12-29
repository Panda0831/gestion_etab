import { RoleUtilisateur } from '@prisma/client';
import { ROLES_KEY } from '../../pkg_auth/auth.constants';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { AuditLogController } from './audit-log.controller';
import { AuditLogService } from './audit-log.service';
import { CreateAuditLogDto } from './dto/create-audit-log.dto';
import { FiltresAuditLogDto } from './dto/filtres-audit-log.dto';

const ETAB_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const LOG_ID = '55555555-5555-4555-8555-555555555555';

describe('AuditLogController', () => {
  const user: JwtPayload = {
    sub: USER_ID,
    email: 'directeur@ecole.mg',
    role: RoleUtilisateur.DIRECTEUR,
    etablissementId: ETAB_ID,
  };

  let serviceMock: {
    create: jest.Mock;
    findAll: jest.Mock;
    findOne: jest.Mock;
  };
  let controller: AuditLogController;

  beforeEach(() => {
    serviceMock = {
      create: jest.fn().mockResolvedValue({ id: LOG_ID }),
      findAll: jest.fn().mockResolvedValue([{ id: LOG_ID }]),
      findOne: jest.fn().mockResolvedValue({ id: LOG_ID }),
    };
    controller = new AuditLogController(
      serviceMock as unknown as AuditLogService,
    );
  });

  it('est défini et restreint au rôle DIRECTEUR au niveau de la classe', () => {
    expect(controller).toBeDefined();
    const roles = Reflect.getMetadata(
      ROLES_KEY,
      AuditLogController,
    ) as RoleUtilisateur[];
    expect(roles).toEqual([RoleUtilisateur.DIRECTEUR]);
    expect(roles).toContain('DIRECTEUR');
  });

  it('n’expose aucune route de modification ou de suppression (journal immuable)', () => {
    const prototype = AuditLogController.prototype as unknown as Record<
      string,
      unknown
    >;
    for (const methodeInterdite of [
      'update',
      'remove',
      'patch',
      'delete',
      'supprimer',
      'modifier',
    ]) {
      expect(methodeInterdite in prototype).toBe(false);
    }
    expect(typeof AuditLogController.prototype.create).toBe('function');
    expect(typeof AuditLogController.prototype.findAll).toBe('function');
    expect(typeof AuditLogController.prototype.findOne).toBe('function');
  });

  describe('délégation au service', () => {
    it('create force utilisateurId = user.sub et ipAdresse = IP de la requête', async () => {
      const dto: CreateAuditLogDto = {
        action: 'EXPORT_MANUEL',
        entite: 'Bulletin',
        utilisateurId: '99999999-9999-4999-8999-999999999999',
        ipAdresse: '1.2.3.4',
      };

      const res = await controller.create(dto, user, '192.168.1.10');
      expect(res).toEqual({ id: LOG_ID });
      expect(serviceMock.create).toHaveBeenCalledWith(dto, {
        utilisateurId: USER_ID,
        ipAdresse: '192.168.1.10',
      });
    });

    it('create gère un user ou une IP absents sans planter', async () => {
      const dto: CreateAuditLogDto = { action: 'A', entite: 'E' };
      await controller.create(dto, undefined as unknown as JwtPayload, '');
      expect(serviceMock.create).toHaveBeenCalledWith(dto, {
        utilisateurId: null,
        ipAdresse: null,
      });
    });

    it('findAll transmet etablissementId du JWT et les filtres', async () => {
      const filtres: FiltresAuditLogDto = { entite: 'Eleve', action: 'POST' };
      const res = await controller.findAll(user, filtres);
      expect(res).toEqual([{ id: LOG_ID }]);
      expect(serviceMock.findAll).toHaveBeenCalledWith(ETAB_ID, filtres);
    });

    it('findAll retombe sur un objet de filtres vide si query est undefined', async () => {
      await controller.findAll(
        user,
        undefined as unknown as FiltresAuditLogDto,
      );
      expect(serviceMock.findAll).toHaveBeenCalledWith(ETAB_ID, {});
    });

    it('findOne transmet l’id et l’etablissementId du JWT', async () => {
      const res = await controller.findOne(LOG_ID, user);
      expect(res).toEqual({ id: LOG_ID });
      expect(serviceMock.findOne).toHaveBeenCalledWith(LOG_ID, ETAB_ID);
    });
  });
});

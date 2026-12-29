import { IS_PUBLIC_KEY, ROLES_KEY } from '../../pkg_auth/auth.constants';
import { EleveController } from './eleve.controller';
import { EleveService } from './eleve.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { RoleUtilisateur } from '@prisma/client';

describe('EleveController', () => {
  const user: JwtPayload = {
    sub: 'dir-1',
    email: 'dir@ecole.mg',
    role: 'DIRECTEUR',
    etablissementId: 'etab-1',
  };

  const serviceMock = {
    create: jest.fn(),
    findAll: jest.fn(),
    findAdmissions: jest.fn(),
    findEnfants: jest.fn(),
    validerInscription: jest.fn(),
    refuserInscription: jest.fn(),
    findOne: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
    findByUserId: jest.fn(),
  };

  let controller: EleveController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new EleveController(serviceMock as unknown as EleveService);
  });

  const metadataSur = (nomMethode: string, cle: string) =>
    Reflect.getMetadata(
      cle,
      (EleveController.prototype as unknown as Record<string, object>)[
        nomMethode
      ],
    );

  it('garde POST /eleve public mais restreint admissions, validation, refus, patch et delete aux admins', () => {
    expect(metadataSur('create', IS_PUBLIC_KEY)).toBe(true);
    expect(metadataSur('create', ROLES_KEY)).toBeUndefined();

    const admins = [RoleUtilisateur.DIRECTEUR, RoleUtilisateur.SECRETAIRE];
    for (const methode of [
      'findAdmissions',
      'validerInscription',
      'refuserInscription',
      'update',
      'remove',
    ]) {
      expect(metadataSur(methode, ROLES_KEY)).toEqual(admins);
      expect(metadataSur(methode, IS_PUBLIC_KEY)).toBeUndefined();
    }
    expect(metadataSur('findEnfants', ROLES_KEY)).toEqual([
      RoleUtilisateur.PARENT,
    ]);
  });

  it('passe toujours l’établissement du JWT au service pour findAll / findAdmissions / findOne', () => {
    controller.findAll(user, '1', '10', 'Rak', undefined, 'INSCRIT');
    expect(serviceMock.findAll).toHaveBeenCalledWith(
      1,
      10,
      'Rak',
      undefined,
      'INSCRIT',
      'etab-1',
    );

    controller.findAdmissions(user, 'autre-etab');
    expect(serviceMock.findAdmissions).toHaveBeenCalledWith(user, 'autre-etab');

    controller.findOne('e1', user);
    expect(serviceMock.findOne).toHaveBeenCalledWith('e1', 'etab-1');

    controller.findByUserId('u1', user);
    expect(serviceMock.findByUserId).toHaveBeenCalledWith('u1', 'etab-1');
  });

  it('délègue la validation (classe) et le refus (motif) au service', () => {
    controller.validerInscription('e1', { classeId: 'c1' }, user);
    expect(serviceMock.validerInscription).toHaveBeenCalledWith(
      'e1',
      'c1',
      user,
    );

    controller.refuserInscription('e1', { motif: 'Dossier incomplet' }, user);
    expect(serviceMock.refuserInscription).toHaveBeenCalledWith(
      'e1',
      'Dossier incomplet',
      user,
    );

    controller.update('e1', { lieuNaissance: 'Tana' }, user);
    expect(serviceMock.update).toHaveBeenCalledWith(
      'e1',
      { lieuNaissance: 'Tana' },
      'etab-1',
    );

    controller.remove('e1', user);
    expect(serviceMock.remove).toHaveBeenCalledWith('e1', 'etab-1');
  });
});

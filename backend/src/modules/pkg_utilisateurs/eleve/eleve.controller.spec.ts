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
    exportCsv: jest.fn(),
    importCsv: jest.fn(),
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
      'exportCsv',
      'importCsv',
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
  it('exportCsv fixe les en-têtes CSV et transmet le classeId au service', async () => {
    const exportCsvMock = jest.fn().mockResolvedValue({
      contenu: '\uFEFFmatricule;nom\r\nMAT-2026-00001;Rakoto\r\n',
      nomFichier: 'eleves-6eme-a.csv',
    });
    serviceMock.exportCsv = exportCsvMock;
    const setHeader = jest.fn();
    const send = jest.fn();
    const res = { setHeader, send } as unknown as Parameters<
      EleveController['exportCsv']
    >[1];

    await controller.exportCsv(
      user,
      res,
      '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
    );

    expect(exportCsvMock).toHaveBeenCalledWith(
      user,
      '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
    );
    expect(setHeader).toHaveBeenCalledWith(
      'Content-Type',
      'text/csv; charset=utf-8',
    );
    expect(setHeader).toHaveBeenCalledWith(
      'Content-Disposition',
      'attachment; filename="eleves-6eme-a.csv"',
    );
    expect(send).toHaveBeenCalledWith(expect.stringContaining('matricule;nom'));
  });

  it('importCsv transmet le fichier Multer, le jeton et le classeId au service', async () => {
    const importCsvMock = jest.fn().mockResolvedValue({
      importes: 1,
      erreurs: [{ ligne: 3, message: 'Email invalide' }],
    });
    serviceMock.importCsv = importCsvMock;
    const fichier = {
      originalname: 'eleves.csv',
      mimetype: 'text/csv',
      buffer: Buffer.from('nom;prenom;email\n'),
    } as unknown as Express.Multer.File;

    const res = controller.importCsv(
      fichier,
      user,
      '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
    );

    expect(importCsvMock).toHaveBeenCalledWith(
      fichier,
      user,
      '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
    );
    await expect(res).resolves.toEqual({
      importes: 1,
      erreurs: [{ ligne: 3, message: 'Email invalide' }],
    });
  });
});

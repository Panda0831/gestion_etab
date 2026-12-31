import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleUtilisateur, StatutInscription } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../../prisma/prisma.service';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { EleveService } from './eleve.service';
import { BOM_UTF8 } from './csv-eleve.util';

describe('EleveService', () => {
  let service: EleveService;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: any;

  const parentUser: JwtPayload = {
    sub: 'parent-1',
    email: 'parent@example.com',
    role: 'PARENT',
    etablissementId: 'etab-1',
  };
  const directeur: JwtPayload = {
    sub: 'dir-1',
    email: 'dir@example.com',
    role: 'DIRECTEUR',
    etablissementId: 'etab-1',
  };
  const admission = {
    id: 'eleve-1',
    utilisateurId: 'u-eleve-1',
    matricule: 'MAT-2026-00007',
    motifRefus: null,
    statutInscription: 'EN_ATTENTE',
    classeId: null,
    utilisateur: {
      id: 'u-eleve-1',
      etablissementId: 'etab-1',
      nom: 'Dupont',
      prenom: 'Alice',
      role: RoleUtilisateur.ELEVE,
      createdAt: new Date('2026-05-01T10:00:00.000Z'),
    },
  };
  const classe = {
    id: 'classe-1',
    nom: 'Terminale A',
    anneeScolaire: '2026-2027',
    niveau: { id: 'niv-1', etablissementId: 'etab-1' },
  };

  let dernierUpdateMany: Record<string, unknown> | null;

  beforeEach(async () => {
    dernierUpdateMany = null;
    prisma = {
      $executeRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(prisma)),
      utilisateur: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'u-eleve-new',
          etablissementId: 'etab-1',
          role: RoleUtilisateur.ELEVE,
        }),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ id: 'u-import-1', ...data }),
          ),
      },
      parent: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'parent-db-1',
          utilisateur: { etablissementId: 'etab-1' },
        }),
      },
      classe: {
        findUnique: jest.fn().mockResolvedValue(classe),
        findMany: jest.fn().mockResolvedValue([]),
      },
      eleve: {
        findUnique: jest.fn().mockResolvedValue(admission),
        findUniqueOrThrow: jest.fn().mockImplementation(() =>
          Promise.resolve({
            ...admission,
            ...(dernierUpdateMany ?? {}),
            utilisateur: admission.utilisateur,
            classe,
          }),
        ),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: 'eleve-cree',
            ...data,
            utilisateur: admission.utilisateur,
          }),
        ),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            ...admission,
            ...data,
            utilisateur: admission.utilisateur,
          }),
        ),
        updateMany: jest.fn().mockImplementation(({ data }) => {
          dernierUpdateMany = data;
          return Promise.resolve({ count: 1 });
        }),
        delete: jest.fn().mockResolvedValue({ id: 'eleve-1' }),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [EleveService, { provide: PrismaService, useValue: prisma }],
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

  describe('create — matricule automatique et sécurité du parcours public', () => {
    beforeEach(() => {
      prisma.eleve.findUnique.mockResolvedValue(null); // pas de dossier existant
      prisma.classe.findUnique.mockResolvedValue(classe);
    });

    it('génère un matricule automatique en transaction, ignore "3350" et force EN_ATTENTE', async () => {
      prisma.eleve.findMany.mockResolvedValueOnce([
        { matricule: `MAT-${new Date().getFullYear()}-00042` },
      ]);

      const res = await service.create({
        utilisateurId: 'u-eleve-new',
        classeId: 'classe-1',
        matricule: '3350',
        statutInscription: StatutInscription.INSCRIT,
      });

      const annee = new Date().getFullYear();
      expect(res.matricule).toBe(`MAT-${annee}-00043`);
      expect(res.matricule).not.toBe('3350');
      expect(res.statutInscription).toBe(StatutInscription.EN_ATTENTE);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
      expect(prisma.eleve.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            matricule: `MAT-${annee}-00043`,
            statutInscription: StatutInscription.EN_ATTENTE,
          }),
        }),
      );
      expect(
        prisma.eleve.create.mock.calls[0][0].include.utilisateur.select
          .motDePasse,
      ).toBeUndefined();
    });

    it('rejette un utilisateur inconnu (404), non ELEVE (400) ou ayant déjà un dossier (409)', async () => {
      prisma.utilisateur.findUnique.mockResolvedValueOnce(null);
      await expect(
        service.create({ utilisateurId: 'inconnu' }),
      ).rejects.toThrow(NotFoundException);

      prisma.utilisateur.findUnique.mockResolvedValueOnce({
        id: 'u-prof',
        etablissementId: 'etab-1',
        role: RoleUtilisateur.PROFESSEUR,
      });
      await expect(service.create({ utilisateurId: 'u-prof' })).rejects.toThrow(
        BadRequestException,
      );

      prisma.eleve.findUnique.mockResolvedValueOnce({ id: 'deja' });
      await expect(
        service.create({ utilisateurId: 'u-eleve-new' }),
      ).rejects.toThrow(ConflictException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('refuse une classe ou un parent d’un autre établissement', async () => {
      prisma.classe.findUnique.mockResolvedValueOnce({
        ...classe,
        niveau: { ...classe.niveau, etablissementId: 'etab-2' },
      });
      await expect(
        service.create({ utilisateurId: 'u-eleve-new', classeId: 'classe-2' }),
      ).rejects.toThrow(BadRequestException);

      prisma.parent.findUnique.mockResolvedValueOnce({
        id: 'p2',
        utilisateur: { etablissementId: 'etab-2' },
      });
      await expect(
        service.create({
          utilisateurId: 'u-eleve-new',
          parentId: 'p2',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('findAll / findAdmissions — scoping et confidentialité', () => {
    it('findAll filtre par établissement du JWT, borne la pagination et omet motDePasse', async () => {
      await service.findAll(NaN, 500, 'Rak', undefined, undefined, 'etab-1');

      expect(prisma.eleve.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            utilisateur: expect.objectContaining({
              etablissementId: 'etab-1',
            }),
          }),
          skip: 0,
          take: 100,
        }),
      );
      const include = prisma.eleve.findMany.mock.calls[0][0].include;
      expect(include.utilisateur.select.motDePasse).toBeUndefined();
      expect(include.utilisateur.select.nom).toBe(true);
    });

    it('findAll rejette un statut d’inscription invalide (400)', async () => {
      await expect(
        service.findAll(1, 6, undefined, undefined, 'INVALIDE', 'etab-1'),
      ).rejects.toThrow(BadRequestException);
    });

    it('findAdmissions impose l’établissement du JWT même si un autre est demandé', async () => {
      prisma.eleve.findMany.mockResolvedValueOnce([
        {
          ...admission,
          dateNaissance: new Date('2010-05-20T00:00:00.000Z'),
          parent: null,
        },
      ]);

      const res = await service.findAdmissions(directeur, 'etab-2');

      expect(prisma.eleve.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            statutInscription: 'EN_ATTENTE',
            utilisateur: { etablissementId: 'etab-1' },
          },
        }),
      );
      expect(res[0]).toMatchObject({
        id: 'eleve-1',
        matricule: 'MAT-2026-00007',
        motifRefus: null,
        statut: 'EN_ATTENTE',
      });
      expect(res[0].createdAt).toBe('2026-05-01T10:00:00.000Z');
    });
  });

  describe('validerInscription', () => {
    it('inscrit l’élève, affecte la classe, efface motifRefus et conserve le matricule auto', async () => {
      const result = await service.validerInscription(
        'eleve-1',
        'classe-1',
        directeur,
      );

      expect(prisma.eleve.updateMany).toHaveBeenCalledWith({
        where: { id: 'eleve-1', statutInscription: 'EN_ATTENTE' },
        data: {
          classeId: 'classe-1',
          statutInscription: StatutInscription.INSCRIT,
          motifRefus: null,
          matricule: 'MAT-2026-00007',
        },
      });
      expect(prisma.$executeRaw).not.toHaveBeenCalled();
      expect(result.statutInscription).toBe(StatutInscription.INSCRIT);
      expect(result.classeId).toBe('classe-1');
      expect(result.message).toBe(
        'Élève inscrit et affecté à la classe Terminale A',
      );
    });

    it('remplace un ancien matricule "3350" par un matricule automatique à la validation', async () => {
      prisma.eleve.findUnique.mockResolvedValueOnce({
        ...admission,
        matricule: '3350',
      });
      prisma.eleve.findMany.mockResolvedValueOnce([]);

      const res = await service.validerInscription(
        'eleve-1',
        'classe-1',
        directeur,
      );

      expect(res.matricule).toBe(`MAT-${new Date().getFullYear()}-00001`);
      expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    });

    it('refuse une validation concurrente ou une admission déjà traitée (count = 0)', async () => {
      prisma.eleve.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(
        service.validerInscription('eleve-1', 'classe-1', directeur),
      ).rejects.toThrow(BadRequestException);
    });

    it('refuse un élève ou une classe d’un autre établissement (404)', async () => {
      prisma.eleve.findUnique.mockResolvedValueOnce({
        ...admission,
        utilisateur: { ...admission.utilisateur, etablissementId: 'etab-2' },
      });
      await expect(
        service.validerInscription('eleve-1', 'classe-1', directeur),
      ).rejects.toThrow(NotFoundException);

      prisma.classe.findUnique.mockResolvedValueOnce({
        ...classe,
        niveau: { ...classe.niveau, etablissementId: 'etab-2' },
      });
      await expect(
        service.validerInscription('eleve-1', 'classe-1', directeur),
      ).rejects.toThrow(NotFoundException);
      expect(prisma.eleve.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('refuserInscription', () => {
    it('enregistre le motif trimé et passe le statut à NON_INSCRIT', async () => {
      const res = await service.refuserInscription(
        'eleve-1',
        '  Acte de naissance manquant  ',
        directeur,
      );

      expect(prisma.eleve.updateMany).toHaveBeenCalledWith({
        where: { id: 'eleve-1', statutInscription: 'EN_ATTENTE' },
        data: {
          statutInscription: StatutInscription.NON_INSCRIT,
          motifRefus: 'Acte de naissance manquant',
        },
      });
      expect(res.motifRefus).toBe('Acte de naissance manquant');
      expect(res.statutInscription).toBe(StatutInscription.NON_INSCRIT);
    });

    it('exige un motif non vide (400 même si composé d’espaces)', async () => {
      await expect(
        service.refuserInscription('eleve-1', '    ', directeur),
      ).rejects.toThrow(BadRequestException);
      expect(prisma.eleve.updateMany).not.toHaveBeenCalled();
    });

    it('refuse un élève d’un autre établissement (404) ou déjà traité (400)', async () => {
      prisma.eleve.findUnique.mockResolvedValueOnce({
        ...admission,
        utilisateur: { ...admission.utilisateur, etablissementId: 'etab-2' },
      });
      await expect(
        service.refuserInscription('eleve-1', 'Motif valable', directeur),
      ).rejects.toThrow(NotFoundException);

      prisma.eleve.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(
        service.refuserInscription('eleve-1', 'Motif valable', directeur),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('findOne / update / remove / findByUserId — périmètre établissement', () => {
    it('findOne masque motDePasse et refuse un élève d’un autre établissement', async () => {
      const found = await service.findOne('eleve-1', 'etab-1');
      expect(found.id).toBe('eleve-1');
      const select =
        prisma.eleve.findUnique.mock.calls[0][0].include.utilisateur.select;
      expect(select.motDePasse).toBeUndefined();

      await expect(service.findOne('eleve-1', 'etab-2')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('update ignore matricule, utilisateurId, statutInscription et motifRefus', async () => {
      await service.update(
        'eleve-1',
        {
          matricule: '3350',
          statutInscription: StatutInscription.INSCRIT,
          motifRefus: 'Pirate',
          lieuNaissance: 'Toamasina',
        },
        'etab-1',
      );
      const data = prisma.eleve.update.mock.calls[0][0].data;
      expect(data).toEqual({ lieuNaissance: 'Toamasina' });
    });

    it('remove et findByUserId respectent l’établissement', async () => {
      await expect(service.remove('eleve-1', 'etab-2')).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.eleve.delete).not.toHaveBeenCalled();

      prisma.eleve.findUnique.mockResolvedValueOnce({
        ...admission,
        utilisateur: { ...admission.utilisateur, etablissementId: 'etab-2' },
      });
      await expect(service.findByUserId('u-eleve-1', 'etab-1')).rejects.toThrow(
        NotFoundException,
      );
    });
  });
  describe('exportCsv / importCsv', () => {
    const CLASSE_UUID_A = '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b';
    const CLASSE_UUID_B = '8c0f9e32-5d4b-4a2f-8e3c-9b2a7f6d5e4c';
    const classeA = {
      id: CLASSE_UUID_A,
      nom: '6ème A',
      niveau: { id: 'niv-a', etablissementId: 'etab-1' },
    };

    const construireFichier = (
      contenu: string,
      overrides: Record<string, unknown> = {},
    ): Express.Multer.File =>
      ({
        fieldname: 'file',
        originalname: 'eleves.csv',
        encoding: '7bit',
        mimetype: 'text/csv',
        size: Buffer.byteLength(contenu, 'utf8'),
        buffer: Buffer.from(contenu, 'utf8'),
        ...overrides,
      }) as unknown as Express.Multer.File;

    describe('exportCsv', () => {
      it('exporte uniquement les élèves de l’établissement du JWT en CSV UTF-8 avec BOM et protège les formules', async () => {
        const findManyMock = jest.fn().mockResolvedValueOnce([
          {
            matricule: 'MAT-2026-00001',
            classeId: CLASSE_UUID_A,
            dateNaissance: new Date('2012-04-10T00:00:00.000Z'),
            lieuNaissance: 'Tana',
            sexe: 'F',
            statutInscription: StatutInscription.INSCRIT,
            utilisateur: {
              nom: 'Rakoto',
              prenom: 'Alice',
              email: 'alice@ecole.mg',
              telephone: '0340000000',
            },
            classe: { id: CLASSE_UUID_A, nom: '6ème A' },
          },
          {
            matricule: 'MAT-2026-00002',
            classeId: null,
            dateNaissance: null,
            lieuNaissance: null,
            sexe: null,
            statutInscription: StatutInscription.EN_ATTENTE,
            utilisateur: {
              nom: '=SUM(A1:A9)',
              prenom: 'Bob',
              email: 'bob@ecole.mg',
              telephone: null,
            },
            classe: null,
          },
        ]);
        prisma.eleve.findMany = findManyMock;

        const res = await service.exportCsv(directeur);

        expect(res.nomFichier).toBe('eleves-tous.csv');
        expect(res.contenu.startsWith(BOM_UTF8)).toBe(true);
        expect(res.contenu).toContain(
          'MAT-2026-00001;Rakoto;Alice;alice@ecole.mg;2012-04-10;Tana;F;0340000000;' +
            `${CLASSE_UUID_A};6ème A;INSCRIT`,
        );
        expect(res.contenu).toContain("'=SUM(A1:A9)");
        expect(findManyMock).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { utilisateur: { etablissementId: 'etab-1' } },
          }),
        );
        const select = findManyMock.mock.calls[0][0].include.utilisateur.select;
        expect(select.motDePasse).toBeUndefined();
        expect(select.nom).toBe(true);
      });

      it('filtre par classeId appartenant à l’établissement et nomme le fichier d’après la classe', async () => {
        const findManyMock = jest.fn().mockResolvedValue([]);
        prisma.eleve.findMany = findManyMock;
        prisma.classe.findUnique.mockResolvedValueOnce(classeA);

        const res = await service.exportCsv(directeur, CLASSE_UUID_A);

        expect(prisma.classe.findUnique).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: CLASSE_UUID_A } }),
        );
        expect(findManyMock).toHaveBeenCalledWith(
          expect.objectContaining({
            where: {
              utilisateur: { etablissementId: 'etab-1' },
              classeId: CLASSE_UUID_A,
            },
          }),
        );
        expect(res.nomFichier).toBe('eleves-6eme-a.csv');
      });

      it('rejette un classeId non UUID (400) ou hors établissement (404) sans lire les élèves', async () => {
        const findManyMock = jest.fn();
        prisma.eleve.findMany = findManyMock;

        await expect(service.exportCsv(directeur, 'pas-uuid')).rejects.toThrow(
          BadRequestException,
        );

        prisma.classe.findUnique.mockResolvedValueOnce(null);
        await expect(
          service.exportCsv(directeur, CLASSE_UUID_A),
        ).rejects.toThrow(NotFoundException);

        prisma.classe.findUnique.mockResolvedValueOnce({
          ...classeA,
          niveau: { ...classeA.niveau, etablissementId: 'etab-2' },
        });
        await expect(
          service.exportCsv(directeur, CLASSE_UUID_A),
        ).rejects.toThrow(NotFoundException);

        expect(findManyMock).not.toHaveBeenCalled();
      });
    });

    describe('importCsv', () => {
      it('crée compte ELEVE + dossier élève avec matricule auto, hash bcrypt et statut selon la classe', async () => {
        prisma.classe.findMany.mockResolvedValueOnce([
          { id: CLASSE_UUID_A, nom: '6ème A' },
        ]);
        const csv = [
          'matricule;nom;prenom;email;dateNaissance;sexe;classe;statutInscription',
          'HACK-99;Rakoto;Alice;alice.imp@ecole.mg;10/04/2012;F;6ème A;EN_ATTENTE',
          '3350;Rabe;Bob;bob.imp@ecole.mg;;;;INSCRIT',
        ].join('\n');

        const res = await service.importCsv(construireFichier(csv), directeur);

        expect(res).toEqual({ importes: 2, erreurs: [] });
        const annee = new Date().getFullYear();

        expect(prisma.utilisateur.create).toHaveBeenCalledTimes(2);
        const premierCompte = prisma.utilisateur.create.mock.calls[0][0];
        expect(premierCompte.data).toMatchObject({
          etablissementId: 'etab-1',
          nom: 'Rakoto',
          prenom: 'Alice',
          email: 'alice.imp@ecole.mg',
          role: RoleUtilisateur.ELEVE,
          actif: true,
        });
        const hash = premierCompte.data.motDePasse as string;
        expect(hash).not.toBe('motdepasse');
        expect(bcrypt.compareSync('motdepasse', hash)).toBe(false);
        expect(hash.startsWith('$2')).toBe(true);

        expect(prisma.eleve.create).toHaveBeenCalledTimes(2);
        const premierDossier = prisma.eleve.create.mock.calls[0][0].data;
        expect(premierDossier).toMatchObject({
          utilisateurId: 'u-import-1',
          classeId: CLASSE_UUID_A,
          statutInscription: StatutInscription.INSCRIT,
          lieuNaissance: null,
          sexe: 'F',
        });
        expect(premierDossier.matricule).toBe(`MAT-${annee}-00001`);
        expect(premierDossier.dateNaissance.toISOString()).toBe(
          '2012-04-10T00:00:00.000Z',
        );

        const secondDossier = prisma.eleve.create.mock.calls[1][0].data;
        expect(secondDossier.classeId).toBeNull();
        expect(secondDossier.statutInscription).toBe(
          StatutInscription.EN_ATTENTE,
        );
        expect(secondDossier.matricule).not.toBe('3350');
      });

      it('continue après des lignes invalides ou en doublon et renvoie leurs numéros de ligne physiques sans rien écrire pour elles', async () => {
        prisma.utilisateur.findFirst.mockImplementation(
          ({ where }: { where: { email: { equals: string } } }) =>
            Promise.resolve(
              where.email.equals.toLowerCase() === 'doublon@ecole.mg'
                ? { id: 'u-existant' }
                : null,
            ),
        );
        const csv = [
          'nom,prenom,email,classe', // ligne 1 (en-tête)
          'SansEmail,Alice,pas-un-email,', // ligne 2 : email invalide
          'Doublon,Claire,DOUBLON@ecole.mg,', // ligne 3 : doublon insensible à la casse
          'Valide,Paul,paul.ok@ecole.mg,', // ligne 4 : valide
          'SansClasse,Marie,marie.ok@ecole.mg,Classe Inconnue', // ligne 5 : classe inconnue
        ].join('\n');

        const res = await service.importCsv(construireFichier(csv), directeur);

        expect(res.importes).toBe(1);
        expect(res.erreurs).toHaveLength(3);
        expect(res.erreurs.map((e) => e.ligne)).toEqual([2, 3, 5]);
        expect(res.erreurs[0].message).toMatch(/email/i);
        expect(res.erreurs[1].message).toContain('existe déjà');
        expect(res.erreurs[2].message).toContain('Classe Inconnue');

        expect(prisma.$transaction).toHaveBeenCalledTimes(2); // lignes 3 et 4 seulement
        expect(prisma.utilisateur.create).toHaveBeenCalledTimes(1);
        expect(prisma.eleve.create).toHaveBeenCalledTimes(1);
        expect(prisma.utilisateur.create.mock.calls[0][0].data.email).toBe(
          'paul.ok@ecole.mg',
        );
        expect(prisma.utilisateur.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({
            where: expect.objectContaining({
              etablissementId: 'etab-1',
              email: expect.objectContaining({ mode: 'insensitive' }),
            }),
          }),
        );
      });

      it('donne la priorité au classeId de la requête sur les colonnes de classe du CSV', async () => {
        prisma.classe.findUnique.mockResolvedValueOnce(classeA);
        const findManyClasse = jest.fn();
        prisma.classe.findMany = findManyClasse;
        const csv = [
          'nom;prenom;email;classeId;classe',
          `Rakoto;Alice;prio@ecole.mg;${CLASSE_UUID_B};Autre Classe`,
        ].join('\n');

        const res = await service.importCsv(
          construireFichier(csv),
          directeur,
          CLASSE_UUID_A,
        );

        expect(res).toEqual({ importes: 1, erreurs: [] });
        expect(findManyClasse).not.toHaveBeenCalled();
        expect(prisma.eleve.create.mock.calls[0][0].data.classeId).toBe(
          CLASSE_UUID_A,
        );
      });

      it('rejette en amont (400/404) les fichiers ou paramètres invalides sans ouvrir de transaction', async () => {
        await expect(service.importCsv(undefined, directeur)).rejects.toThrow(
          BadRequestException,
        );
        await expect(
          service.importCsv(construireFichier(''), directeur),
        ).rejects.toThrow(BadRequestException);
        await expect(
          service.importCsv(
            construireFichier('nom;prenom;email\n', {
              originalname: 'liste.pdf',
              mimetype: 'application/pdf',
            }),
            directeur,
          ),
        ).rejects.toThrow(BadRequestException);
        await expect(
          service.importCsv(
            construireFichier('nom;prenom\nRakoto;Alice'),
            directeur,
          ),
        ).rejects.toThrow(BadRequestException);
        await expect(
          service.importCsv(construireFichier('nom;prenom;email\n'), directeur),
        ).rejects.toThrow(BadRequestException);
        await expect(
          service.importCsv(
            construireFichier('nom;prenom;email\na;b;c@d.mg'),
            directeur,
            'bad',
          ),
        ).rejects.toThrow(BadRequestException);

        prisma.classe.findUnique.mockResolvedValueOnce(null);
        await expect(
          service.importCsv(
            construireFichier('nom;prenom;email\na;b;c@d.mg'),
            directeur,
            CLASSE_UUID_A,
          ),
        ).rejects.toThrow(NotFoundException);

        expect(prisma.$transaction).not.toHaveBeenCalled();
        expect(prisma.utilisateur.create).not.toHaveBeenCalled();
      });

      it('accepte un MIME application/octet-stream avec extension .csv et le séparateur virgule', async () => {
        const csv = 'nom,prenom,email\n"Rakoto, Junior",Alice,octet@ecole.mg';
        const res = await service.importCsv(
          construireFichier(csv, {
            originalname: 'import-final.CSV',
            mimetype: 'application/octet-stream',
          }),
          directeur,
        );
        expect(res).toEqual({ importes: 1, erreurs: [] });
        expect(prisma.utilisateur.create.mock.calls[0][0].data.nom).toBe(
          'Rakoto, Junior',
        );
      });

      it('traduit P2002 et les erreurs internes en messages français sans fuite technique', async () => {
        prisma.utilisateur.create
          .mockRejectedValueOnce(
            new Prisma.PrismaClientKnownRequestError(
              'Unique constraint failed',
              {
                code: 'P2002',
                clientVersion: '5.22.0',
              },
            ),
          )
          .mockRejectedValueOnce(
            new Error('ECONNREFUSED 10.1.2.3:5432 mot_de_passe=secret123'),
          )
          .mockResolvedValueOnce({ id: 'u-ok' });

        const csv = [
          'nom;prenom;email',
          'Un;Test;u1@ecole.mg',
          'Deux;Test;u2@ecole.mg',
          'Trois;Test;u3@ecole.mg',
        ].join('\n');

        const res = await service.importCsv(construireFichier(csv), directeur);

        expect(res.importes).toBe(1);
        expect(res.erreurs).toHaveLength(2);
        expect(res.erreurs[0]).toEqual({
          ligne: 2,
          message: expect.stringMatching(/Conflit d’unicité/),
        });
        expect(res.erreurs[1].ligne).toBe(3);
        const toutTexte = JSON.stringify(res.erreurs);
        expect(toutTexte).not.toContain('Unique constraint');
        expect(toutTexte).not.toContain('10.1.2.3');
        expect(toutTexte).not.toContain('secret123');
      });
    });
  });
});

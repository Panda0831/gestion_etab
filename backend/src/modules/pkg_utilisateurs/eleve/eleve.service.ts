import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, RoleUtilisateur, StatutInscription } from '@prisma/client';
import { isUUID } from 'class-validator';
import * as bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../../prisma/prisma.service';
import { JwtPayload } from '../../pkg_auth/decorators/current-user.decorator';
import { CreateEleveDto } from './dto/create-eleve.dto';
import { UpdateEleveDto } from './dto/update-eleve.dto';
import {
  allouerMatriculeDansTransaction,
  estMatriculeAAttribuer,
} from './eleve-matricule.util';
import {
  TAILLE_MAX_FICHIER_CSV,
  analyserCsvEleves,
  construireNomFichierCsv,
  genererCsvEleves,
  validerLigneImportCsv,
} from './csv-eleve.util';

const TYPES_MIME_CSV_ACCEPTES = new Set([
  'text/csv',
  'application/csv',
  'application/vnd.ms-excel',
  'text/plain',
  'application/octet-stream',
]);

export interface ErreurLigneImportCsv {
  ligne: number;
  message: string;
}

export interface ImportCsvResultat {
  importes: number;
  erreurs: ErreurLigneImportCsv[];
}

export interface ExportCsvResultat {
  contenu: string;
  nomFichier: string;
}

/** Sélection publique d'un utilisateur : exclut explicitement le hash `motDePasse`. */
export const SELECT_UTILISATEUR_SANS_MDP = {
  id: true,
  etablissementId: true,
  email: true,
  nom: true,
  prenom: true,
  telephone: true,
  role: true,
  actif: true,
  derniereConnexion: true,
  createdAt: true,
} satisfies Prisma.UtilisateurSelect;

@Injectable()
export class EleveService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Crée un dossier élève (parcours public d'inscription en ligne).
   * - Le compte lié doit exister, avoir le rôle `ELEVE` et ne pas déjà posséder de dossier.
   * - Le matricule est généré par le serveur (séquence verrouillée par établissement/année).
   * - Le statut initial est toujours `EN_ATTENTE` (impossible de s'auto-valider).
   */
  async create(createEleveDto: CreateEleveDto) {
    const utilisateur = await this.prisma.utilisateur.findUnique({
      where: { id: createEleveDto.utilisateurId },
    });
    if (!utilisateur) {
      throw new NotFoundException('Utilisateur associé introuvable');
    }
    if (utilisateur.role !== RoleUtilisateur.ELEVE) {
      throw new BadRequestException(
        'Le dossier élève doit être rattaché à un compte ayant le rôle ELEVE',
      );
    }

    const existant = await this.prisma.eleve.findUnique({
      where: { utilisateurId: utilisateur.id },
      select: { id: true },
    });
    if (existant) {
      throw new ConflictException(
        'Un dossier élève existe déjà pour cet utilisateur',
      );
    }

    await this.verifierClasseEtParentDuDossier(
      createEleveDto.classeId,
      createEleveDto.parentId,
      utilisateur.etablissementId,
    );

    return this.prisma.$transaction(async (tx) => {
      const matricule = await allouerMatriculeDansTransaction(
        tx,
        utilisateur.etablissementId,
      );
      return tx.eleve.create({
        data: {
          utilisateurId: utilisateur.id,
          classeId: createEleveDto.classeId || null,
          parentId: createEleveDto.parentId || null,
          matricule,
          dateNaissance: createEleveDto.dateNaissance
            ? new Date(createEleveDto.dateNaissance)
            : null,
          lieuNaissance: createEleveDto.lieuNaissance || null,
          sexe: createEleveDto.sexe ?? null,
          statutInscription: StatutInscription.EN_ATTENTE,
        },
        include: {
          utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
          classe: true,
          parent: true,
        },
      });
    });
  }

  private async verifierClasseEtParentDuDossier(
    classeId: string | undefined,
    parentId: string | undefined,
    etablissementId: string,
  ) {
    if (classeId) {
      const classe = await this.prisma.classe.findUnique({
        where: { id: classeId },
        include: { niveau: true },
      });
      if (!classe || classe.niveau?.etablissementId !== etablissementId) {
        throw new BadRequestException(
          'La classe sélectionnée n’appartient pas à l’établissement de l’élève',
        );
      }
    }

    if (parentId) {
      const parent = await this.prisma.parent.findUnique({
        where: { id: parentId },
        include: { utilisateur: true },
      });
      if (!parent || parent.utilisateur?.etablissementId !== etablissementId) {
        throw new BadRequestException(
          'Le parent sélectionné n’appartient pas à l’établissement de l’élève',
        );
      }
    }
  }

  findEnfants(user: JwtPayload) {
    return this.prisma.eleve.findMany({
      where: {
        parent: { utilisateurId: user.sub },
        utilisateur: { etablissementId: user.etablissementId },
      },
      include: {
        utilisateur: {
          select: { id: true, nom: true, prenom: true },
        },
        classe: {
          select: {
            id: true,
            nom: true,
            anneeScolaire: true,
            niveau: { select: { id: true, nom: true } },
          },
        },
      },
      orderBy: { utilisateur: { nom: 'asc' } },
    });
  }

  async findAll(
    page: number = 1,
    limit: number = 6,
    search?: string,
    classeId?: string,
    statutInscription?: string,
    etablissementId?: string,
  ) {
    const pageValide =
      Number.isFinite(page) && page >= 1 ? Math.floor(page) : 1;
    const limitValide =
      Number.isFinite(limit) && limit >= 1
        ? Math.min(Math.floor(limit), 100)
        : 6;
    const skip = (pageValide - 1) * limitValide;

    const where: Prisma.EleveWhereInput = {};

    if (etablissementId || search) {
      where.utilisateur = {
        ...(etablissementId ? { etablissementId } : {}),
        ...(search
          ? {
              OR: [
                { nom: { contains: search, mode: 'insensitive' } },
                { prenom: { contains: search, mode: 'insensitive' } },
                { email: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      };
    }

    if (classeId) {
      where.classeId = classeId;
    }

    if (statutInscription) {
      if (
        !Object.values(StatutInscription).includes(
          statutInscription as StatutInscription,
        )
      ) {
        throw new BadRequestException(
          'Le statut d’inscription fourni est invalide',
        );
      }
      where.statutInscription = statutInscription as StatutInscription;
    }

    const [data, total] = await Promise.all([
      this.prisma.eleve.findMany({
        where,
        skip,
        take: limitValide,
        include: {
          utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
          classe: true,
          parent: true,
        },
        orderBy: { utilisateur: { nom: 'asc' } },
      }),
      this.prisma.eleve.count({ where }),
    ]);

    return {
      data,
      total,
      page: pageValide,
      limit: limitValide,
      totalPages: Math.ceil(total / limitValide),
    };
  }

  /**
   * Liste les demandes en attente **strictement scopées** à l'établissement du JWT.
   * Le paramètre de requête `etablissementId` ne permet jamais d'accéder à un autre établissement.
   */
  async findAdmissions(user: JwtPayload, etablissementIdParam?: string) {
    const etablissementId = user.etablissementId || etablissementIdParam;
    const admissions = await this.prisma.eleve.findMany({
      where: {
        statutInscription: 'EN_ATTENTE',
        ...(etablissementId ? { utilisateur: { etablissementId } } : {}),
      },
      include: {
        utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
        classe: true,
        parent: {
          include: { utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP } },
        },
      },
      orderBy: { matricule: 'desc' },
    });

    return admissions.map((eleve) => ({
      id: eleve.id,
      nom: eleve.utilisateur.nom,
      prenom: eleve.utilisateur.prenom,
      email: eleve.utilisateur.email,
      telephone: eleve.utilisateur.telephone,
      telephoneParent: eleve.parent?.utilisateur?.telephone ?? null,
      parentNom: eleve.parent
        ? `${eleve.parent.utilisateur.prenom} ${eleve.parent.utilisateur.nom}`
        : null,
      dateNaissance: eleve.dateNaissance
        ? eleve.dateNaissance.toISOString().slice(0, 10)
        : null,
      matricule: eleve.matricule,
      statut: eleve.statutInscription,
      motifRefus: eleve.motifRefus,
      classeId: eleve.classeId,
      createdAt: eleve.utilisateur.createdAt.toISOString(),
    }));
  }

  /**
   * Valide une demande d'admission et affecte l'élève à une classe du même établissement.
   * - Le matricule existant est conservé ; s'il est absent ou figé (`3350`), un matricule auto est alloué.
   * - `motifRefus` est effacé et le statut passe à `INSCRIT`.
   * - La mise à jour conditionnelle (`updateMany` sur `EN_ATTENTE`) empêche toute double validation concurrente.
   */
  async validerInscription(id: string, classeId: string, user: JwtPayload) {
    const eleve = await this.prisma.eleve.findUnique({
      where: { id },
      include: { utilisateur: true },
    });
    if (!eleve || eleve.utilisateur?.etablissementId !== user.etablissementId) {
      throw new NotFoundException(`Élève avec ID ${id} non trouvé`);
    }

    const classe = await this.prisma.classe.findUnique({
      where: { id: classeId },
      include: { niveau: true },
    });
    if (!classe || classe.niveau?.etablissementId !== user.etablissementId) {
      throw new NotFoundException(`Classe ${classeId} introuvable`);
    }

    return this.prisma.$transaction(async (tx) => {
      const matricule = estMatriculeAAttribuer(eleve.matricule)
        ? await allouerMatriculeDansTransaction(tx, user.etablissementId)
        : eleve.matricule;

      const resultat = await tx.eleve.updateMany({
        where: { id, statutInscription: StatutInscription.EN_ATTENTE },
        data: {
          classeId,
          statutInscription: StatutInscription.INSCRIT,
          motifRefus: null,
          matricule,
        },
      });
      if (resultat.count === 0) {
        throw new BadRequestException(
          'Seule une demande d’inscription en attente peut être validée',
        );
      }

      const updated = await tx.eleve.findUniqueOrThrow({
        where: { id },
        include: {
          utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
          classe: true,
        },
      });

      return {
        ...updated,
        message: `Élève inscrit et affecté à la classe ${classe.nom}`,
      };
    });
  }

  /**
   * Refuse une demande d'admission avec un motif obligatoire (statut `NON_INSCRIT` + `motifRefus`).
   */
  async refuserInscription(id: string, motif: string, user: JwtPayload) {
    const motifNettoye = (motif ?? '').trim();
    if (!motifNettoye) {
      throw new BadRequestException('Le motif du refus est obligatoire');
    }
    if (motifNettoye.length > 1000) {
      throw new BadRequestException(
        'Le motif du refus ne doit pas dépasser 1000 caractères',
      );
    }

    const eleve = await this.prisma.eleve.findUnique({
      where: { id },
      include: { utilisateur: true },
    });
    if (!eleve || eleve.utilisateur?.etablissementId !== user.etablissementId) {
      throw new NotFoundException(`Élève avec ID ${id} non trouvé`);
    }

    return this.prisma.$transaction(async (tx) => {
      const resultat = await tx.eleve.updateMany({
        where: { id, statutInscription: StatutInscription.EN_ATTENTE },
        data: {
          statutInscription: StatutInscription.NON_INSCRIT,
          motifRefus: motifNettoye,
        },
      });
      if (resultat.count === 0) {
        throw new BadRequestException(
          'Seule une demande d’inscription en attente peut être refusée',
        );
      }

      const updated = await tx.eleve.findUniqueOrThrow({
        where: { id },
        include: {
          utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
          classe: true,
        },
      });

      return {
        ...updated,
        message: 'La demande d’inscription a été refusée',
      };
    });
  }

  /**
   * Exporte les élèves de l'établissement du jeton (tous ou filtrés par `classeId`) au format CSV UTF-8.
   * Réservé aux rôles `DIRECTEUR` et `SECRETAIRE` au niveau du contrôleur.
   */
  async exportCsv(
    user: JwtPayload,
    classeId?: string,
  ): Promise<ExportCsvResultat> {
    const etablissementId = user.etablissementId;
    let classeFiltre: { id: string; nom: string } | null = null;

    if (classeId !== undefined && classeId.trim() !== '') {
      classeFiltre = await this.verifierClasseDansEtablissement(
        classeId.trim(),
        etablissementId,
      );
    }

    const eleves = await this.prisma.eleve.findMany({
      where: {
        utilisateur: { etablissementId },
        ...(classeFiltre ? { classeId: classeFiltre.id } : {}),
      },
      include: {
        utilisateur: {
          select: {
            nom: true,
            prenom: true,
            email: true,
            telephone: true,
          },
        },
        classe: { select: { id: true, nom: true } },
      },
      orderBy: [{ classe: { nom: 'asc' } }, { utilisateur: { nom: 'asc' } }],
    });

    return {
      contenu: genererCsvEleves(eleves),
      nomFichier: construireNomFichierCsv(classeFiltre?.nom),
    };
  }

  /**
   * Importe un fichier CSV d'élèves dans l'établissement du jeton.
   * - `classeIdParam` (query), s'il est fourni, prime sur les colonnes `classeId`/`classe` du CSV.
   * - Chaque ligne est traitée dans sa propre transaction : une ligne en échec est annulée
   *   sans bloquer l'import des lignes suivantes.
   * - `matricule` (alloué automatiquement) et `statutInscription` du CSV sont ignorés.
   */
  async importCsv(
    fichier: Express.Multer.File | undefined,
    user: JwtPayload,
    classeIdParam?: string,
  ): Promise<ImportCsvResultat> {
    const buffer = this.validerFichierCsv(fichier);
    const etablissementId = user.etablissementId;

    let classeParam: { id: string; nom: string } | null = null;
    if (classeIdParam !== undefined && classeIdParam.trim() !== '') {
      classeParam = await this.verifierClasseDansEtablissement(
        classeIdParam.trim(),
        etablissementId,
      );
    }

    const lignes = analyserCsvEleves(buffer.toString('utf8'));

    const classesDisponibles = classeParam
      ? []
      : await this.prisma.classe.findMany({
          where: { niveau: { etablissementId } },
          select: { id: true, nom: true },
        });

    const resultat: ImportCsvResultat = { importes: 0, erreurs: [] };

    for (const { ligne, valeurs } of lignes) {
      try {
        const donnees = validerLigneImportCsv(valeurs);
        const classeIdCible = this.resoudreClasseLigne(
          donnees,
          classesDisponibles,
          classeParam,
        );

        const motDePasseAleatoire = randomBytes(12).toString('hex');
        const motDePasseHash = await bcrypt.hash(motDePasseAleatoire, 10);

        await this.prisma.$transaction(async (tx) => {
          const doublon = await tx.utilisateur.findFirst({
            where: {
              etablissementId,
              email: { equals: donnees.email, mode: 'insensitive' },
            },
            select: { id: true },
          });
          if (doublon) {
            throw new ConflictException(
              `Un compte existe déjà avec l’email « ${donnees.email} » dans cet établissement`,
            );
          }

          const matricule = await allouerMatriculeDansTransaction(
            tx,
            etablissementId,
          );

          const compte = await tx.utilisateur.create({
            data: {
              etablissementId,
              nom: donnees.nom,
              prenom: donnees.prenom,
              email: donnees.email,
              telephone: donnees.telephone ?? null,
              motDePasse: motDePasseHash,
              role: RoleUtilisateur.ELEVE,
              actif: true,
            },
            select: { id: true },
          });

          await tx.eleve.create({
            data: {
              utilisateurId: compte.id,
              matricule,
              classeId: classeIdCible,
              dateNaissance: donnees.dateNaissanceIso
                ? new Date(donnees.dateNaissanceIso)
                : null,
              lieuNaissance: donnees.lieuNaissance ?? null,
              sexe: donnees.sexe ?? null,
              statutInscription: classeIdCible
                ? StatutInscription.INSCRIT
                : StatutInscription.EN_ATTENTE,
            },
            select: { id: true },
          });
        });

        resultat.importes += 1;
      } catch (err: unknown) {
        resultat.erreurs.push({
          ligne,
          message: this.extraireMessageErreurLigne(err),
        });
      }
    }

    return resultat;
  }

  private async verifierClasseDansEtablissement(
    classeId: string,
    etablissementId: string,
  ): Promise<{ id: string; nom: string }> {
    if (!isUUID(classeId)) {
      throw new BadRequestException(
        'L’identifiant de classe (classeId) n’est pas un UUID valide',
      );
    }
    const classe = await this.prisma.classe.findUnique({
      where: { id: classeId },
      select: {
        id: true,
        nom: true,
        niveau: { select: { etablissementId: true } },
      },
    });
    if (!classe || classe.niveau?.etablissementId !== etablissementId) {
      throw new NotFoundException('Classe introuvable dans cet établissement');
    }
    return { id: classe.id, nom: classe.nom };
  }

  private validerFichierCsv(fichier?: Express.Multer.File): Buffer {
    if (!fichier || !fichier.buffer || fichier.buffer.length === 0) {
      throw new BadRequestException('Le fichier CSV est manquant ou vide');
    }
    if (fichier.buffer.length > TAILLE_MAX_FICHIER_CSV) {
      throw new BadRequestException(
        'Le fichier CSV dépasse la taille maximale autorisée de 2 Mo',
      );
    }

    const extensionValide = (fichier.originalname ?? '')
      .toLowerCase()
      .endsWith('.csv');
    const typeMime = (fichier.mimetype ?? '')
      .split(';')[0]
      .trim()
      .toLowerCase();
    if (!extensionValide && !TYPES_MIME_CSV_ACCEPTES.has(typeMime)) {
      throw new BadRequestException(
        'Le fichier importé doit être un fichier CSV (.csv)',
      );
    }

    return fichier.buffer;
  }

  private resoudreClasseLigne(
    donnees: { classeId?: string; classeNom?: string },
    classesDisponibles: Array<{ id: string; nom: string }>,
    classeParam: { id: string; nom: string } | null,
  ): string | null {
    if (classeParam) {
      return classeParam.id;
    }
    if (donnees.classeId) {
      const cible = donnees.classeId.toLowerCase();
      const trouvee = classesDisponibles.find(
        (c) => c.id.toLowerCase() === cible,
      );
      if (!trouvee) {
        throw new BadRequestException(
          'La classe indiquée (classeId) est introuvable dans cet établissement',
        );
      }
      return trouvee.id;
    }
    if (donnees.classeNom) {
      const nomRecherche = donnees.classeNom.toLowerCase();
      const trouvee = classesDisponibles.find(
        (c) => c.nom.trim().toLowerCase() === nomRecherche,
      );
      if (!trouvee) {
        throw new BadRequestException(
          `La classe « ${donnees.classeNom} » est introuvable dans cet établissement`,
        );
      }
      return trouvee.id;
    }
    return null;
  }

  private extraireMessageErreurLigne(err: unknown): string {
    if (err instanceof HttpException) {
      const reponse = err.getResponse();
      if (
        typeof reponse === 'object' &&
        reponse !== null &&
        'message' in reponse
      ) {
        const message = (reponse as { message: unknown }).message;
        if (typeof message === 'string') return message;
        if (Array.isArray(message)) return message.join(' ; ');
      }
      if (typeof err.message === 'string') return err.message;
    }
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2002'
    ) {
      return 'Conflit d’unicité : un compte avec cet email ou ce matricule existe déjà';
    }
    return 'L’import de cette ligne a échoué en raison d’une erreur interne';
  }

  async findOne(id: string, etablissementId?: string) {
    const eleve = await this.prisma.eleve.findUnique({
      where: { id },
      include: {
        utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
        classe: true,
        parent: true,
      },
    });
    if (
      !eleve ||
      (etablissementId !== undefined &&
        eleve.utilisateur?.etablissementId !== etablissementId)
    ) {
      throw new NotFoundException(`Élève avec ID ${id} non trouvé`);
    }
    return eleve;
  }

  async update(
    id: string,
    updateEleveDto: UpdateEleveDto,
    etablissementId?: string,
  ) {
    const existant = await this.findOne(id, etablissementId);

    if (updateEleveDto.classeId) {
      const classe = await this.prisma.classe.findUnique({
        where: { id: updateEleveDto.classeId },
        include: { niveau: true },
      });
      if (
        !classe ||
        classe.niveau?.etablissementId !== existant.utilisateur.etablissementId
      ) {
        throw new BadRequestException(
          'La classe sélectionnée n’appartient pas à l’établissement de l’élève',
        );
      }
    }

    const data: Prisma.EleveUpdateInput = {};
    if (updateEleveDto.classeId !== undefined) {
      data.classe = updateEleveDto.classeId
        ? { connect: { id: updateEleveDto.classeId } }
        : { disconnect: true };
    }
    if (updateEleveDto.lieuNaissance !== undefined) {
      data.lieuNaissance = updateEleveDto.lieuNaissance;
    }
    if (updateEleveDto.sexe !== undefined) {
      data.sexe = updateEleveDto.sexe;
    }
    if (updateEleveDto.dateNaissance !== undefined) {
      data.dateNaissance = updateEleveDto.dateNaissance
        ? new Date(updateEleveDto.dateNaissance)
        : null;
    }

    return this.prisma.eleve.update({
      where: { id },
      data,
      include: {
        utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
        classe: true,
        parent: true,
      },
    });
  }

  async remove(id: string, etablissementId?: string) {
    await this.findOne(id, etablissementId);
    return this.prisma.eleve.delete({ where: { id } });
  }

  async findByUserId(userId: string, etablissementId?: string) {
    const eleve = await this.prisma.eleve.findUnique({
      where: { utilisateurId: userId },
      include: {
        utilisateur: { select: SELECT_UTILISATEUR_SANS_MDP },
        classe: { include: { niveau: true } },
      },
    });
    if (
      !eleve ||
      (etablissementId !== undefined &&
        eleve.utilisateur?.etablissementId !== etablissementId)
    ) {
      throw new NotFoundException(`Aucun élève pour l'utilisateur ${userId}`);
    }
    return eleve;
  }
}

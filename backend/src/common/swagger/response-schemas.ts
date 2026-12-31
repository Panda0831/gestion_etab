import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ModePaiement,
  Periode,
  RoleUtilisateur,
  StatutInscription,
  StatutPaiement,
  TypeCours,
  TypeEvaluation,
  TypeMedia,
  TypeTransaction,
} from '@prisma/client';
import { EXEMPLE_UUID, EXEMPLE_UUID_2 } from './api-error-response.dto';

export class UtilisateurResumeDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Dupont' })
  nom: string;

  @ApiProperty({ example: 'Jean' })
  prenom: string;

  @ApiProperty({ example: 'jean.dupont@ecole.mg' })
  email: string;
}

export class UtilisateurReponseDto extends UtilisateurResumeDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  etablissementId: string;

  @ApiPropertyOptional({ example: '+261341122233', nullable: true })
  telephone: string | null;

  @ApiProperty({ enum: RoleUtilisateur, example: RoleUtilisateur.PROFESSEUR })
  role: RoleUtilisateur;

  @ApiProperty({ example: true })
  actif: boolean;

  @ApiPropertyOptional({
    example: '2026-12-28T08:00:00.000Z',
    nullable: true,
    description: 'Null avant la première connexion',
  })
  derniereConnexion: Date | null;

  @ApiProperty({ example: '2026-01-15T09:00:00.000Z' })
  createdAt: Date;
}

export class AuthReponseDto {
  @ApiProperty({
    description:
      'Jeton JWT à envoyer dans l’en-tête Authorization: Bearer <accessToken>',
    example:
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIzZmE4NWY2NC01NzE3LTQ1NjItYjNmYy0yYzk2M2Y2NmFmYTYiLCJyb2xlIjoiUFJPRkVTU0VVIiwiaWF0IjoxNzY2OTAwMDAwLCJleHAiOjE3Njc1MDQ4MDB9.signature',
  })
  accessToken: string;

  @ApiProperty({ type: () => UtilisateurReponseDto })
  utilisateur: UtilisateurReponseDto;
}

export class ClasseResumeDto {
  @ApiProperty({ example: EXEMPLE_UUID_2, format: 'uuid' })
  id: string;

  @ApiProperty({ example: '6ème A' })
  nom: string;
}

export class EleveReponseDto {
  @ApiProperty({ example: EXEMPLE_UUID_2, format: 'uuid' })
  id: string;

  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  utilisateurId: string;

  @ApiPropertyOptional({
    example: EXEMPLE_UUID,
    nullable: true,
    description: 'Null tant que l’admission n’est pas validée',
  })
  classeId: string | null;

  @ApiProperty({ example: 'MAT-2026-00125' })
  matricule: string;

  @ApiPropertyOptional({ example: '2013-05-14T00:00:00.000Z', nullable: true })
  dateNaissance: Date | null;

  @ApiPropertyOptional({ example: 'Antananarivo', nullable: true })
  lieuNaissance: string | null;

  @ApiPropertyOptional({ example: 'F', enum: ['M', 'F'], nullable: true })
  sexe: string | null;

  @ApiProperty({ enum: StatutInscription, example: StatutInscription.INSCRIT })
  statutInscription: StatutInscription;

  @ApiPropertyOptional({ example: null, nullable: true })
  motifRefus: string | null;

  @ApiProperty({ type: () => UtilisateurResumeDto })
  utilisateur: UtilisateurResumeDto;

  @ApiPropertyOptional({ type: () => ClasseResumeDto, nullable: true })
  classe?: ClasseResumeDto | null;
}

export class ElevePaginationDto {
  @ApiProperty({ type: () => [EleveReponseDto] })
  data: EleveReponseDto[];

  @ApiProperty({ example: 42, description: 'Nombre total d’élèves trouvés' })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 6 })
  limit: number;

  @ApiProperty({ example: 7 })
  totalPages: number;
}

export class ErreurLigneImportDto {
  @ApiProperty({
    example: 4,
    description: 'Numéro de la ligne physique dans le fichier CSV (1-based)',
  })
  ligne: number;

  @ApiProperty({
    example:
      'Un compte existe déjà avec l’email « alice@ecole.mg » dans cet établissement',
    description:
      'Message d’erreur en français expliquant pourquoi la ligne a été rejetée',
  })
  message: string;
}

export class ImportCsvResultatDto {
  @ApiProperty({
    example: 12,
    description: 'Nombre de lignes effectivement importées (committées)',
  })
  importes: number;

  @ApiProperty({
    type: () => [ErreurLigneImportDto],
    description:
      'Détail des lignes rejetées (les autres lignes sont tout de même importées)',
  })
  erreurs: ErreurLigneImportDto[];
}

export class NoteReponseDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  id: string;

  @ApiProperty({ example: EXEMPLE_UUID_2, format: 'uuid' })
  evaluationId: string;

  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  eleveId: string;

  @ApiProperty({
    example: '15.50',
    description: 'Note sur 20 (Decimal Prisma sérialisé en chaîne JSON)',
  })
  valeur: string;

  @ApiPropertyOptional({ example: 'Bon travail', nullable: true })
  appreciation: string | null;

  @ApiProperty({ example: '2026-12-20T10:15:00.000Z' })
  dateSaisie: Date;

  @ApiPropertyOptional({ example: EXEMPLE_UUID, nullable: true })
  saisiePar: string | null;
}

export class SaisieLotNotesReponseDto {
  @ApiProperty({ example: 25 })
  count: number;

  @ApiProperty({ type: () => [NoteReponseDto] })
  notes: NoteReponseDto[];
}

export class EvaluationReponseDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  id: string;

  @ApiProperty({ example: EXEMPLE_UUID_2, format: 'uuid' })
  matiereId: string;

  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  classeId: string;

  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  professeurId: string;

  @ApiProperty({ example: 'Contrôle de mathématiques — Chapitre 3' })
  titre: string;

  @ApiProperty({ enum: TypeEvaluation, example: TypeEvaluation.CONTROLE })
  type: TypeEvaluation;

  @ApiProperty({
    example: '2.00',
    description: 'Coefficient (Decimal en chaîne)',
  })
  coefficient: string;

  @ApiProperty({ enum: Periode, example: Periode.TRIMESTRE })
  periode: Periode;

  @ApiProperty({ example: 1 })
  numeroPeriode: number;

  @ApiProperty({ example: '2026-11-18T08:00:00.000Z' })
  dateEvaluation: Date;
}

export class BulletinReponseDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  id: string;

  @ApiProperty({ example: EXEMPLE_UUID_2, format: 'uuid' })
  eleveId: string;

  @ApiProperty({ enum: Periode, example: Periode.TRIMESTRE })
  periode: Periode;

  @ApiProperty({ example: 1 })
  numeroPeriode: number;

  @ApiProperty({ example: '2026-2027' })
  anneeScolaire: string;

  @ApiPropertyOptional({
    example: '14.25',
    nullable: true,
    description: 'Moyenne générale /20 (Decimal en chaîne)',
  })
  moyenneGenerale: string | null;

  @ApiPropertyOptional({ example: 3, nullable: true })
  rang: number | null;

  @ApiPropertyOptional({ example: 'Bien', nullable: true })
  mention: string | null;

  @ApiProperty({ example: '2026-12-22T14:00:00.000Z' })
  dateGeneration: Date;

  @ApiPropertyOptional({ example: null, nullable: true })
  fichierPdf: string | null;
}

export class GenerationBulletinsReponseDto {
  @ApiProperty({ example: 30, description: 'Nombre de bulletins générés' })
  count: number;

  @ApiProperty({ enum: Periode, example: Periode.TRIMESTRE })
  periode: Periode;

  @ApiProperty({ example: 1 })
  numeroPeriode: number;

  @ApiProperty({ example: '2026-2027' })
  anneeScolaire: string;

  @ApiProperty({ type: () => [BulletinReponseDto] })
  bulletins: BulletinReponseDto[];
}

export class TransactionReponseDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  id: string;

  @ApiProperty({ example: EXEMPLE_UUID_2, format: 'uuid' })
  eleveId: string;

  @ApiProperty({ enum: TypeTransaction, example: TypeTransaction.ECOLAGE })
  type: TypeTransaction;

  @ApiProperty({
    example: '150000',
    description: 'Montant en Ariary (Decimal en chaîne)',
  })
  montant: string;

  @ApiProperty({ enum: ModePaiement, example: ModePaiement.MOBILE_MONEY })
  mode: ModePaiement;

  @ApiPropertyOptional({ example: 'MV-20261228-987654', nullable: true })
  referenceTransaction: string | null;

  @ApiProperty({ enum: StatutPaiement, example: StatutPaiement.EN_ATTENTE })
  statut: StatutPaiement;

  @ApiPropertyOptional({ example: null, nullable: true })
  datePaiement: Date | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  dateValidation: Date | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  validePar: string | null;

  @ApiPropertyOptional({ example: null, nullable: true })
  fichierFacturePdf: string | null;

  @ApiPropertyOptional({ example: '2026-2027', nullable: true })
  anneeScolaireReinscription: string | null;
}

export class CoursMediaReponseDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  id: string;

  @ApiProperty({ example: EXEMPLE_UUID_2, format: 'uuid' })
  coursId: string;

  @ApiProperty({ example: 'chapitre-3-mathematiques.pdf' })
  nomFichier: string;

  @ApiProperty({ enum: TypeMedia, example: TypeMedia.PDF })
  type: TypeMedia;

  @ApiProperty({
    example: 'http://localhost:9000/cours/cours/3fa85f64/chapitre-3.pdf',
  })
  url: string;

  @ApiPropertyOptional({
    example: '245678',
    nullable: true,
    description: 'Taille en octets (sérialisée en chaîne quand présente)',
  })
  taille?: string | null;
}

export class CoursReponseDto {
  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  id: string;

  @ApiProperty({ example: EXEMPLE_UUID_2, format: 'uuid' })
  professeurId: string;

  @ApiProperty({ example: EXEMPLE_UUID, format: 'uuid' })
  classeId: string;

  @ApiProperty({ example: EXEMPLE_UUID_2, format: 'uuid' })
  matiereId: string;

  @ApiProperty({ example: 'Les équations du second degré' })
  titre: string;

  @ApiPropertyOptional({
    example: 'Résolution par discriminant avec exercices corrigés.',
    nullable: true,
  })
  contenu: string | null;

  @ApiProperty({ enum: TypeCours, example: TypeCours.COURS })
  type: TypeCours;

  @ApiProperty({ example: '2026-12-15T09:00:00.000Z' })
  datePublication: Date;

  @ApiPropertyOptional({ type: () => [CoursMediaReponseDto] })
  medias?: CoursMediaReponseDto[];
}

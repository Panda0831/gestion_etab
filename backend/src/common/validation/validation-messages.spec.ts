import { BadRequestException, ValidationPipe } from '@nestjs/common';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
  ValidationError,
} from 'class-validator';
import { Type } from 'class-transformer';
import {
  buildValidationPipe,
  exceptionValidation,
  extraireMessagesValidation,
  traduireMessageContrainte,
} from './validation-messages';
import { LoginDto } from '../../modules/pkg_auth/dto/login.dto';
import { CreateTransactionFinanciereDto } from '../../modules/pkg_paiement/transaction-financiere/dto/create-transaction-financiere.dto';
import { CreateEmploiDuTempDto } from '../../modules/pkg_structure_scolaire/emploi-du-temps/dto/create-emploi-du-temp.dto';
import { GenererBulletinsDto } from '../../modules/pkg_pedagogie/bulletin/dto/generer-bulletins.dto';
import { CreateClubEvenementDto } from '../../modules/pkg_clubs_evenements/club-evenement/dto/create-club-evenement.dto';
import {
  JourSemaine,
  ModePaiement,
  Periode,
  RoleMembre,
  TypeTransaction,
} from '@prisma/client';

const ANGLAIS_INTERDIT =
  /\b(must be|should not|must not|must contain|conforming|following values|regular expression|must match|each value in|characters|elements|an email|a UUID)\b/i;

// Classe de test couvrant toutes les contraintes utilisées dans les DTO du projet
class EnfantDto {
  @IsUUID()
  utilisateurId: string;
}

class TousTypesDto {
  @IsEmail()
  email: string;

  @IsUUID()
  id: string;

  @IsNotEmpty()
  nom: string;

  @IsString()
  code: string;

  @MinLength(6)
  motDePasse: string;

  @MaxLength(5)
  court: string;

  @IsEnum({ ACTIF: 'ACTIF', INACTIF: 'INACTIF' })
  role: string;

  @IsIn(['A', 'B'])
  choix: string;

  @Min(10)
  ageMin: number;

  @Max(20)
  ageMax: number;

  @IsInt()
  entier: number;

  @IsNumber()
  decimal: number;

  @IsDateString()
  date: string;

  @Matches(/^[A-Z]+$/)
  regex: string;

  @IsArray()
  tableau: unknown[];

  @ArrayMinSize(2)
  minElements: string[];

  @ArrayMaxSize(2)
  maxElements: string[];

  @IsObject()
  objet: Record<string, unknown>;

  @IsBoolean()
  booleen: boolean;

  @IsEmail({}, { each: true })
  emails: string[];

  @ValidateNested({ each: true })
  @Type(() => EnfantDto)
  enfants: EnfantDto[];
}

const mauvaiseCharge = {
  email: 'pas-un-email',
  id: '123',
  nom: '',
  code: 42,
  motDePasse: 'abc',
  court: 'trop long pour 5',
  role: 'ADMIN',
  choix: 'Z',
  ageMin: 2,
  ageMax: 99,
  entier: 1.5,
  decimal: 'abc',
  date: 'hier',
  regex: 'abc',
  tableau: 'pas une liste',
  minElements: ['a'],
  maxElements: ['a', 'b', 'c'],
  objet: 'pas un objet',
  booleen: 'oui',
  emails: ['valide@exemple.mg', 'invalide'],
  enfants: [{ utilisateurId: 'pas-uuid' }],
};

type CibleType = new (...args: never[]) => object;

async function validerAvecPipe(
  pipe: ValidationPipe,
  charge: unknown,
  metatype: CibleType,
): Promise<string[]> {
  try {
    await pipe.transform(charge, {
      type: 'body',
      metatype: metatype as never,
      data: '',
    });
    throw new Error('La validation aurait dû échouer');
  } catch (err) {
    expect(err).toBeInstanceOf(BadRequestException);
    const reponse = (err as BadRequestException).getResponse() as {
      message: string | string[];
    };
    return Array.isArray(reponse.message)
      ? reponse.message
      : [reponse.message];
  }
}

describe('Messages de validation en français', () => {
  const pipe = buildValidationPipe();

  it('traduit toutes les contraintes class-validator utilisées en français', async () => {
    const messages = await validerAvecPipe(
      pipe,
      mauvaiseCharge,
      TousTypesDto,
    );

    expect(messages).toHaveLength(21);
    for (const msg of messages) {
      expect(msg).not.toMatch(ANGLAIS_INTERDIT);
    }
    expect(messages).toContain(
      'L’adresse email doit être une adresse email valide',
    );
    expect(messages).toContain('Le nom ne doit pas être vide');
    expect(messages).toContain(
      'Le mot de passe doit contenir au moins 6 caractères',
    );
    expect(messages).toContain(
      'Le rôle doit être l’une des valeurs suivantes : ACTIF, INACTIF',
    );
    expect(messages).toContain(
      'Le champ « court » doit contenir au plus 5 caractères',
    );
    expect(
      messages.some((m) => m.includes('L’identifiant de l’utilisateur doit être un identifiant UUID valide')),
    ).toBe(true);
  });

  it('traduit les contraintes "each" et les erreurs d’éléments non objets (@ValidateNested)', async () => {
    class GroupeDto {
      @IsString({ each: true })
      tags: string[];

      @ValidateNested({ each: true })
      @Type(() => EnfantDto)
      liste: EnfantDto[];
    }

    let erreursCapturees: ValidationError[] = [];
    const pipeTest = new ValidationPipe({
      whitelist: true,
      transform: true,
      exceptionFactory: (errors) => {
        erreursCapturees = errors;
        return exceptionValidation(errors);
      },
    });

    await validerAvecPipe(
      pipeTest,
      { tags: [123], liste: ['pas-un-objet', { utilisateurId: 'abc' }] },
      GroupeDto,
    );

    const messages = extraireMessagesValidation(erreursCapturees);
    expect(messages).toEqual(
      expect.arrayContaining([
        'Le champ « tags » doit être une chaîne de caractères',
        'Le champ « liste » doit contenir uniquement des objets JSON valides',
        'L’identifiant de l’utilisateur doit être un identifiant UUID valide',
      ]),
    );
    expect(messages.every((m) => !ANGLAIS_INTERDIT.test(m))).toBe(true);
  });

  it('préserve mot pour mot les messages personnalisés déjà en français', async () => {
    const messagesTx = await validerAvecPipe(
      pipe,
      {
        eleveId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
        type: TypeTransaction.ECOLAGE,
        montant: -50,
        mode: ModePaiement.ESPECE,
        anneeScolaireReinscription: '2026/2027',
      },
      CreateTransactionFinanciereDto,
    );
    expect(messagesTx).toContain('Le montant doit être strictement positif');
    expect(messagesTx).toContain(
      'L’année scolaire doit être au format AAAA-AAAA',
    );
    expect(messagesTx.every((m) => !ANGLAIS_INTERDIT.test(m))).toBe(true);
  });

  it('traduit les erreurs de LoginDto en français', async () => {
    const messagesLogin = await validerAvecPipe(
      pipe,
      { email: 'invalide', motDePasse: '', etablissementId: 'abc' },
      LoginDto,
    );
    expect(messagesLogin).toContain(
      'L’adresse email doit être une adresse email valide',
    );
    expect(messagesLogin).toContain('Le mot de passe ne doit pas être vide');
    expect(messagesLogin).toContain(
      'L’identifiant de l’établissement doit être un identifiant UUID valide',
    );
    expect(messagesLogin.every((m) => !ANGLAIS_INTERDIT.test(m))).toBe(true);
  });

  it('conserve les messages @Matches personnalisés des horaires', async () => {
    const messages = await validerAvecPipe(
      pipe,
      {
        classeId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
        matiereId: '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b',
        jour: JourSemaine.LUNDI,
        heureDebut: '25h99',
        heureFin: 'matin',
      },
      CreateEmploiDuTempDto,
    );
    expect(messages).toEqual([
      'heureDebut doit être au format HH:mm',
      'heureFin doit être au format HH:mm',
    ]);
  });

  it('conserve anneeScolaire personnalisé et traduit les autres champs de GenererBulletinsDto', async () => {
    const messages = await validerAvecPipe(
      pipe,
      {
        classeId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
        periode: Periode.TRIMESTRE,
        numeroPeriode: 0,
        anneeScolaire: '2026/27',
      },
      GenererBulletinsDto,
    );
    expect(messages).toEqual(
      expect.arrayContaining([
        'anneeScolaire doit être au format AAAA-AAAA',
        'Le numéro de période doit être supérieur ou égal à 1',
      ]),
    );
    expect(messages).toHaveLength(2);
  });

  it('traduit les erreurs imbriquées des DTO métier (membres d’un club)', async () => {
    const messages = await validerAvecPipe(
      pipe,
      {
        nom: 'Club Sciences',
        responsableId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
        membres: [{ utilisateurId: 'pas-un-uuid', role: 'ROI' as RoleMembre }],
      },
      CreateClubEvenementDto,
    );
    expect(messages).toContain(
      'L’identifiant de l’utilisateur doit être un identifiant UUID valide',
    );
    expect(messages.some((m) => m.includes('MEMBRE, BUREAU'))).toBe(true);
    expect(messages.every((m) => !ANGLAIS_INTERDIT.test(m))).toBe(true);
  });

  it('traduit les propriétés non autorisées (forbidNonWhitelisted)', async () => {
    const pipeStrict = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: exceptionValidation,
    });
    const messages = await validerAvecPipe(
      pipeStrict,
      { email: 'jean@exemple.mg', motDePasse: 'secret123', admin: true },
      LoginDto,
    );
    expect(messages).toEqual([
      'Le champ « admin » n’est pas autorisé dans cette requête',
    ]);
  });

  it('retourne un message générique français si aucune contrainte n’est fournie', () => {
    const exception = exceptionValidation([]);
    expect(exception.getResponse()).toMatchObject({
      message: ['Les données envoyées ne sont pas valides'],
    });
  });

  it('ne traduit pas les messages personnalisés qui ne correspondent pas au gabarit anglais', () => {
    expect(
      traduireMessageContrainte(
        'isEmail',
        'L’email professionnel est obligatoire pour ce compte',
        'email',
      ),
    ).toBe('L’email professionnel est obligatoire pour ce compte');
    expect(
      traduireMessageContrainte(
        'isEmail',
        'email doit être une adresse email valide',
        'email',
      ),
    ).toBe('email doit être une adresse email valide');
  });
});

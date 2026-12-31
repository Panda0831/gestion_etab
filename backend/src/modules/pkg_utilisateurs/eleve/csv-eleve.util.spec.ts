import { BadRequestException } from '@nestjs/common';
import { Sexe, StatutInscription } from '@prisma/client';
import {
  BOM_UTF8,
  MAX_LIGNES_IMPORT_CSV,
  analyserCsvEleves,
  construireNomFichierCsv,
  detecterSeparateurCsv,
  echapperChampCsv,
  genererCsvEleves,
  protegerFormuleCsv,
  validerLigneImportCsv,
} from './csv-eleve.util';

const CLASSE_UUID = '7b9e8d21-4c3a-4f1e-9d2b-8a1f6e5c4d3b';

describe('csv-eleve.util', () => {
  describe('export CSV', () => {
    it('génère un CSV UTF-8 avec BOM, séparateur ; et en-têtes attendus', () => {
      const csv = genererCsvEleves([
        {
          matricule: 'MAT-2026-00001',
          classeId: CLASSE_UUID,
          dateNaissance: new Date('2012-04-10T00:00:00.000Z'),
          lieuNaissance: 'Antananarivo',
          sexe: Sexe.F,
          statutInscription: StatutInscription.INSCRIT,
          utilisateur: {
            nom: 'Rakoto',
            prenom: 'Alice',
            email: 'alice@ecole.mg',
            telephone: '0340000000',
          },
          classe: { nom: '6ème A' },
        },
      ]);

      expect(csv.startsWith(BOM_UTF8)).toBe(true);
      const lignes = csv.slice(BOM_UTF8.length).trimEnd().split('\r\n');
      expect(lignes[0]).toBe(
        'matricule;nom;prenom;email;dateNaissance;lieuNaissance;sexe;telephone;classeId;classe;statutInscription',
      );
      expect(lignes[1]).toBe(
        `MAT-2026-00001;Rakoto;Alice;alice@ecole.mg;2012-04-10;Antananarivo;F;0340000000;${CLASSE_UUID};6ème A;INSCRIT`,
      );
    });

    it('échappe les guillemets, points-virgules et retours à la ligne (RFC 4180)', () => {
      expect(echapperChampCsv('Rabe "Junior"')).toBe('"Rabe ""Junior"""');
      expect(echapperChampCsv('6ème A; B')).toBe('"6ème A; B"');
      expect(echapperChampCsv('ligne1\nligne2')).toBe('"ligne1\nligne2"');
      expect(echapperChampCsv(null)).toBe('');
    });

    it('neutralise l’injection de formule tableur (=, +, -, @, même précédée d’espaces)', () => {
      expect(protegerFormuleCsv('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)");
      expect(protegerFormuleCsv('+26134000000')).toBe("'+26134000000");
      expect(protegerFormuleCsv('-10')).toBe("'-10");
      expect(protegerFormuleCsv('@import')).toBe("'@import");
      expect(protegerFormuleCsv('  =cmd')).toBe("'  =cmd");
      expect(protegerFormuleCsv('Rakoto')).toBe('Rakoto');
      expect(protegerFormuleCsv('')).toBe('');
    });

    it('assainit le nom du fichier en ASCII sans caractère dangereux', () => {
      expect(construireNomFichierCsv('6ème A / Antananarivo')).toBe(
        'eleves-6eme-a-antananarivo.csv',
      );
      expect(construireNomFichierCsv('')).toBe('eleves-tous.csv');
      expect(construireNomFichierCsv(null)).toBe('eleves-tous.csv');
      expect(construireNomFichierCsv('../../etc/passwd')).toBe(
        'eleves-etc-passwd.csv',
      );
    });
  });

  describe('parseur CSV', () => {
    it('détecte ; ou , hors guillemets', () => {
      expect(
        detecterSeparateurCsv('nom;prenom;email\nRakoto;Alice;a@b.mg'),
      ).toBe(';');
      expect(
        detecterSeparateurCsv('nom,prenom,email\n"Rakoto, Jr",Alice,a@b.mg'),
      ).toBe(',');
      expect(
        detecterSeparateurCsv('nom,prenom,email\nRakoto;x,Alice,a@b.mg'),
      ).toBe(',');
    });

    it('gère le BOM, les guillemets échappés, les champs multilignes et la numérotation physique des lignes', () => {
      const contenu =
        BOM_UTF8 +
        '\r\n' + // ligne 1 vide
        'Nom;Prénom;Email;Lieu de naissance\r\n' + // ligne 2 (en-tête)
        'Rakoto;Alice;alice@ecole.mg;Tana\r\n' + // ligne 3
        'Rabe;"Dupont\nJunior";bob@ecole.mg;Tana\r\n' + // lignes 4 et 5 (multiligne)
        'Nirina;Carla;carla@ecole.mg;"Antananarivo, Centre"\n'; // ligne 6

      const lignes = analyserCsvEleves(contenu);
      expect(lignes).toHaveLength(3);
      expect(lignes[0]).toEqual({
        ligne: 3,
        valeurs: {
          nom: 'Rakoto',
          prenom: 'Alice',
          email: 'alice@ecole.mg',
          lieuNaissance: 'Tana',
        },
      });
      expect(lignes[1].ligne).toBe(4);
      expect(lignes[1].valeurs.prenom).toBe('Dupont\nJunior');
      expect(lignes[2].ligne).toBe(6);
      expect(lignes[2].valeurs.nom).toBe('Nirina');
      expect(lignes[2].valeurs.lieuNaissance).toBe('Antananarivo, Centre');
    });

    it('gère les fins de ligne CR seules et ignore les lignes vides', () => {
      const contenu =
        'nom,prenom,email\rRakoto,Alice,a@ecole.mg\r,, \rRabe,Bob,b@ecole.mg\r';
      const lignes = analyserCsvEleves(contenu);
      expect(lignes.map((l) => l.ligne)).toEqual([2, 4]);
      expect(lignes[1].valeurs.email).toBe('b@ecole.mg');
    });

    it('accepte les alias accentués et permet le round-trip export → analyse', () => {
      const csv = genererCsvEleves([
        {
          matricule: 'MAT-2026-00005',
          classeId: CLASSE_UUID,
          dateNaissance: new Date('2011-12-31T00:00:00.000Z'),
          lieuNaissance: 'Fianarantsoa',
          sexe: Sexe.M,
          statutInscription: StatutInscription.INSCRIT,
          utilisateur: {
            nom: 'Éric',
            prenom: 'Soa',
            email: 'soa@ecole.mg',
            telephone: null,
          },
          classe: { nom: '5ème B' },
        },
      ]);

      const lignes = analyserCsvEleves(csv);
      expect(lignes).toHaveLength(1);
      expect(lignes[0].ligne).toBe(2);
      expect(lignes[0].valeurs).toMatchObject({
        matricule: 'MAT-2026-00005',
        nom: 'Éric',
        prenom: 'Soa',
        email: 'soa@ecole.mg',
        dateNaissance: '2011-12-31',
        sexe: 'M',
        classeId: CLASSE_UUID,
        classe: '5ème B',
        statutInscription: 'INSCRIT',
      });
    });

    it('rejette un fichier vide, sans ligne de données ou sans colonne obligatoire', () => {
      expect(() => analyserCsvEleves('')).toThrow(BadRequestException);
      expect(() => analyserCsvEleves('   \n  ')).toThrow(BadRequestException);
      expect(() => analyserCsvEleves('nom;prenom;email\n')).toThrow(
        /aucune ligne/i,
      );
      expect(() => analyserCsvEleves('nom;email\nRakoto;a@b.mg')).toThrow(
        /prenom/,
      );
      expect(() => analyserCsvEleves('nom;prenom\nRakoto;Alice')).toThrow(
        /email/,
      );
    });

    it('rejette les colonnes en double et le dépassement de 1000 lignes', () => {
      expect(() =>
        analyserCsvEleves('nom;Prénom;prenom;email\nR;A;a@b.mg;x'),
      ).toThrow(/double/i);

      const header = 'nom;prenom;email';
      const lignesValides = Array.from(
        { length: MAX_LIGNES_IMPORT_CSV },
        (_, i) => `N${i};P${i};u${i}@ecole.mg`,
      );
      expect(
        analyserCsvEleves([header, ...lignesValides].join('\n')),
      ).toHaveLength(MAX_LIGNES_IMPORT_CSV);

      const tropDeLignes = [
        ...lignesValides,
        `N${MAX_LIGNES_IMPORT_CSV};P;last@ecole.mg`,
      ];
      expect(() =>
        analyserCsvEleves([header, ...tropDeLignes].join('\n')),
      ).toThrow(/1000/);
    });
  });

  describe('validation d’une ligne d’import', () => {
    it('valide et nettoie une ligne complète', () => {
      const res = validerLigneImportCsv({
        nom: '  Rakoto ',
        prenom: ' Alice ',
        email: ' alice@ecole.mg ',
        dateNaissance: '10/04/2012',
        lieuNaissance: ' Tana ',
        sexe: 'f',
        telephone: ' 0340000000 ',
        classeId: CLASSE_UUID,
        classe: ' 6ème A ',
        matricule: 'HACK-1',
        statutInscription: 'INSCRIT',
      });

      expect(res).toEqual({
        nom: 'Rakoto',
        prenom: 'Alice',
        email: 'alice@ecole.mg',
        dateNaissanceIso: '2012-04-10',
        lieuNaissance: 'Tana',
        sexe: Sexe.F,
        telephone: '0340000000',
        classeId: CLASSE_UUID,
        classeNom: '6ème A',
      });
      expect(res).not.toHaveProperty('matricule');
      expect(res).not.toHaveProperty('statutInscription');
    });

    it('accepte le format AAAA-MM-JJ et laisse les champs facultatifs vides absents', () => {
      expect(
        validerLigneImportCsv({
          nom: 'Rabe',
          prenom: 'Bob',
          email: 'bob@ecole.mg',
          dateNaissance: '2013-02-28',
        }),
      ).toEqual({
        nom: 'Rabe',
        prenom: 'Bob',
        email: 'bob@ecole.mg',
        dateNaissanceIso: '2013-02-28',
      });
    });

    it('rejette en français les champs invalides', () => {
      const base = { nom: 'Rakoto', prenom: 'Alice', email: 'a@b.mg' };
      expect(() => validerLigneImportCsv({ ...base, nom: '  ' })).toThrow(
        'Le nom est obligatoire',
      );
      expect(() => validerLigneImportCsv({ ...base, prenom: '' })).toThrow(
        'Le prénom est obligatoire',
      );
      expect(() =>
        validerLigneImportCsv({ ...base, email: 'pas-un-email' }),
      ).toThrow(/n’est pas valide/);
      expect(() =>
        validerLigneImportCsv({ ...base, dateNaissance: '2012-02-30' }),
      ).toThrow('La date de naissance est invalide');
      expect(() =>
        validerLigneImportCsv({ ...base, dateNaissance: '31/04/2012' }),
      ).toThrow('La date de naissance est invalide');
      expect(() =>
        validerLigneImportCsv({ ...base, dateNaissance: '12-04-2012' }),
      ).toThrow(/format AAAA-MM-JJ/);
      expect(() => validerLigneImportCsv({ ...base, sexe: 'X' })).toThrow(
        'Le sexe doit être M ou F',
      );
      expect(() =>
        validerLigneImportCsv({ ...base, classeId: 'pas-uuid' }),
      ).toThrow(/UUID/);
      expect(() =>
        validerLigneImportCsv({ ...base, telephone: '1'.repeat(21) }),
      ).toThrow(/20 caractères/);
      expect(() =>
        validerLigneImportCsv({ ...base, nom: 'a'.repeat(101) }),
      ).toThrow(/100 caractères/);
      expect(() =>
        validerLigneImportCsv({ ...base, lieuNaissance: 'l'.repeat(256) }),
      ).toThrow(/255 caractères/);
    });
  });
});

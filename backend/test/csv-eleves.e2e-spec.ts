import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { RoleUtilisateur, TypeEtablissement } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import type { IncomingMessage } from 'node:http';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { buildValidationPipe } from '../src/common/validation/validation-messages';
import { configureSecuriteHttp } from '../src/common/security/security-config';
import { BOM_UTF8 } from '../src/modules/pkg_utilisateurs/eleve/csv-eleve.util';

process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public';

function verifierContratErreur(
  body: Record<string, unknown>,
  statusAttendu: number,
) {
  expect(Object.keys(body).sort()).toEqual([
    'error',
    'message',
    'path',
    'statusCode',
    'timestamp',
  ]);
  expect(body.statusCode).toBe(statusAttendu);
  expect(new Date(body.timestamp as string).toISOString()).toBe(body.timestamp);
}

/** Parseur supertest conservant les octets bruts (BOM UTF-8 inclus) du fichier CSV téléchargé. */
const parserBinaire = (
  res: IncomingMessage,
  callback: (error: Error | null, body: Buffer) => void,
) => {
  const morceaux: Buffer[] = [];
  res.on('data', (morceau: Buffer) => morceaux.push(Buffer.from(morceau)));
  res.on('end', () => callback(null, Buffer.concat(morceaux)));
  res.on('error', (err: Error) => callback(err, Buffer.alloc(0)));
};

describe('Import / export CSV des élèves (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const domaine = `csv-e2e-${suffix}.mg`;
  const annee = new Date().getFullYear();
  const debutTests = new Date();
  const formatMatricule = new RegExp(`^MAT-${annee}-\\d{5}$`);

  let etabAId = '';
  let etabBId = '';
  let classeA1Id = '';
  let classeA2Id = '';
  let classeBId = '';

  const tousLesUserIds: string[] = [];
  const tokens: Record<string, string> = {};

  const creerUtilisateur = async (
    etablissementId: string,
    role: RoleUtilisateur,
    tag: string,
    emailLocal?: string,
  ) => {
    const u = await prisma.utilisateur.create({
      data: {
        etablissementId,
        email: `${emailLocal ?? tag}.${suffix}@${domaine}`,
        motDePasse: await bcrypt.hash('MotDePasse123!', 10),
        nom: `Nom${tag}`,
        prenom: `Prenom${tag}`,
        role,
      },
    });
    tousLesUserIds.push(u.id);
    return u;
  };

  const login = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, motDePasse: 'MotDePasse123!' });
    expect(res.status).toBe(201);
    return res.body.accessToken as string;
  };

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  const importerCsv = (
    contenu: string | Buffer,
    token: string,
    options: {
      queryClasseId?: string;
      filename?: string;
      contentType?: string;
      champ?: string;
    } = {},
  ) => {
    const buffer = Buffer.isBuffer(contenu)
      ? contenu
      : Buffer.from(contenu, 'utf8');
    let req = request(app.getHttpServer())
      .post('/eleve/import/csv')
      .set(auth(token));
    if (options.queryClasseId !== undefined) {
      req = req.query({ classeId: options.queryClasseId });
    }
    return req.attach(
      options.champ ?? 'file',
      buffer,
      options.filename ?? 'eleves.csv',
    );
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureSecuriteHttp(app);
    app.useGlobalPipes(buildValidationPipe());
    await app.init();
    await app.listen(0);

    prisma = app.get(PrismaService);

    const [etabA, etabB] = await Promise.all([
      prisma.etablissement.create({
        data: { nom: `Etab CSV A ${suffix}`, type: TypeEtablissement.LYCEE },
      }),
      prisma.etablissement.create({
        data: { nom: `Etab CSV B ${suffix}`, type: TypeEtablissement.LYCEE },
      }),
    ]);
    etabAId = etabA.id;
    etabBId = etabB.id;

    const [nivA, nivB] = await Promise.all([
      prisma.niveau.create({
        data: { etablissementId: etabAId, nom: 'Secondaire CSV A' },
      }),
      prisma.niveau.create({
        data: { etablissementId: etabBId, nom: 'Secondaire CSV B' },
      }),
    ]);

    const [cA1, cA2, cB] = await Promise.all([
      prisma.classe.create({
        data: {
          niveauId: nivA.id,
          nom: '6ème A',
          anneeScolaire: '2026-2027',
        },
      }),
      prisma.classe.create({
        data: {
          niveauId: nivA.id,
          nom: '5ème B',
          anneeScolaire: '2026-2027',
        },
      }),
      prisma.classe.create({
        data: {
          niveauId: nivB.id,
          nom: 'Terminale B Isolée',
          anneeScolaire: '2026-2027',
        },
      }),
    ]);
    classeA1Id = cA1.id;
    classeA2Id = cA2.id;
    classeBId = cB.id;

    const [dirA, secA, profA, comptableA, secB, eleveCompteA] =
      await Promise.all([
        creerUtilisateur(etabAId, RoleUtilisateur.DIRECTEUR, 'dirA'),
        creerUtilisateur(etabAId, RoleUtilisateur.SECRETAIRE, 'secA'),
        creerUtilisateur(etabAId, RoleUtilisateur.PROFESSEUR, 'profA'),
        creerUtilisateur(etabAId, RoleUtilisateur.COMPTABLE, 'cptA'),
        creerUtilisateur(etabBId, RoleUtilisateur.SECRETAIRE, 'secB'),
        creerUtilisateur(etabAId, RoleUtilisateur.ELEVE, 'elPreA'),
      ]);

    // Un élève préexistant dans A (classe A1) et un dans B (classe B1)
    await prisma.eleve.create({
      data: {
        utilisateurId: eleveCompteA.id,
        matricule: `LEGACY-A-${suffix}`.slice(0, 50),
        classeId: classeA1Id,
        statutInscription: 'INSCRIT',
      },
    });
    const eleveCompteB = await creerUtilisateur(
      etabBId,
      RoleUtilisateur.ELEVE,
      'elPreB',
    );
    await prisma.eleve.create({
      data: {
        utilisateurId: eleveCompteB.id,
        matricule: `LEGACY-B-${suffix}`.slice(0, 50),
        classeId: classeBId,
        statutInscription: 'INSCRIT',
      },
    });

    tokens.dirA = await login(dirA.email);
    tokens.secA = await login(secA.email);
    tokens.profA = await login(profA.email);
    tokens.comptableA = await login(comptableA.email);
    tokens.secB = await login(secB.email);
  });

  afterAll(async () => {
    if (prisma) {
      // Tous les comptes créés dans A ou B (y compris ceux issus de l'import CSV)
      const comptesEtab = await prisma.utilisateur.findMany({
        where: {
          etablissementId: { in: [etabAId, etabBId].filter(Boolean) },
        },
        select: { id: true },
      });
      const allUserIds = [
        ...new Set([...tousLesUserIds, ...comptesEtab.map((u) => u.id)]),
      ];
      const eleves = await prisma.eleve.findMany({
        where: { utilisateurId: { in: allUserIds } },
        select: { id: true },
      });
      const eleveIds = eleves.map((e) => e.id);

      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { utilisateurId: { in: allUserIds } },
            { entiteId: { in: [...allUserIds, ...eleveIds] } },
            {
              action: 'POST /eleve/import/csv',
              dateAction: { gte: debutTests },
            },
          ],
        },
      });
      await prisma.eleve.deleteMany({
        where: { utilisateurId: { in: allUserIds } },
      });
      await prisma.utilisateur.deleteMany({
        where: { id: { in: allUserIds } },
      });
      await prisma.classe.deleteMany({
        where: {
          id: { in: [classeA1Id, classeA2Id, classeBId].filter(Boolean) },
        },
      });
      await prisma.niveau.deleteMany({
        where: { etablissementId: { in: [etabAId, etabBId].filter(Boolean) } },
      });
      await prisma.etablissement.deleteMany({
        where: { id: { in: [etabAId, etabBId].filter(Boolean) } },
      });
    }
    await app?.close();
  });

  it('1. réserve l’import et l’export aux rôles DIRECTEUR et SECRETAIRE (401 sans jeton, 403 sinon, contrat 5 clés)', async () => {
    const csv = 'nom;prenom;email\nTest;Role;role@example.mg\n';

    const sansTokenGet = await request(app.getHttpServer()).get(
      '/eleve/export/csv',
    );
    expect(sansTokenGet.status).toBe(401);
    verifierContratErreur(sansTokenGet.body, 401);

    const sansJeton = await request(app.getHttpServer())
      .post('/eleve/import/csv')
      .attach('file', Buffer.from(csv), 'eleves.csv');
    expect(sansJeton.status).toBe(401);
    verifierContratErreur(sansJeton.body, 401);

    for (const roleToken of ['profA', 'comptableA']) {
      const exp = await request(app.getHttpServer())
        .get('/eleve/export/csv')
        .set(auth(tokens[roleToken]));
      expect(exp.status).toBe(403);
      verifierContratErreur(exp.body, 403);

      const imp = await importerCsv(csv, tokens[roleToken]);
      expect(imp.status).toBe(403);
      verifierContratErreur(imp.body, 403);
    }
  });

  it('2. importe en masse avec BOM et CRLF, matricules auto distincts, statuts cohérents et erreurs isolées par ligne', async () => {
    await creerUtilisateur(
      etabAId,
      RoleUtilisateur.PARENT,
      'dejaLa',
      'deja-la',
    );

    const lignes = [
      'matricule;nom;prenom;email;dateNaissance;lieuNaissance;sexe;telephone;classe;statutInscription',
      `IMPOSSIBLE-1;Rakoto;Haja;haja.${suffix}@${domaine};14/05/2013;Tana;F;0341122334;6ème A;EN_ATTENTE`,
      `3350;Rabe;Koto;koto.${suffix}@${domaine};2012-09-01;Fianarantsoa;M;;;INSCRIT`,
      `DOUBLON;Deja;Test;DEJA-LA.${suffix}@${domaine};;;;;;`,
      `INVALIDE;Date;Bad;date.ko.${suffix}@${domaine};31/02/2013;;;;;;`,
      `AUTRE;Ecole;Autre;autre.ecole.${suffix}@${domaine};;;;;Terminale B Isolée;`,
      `FORMULE;=cmd|Danger;Risk;formule.${suffix}@${domaine};;;;;5ème B;`,
    ];
    const csv = BOM_UTF8 + lignes.join('\r\n') + '\r\n';

    const res = await importerCsv(csv, tokens.secA);
    expect(res.status).toBe(200);
    expect(res.body.importes).toBe(3);
    expect(res.body.erreurs).toHaveLength(3);
    expect(res.body.erreurs.map((e: { ligne: number }) => e.ligne)).toEqual([
      4, 5, 6,
    ]);
    for (const e of res.body.erreurs) {
      expect(typeof e.message).toBe('string');
      expect(e.message.length).toBeGreaterThan(5);
      expect(e.message).not.toContain('Prisma');
      expect(e.message).not.toContain('P2002');
    }
    expect(JSON.stringify(res.body)).not.toContain('$2');

    const importes = await prisma.eleve.findMany({
      where: {
        utilisateur: {
          email: {
            in: [
              `haja.${suffix}@${domaine}`,
              `koto.${suffix}@${domaine}`,
              `formule.${suffix}@${domaine}`,
            ],
          },
        },
      },
      include: { utilisateur: true },
    });
    expect(importes).toHaveLength(3);

    const matricules = new Set(importes.map((e) => e.matricule));
    expect(matricules.size).toBe(3);

    const parEmail = new Map(importes.map((e) => [e.utilisateur.email, e]));
    const haja = parEmail.get(`haja.${suffix}@${domaine}`);
    expect(haja).toBeDefined();
    expect(haja!.classeId).toBe(classeA1Id);
    expect(haja!.statutInscription).toBe('INSCRIT');
    expect(haja!.matricule).toMatch(formatMatricule);
    expect(haja!.matricule).not.toBe('IMPOSSIBLE-1');
    expect(haja!.dateNaissance?.toISOString().slice(0, 10)).toBe('2013-05-14');
    expect(haja!.utilisateur.etablissementId).toBe(etabAId);
    expect(haja!.utilisateur.role).toBe(RoleUtilisateur.ELEVE);
    expect(haja!.utilisateur.motDePasse.startsWith('$2')).toBe(true);

    const formule = parEmail.get(`formule.${suffix}@${domaine}`);
    expect(formule).toBeDefined();
    expect(formule!.classeId).toBe(classeA2Id);
    expect(formule!.statutInscription).toBe('INSCRIT');
    expect(formule!.utilisateur.nom).toBe('=cmd|Danger');

    const koto = parEmail.get(`koto.${suffix}@${domaine}`);
    expect(koto).toBeDefined();
    expect(koto!.classeId).toBeNull();
    expect(koto!.statutInscription).toBe('EN_ATTENTE');
    expect(koto!.matricule).toMatch(formatMatricule);

    // Aucun compte orphelin créé pour les lignes rejetées
    const rejetes = await prisma.utilisateur.findMany({
      where: {
        email: {
          in: [
            `date.ko.${suffix}@${domaine}`,
            `autre.ecole.${suffix}@${domaine}`,
          ],
        },
      },
    });
    expect(rejetes).toHaveLength(0);

    // L'utilisateur préexistant (PARENT) n'a pas été modifié ni doté d'un dossier élève
    const compteDoublon = await prisma.utilisateur.findFirst({
      where: {
        email: `deja-la.${suffix}@${domaine}`,
        etablissementId: etabAId,
      },
      include: { eleve: true },
    });
    expect(compteDoublon?.role).toBe(RoleUtilisateur.PARENT);
    expect(compteDoublon?.eleve).toBeNull();
  });

  it('3. donne la priorité au classeId de la requête et valide ce paramètre (400 non UUID, 404 autre établissement)', async () => {
    const csv =
      'nom;prenom;email;classe\nPriorite;Un;prio1.' +
      `${suffix}@${domaine};Classe Qui N Existe Pas\n` +
      `Priorite;Deux;prio2.${suffix}@${domaine};Terminale B Isolée\n`;

    const res = await importerCsv(csv, tokens.dirA, {
      queryClasseId: classeA2Id,
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ importes: 2, erreurs: [] });

    const dossiers = await prisma.eleve.findMany({
      where: {
        utilisateur: {
          email: {
            in: [`prio1.${suffix}@${domaine}`, `prio2.${suffix}@${domaine}`],
          },
        },
      },
    });
    expect(dossiers).toHaveLength(2);
    for (const d of dossiers) {
      expect(d.classeId).toBe(classeA2Id);
      expect(d.statutInscription).toBe('INSCRIT');
    }

    const badUuid = await importerCsv(
      'nom;prenom;email\nA;B;a@b.mg\n',
      tokens.dirA,
      {
        queryClasseId: 'pas-un-uuid',
      },
    );
    expect(badUuid.status).toBe(400);
    verifierContratErreur(badUuid.body, 400);

    const autreEtab = await importerCsv(
      'nom;prenom;email\nA;B;a@b.mg\n',
      tokens.dirA,
      {
        queryClasseId: classeBId,
      },
    );
    expect(autreEtab.status).toBe(404);
    verifierContratErreur(autreEtab.body, 404);

    // Aucun élève n'a été créé pour l'email du CSV invalide en amont
    const aucun = await prisma.utilisateur.findFirst({
      where: { email: 'a@b.mg', etablissementId: etabAId },
    });
    expect(aucun).toBeNull();
  });

  it('4. rejette les imports invalides (fichier manquant, vide, mauvais en-tête, mauvais type, trop volumineux, champ inconnu)', async () => {
    const sansFichier = await request(app.getHttpServer())
      .post('/eleve/import/csv')
      .set(auth(tokens.dirA));
    expect(sansFichier.status).toBe(400);
    verifierContratErreur(sansFichier.body, 400);

    const vide = await importerCsv(Buffer.alloc(0), tokens.dirA);
    expect(vide.status).toBe(400);
    verifierContratErreur(vide.body, 400);

    const colonneManquante = await importerCsv(
      'nom;email\nRakoto;a@ecole.mg\n',
      tokens.dirA,
    );
    expect(colonneManquante.status).toBe(400);
    verifierContratErreur(colonneManquante.body, 400);

    const sansDonnees = await importerCsv('nom;prenom;email\n', tokens.dirA);
    expect(sansDonnees.status).toBe(400);
    verifierContratErreur(sansDonnees.body, 400);

    const mauvaisType = await importerCsv(
      '%PDF-1.4 contenu binaire',
      tokens.dirA,
      { filename: 'document.pdf' },
    );
    expect(mauvaisType.status).toBe(400);
    verifierContratErreur(mauvaisType.body, 400);

    const champInconnu = await importerCsv(
      'nom;prenom;email\nA;B;a@b.mg\n',
      tokens.dirA,
      {
        champ: 'document',
      },
    );
    expect(champInconnu.status).toBe(400);
    verifierContratErreur(champInconnu.body, 400);

    const tropGros = Buffer.alloc(2 * 1024 * 1024 + 2048, 'a');
    const grosRes = await importerCsv(tropGros, tokens.dirA);
    expect(grosRes.status).toBe(413);
    verifierContratErreur(grosRes.body, 413);
  });

  it('5. exporte uniquement l’établissement du JWT avec BOM octets, en-têtes HTTP, filtre classeId et protection formule', async () => {
    const res = await request(app.getHttpServer())
      .get('/eleve/export/csv')
      .set(auth(tokens.dirA))
      .buffer(true)
      .parse(parserBinaire)
      .expect(200);

    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-type']).toContain('charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="eleves-tous.csv"',
    );

    const corps: Buffer = res.body as Buffer;
    expect(Buffer.isBuffer(corps)).toBe(true);
    expect(corps[0]).toBe(0xef);
    expect(corps[1]).toBe(0xbb);
    expect(corps[2]).toBe(0xbf);

    const texte = corps.toString('utf8');
    const lignes = texte.slice(BOM_UTF8.length).trimEnd().split('\r\n');
    expect(lignes[0]).toBe(
      'matricule;nom;prenom;email;dateNaissance;lieuNaissance;sexe;telephone;classeId;classe;statutInscription',
    );

    // Contient les élèves de A (importés + préexistant) mais jamais ceux de B
    expect(texte).toContain(`haja.${suffix}@${domaine}`);
    expect(texte).toContain(`elPreA.${suffix}@${domaine}`);
    expect(texte).not.toContain(`elPreB.${suffix}@${domaine}`);
    expect(texte).not.toContain('$2a$');
    expect(texte).not.toContain('$2b$');

    // Protection anti-formule sur nom importé "=cmd|Danger"
    const ligneFormule = lignes.find((l) =>
      l.includes(`formule.${suffix}@${domaine}`),
    );
    expect(ligneFormule).toBeDefined();
    expect(ligneFormule!.split(';')[1]).toBe("'=cmd|Danger");

    // Export filtré par classe A1 : contient haja et l'élève préexistant A, pas koto (sans classe)
    const exportClasse = await request(app.getHttpServer())
      .get('/eleve/export/csv')
      .query({ classeId: classeA1Id })
      .set(auth(tokens.secA))
      .buffer(true)
      .parse(parserBinaire)
      .expect(200);
    expect(exportClasse.headers['content-disposition']).toBe(
      'attachment; filename="eleves-6eme-a.csv"',
    );
    const texteClasse = (exportClasse.body as Buffer).toString('utf8');
    expect(texteClasse).toContain(`haja.${suffix}@${domaine}`);
    expect(texteClasse).toContain(`elPreA.${suffix}@${domaine}`);
    expect(texteClasse).not.toContain(`koto.${suffix}@${domaine}`);
    expect(texteClasse).not.toContain(`prio1.${suffix}@${domaine}`);

    // L'établissement B n'exporte jamais les élèves de A
    const exportB = await request(app.getHttpServer())
      .get('/eleve/export/csv')
      .set(auth(tokens.secB))
      .buffer(true)
      .parse(parserBinaire)
      .expect(200);
    const texteB = (exportB.body as Buffer).toString('utf8');
    expect(texteB).toContain(`elPreB.${suffix}@${domaine}`);
    expect(texteB).not.toContain(`haja.${suffix}@${domaine}`);
    expect(texteB).not.toContain(`elPreA.${suffix}@${domaine}`);

    // Paramètres invalides : 400 (non UUID) et 404 (classe d'un autre établissement)
    const mauvaisUuid = await request(app.getHttpServer())
      .get('/eleve/export/csv')
      .query({ classeId: 'invalide' })
      .set(auth(tokens.dirA));
    expect(mauvaisUuid.status).toBe(400);
    verifierContratErreur(mauvaisUuid.body, 400);

    const crossClasse = await request(app.getHttpServer())
      .get('/eleve/export/csv')
      .query({ classeId: classeBId })
      .set(auth(tokens.dirA));
    expect(crossClasse.status).toBe(404);
    verifierContratErreur(crossClasse.body, 404);
  });

  it('6. le CSV exporté est directement ré-importable en structure (toutes les lignes existantes sont détectées en doublon)', async () => {
    const exportRes = await request(app.getHttpServer())
      .get('/eleve/export/csv')
      .set(auth(tokens.dirA))
      .buffer(true)
      .parse(parserBinaire)
      .expect(200);

    const nbLignes =
      (exportRes.body as Buffer)
        .toString('utf8')
        .split('\r\n')
        .filter((l) => l.trim().length > 0).length - 1;

    const reimport = await importerCsv(exportRes.body as Buffer, tokens.dirA);
    expect(reimport.status).toBe(200);
    expect(reimport.body.importes).toBe(0);
    expect(reimport.body.erreurs).toHaveLength(nbLignes);
    expect(nbLignes).toBeGreaterThanOrEqual(5);
    for (const e of reimport.body.erreurs) {
      expect(e.message).toContain('existe déjà');
    }
  });
});

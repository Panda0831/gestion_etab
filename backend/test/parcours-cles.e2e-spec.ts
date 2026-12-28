import { INestApplication } from '@nestjs/common';
import { buildValidationPipe } from '../src/common/validation/validation-messages';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { configureSecuriteHttp } from '../src/common/security/security-config';

process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';
process.env.JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public';

const suffixe = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
const motDePasse = 'ParcoursE2E123!';

describe('Parcours clés (e2e) : login → inscription → validation → paiement → bulletin', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let etablissementId: string;
  let niveauId: string;
  let classeId: string;
  let matiereId: string;
  const utilisateurIds: string[] = [];

  let tokenDirecteur: string;
  let tokenComptable: string;
  let tokenParent: string;
  let tokenProfesseur: string;
  let eleveId: string;
  let transactionId: string;
  let bulletinId: string;

  const emails = {
    directeur: `e2e-dir-${suffixe}@example.com`,
    comptable: `e2e-compta-${suffixe}@example.com`,
    parent: `e2e-parent-${suffixe}@example.com`,
    eleve: `e2e-eleve-${suffixe}@example.com`,
    professeur: `e2e-prof-${suffixe}@example.com`,
  };

  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  const register = async (role: string, email: string) => {
    const res = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        etablissementId,
        email,
        motDePasse,
        nom: 'Parcours',
        prenom: role,
        role,
      })
      .expect(201);
    utilisateurIds.push(res.body.utilisateur.id);
    return res.body.utilisateur.id as string;
  };

  const login = async (email: string) => {
    const res = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, motDePasse })
      .expect(201);
    return res.body.accessToken as string;
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureSecuriteHttp(app);
    app.useGlobalPipes(buildValidationPipe());
    await app.init();

    prisma = app.get(PrismaService);
    const etablissement = await prisma.etablissement.findFirst();
    if (!etablissement) {
      throw new Error('Aucun établissement en base : e2e impossible');
    }
    etablissementId = etablissement.id;

    const niveau = await prisma.niveau.create({
      data: { etablissementId, nom: `E2E-Niveau-${suffixe}` },
    });
    niveauId = niveau.id;
    const classe = await prisma.classe.create({
      data: {
        niveauId,
        nom: `E2E-Classe-${suffixe}`,
        anneeScolaire: '2026-2027',
      },
    });
    classeId = classe.id;
    const matiere = await prisma.matiere.create({
      data: {
        etablissementId,
        nom: `E2E-Matiere-${suffixe}`,
        code: `E2E${suffixe.replace(/[^0-9]/g, '').slice(-10)}`,
        coefficient: 2,
      },
    });
    matiereId = matiere.id;

    await register('DIRECTEUR', emails.directeur);
    await register('COMPTABLE', emails.comptable);
    await register('PARENT', emails.parent);
    await register('PROFESSEUR', emails.professeur);
    const utilisateurEleveId = await register('ELEVE', emails.eleve);

    tokenDirecteur = await login(emails.directeur);
    tokenComptable = await login(emails.comptable);
    tokenParent = await login(emails.parent);
    tokenProfesseur = await login(emails.professeur);

    const inscription = await request(app.getHttpServer())
      .post('/eleve')
      .send({
        utilisateurId: utilisateurEleveId,
        matricule: `E2E-${suffixe}`,
        statutInscription: 'EN_ATTENTE',
      })
      .expect(201);
    eleveId = inscription.body.id;
  });

  afterAll(async () => {
    if (utilisateurIds.length) {
      await prisma.utilisateur.deleteMany({
        where: { id: { in: utilisateurIds } },
      });
    }
    if (classeId) await prisma.classe.deleteMany({ where: { id: classeId } });
    if (matiereId)
      await prisma.matiere.deleteMany({ where: { id: matiereId } });
    if (niveauId) await prisma.niveau.deleteMany({ where: { id: niveauId } });
    await app.close();
  });

  it('1. authentifie le directeur et protège les routes', async () => {
    expect(tokenDirecteur).toBeDefined();
    await request(app.getHttpServer()).get('/auth/profile').expect(401);
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email: emails.directeur, motDePasse: 'mauvais' })
      .expect(401);

    const profil = await request(app.getHttpServer())
      .get('/auth/profile')
      .set(auth(tokenDirecteur))
      .expect(200);
    expect(profil.body.email).toBe(emails.directeur);
    expect(profil.body).not.toHaveProperty('motDePasse');
  });

  it('2. expose la demande d’inscription aux admissions de l’établissement', async () => {
    const res = await request(app.getHttpServer())
      .get('/eleve/admissions')
      .set(auth(tokenDirecteur))
      .expect(200);
    expect(res.body.some((a: any) => a.id === eleveId)).toBe(true);
  });

  it('3. valide l’inscription et attribue la classe (rôles et transitions contrôlés)', async () => {
    await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/valider`)
      .set(auth(tokenParent))
      .send({ classeId })
      .expect(403);

    const res = await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/valider`)
      .set(auth(tokenDirecteur))
      .send({ classeId })
      .expect(201);

    expect(res.body.statutInscription).toBe('INSCRIT');
    expect(res.body.classeId).toBe(classeId);

    await request(app.getHttpServer())
      .post(`/eleve/${eleveId}/valider`)
      .set(auth(tokenDirecteur))
      .send({ classeId })
      .expect(400);
  });

  it('4. initie puis valide le paiement par le comptable', async () => {
    await request(app.getHttpServer())
      .post('/transaction-financiere')
      .set(auth(tokenParent))
      .send({
        eleveId,
        type: 'ECOLAGE',
        montant: 0,
        mode: 'MOBILE_MONEY',
      })
      .expect(400);

    const creation = await request(app.getHttpServer())
      .post('/transaction-financiere')
      .set(auth(tokenParent))
      .send({
        eleveId,
        type: 'ECOLAGE',
        montant: 150000,
        mode: 'MOBILE_MONEY',
        referenceTransaction: `MVOLA-${suffixe}`,
      })
      .expect(201);
    transactionId = creation.body.id;
    expect(creation.body.statut).toBe('EN_ATTENTE');

    await request(app.getHttpServer())
      .post(`/transaction-financiere/${transactionId}/valider`)
      .set(auth(tokenParent))
      .expect(403);

    const validation = await request(app.getHttpServer())
      .post(`/transaction-financiere/${transactionId}/valider`)
      .set(auth(tokenComptable))
      .expect(201);
    expect(validation.body.statut).toBe('PAYE');
    expect(validation.body.validePar).toBeDefined();
    expect(validation.body.dateValidation).toBeTruthy();

    await request(app.getHttpServer())
      .post(`/transaction-financiere/${transactionId}/valider`)
      .set(auth(tokenComptable))
      .expect(400);
  });

  it('5. saisit une évaluation et une note pour l’élève inscrit', async () => {
    const evaluation = await request(app.getHttpServer())
      .post('/evaluation')
      .set(auth(tokenProfesseur))
      .send({
        matiereId,
        classeId,
        titre: `Contrôle E2E ${suffixe}`,
        type: 'DEVOIR',
        coefficient: 1,
        periode: 'TRIMESTRE',
        numeroPeriode: 1,
        dateEvaluation: '2026-10-15',
      })
      .expect(201);

    const note = await request(app.getHttpServer())
      .post('/note')
      .set(auth(tokenProfesseur))
      .send({
        evaluationId: evaluation.body.id,
        eleveId,
        valeur: 15.5,
        appreciation: 'Bon travail',
      })
      .expect(201);
    expect(Number(note.body.valeur)).toBe(15.5);
  });

  it('6. génère le bulletin, vérifie moyenne/mention/rang et exporte le PDF', async () => {
    const generation = await request(app.getHttpServer())
      .post('/bulletin/generer')
      .set(auth(tokenDirecteur))
      .send({
        classeId,
        periode: 'TRIMESTRE',
        numeroPeriode: 1,
        anneeScolaire: '2026-2027',
      })
      .expect(201);

    expect(generation.body.count).toBeGreaterThanOrEqual(1);
    const bulletin = generation.body.bulletins.find(
      (b: any) => b.eleveId === eleveId,
    );
    expect(bulletin).toBeDefined();
    expect(Number(bulletin.moyenneGenerale)).toBe(15.5);
    expect(bulletin.mention).toBe('Bien');
    expect(bulletin.rang).toBe(1);
    bulletinId = bulletin.id;

    const detail = await request(app.getHttpServer())
      .get(`/bulletin/${bulletinId}`)
      .set(auth(tokenDirecteur))
      .expect(200);
    expect(detail.body.details.length).toBeGreaterThanOrEqual(1);

    const pdf = await request(app.getHttpServer())
      .get(`/bulletin/${bulletinId}/pdf`)
      .set(auth(tokenDirecteur))
      .expect(200);
    expect(pdf.headers['content-type']).toContain('application/pdf');
  });
});

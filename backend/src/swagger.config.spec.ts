import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { SwaggerModule } from '@nestjs/swagger';
import { OpenAPIObject } from '@nestjs/swagger/dist/interfaces/open-api-spec.interface';
import { AppModule } from './app.module';
import { buildSwaggerConfig } from './swagger.config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateFournitureDto } from './modules/pkg_communication/fourniture/dto/create-fourniture.dto';
import { UpdateBulletinDto } from './modules/pkg_pedagogie/bulletin/dto/update-bulletin.dto';
import { CreateCourDto } from './modules/pkg_pedagogie/cours/dto/create-cour.dto';

function collectRefs(node: unknown, refs: string[] = []): string[] {
  if (Array.isArray(node)) {
    node.forEach((item) => collectRefs(item, refs));
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === '$ref' && typeof value === 'string') {
        refs.push(value);
      } else {
        collectRefs(value, refs);
      }
    }
  }
  return refs;
}

describe('Documentation Swagger (OpenAPI)', () => {
  let document: OpenAPIObject;
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    // Pas d'app.init() : on ne se connecte pas à PostgreSQL pour générer la spec.
    document = SwaggerModule.createDocument(app, buildSwaggerConfig());
    await app.close();
  });

  it('expose les schémas de sécurité JWT et un serveur relatif compatible reverse proxy', () => {
    expect(document.openapi).toMatch(/^3\./);
    expect(document.components?.securitySchemes?.bearer).toMatchObject({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    });
    expect(document.servers?.some((s) => s.url === '/')).toBe(true);
  });

  it('couvre tous les contrôleurs avec des tags et des chemins', () => {
    const tags = (document.tags ?? []).map((t) => t.name);
    expect(tags.length).toBeGreaterThan(30);
    expect(Object.keys(document.paths).length).toBeGreaterThan(90);
    expect(document.paths['/auth/login']).toBeDefined();
    expect(document.paths['/eleve']).toBeDefined();
    expect(document.paths['/transaction-financiere']).toBeDefined();
    expect(document.paths['/bulletin/{id}/pdf']).toBeDefined();
    expect(document.paths['/fourniture']).toBeDefined();
    expect(document.paths['/pointage/moi/arrivee']).toBeDefined();
    expect(document.paths['/pointage/moi/depart']).toBeDefined();
    expect(document.paths['/pointage/moi']).toBeDefined();
    expect(document.paths['/pointage/professeur/{professeurId}']).toBeDefined();
  });

  it('documente le pointage des professeurs (routes, rôles et règles métier)', () => {
    expect(document.info.description).toContain(
      '## Pointage des professeurs et auto-pointage',
    );
    expect(document.info.description).toContain(
      'POINTAGE_HEURE_LIMITE_ARRIVEE',
    );
    expect(
      document.tags?.find((t) => t.name === 'Pointage')?.description,
    ).toContain('auto-pointage');

    expect(document.paths['/pointage/moi/arrivee']?.post?.tags).toEqual([
      'Pointage',
    ]);
    expect(
      document.paths['/pointage/moi/arrivee']?.post?.responses['200'],
    ).toBeDefined();
    expect(
      document.paths['/pointage/moi/arrivee']?.post?.responses['409'],
    ).toBeDefined();
    expect(
      document.paths['/pointage/moi/depart']?.post?.responses['404'],
    ).toBeDefined();

    const parametresListe = document.paths['/pointage']?.get?.parameters ?? [];
    const nomsParametres = parametresListe.map((p) =>
      'name' in p ? p.name : undefined,
    );
    for (const attendu of [
      'date',
      'dateDebut',
      'dateFin',
      'professeurId',
      'statut',
      'page',
      'limit',
    ]) {
      expect(nomsParametres).toContain(attendu);
    }
  });

  it('documente les filtres de recherche de GET /utilisateur', () => {
    expect(document.info.description).toContain(
      '## Recherche et filtres du personnel',
    );
    const parametres = document.paths['/utilisateur']?.get?.parameters ?? [];
    const nomsParametres = parametres.map((p) =>
      'name' in p ? p.name : undefined,
    );
    for (const attendu of ['search', 'role', 'roles', 'actif']) {
      expect(nomsParametres).toContain(attendu);
    }
    expect(
      document.tags?.find((t) => t.name === 'Utilisateurs')?.description,
    ).toContain('recherche');
  });

  it('documente les réponses typées et leurs exemples pour les endpoints clés', () => {
    const login = document.paths['/auth/login'].post;
    expect(login?.responses['200']).toBeDefined();

    const schemas = document.components?.schemas as Record<
      string,
      Record<string, any>
    >;
    expect(schemas.AuthReponseDto).toBeDefined();
    expect(schemas.AuthReponseDto.properties.accessToken.example).toBeTruthy();
    expect(schemas.UtilisateurReponseDto).toBeDefined();
    expect(schemas.UtilisateurReponseDto.properties.email.example).toBe(
      'jean.dupont@ecole.mg',
    );
    expect(schemas.ElevePaginationDto.properties.data).toBeDefined();

    const pdfOp = document.paths['/bulletin/{id}/pdf'].get;
    expect(pdfOp?.responses['200']).toHaveProperty('content.application/pdf');
  });

  it('hérite des exemples dans les DTO Update (PartialType de @nestjs/swagger)', () => {
    const schemas = document.components?.schemas as Record<
      string,
      Record<string, any>
    >;
    const createProps = Object.keys(schemas.CreateCourDto.properties);
    const updateProps = Object.keys(schemas.UpdateCourDto.properties);
    expect(updateProps.sort()).toEqual(createProps.sort());
    expect(schemas.UpdateCourDto.required ?? []).toHaveLength(0);
    expect(schemas.UpdateCourDto.properties.titre.example).toBeDefined();

    const fournitureProps = Object.keys(
      schemas.CreateFournitureDto.properties,
    ).sort();
    expect(fournitureProps).toEqual(
      ['description', 'nom', 'niveauId', 'quantite'].sort(),
    );
  });

  it('ne contient aucune référence $ref cassée ni operationId dupliqué', () => {
    const schemas = Object.keys(document.components?.schemas ?? {});
    const refs = collectRefs(document);
    expect(refs.length).toBeGreaterThan(50);
    for (const ref of refs) {
      if (ref.startsWith('#/components/schemas/')) {
        const name = ref.replace('#/components/schemas/', '');
        expect(schemas).toContain(name);
      }
    }

    const operationIds: string[] = [];
    for (const pathItem of Object.values(document.paths)) {
      for (const method of [
        'get',
        'post',
        'put',
        'patch',
        'delete',
        'options',
        'head',
      ] as const) {
        const op = pathItem?.[method];
        if (op?.operationId) {
          operationIds.push(op.operationId);
        }
      }
    }
    expect(new Set(operationIds).size).toBe(operationIds.length);
  });

  it('les DTO corrigés conservent leurs champs métier lors de la validation whitelist', async () => {
    const dto = plainToInstance(CreateFournitureDto, {
      niveauId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
      nom: 'Cahier',
      quantite: 3,
      description: 'Test',
      champInconnu: 'supprimé',
    });
    const errors = await validate(dto, { whitelist: true });
    expect(errors).toHaveLength(0);
    expect(dto).not.toHaveProperty('champInconnu');
    expect(dto.quantite).toBe(3);

    const updateBulletin = plainToInstance(UpdateBulletinDto, {
      mention: 'Bien',
      rang: 2,
    });
    expect(await validate(updateBulletin)).toHaveLength(0);

    const mauvaisCour = plainToInstance(CreateCourDto, {
      classeId: 'pas-un-uuid',
      matiereId: '3fa85f64-5717-4562-b3fc-2c963f66afa6',
      titre: '',
      type: 'INEXISTANT',
    });
    const erreursCour = await validate(mauvaisCour);
    expect(erreursCour.length).toBeGreaterThanOrEqual(3);
  });
});

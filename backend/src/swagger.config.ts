import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export const SWAGGER_PATH = 'api';

/**
 * Construit la configuration OpenAPI (tags par domaine, sécurité JWT, serveurs).
 */
export function buildSwaggerConfig() {
  return new DocumentBuilder()
    .setTitle('API Gestion Établissement')
    .setDescription(
      [
        '# API REST — Système de gestion d’établissement scolaire',
        '',
        '## Authentification',
        '1. Appeler `POST /auth/login` avec `email` et `motDePasse` (route publique).',
        '2. Récupérer le champ `accessToken` de la réponse.',
        '3. Cliquer sur **Authorize** en haut de cette page et coller le jeton (sans le préfixe `Bearer `).',
        '',
        '## Contrôle d’accès par rôles',
        'Les rôles sont `DIRECTEUR`, `SECRETAIRE`, `COMPTABLE`, `PROFESSEUR`, `ELEVE`, `PARENT`.',
        'Une action interdite à votre rôle renvoie `403` ; un jeton absent ou expiré renvoie `401`.',
        'Les données sont automatiquement limitées à l’établissement de l’utilisateur connecté.',
        '',
        '## Sécurité et limitation de débit',
        'Les réponses HTTP sont protégées par **Helmet** (en-têtes de sécurité et CSP compatibles avec cette documentation).',
        'Une limitation de débit par adresse IP s’applique à toutes les routes (100 requêtes/min par défaut) et plus strictement sur les routes publiques d’authentification (`20` requêtes/min par défaut sur `/auth/login`, `/auth/register` et `/auth/token`).',
        'Au-delà, l’API renvoie `429 Too Many Requests` avec un message en français et un en-tête `Retry-After`.',
        'L’accès cross-origin est contrôlé par CORS (`CORS_ORIGIN` ou `APP_URL` en production, origines Vite locales en développement).',
        '',
        '## Format des réponses',
        '- Les champs `Decimal` Prisma (montants, notes, moyennes, coefficients) sont sérialisés en **chaînes** JSON (ex. `"15.50"`).',
        '- Les erreurs sont normalisées par un filtre global (`ApiErrorResponseDto`) : `statusCode`, `message` (message ou liste de messages en français), `error` (libellé HTTP standard), `timestamp` (ISO 8601) et `path`.',
        '- Codes HTTP cohérents : `400` (validation DTO, JSON malformé, identifiant invalide), `401` (jeton absent/invalide), `403` (rôle insuffisant), `404` (route ou ressource introuvable), `409` (conflit / doublon / contrainte), `413` (corps ou fichier trop volumineux), `415` (format non pris en charge), `422` (règle métier), `429` (débit dépassé, avec en-tête `Retry-After`) et `500` (erreur interne).',
        '- Les erreurs techniques (Prisma, Multer, parsing JSON, `body-parser`) sont traduites en français ; les erreurs `5xx` renvoient un message générique sans détail interne (le détail est journalisé côté serveur).',
        '- La pagination (ex. `GET /eleve`) renvoie `{ data, total, page, limit, totalPages }`.',
        '',
        '## Corrélation des requêtes et journalisation',
        'Chaque réponse HTTP comporte un en-tête `X-Request-Id` : il reprend la valeur entrante `x-request-id` si celle-ci est sûre (1 à 128 caractères alphanumériques ou `. _ : -`), sinon un UUID est généré.',
        'Cet identifiant relie les journaux JSON côté serveur (`nestjs-pino`) et les erreurs `5xx` journalisées (sans ajouter de champ au corps JSON d’erreur). Il est autorisé et exposé en CORS.',
        '',
        '## Journal d’audit',
        'Toute requête `POST`, `PUT`, `PATCH` ou `DELETE` aboutissant à un statut `2xx` (hors `/audit-log`) est consignée automatiquement dans `AuditLog` (auteur, action, entité, identifiant, corps masqué, IP).',
        'La consultation `/audit-log` est réservée au rôle `DIRECTEUR`, limitée à son établissement et **immuable** (aucune modification ni suppression d’entrée). Les mots de passe et jetons sont remplacés par `"[REDACTED]"`.',
        '',
        '## Comptes utilisateurs et activation',
        'Toutes les routes `/utilisateur` exigent un jeton JWT et sont limitées à l’établissement du jeton. La création, la modification, la suppression et l’activation/désactivation (`PATCH /utilisateur/:id/statut`) sont réservées au `DIRECTEUR` (la lecture de liste est aussi ouverte aux `SECRETAIRE` et `COMPTABLE`).',
        'Un compte désactivé (`actif = false`) reçoit un `401` sur `/auth/login` et `/auth/token` sans mise à jour de `derniereConnexion`.',
        '',
        '## Recherche et filtres du personnel',
        '`GET /utilisateur` (`DIRECTEUR`, `SECRETAIRE`, `COMPTABLE`) renvoie la liste des comptes de l’établissement du jeton (tri `createdAt` décroissant, sans `motDePasse`) avec des filtres cumulables :',
        '- `search` (max 100 caractères, espaces de bord retirés) : recherche partielle insensible à la casse sur `nom`, `prenom`, `email` ou `telephone` (opérateur OU entre ces quatre champs).',
        '- `role` : un rôle unique (`RoleUtilisateur`) ; `roles` : plusieurs rôles séparés par des virgules (ex. `PROFESSEUR,SECRETAIRE`), **prioritaire sur `role`** lorsqu’il est non vide.',
        '- `actif` : `true` (comptes actifs) ou `false` (comptes désactivés).',
        'Dans l’interface direction (**Gestion du personnel**), la liste « Membres du personnel » affiche les professeurs, secrétaires et comptables avec recherche instantanée (insensible à la casse et aux accents), filtres par rôle et par statut (`Tous`, `Actif`, `Inactif`), compteur de résultats et réinitialisation des filtres.',
        '',
        '## Mon profil',
        '`PATCH /auth/profile` met à jour uniquement `nom`, `prenom` et `telephone` du compte connecté (`role`, `email`, `etablissementId`, `motDePasse` et `actif` sont ignorés ; réponse sans `motDePasse`).',
        '`PATCH /auth/password` change le mot de passe après vérification bcrypt de `motDePasseActuel` (erroné → `400` sans invalider le JWT en cours). Les champs de mot de passe sont masqués dans le journal d’audit.',
        '',
        '## Mot de passe oublié et réinitialisation',
        '`POST /auth/mot-de-passe-oublie` (public, throttlé) renvoie toujours un message générique anti-énumération (que le compte existe, soit actif ou désactivé). Le lien envoyé pointe vers `APP_URL/reinitialisation-mot-de-passe?token=...` (JWT de 30 min, `purpose: "reset-password"`). Hors production uniquement, il est aussi renvoyé dans `lienReinitialisation` si `SMTP_HOST`/`SMTP_FROM` ne sont pas configurés.',
        '`POST /auth/reinitialiser-mot-de-passe` (public, throttlé) vérifie le jeton et son usage unique (empreinte du hash du mot de passe actuel : tout changement de mot de passe invalide les anciens liens). Un jeton de réinitialisation n’est **jamais** accepté comme jeton de session Bearer (`401`).',
        '',
        '## Élèves, matricule et admissions',
        '`POST /eleve` (public) crée un dossier rattaché à un compte `ELEVE` sans dossier existant (`404`/`400`/`409` sinon) avec le statut `EN_ATTENTE` forcé et un matricule automatique `MAT-<année>-<séquence>` attribué en transaction verrouillée (`pg_advisory_xact_lock`) : les champs `matricule` et `statutInscription` envoyés sont ignorés.',
        '`POST /eleve/:id/valider` et `POST /eleve/:id/refuser` (`DIRECTEUR`/`SECRETAIRE`) traitent uniquement les demandes `EN_ATTENTE` de son établissement : la validation exige une `classeId` du même établissement et garantit le matricule (remplace l’ancien `3350` si présent), le refus exige un `motif` non vide et enregistre `statutInscription = NON_INSCRIT` + `motifRefus`.',
        'Les routes `/eleve` (liste, détail, recherche par utilisateur, modification) sont scopées à l’établissement du jeton et n’exposent jamais `motDePasse` ; `PATCH /eleve/:id` (`DIRECTEUR`/`SECRETAIRE`) ne modifie que `classeId`, `dateNaissance`, `lieuNaissance` et `sexe`.',
        '`GET /eleve/export/csv` et `POST /eleve/import/csv` (`DIRECTEUR`/`SECRETAIRE`) assurent l’export et l’import CSV UTF-8 des élèves de l’établissement du jeton (filtre `classeId` validé `400`/`404`, BOM, anti-formule à l’export ; champ multipart `file` de 2 Mo max et 1000 lignes max à l’import, transactions indépendantes par ligne, matricule automatique et statut `INSCRIT`/`EN_ATTENTE` forcés, erreurs détaillées par numéro de ligne physique).',
        '',
        '## Pointage des professeurs et auto-pointage',
        'Un seul pointage par professeur et par jour (unicité `(professeurId, datePointage)` en base ; doublon → `409`). `datePointage` est normalisée en `YYYY-MM-DDT00:00:00.000Z` et les heures (`heureArrivee`, `heureDepart`) en `1970-01-01THH:mm:ss.000Z` (UTC).',
        '- **Auto-pointage (`PROFESSEUR`)** : `POST /pointage/moi/arrivee` (`200`, heure serveur UTC ; `409` si une ligne du jour existe déjà) et `POST /pointage/moi/depart` (`200` ; `404` sans arrivée enregistrée aujourd’hui, `400` si le départ est déjà saisi ou antérieur à l’arrivée). `GET /pointage/moi` renvoie l’historique personnel paginé.',
        '- **Gestion (`DIRECTEUR` et `SECRETAIRE`)** : `POST /pointage` (création manuelle ; `400` si `heureDepart < heureArrivee`, vérifié avant le contrôle de doublon), `GET /pointage` (filtres `date` prioritaire sur `dateDebut`/`dateFin`, `professeurId`, `statut`, `page` ≥ 1, `limit` 1 à 100 défaut 20 ; `dateDebut > dateFin` → `400`), `GET /pointage/professeur/:professeurId`, `PATCH /pointage/:id` (`null` sur une heure l’efface ; `professeurId` immuable). `GET /pointage/:id` est aussi accessible au `PROFESSEUR` pour son propre pointage. `DELETE /pointage/:id` est réservé au `DIRECTEUR`.',
        '- **Statut calculé** (`PRESENT`, `ABSENT`, `RETARD`) : priorité à `ABSENT` explicite, sinon `RETARD` si l’heure d’arrivée dépasse `POINTAGE_HEURE_LIMITE_ARRIVEE` (défaut `07:30` UTC), sinon le statut fourni ou `PRESENT`.',
        '- Toutes les listes paginées renvoient `{ data, total, page, limit, totalPages }` et n’exposent jamais `motDePasse`. Interface frontend dédiée sur `/pointage` (`PROFESSEUR`, `SECRETAIRE`, `DIRECTEUR`).',
        '',
        '## Temps réel',
        'La messagerie instantanée utilise **Socket.io** sur le namespace `/messagerie` (hors REST).',
      ].join('\n'),
    )
    .setVersion('1.0.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        in: 'header',
        name: 'Authorization',
        description:
          'Jeton JWT obtenu via POST /auth/login (champ accessToken). Valide 7 jours par défaut.',
      },
      'bearer',
    )
    .addServer('/', 'Serveur courant (même origine que cette page)')
    .addServer(
      'http://localhost:3000',
      'Développement local (accès direct à l’API)',
    )
    .addTag('Auth', 'Connexion, inscription et profil utilisateur')
    .addTag(
      'Dashboard',
      'Indicateurs, activités récentes et événements à venir',
    )
    .addTag('Système', 'État et informations générales de l’API')
    .addTag(
      'Utilisateurs',
      'Comptes utilisateurs de l’établissement (authentifié, scopé établissement ; recherche `search` et filtres `role`/`roles`/`actif` sur GET /utilisateur ; activation/désactivation par le directeur via PATCH /utilisateur/:id/statut)',
    )
    .addTag(
      'Élèves',
      'Inscriptions, admissions, dossiers élèves, import/export CSV et suivi parent',
    )
    .addTag('Parents', 'Profils des parents d’élèves')
    .addTag(
      'Pointage',
      'Présences, absences, retards et auto-pointage des enseignants (arrivée/départ, historique et gestion par la direction ou le secrétariat)',
    )
    .addTag('Établissements', 'Paramètres généraux de l’établissement')
    .addTag('Niveaux scolaires', 'Niveaux d’enseignement (6ème, 5ème…)')
    .addTag('Classes', 'Classes et salles par niveau et année scolaire')
    .addTag('Matières', 'Matières enseignées et coefficients')
    .addTag(
      'Affectations professeur / matière',
      'Affectations des enseignants par matière et classe',
    )
    .addTag(
      'Emploi du temps',
      'Créneaux hebdomadaires des classes et enseignants',
    )
    .addTag(
      'Cours',
      'Cours, chapitres et supports pédagogiques (fichiers MinIO)',
    )
    .addTag(
      'Cours médias',
      'Métadonnées des fichiers multimédias associés aux cours',
    )
    .addTag('Évaluations', 'Devoirs, contrôles, examens et barèmes')
    .addTag('Notes', 'Saisie unitaire ou par lot des notes et appréciations')
    .addTag('Paramètres de notation', 'Modes de calcul et seuils de rattrapage')
    .addTag(
      'Bulletins',
      'Génération, consultation, modification et export PDF des bulletins',
    )
    .addTag('Détails bulletin', 'Lignes de notes agrégées par bulletin')
    .addTag(
      'Transactions financières',
      'Écolages, inscriptions et validation comptable',
    )
    .addTag('MVola', 'Intégration paiement mobile MVola')
    .addTag('Orange Money', 'Intégration paiement mobile Orange Money')
    .addTag('Communications', 'Annonces et communications officielles')
    .addTag('Discussions', 'Fil de discussion de la messagerie')
    .addTag('Membres de discussion', 'Participants d’une discussion')
    .addTag('Messages', 'Messages de la messagerie (avec pièces jointes)')
    .addTag('Clubs & Événements', 'Vie associative et événements scolaires')
    .addTag(
      'Agenda des activités',
      'Activités planifiées dans les clubs et événements',
    )
    .addTag('Membres de clubs', 'Adhésions des membres aux clubs')
    .addTag('Organisateurs d’événements', 'Organisateurs d’événements')
    .addTag('Fournitures', 'Listes de fournitures scolaires par niveau')
    .addTag('Reporting pédagogique', 'Exports et rapports statistiques')
    .addTag('Audit logs', 'Journal d’audit des actions sensibles')
    .addTag('Email', 'Service de notification par email')
    .addTag('Stockage S3 (MinIO)', 'Opérations sur le stockage objet MinIO')
    .build();
}

export function setupSwagger(app: INestApplication): void {
  const document = SwaggerModule.createDocument(app, buildSwaggerConfig());
  SwaggerModule.setup(SWAGGER_PATH, app, document, {
    customSiteTitle: 'Documentation API — Gestion Établissement',
    swaggerOptions: {
      persistAuthorization: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
      docExpansion: 'none',
      filter: true,
      displayRequestDuration: true,
    },
  });
}

# Gestion Établissement

Système complet de gestion d'établissement scolaire : administration, structure pédagogique, notes et bulletins, présences, paiements (espèces, Mobile Money), communication, clubs/événements et messagerie en temps réel.

## Sommaire

- [Stack technique](#stack-technique)
- [Prérequis](#prérequis)
- [Installation et configuration](#installation-et-configuration)
- [Démarrage en développement](#démarrage-en-développement)
- [Déploiement Docker de production](#déploiement-docker-de-production)
- [Sauvegardes et restauration](#sauvegardes-et-restauration)
- [Sécurité HTTP](#sécurité-http)
- [Rôles et contrôle d'accès](#rôles-et-contrôle-daccès)
- [Gestion des erreurs](#gestion-des-erreurs)
- [Journalisation et corrélation](#journalisation-et-corrélation)
- [Journal d'audit (AuditLog)](#journal-daudit-auditlog)
- [Principaux endpoints de l'API](#principaux-endpoints-de-lapi)
- [Temps réel (Socket.io)](#temps-réel-socketio)
- [Scripts npm](#scripts-npm)
- [Tests et couverture](#tests-et-couverture)
- [Dépannage](#dépannage)
- [Structure du dépôt](#structure-du-dépôt)

## Stack technique

- **Backend** : NestJS 11, Prisma 5, PostgreSQL 15, Redis 7 (cache, files Bull), Socket.io (messagerie temps réel), JWT (`passport-jwt`), `class-validator`, Swagger (`@nestjs/swagger`).
- **Frontend** : React 19, Vite, TypeScript, Tailwind CSS, React Router, Socket.io-client.
- **Stockage et services externes** : MinIO (compatible S3, supports de cours), Nodemailer (SMTP), API MVola et Orange Money (paiements mobiles).
- **Qualité** : Jest (unitaire + e2e), Vitest + Testing Library (frontend), ESLint / Prettier, GitHub Actions.

## Prérequis

- **Node.js >= 20** (22 recommandé, aligné sur les images Docker) et **npm >= 10**.
- **Docker** et **Docker Compose** (plugin `docker compose`).
- Pour un démarrage sans Docker des infrastructures : PostgreSQL 15, Redis 7 et MinIO accessibles localement.

## Installation et configuration

1. Cloner le dépôt et installer les dépendances du monorepo (workspaces npm : racine, `backend`, `frontend`) :

   ```bash
   git clone <url-du-depot>
   cd gestion_etab
   npm ci
   ```

2. Créer le fichier d'environnement à la racine à partir du modèle :

   ```bash
   cp .env.example .env
   ```

3. Renseigner au minimum dans `.env` :
   - `DATABASE_URL` : URL de connexion PostgreSQL (`postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public` en local).
   - `JWT_SECRET` : clé secrète longue et aléatoire (obligatoire au démarrage).
   - `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` : identifiants utilisés par le conteneur PostgreSQL de `docker-compose.yml`.

| Variable | Rôle | Valeur par défaut / exemple |
| --- | --- | --- |
| `PORT` | Port d'écoute de l'API NestJS | `3000` |
| `NODE_ENV` | Environnement (`development`, `production`, `test`) | `development` |
| `DATABASE_URL` | Connexion Prisma à PostgreSQL | `postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public` |
| `JWT_SECRET` | Secret de signature des jetons JWT (**obligatoire**) | chaîne secrète forte |
| `JWT_EXPIRES_IN` | Durée de validité d'un jeton JWT | `7d` |
| `REDIS_HOST` / `REDIS_PORT` | Connexion Redis (cache, Bull) | `localhost` / `6379` (`redis` dans Docker) |
| `MINIO_ENDPOINT` / `MINIO_PORT` | Connexion S3 interne au serveur | `localhost` / `9000` (`minio` dans Docker) |
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | Identifiants MinIO | `minioadmin` / `minioadmin123` |
| `MINIO_BUCKET` | Bucket des supports de cours | `cours` |
| `MINIO_USE_SSL` | Active HTTPS vers MinIO | `false` |
| `MINIO_PUBLIC_URL` | URL publique des fichiers pour le navigateur | `http://localhost:9000/cours` |
| `APP_URL` | URL publique du frontend (liens dans les emails) | `http://localhost:5173` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Envoi d'emails de notification et de réinitialisation de mot de passe (optionnel : sans `SMTP_HOST` ou `SMTP_FROM`, aucun email ne part) | non défini |
| `VITE_API_URL` | URL de l'API côté frontend (build Vite) | `http://localhost:3000` (`""` en prod derrière le reverse proxy) |
| `CORS_ORIGIN` | Origines cross-origin autorisées (séparées par des virgules) | vide (dev : ports Vite `5173`/`4173` ; prod : `APP_URL`) |
| `TRUST_PROXY` | Confiance Express envers les proxys (`req.ip` derrière Nginx) | `1` en prod, `false` sinon (auto) |
| `THROTTLE_TTL_MS` / `THROTTLE_LIMIT` | Fenêtre et limite de requêtes par IP et par route | `60000` ms / `100` |
| `AUTH_THROTTLE_TTL_MS` / `AUTH_THROTTLE_LIMIT` | Fenêtre et limite renforcée sur `/auth/login`, `/auth/register`, `/auth/token`, `/auth/mot-de-passe-oublie`, `/auth/reinitialiser-mot-de-passe` | `60000` ms / `20` |
| `POINTAGE_HEURE_LIMITE_ARRIVEE` | Heure limite d'arrivée des professeurs (**UTC**, format `HH:mm` ou `HH:mm:ss`) au-delà de laquelle le statut calculé est `RETARD` ; toute valeur absente ou invalide retombe sur le défaut | `07:30` |
| `HTTP_PORT` | Port public exposé par le reverse proxy Nginx (prod) | `80` |

## Démarrage en développement

### Option A — Infrastructure Docker + application en local (recommandé)

1. Démarrer PostgreSQL, Redis et MinIO :

   ```bash
   docker compose up -d postgres redis minio
   ```

2. Générer le client Prisma et appliquer les migrations :

   ```bash
   npx prisma generate --schema=prisma/schema.prisma
   npx prisma migrate deploy --schema=prisma/schema.prisma
   # ou en développement actif : npm run prisma:migrate
   ```

   (Optionnel, recommandé sur une base vide) charger les données de référence et les 6 comptes de démonstration :

   ```bash
   npm run db:seed
   # Comptes : directeur@demo.edugest.mg, professeur@demo.edugest.mg, eleve@demo.edugest.mg, etc.
   # Mot de passe initial : EduGest@2026 (détails dans install.md)
   ```

3. Lancer l'API NestJS (rechargement à chaud sur `http://localhost:3000`, Swagger sur `http://localhost:3000/api`) :

   ```bash
   npm run start:dev --workspace=backend
   ```

4. Dans un autre terminal, lancer le frontend Vite (`http://localhost:5173`) :

   ```bash
   npm run dev --workspace=frontend
   ```

### Option B — Tout lancer avec Docker Compose (développement)

Le `docker-compose.yml` lance PostgreSQL, Redis, MinIO et le backend en mode `start:dev` (code monté en volume, migrations appliquées au démarrage) :

```bash
# JWT_SECRET doit être présent dans .env
docker compose up -d --build
docker compose logs -f backend
```

Le frontend peut ensuite être lancé localement avec `npm run dev --workspace=frontend`.

## Déploiement Docker de production

La stack de production (`docker-compose.prod.yml`) comprend :

- `postgres` : PostgreSQL 15 (healthcheck `pg_isready`, volume persistant) ;
- `redis` : Redis 7 avec persistance AOF (healthcheck `redis-cli ping`) ;
- `minio` : stockage objet S3 (healthcheck `mc ready local`, port `9000` publié pour les liens de téléchargement) ;
- `backend` : image multi-stage (`backend/Dockerfile`, utilisateur non-root `node`) qui applique `prisma migrate deploy` au démarrage puis lance `node backend/dist/main.js` ;
- `frontend` : build Vite statique servi par Nginx (`frontend/Dockerfile`, SPA fallback) ;
- `reverse-proxy` : Nginx frontal qui route le domaine public (SPA, API REST, Swagger `/api`, WebSockets `/socket.io/`).

Étapes :

1. Préparer un `.env` de production (ne jamais committer de secrets réels) :

   ```dotenv
   POSTGRES_USER=postgres
   POSTGRES_PASSWORD=<mot_de_passe_postgres_fort>
   POSTGRES_DB=gestion_etab
   MINIO_ROOT_USER=minioadmin
   MINIO_ROOT_PASSWORD=<mot_de_passe_minio_fort>
   JWT_SECRET=<secret_jwt_long_et_aleatoire>
   APP_URL=http://localhost
   MINIO_PUBLIC_URL=http://localhost:9000/cours
   CORS_ORIGIN=http://localhost
   HTTP_PORT=80
   ```

2. Construire et démarrer :

   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   docker compose -f docker-compose.prod.yml ps
   ```

3. Accéder à l'application sur `http://localhost` (ou `HTTP_PORT`) et à Swagger sur `http://localhost/api`.

Pour un domaine HTTPS avec certificat TLS, placer un reverse proxy TLS (Caddy, Traefik ou Nginx certbot) devant le port `HTTP_PORT` et adapter `APP_URL`, `MINIO_PUBLIC_URL` et `CORS_ORIGIN` en `https://`.

## Sauvegardes et restauration

Les scripts `scripts/backup-db.sh` et `scripts/restore-db.sh` gèrent les sauvegardes compressées (`.sql.gz`) et la restauration transactionnelle de PostgreSQL, en local comme dans Docker.

```bash
# Sauvegarde immédiate (détecte automatiquement Docker Compose / conteneur)
npm run db:backup

# Sauvegarde explicite en production (Compose prod)
./scripts/backup-db.sh --compose-file docker-compose.prod.yml

# Restauration (exige --yes en non interactif, ou de taper « OUI » au terminal)
npm run db:restore -- ./backups/gestion_etab_gestion_etab_YYYYMMDD_HHMMSS.sql.gz --yes
```

Sauvegarde planifiée en production (service Docker dédié sur le profil `backup`, rétention `BACKUP_RETENTION_DAYS` jours, intervalle `BACKUP_INTERVAL_HOURS` heures) :

```bash
docker compose -f docker-compose.prod.yml --profile backup up -d
```

La procédure complète — restauration de secours pas à pas avec arrêt/reprise des services, vérifications post-restauration, restauration sur serveur neuf ou base jetable, copie hors site et sauvegarde MinIO — est documentée dans **[docs/sauvegardes.md](docs/sauvegardes.md)**.

## Sécurité HTTP

L'API applique trois protections complémentaires (configurées dans `backend/src/common/security/`) :

1. **En-têtes de sécurité Helmet** : `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security` en production et une **Content-Security-Policy** compatible avec l'interface Swagger (`/api`). L'en-tête `X-Powered-By` est masqué.
2. **CORS par environnement** (`buildCorsOptions`) :
   - `CORS_ORIGIN` renseigné (liste séparée par des virgules) → ces origines uniquement, avec `credentials: true` (`CORS_ORIGIN=*` autorise tout sans credentials) ;
   - sinon en développement (`NODE_ENV` ≠ `production`) → origines Vite locales (`localhost` et `127.0.0.1` ports `5173` et `4173`) plus `APP_URL` ;
   - sinon en production → `APP_URL` uniquement ; si `APP_URL` est aussi vide, aucune origine cross-origin n'est autorisée (accès en même origine via le reverse proxy).
   - Les mêmes règles CORS s'appliquent au gateway **Socket.io** `/messagerie`.
3. **Limitation de débit (`helmet` + `@nestjs/throttler`)** : le `ThrottlerGuard` global est exécuté **avant** `JwtAuthGuard` et `RolesGuard`. Les compteurs sont en mémoire, isolés **par IP et par route**. Les connexions WebSocket (`@SubscribeMessage`) sont ignorées par le throttler HTTP.
   - Limite générale : `THROTTLE_LIMIT` requêtes (100 par défaut) par `THROTTLE_TTL_MS` (60 000 ms).
   - Limite renforcée anti force-brute via `@Throttle` sur `POST /auth/login`, `POST /auth/register`, `POST /auth/token`, `POST /auth/mot-de-passe-oublie` et `POST /auth/reinitialiser-mot-de-passe` : `AUTH_THROTTLE_LIMIT` requêtes (20 par défaut) par `AUTH_THROTTLE_TTL_MS` (60 000 ms).
   - Au dépassement : **HTTP 429** avec le message français `Trop de requêtes effectuées, veuillez patienter avant de réessayer.` et l'en-tête `Retry-After`.
   - En production derrière le reverse proxy Nginx, `TRUST_PROXY=1` permet à Express de lire l'IP réelle du client depuis `X-Forwarded-For` afin de limiter chaque client individuellement (et non l'IP du proxy).

> **Production** : pensez à définir `CORS_ORIGIN` (ex. `https://ecole.exemple.mg,https://portail.exemple.mg`) ou `APP_URL` dans `.env` selon votre domaine public, et ne laissez pas `CORS_ORIGIN=*` si vous utilisez des cookies.

## Rôles et contrôle d'accès

Authentification par jeton **JWT Bearer** (`Authorization: Bearer <token>`). Trois gardes globales (`APP_GUARD`) protègent l'API, dans cet ordre :
1. `ThrottlerGuard` limite le débit des requêtes par IP (voir [Sécurité HTTP](#sécurité-http)).
2. `JwtAuthGuard` vérifie le jeton sauf sur les routes marquées `@Public()` (`POST /auth/login`, `POST /auth/register`, `POST /auth/token`, `POST /auth/mot-de-passe-oublie`, `POST /auth/reinitialiser-mot-de-passe`, `GET /etablissement`, `GET /classe`, etc.). Un jeton portant un champ `purpose` (comme un jeton de réinitialisation) est systématiquement refusé (`401`).
3. `RolesGuard` applique les restrictions `@Roles(...)` par rôle (`RoleUtilisateur`).

| Rôle (`role` dans le JWT) | Profil et périmètre principal |
| --- | --- |
| `DIRECTEUR` | Direction de l'établissement : configuration générale, validation des décisions, tableaux de bord, reporting et supervision globale. |
| `SECRETAIRE` | Administration et secrétariat : inscriptions, gestion des élèves/parents, classes, emplois du temps, communication administrative. |
| `COMPTABLE` | Gestion financière : transactions, paiements (espèces, MVola, Orange Money), suivi des frais et impayés. |
| `PROFESSEUR` | Enseignant : cours et supports (MinIO), emploi du temps, évaluations, saisie des notes, bulletins, présences et activités de club. |
| `ELEVE` | Élève : consultation de ses notes, bulletins, emploi du temps, cours, annonces, clubs et messagerie. |
| `PARENT` | Parent d'élève : suivi de la scolarité de ses enfants (notes, bulletins, absences), annonces et messagerie avec l'établissement. |

Le scoping métier repose sur `@CurrentUser().etablissementId` : chaque utilisateur n'accède qu'aux données de son établissement.

### Activation / désactivation des comptes et sécurité de `/utilisateur`

- **Statut du compte (`actif`) et dernière connexion** : chaque connexion réussie (`POST /auth/login` ou `POST /auth/token`) met à jour `derniereConnexion` **uniquement pour un compte actif**.
- **Refus des comptes désactivés** : si `actif === false`, même le bon mot de passe est refusé avec un **`401`** et le message français `Ce compte est désactivé. Veuillez contacter la direction de l’établissement.` — sans mettre à jour `derniereConnexion` ni émettre de jeton. Un jeton émis *avant* désactivation reste techniquement valide jusqu'à expiration (la vérification porte sur la connexion, sans requête base dans `JwtAuthGuard`).
- **Activation / désactivation** : `PATCH /utilisateur/:id/statut` avec corps `{ "actif": true | false }` (`StatutUtilisateurDto` valide un booléen strict).
  - Réservé au **`DIRECTEUR`** (`@Roles`) et limité à un compte **de son établissement** (sinon `404 Utilisateur introuvable`).
  - Un directeur **ne peut pas désactiver son propre compte** (`400 Vous ne pouvez pas désactiver votre propre compte`).
  - L'interface direction (**Gestion du personnel**) affiche le badge `Actif`/`Désactivé`, la date de dernière connexion et le bouton `Activer` / `Désactiver` (grisé sur son propre compte).
- **Sécurisation complète de `/utilisateur`** (plus aucune route publique — `401` sans jeton, `403` si rôle non autorisé) :
  | Route | Accès | Règles appliquées |
  | --- | --- | --- |
  | `POST /utilisateur` | `DIRECTEUR` | `etablissementId` forcé depuis le JWT (jamais depuis le corps), mot de passe haché, doublon d'email dans l'établissement → `409` français. |
  | `GET /utilisateur` | `DIRECTEUR`, `SECRETAIRE`, `COMPTABLE` | Toujours filtré par l'`etablissementId` du JWT (un paramètre `?etablissementId=` externe est ignoré), jamais de `motDePasse`. Filtres cumulables `search`, `role`, `roles` (CSV prioritaire sur `role`) et `actif` (voir [Liste, recherche et filtres du personnel](#liste-recherche-et-filtres-du-personnel)). |
  | `GET /utilisateur/:id` | Administration du même établissement ou **le titulaire lui-même** | `403` si un non-admin lit un tiers ; `404` cross-établissement ; `400` si l'identifiant n'est pas un UUID. |
  | `PATCH /utilisateur/:id` | `DIRECTEUR` | `UpdateUtilisateurDto` explicite (`email`, `motDePasse` ≥ 6 car., `nom`, `prenom`, `telephone`) : la whitelist retire `role`, `etablissementId` et `actif` ; scoping établissement. |
  | `PATCH /utilisateur/:id/statut` | `DIRECTEUR` | Activation / désactivation scopée (règles ci-dessus). |
  | `DELETE /utilisateur/:id` | `DIRECTEUR` | Scopé à l'établissement, interdiction de s'auto-supprimer (`400`), réponse **sans `motDePasse`** (l'ancienne route renvoyait le hash). |
- **Inscription publique préservée** : la page `/inscription` (`Inscription.tsx`) crée désormais le compte élève via `POST /auth/register` (public, comme celui du parent) au lieu de l'ancien `POST /utilisateur` public qui permettait de forger n'importe quel rôle. La création de dossier élève/parent reste ensuite faite via `/eleve` et `/parent`.

### Écran « Mon profil » (`/mon-profil`)

- **Accès** : page frontend `/mon-profil` accessible à tout utilisateur authentifié (tous rôles). Liens présents dans la `NavBar` (badge utilisateur desktop et menu mobile) et dans le pied de la barre latérale du `DIRECTEUR` (qui n'affiche pas la `NavBar`).
- **`PATCH /auth/profile`** (authentifié, réservé au compte du JWT) :
  - Accepte uniquement `nom` (max 100), `prenom` (max 100) et `telephone` (max 30, `""` pour effacer le numéro stocké en `null`). Les espaces superflus sont retirés ; un `nom` ou `prenom` vide ou composé d'espaces renvoie `400`.
  - `UpdateProfilDto` (whitelist globale) et le service ignorent `role`, `email`, `etablissementId`, `motDePasse` et `actif` même s'ils sont envoyés.
  - Renvoie l'utilisateur mis à jour **sans `motDePasse`**.
- **`PATCH /auth/password`** (authentifié) :
  - Corps `{ motDePasseActuel, nouveauMotDePasse }` (`nouveauMotDePasse` ≥ 6 caractères). Vérifie `motDePasseActuel` via `bcrypt.compare` : s'il est erroné, renvoie **`400`** `Le mot de passe actuel est incorrect` (pas `401`, pour ne pas déconnecter la session en cours). Refuse aussi un nouveau mot de passe identique à l'actuel (`400`).
  - Enregistre le nouveau hash (`bcrypt`, 10 rounds) et renvoie `{ message: "Mot de passe modifié avec succès" }`. Le JWT déjà émis reste valide jusqu'à expiration ; l'ancien mot de passe ne permet plus de se connecter.
  - Les champs `motDePasseActuel` et `nouveauMotDePasse` sont masqués (`[REDACTED]`) dans le journal d'audit.

### Mot de passe oublié et réinitialisation par email

- **Pages publiques frontend** : `/mot-de-passe-oublie` (demande) et `/reinitialisation-mot-de-passe?token=...` (réinitialisation), liées depuis le lien **« Mot de passe oublié ? »** de `Login.tsx`.
- **`POST /auth/mot-de-passe-oublie`** (public, `@Throttle` anti force-brute) :
  - Corps `{ email, etablissementId? }` (`etablissementId` UUID utile si le même email existe dans plusieurs établissements).
  - **Anti-énumération** : renvoie toujours `200` avec `{ message: "Si un compte actif correspond à cette adresse, les instructions de réinitialisation ont été envoyées." }`, que le compte existe, soit inconnu ou désactivé. Aucun jeton n'est émis pour un compte inexistant ou désactivé.
  - **Lien** : `${APP_URL}/reinitialisation-mot-de-passe?token=...` contenant un JWT de **30 minutes** (`purpose: 'reset-password'`, `jti` unique, empreinte SHA-256 `fp` tronquée du hash bcrypt du mot de passe actuel). Ce jeton n'est **jamais** accepté comme jeton de session Bearer par `JwtAuthGuard` (`401`).
  - **Envoi email / repli développement** : si `SMTP_HOST` et `SMTP_FROM` sont définis, l'email est envoyé via Nodemailer (une erreur SMTP est journalisée en `warn` sans faire échouer la requête ni divulguer l'existence du compte). Sans SMTP configuré, aucun email ne part ; **uniquement hors production (`NODE_ENV !== 'production'`)**, la réponse inclut en plus `lienReinitialisation` (affiché dans un encadré « Mode développement » sur la page) pour permettre de tester le parcours sans serveur mail. En production sans SMTP, le lien n'est jamais renvoyé au client.
- **`POST /auth/reinitialiser-mot-de-passe`** (public, `@Throttle` anti force-brute) :
  - Corps `{ token, nouveauMotDePasse }` (`nouveauMotDePasse` ≥ 6 caractères). Renvoie `200` `{ message: "Mot de passe réinitialisé avec succès. Vous pouvez maintenant vous connecter." }` **sans jeton de session ni hash**.
  - **Jeton invalide, expiré, mal signé, de session classique (sans `purpose`), compte désactivé/supprimé** : `400` `Ce lien de réinitialisation est invalide ou a expiré` (pas `401`, donc la session courante du navigateur n'est pas déconnectée et le contrat d'erreur à 5 clés est respecté).
  - **Usage unique sans migration** : l'empreinte `fp` est comparée (`timingSafeEqual`) au hash du mot de passe actuel. Après la réinitialisation (ou tout changement de mot de passe ultérieur), `fp` ne correspond plus → **tous les liens précédemment émis** renvoient `400` `Ce lien de réinitialisation a déjà été utilisé ou n’est plus valide`.
  - `token` et `nouveauMotDePasse` sont masqués (`[REDACTED]`) dans `AuditLog`.

### Matricule automatique, admission et refus d'inscription élève

- **Création du dossier (`POST /eleve`, public pour l'inscription en ligne)** :
  - Le `matricule` n'est **plus figé à `"3350"`** : le serveur ignore toute valeur `matricule` ou `statutInscription` envoyée par le client et attribue automatiquement un matricule au format `MAT-<année>-<séquence sur 5 chiffres>` (ex. `MAT-2026-00001`), unique par couple **(établissement, année civile)**.
  - **Séquence concurrente sans migration** : l'allocation se fait dans une transaction interactive Prisma (`$transaction`) qui acquiert d'abord un verrou consultatif transactionnel PostgreSQL `pg_advisory_xact_lock(hashtextextended('eleve-matricule:<etablissementId>:<année>', 0))` (exécuté via `$executeRaw`, car la fonction renvoie `void`), puis lit la plus grande séquence numérique existante pour ce préfixe dans cet établissement. Les créations simultanées d'un même établissement sont sérialisées sans doublon ni trou de séquence, tandis que des établissements différents ont des séquences indépendantes.
  - Le compte `utilisateurId` doit exister, avoir le rôle `ELEVE` (`404` s'il est inconnu, `400` sinon) et ne pas déjà avoir de dossier élève (`409`). Les `classeId` et `parentId` éventuellement fournis doivent appartenir au même établissement que le compte élève (`400` sinon).
  - Le statut initial est **toujours `EN_ATTENTE`** (impossible de s'auto-inscrire). La page `/inscription` (`Inscription.tsx`) ne transmet plus de `matricule`, filtre les classes sur `/classe?etablissementId=...` et affiche le matricule attribué dans le message de confirmation.
- **Validation d'admission (`POST /eleve/:id/valider`, rôles `DIRECTEUR` et `SECRETAIRE`)** :
  - Corps `{ classeId }` (UUID obligatoire, classe du **même établissement** que l'élève et que le JWT, sinon `404`).
  - Passe le statut à `INSCRIT`, affecte `classeId`, efface `motifRefus` et **conserve le matricule automatique existant** (s'il est vide ou hérité de l'ancien `"3350"`, un nouveau matricule est alloué en transaction verrouillée).
  - Transition protégée contre les courses (`updateMany` conditionné à `statutInscription = EN_ATTENTE`) : une seconde validation ou une validation concurrente renvoie `400` (`5 clés` d'erreur habituelles). La réponse contient l'élève mis à jour, son `matricule` et un `message` en français.
- **Refus motivé d'admission (`POST /eleve/:id/refuser`, rôles `DIRECTEUR` et `SECRETAIRE`)** :
  - Corps `{ motif }` obligatoire (`@IsString @IsNotEmpty @MaxLength(1000)`). Un motif vide ou composé uniquement d'espaces renvoie `400` (« Le motif du refus est obligatoire »), le libellé des erreurs DTO étant en français (« Le motif du refus… »).
  - L'enum `StatutInscription` ne comportant pas `REFUSE`, le refus enregistre le statut **`NON_INSCRIT`** et le `motifRefus` nettoyé (`trim()`). Seule une demande `EN_ATTENTE` de l'établissement du JWT peut être refusée (`400` si déjà traitée, `404` si hors périmètre).
- **Périmètre établissement et sécurisation de `/eleve`** :
  - `GET /eleve` (tout utilisateur authentifié) filtre automatiquement sur `user.etablissementId` (pagination bornée : `limit` entre 1 et 100, `statutInscription` validé contre l'enum sinon `400`), `GET /eleve/:id` et `GET /eleve/user/:userId` renvoient `404` hors de l'établissement du JWT, et `GET /eleve/admissions` impose l'établissement du JWT même si un autre `etablissementId` est passé en requête.
  - `PATCH /eleve/:id` et `DELETE /eleve/:id` sont réservés à `DIRECTEUR` et `SECRETAIRE` ; `PATCH` ne modifie que `classeId` (du même établissement), `dateNaissance`, `lieuNaissance` et `sexe` — `matricule`, `utilisateurId`, `statutInscription` et `motifRefus` sont ignorés (impossible de contourner validation/refus par `PATCH`).
  - Toutes les réponses incluant `utilisateur` (et le parent dans `admissions`) utilisent une sélection explicite **sans `motDePasse`**.
- **Interface** : dans `DirectorDashboard` (onglet « Inscriptions & Admissions »), le refus passe par un champ « Motif du refus » obligatoire (plus de `window.prompt` facultatif) appelant `/refuser`, le matricule est affiché dans les détails et confirmé à la validation. Dans `/eleves` (`ListEleve.tsx`), le bouton « Valider Inscription » n'apparaît que pour `DIRECTEUR`/`SECRETAIRE` sur les dossiers `EN_ATTENTE` et appelle `POST /eleve/:id/valider` (avec un message guidant vers l'onglet Inscriptions si aucune classe n'est affectée), le filtre de statut `NON_INSCRIT` est corrigé et le motif de refus s'affiche.

### Import / export CSV des élèves

Les rôles `DIRECTEUR` et `SECRETAIRE` disposent de deux routes dédiées, strictement limitées à l'établissement du jeton (`user.etablissementId`) et documentées dans Swagger :

- **Export (`GET /eleve/export/csv`, `DIRECTEUR` / `SECRETAIRE`)** :
  - Paramètre de requête facultatif `classeId` : si fourni, il doit être un UUID (`400` sinon) correspondant à une classe de l'établissement du jeton (`404` sinon, y compris pour une classe d'un autre établissement).
  - Réponse `200` en `text/csv; charset=utf-8` avec en-tête `Content-Disposition: attachment; filename="eleves-tous.csv"` (ou `eleves-<nom-classe-assaini>.csv`), **BOM UTF-8** (compatible Excel) et séparateur `;` (retours `CRLF`).
  - Colonnes exportées : `matricule;nom;prenom;email;dateNaissance;lieuNaissance;sexe;telephone;classeId;classe;statutInscription`. Le mot de passe n'est jamais exporté.
  - **Protection anti-injection de formule tableur** : toute valeur commençant (après espaces initiaux) par `=`, `+`, `-` ou `@` est préfixée d'une apostrophe `'`. Les valeurs contenant `;`, `"` ou un retour à la ligne sont entre guillemets doubles (`""` pour échapper un guillemet).
- **Import (`POST /eleve/import/csv`, `DIRECTEUR` / `SECRETAIRE`, réponse `200`)** :
  - Requête `multipart/form-data` avec un seul champ fichier obligatoire nommé **`file`** (extension `.csv` ou type MIME CSV accepté, **2 Mo maximum** — au-delà `413` de Multer, sinon `400` —, **1000 lignes de données maximum**).
  - Séparateur détecté automatiquement (`;` ou `,`), encodage UTF-8 (avec ou sans BOM), guillemets CSV et retours à la ligne à l'intérieur des champs entre guillemets gérés.
  - En-têtes de colonnes insensibles à la casse et aux accents/traits d'union, avec alias courants (`mail`/`courriel` pour `email`, `date de naissance`/`naissance`, `lieu de naissance`, `genre`, `tel`, `nom classe`/`libelle classe`, etc.). Colonnes obligatoires : `nom`, `prenom`, `email` (sinon `400` global sans rien écrire).
  - Colonnes facultatives : `dateNaissance` (`AAAA-MM-JJ` ou `JJ/MM/AAAA`, date réellement valide vérifiée, ex. `31/02` rejeté), `lieuNaissance`, `sexe` (`M` ou `F`, `Masculin`/`Féminin` acceptés), `telephone` (max 20 caractères), et affectation de classe par `classeId` (UUID d'une classe de l'établissement) **ou** `classe` (nom exact de la classe dans l'établissement, insensible à la casse).
  - **Priorité de `?classeId=`** : si le paramètre de requête `classeId` est fourni (`400` si non UUID, `404` si classe hors établissement), il s'applique à **toutes** les lignes et prime sur les colonnes `classeId`/`classe` du fichier. Sans classe (ni query ni colonne valide), l'élève est créé sans classe avec le statut `EN_ATTENTE` ; avec classe, il est directement `INSCRIT`.
  - **Sécurité métier** : les colonnes `matricule` et `statutInscription` du CSV sont **volontairement ignorées** — le matricule est attribué automatiquement via la séquence verrouillée `MAT-<année>-<séquence>` et le statut est déduit de l'affectation à une classe.
  - **Atomicité par ligne et erreurs détaillées** : chaque ligne valide est exécutée dans sa propre transaction `$transaction` (création du compte `Utilisateur` `ELEVE` actif + du dossier `Eleve`). Un mot de passe initial aléatoire fort est généré et stocké uniquement sous forme de hash `bcrypt` (jamais renvoyé dans la réponse). Le doublon d'email est contrôlé en **insensible à la casse** dans l'établissement (un compte d'un autre rôle — parent, enseignant… — avec le même email bloque aussi la création pour éviter les collisions).
  - Réponse `200` : `{ "importes": <nombre>, "erreurs": [{ "ligne": <numéro physique 1-based dans le CSV>, "message": "<raison en français>" }] }`. Une ligne en échec (doublon, date invalide, classe inconnue, violation d'unicité `P2002`, etc.) est annulée sans bloquer les lignes suivantes ni laisser de compte orphelin ; aucune erreur technique Prisma brute n'est renvoyée. Tous les imports réussis (`2xx`) sont tracés dans le journal d'audit.
- **Interface (`/eleves`, `ListEleve.tsx`)** :
  - Pour `DIRECTEUR` et `SECRETAIRE`, une barre d'actions propose **« Exporter CSV »** (respecte le filtre de classe actif `classeFilter` ; téléchargement navigateur via `telechargerFichier` qui joint le jeton Bearer et reprend le nom du serveur dans `Content-Disposition`) et **« Importer CSV »** (sélection d'un fichier `.csv` + classe de destination facultative via `upload` avec `FormData` clé `file`).
  - Le bilan affiche le nombre d'élèves importés et la liste des erreurs par ligne (`Ligne X : message`) ; la liste des élèves se recharge automatiquement après un import ayant créé au moins un élève.

### Liste, recherche et filtres du personnel

La « liste et recherche du personnel » couvre à la fois l'API `GET /utilisateur` et la liste **Membres du personnel** de l'écran direction (**Gestion du personnel**).

- **API `GET /utilisateur` (`DIRECTEUR`, `SECRETAIRE`, `COMPTABLE`)** :
  - Toujours limitée à l'`etablissementId` du jeton JWT (tout paramètre `etablissementId` de la requête est ignoré) et **sans jamais renvoyer `motDePasse`**. Renvoie un tableau JSON trié par `createdAt` décroissant (non paginé), incluant un résumé `etablissement`.
  - **Filtres cumulables** (`QueryUtilisateurDto`, validés et transformés par `class-validator` / `class-transformer`, paramètres invalides → `400` au contrat d'erreur à 5 clés) :
    | Paramètre | Type / format | Règle appliquée |
    | --- | --- | --- |
    | `search` | chaîne (max 100 caractères) | Espaces de bord retirés (`trim()`). Recherche partielle (`contains`) **insensible à la casse** (`mode: 'insensitive'`) sur `nom`, `prenom`, `email` **ou** `telephone` (`OR` entre ces quatre champs). |
    | `role` | un `RoleUtilisateur` (`DIRECTEUR`, `SECRETAIRE`, `COMPTABLE`, `PROFESSEUR`, `ELEVE`, `PARENT`) | Filtre sur un seul rôle (`400` si la valeur n'appartient pas à l'enum). |
    | `roles` | liste de rôles séparés par des virgules (ex. `PROFESSEUR,SECRETAIRE,COMPTABLE`) | Découpé sur `,`, segments nettoyés et segments vides ignorés. **Prioritaire sur `role`** dès qu'il contient au moins un rôle (`role IN (...)`). Un paramètre `roles` vide ou composé uniquement de virgules est ignoré. |
    | `actif` | `true` ou `false` | `true` → comptes actifs uniquement, `false` → comptes désactivés uniquement. |
  - Exemple : `GET /utilisateur?roles=PROFESSEUR,SECRETAIRE,COMPTABLE&actif=true&search=rakoto`.
- **Interface direction — section « Membres du personnel » (`DirectorDashboard.tsx`)** :
  - **Périmètre affiché** : seuls les membres du personnel (`PROFESSEUR`, `SECRETAIRE`, `COMPTABLE`) issus de `/utilisateur` sont listés comme « Membres du personnel » (les élèves et parents ne polluent plus cette liste).
  - **Recherche instantanée côté client** (sans requête réseau à chaque frappe) : insensible à la **casse** et aux **accents** (normalisation NFD sans diacritiques, minuscules, `trim`). La sous-chaîne cherchée est comparée au nom complet (dans l'ordre affiché « prénom nom » et dans l'ordre « nom prénom »), au nom, au prénom, à l'email et au téléphone.
  - **Filtres combinables** : filtre par rôle (`Tout le personnel` par défaut, ou un rôle précis parmi `Professeur`, `Secrétaire`, `Comptable`) et filtre par statut (`Tous` par défaut, `Actif` ou `Inactif` selon `actif !== false`).
  - **Retour utilisateur et accessibilité** : compteur de résultats affichant « N sur M membres » annoncé aux lecteurs d'écran (`aria-live="polite"`), téléphone affiché lorsqu'il est renseigné, badge `Actif` / `Désactivé` et bascule d'activation conservés.
  - **États vides et réinitialisation** : message distinct selon qu'aucun membre du personnel n'existe ou qu'aucun résultat ne correspond aux critères ; bouton **« Réinitialiser les filtres »** présent dans la barre de filtres (dès qu'un filtre ou une recherche est actif) et dans l'état vide filtré. Après un ajout réussi de personnel (`/auth/register` puis création du profil), les filtres et la recherche sont réinitialisés pour que la nouvelle carte soit visible.

### Pointage des professeurs et auto-pointage

Le module `/pointage` gère les présences des enseignants (arrivée, départ, statut `PRESENT` / `ABSENT` / `RETARD` et historique) et l'auto-pointage par les professeurs. Le modèle Prisma `Pointage` impose une **contrainte d'unicité `(professeurId, datePointage)`** (un seul pointage par professeur et par jour) ainsi qu'un index sur `datePointage` (migration `20270101090000_pointage_unique_professeur_jour`).

- **Normalisation des dates et heures (UTC)** :
  - `datePointage` (`@db.Date`) est stockée et renvoyée à `YYYY-MM-DDT00:00:00.000Z` (jour civil UTC).
  - `heureArrivee` et `heureDepart` (`@db.Time`) sont normalisées sur la date de référence `1970-01-01THH:mm:ss.000Z` (entrées acceptées : `HH:mm`, `HH:mm:ss` ou datetime ISO). Le frontend formate l'affichage directement par extraction `slice(0, 10)` et `slice(11, 16)` sans conversion de fuseau local.
- **Calcul du statut (`PRESENT`, `ABSENT`, `RETARD`)** :
  - L'heure limite d'arrivée se lit dans `POINTAGE_HEURE_LIMITE_ARRIVEE` (format `HH:mm` ou `HH:mm:ss` **UTC**, défaut **`07:30`** ; valeur absente ou invalide → `07:30`).
  - Ordre de priorité : `ABSENT` explicitement fourni est toujours respecté → sinon arrivée **strictement postérieure** à l'heure limite ⇒ `RETARD` → sinon statut fourni s'il existe → sinon `PRESENT` (par défaut). Lors d'une modification (`PATCH`), le statut est recalculé sur les heures résultantes selon la même règle.
- **Auto-pointage du professeur connecté (rôle `PROFESSEUR` uniquement, `200`)** :
  | Route | Règles métier et codes d'erreur |
  | --- | --- |
  | `POST /pointage/moi/arrivee` | Enregistre l'heure serveur UTC du jour pour le professeur authentifié, statut calculé (`PRESENT` ou `RETARD`). Renvoie `409` si **une ligne de pointage existe déjà pour ce jour** (même sans heure d'arrivée, ex. créée en `ABSENT` par la direction) et gère le conflit de course concurrente (`P2002` → `409`). |
  | `POST /pointage/moi/depart` | Renseigne l'heure serveur UTC de départ sur le pointage du jour : **`404`** si aucune arrivée n'a été pointée aujourd'hui ; **`400`** si l'heure de départ est déjà saisie ou est antérieure à l'heure d'arrivée. Conserve le statut existant. |
  | `GET /pointage/moi` | Historique personnel paginé (`{ data, total, page, limit, totalPages }`), limité aux pointages du professeur connecté (impossible de lire ceux d'un collègue), avec les mêmes filtres de date et de statut que `GET /pointage`. |
- **Gestion par la direction et le secrétariat (`DIRECTEUR` et `SECRETAIRE`, sauf suppression)** :
  | Route | Accès et règles appliquées |
  | --- | --- |
  | `POST /pointage` | `DIRECTEUR`, `SECRETAIRE`. Corps `{ professeurId (UUID), datePointage (YYYY-MM-DD), heureArrivee?, heureDepart?, statut? }`. Le professeur doit exister, avoir le rôle `PROFESSEUR` et appartenir à l'établissement du JWT (`404` sinon). `heureDepart < heureArrivee` → **`400`** `L’heure de départ doit être postérieure ou égale à l’heure d’arrivée` (vérifié **avant** le contrôle de doublon). Doublon `(professeurId, datePointage)` → `409`. |
  | `GET /pointage` | `DIRECTEUR`, `SECRETAIRE`. Liste paginée limitée à l'établissement du JWT (`professeur` joint sans `motDePasse`). Filtres : `date` (`YYYY-MM-DD`, **prioritaire** sur la plage), `dateDebut` / `dateFin` (incluses, `dateDebut > dateFin` → `400`), `professeurId` (UUID), `statut` (`PRESENT`/`ABSENT`/`RETARD`), `page` (≥ 1, défaut `1`), `limit` (1 à 100, défaut `20`). |
  | `GET /pointage/professeur/:professeurId` | `DIRECTEUR`, `SECRETAIRE`. Historique paginé d'un professeur de l'établissement du JWT (`400` si UUID invalide, `404` s'il est inconnu, non professeur ou hors établissement), mêmes filtres de date et de statut. |
  | `GET /pointage/:id` | `DIRECTEUR`, `SECRETAIRE` pour tout pointage de leur établissement ; `PROFESSEUR` pour **son propre** pointage uniquement (`404` sinon, y compris cross-établissement ; `400` si UUID invalide). |
  | `PATCH /pointage/:id` | `DIRECTEUR`, `SECRETAIRE`. Modifie `datePointage`, `heureArrivee`, `heureDepart` ou `statut` (passer `null` sur `heureArrivee` ou `heureDepart` efface l'heure en base ; `professeurId` n'est pas modifiable). `heureDepart < heureArrivee` → `400`, changement de `datePointage` en doublon → `409`. |
  | `DELETE /pointage/:id` | **`DIRECTEUR` uniquement** (`403` pour `SECRETAIRE`). Supprime le pointage (`404` si introuvable ou hors établissement). |
- **Contrat d'erreur et audit** : toutes les erreurs (`400`, `401`, `403`, `404`, `409`) respectent le contrat JSON à exactement 5 clés `{ statusCode, message, error, timestamp, path }`. Les écritures réussies (`POST`/`PATCH`/`DELETE` en `2xx`) sont tracées dans `AuditLog`.
- **Interface frontend `/pointage` (`Pointage.tsx`)** :
  - Route accessible aux seuls rôles `PROFESSEUR`, `SECRETAIRE` et `DIRECTEUR` (tout autre rôle connecté est redirigé vers `/`). Lien **« Pointage »** présent dans la `NavBar` et dans la barre latérale du directeur sous « Gestion du personnel » ; lien **« Retour au tableau de bord »** en pied de vue.
  - **Vue professeur (`PROFESSEUR`)** : cartes du pointage du jour (statut, heure d'arrivée, heure de départ, chargé via `GET /pointage/moi?date=<jour>&limit=1`), bouton **« Pointer mon arrivée »** désactivé dès qu'un pointage du jour existe et bouton **« Pointer mon départ »** désactivé tant que l'arrivée est absente ou le départ déjà pointé. Après un pointage réussi, l'état du jour est mis à jour immédiatement avec la réponse du serveur et l'historique est rechargé. Historique personnel paginé (10 lignes par page) filtrable par période (`dateDebut` / `dateFin`) et par statut, avec réinitialisation des filtres et gestion des états vides / erreurs en français.
  - **Vue gestion (`SECRETAIRE` et `DIRECTEUR`)** : formulaire de création de pointage (liste déroulante alimentée par `GET /utilisateur?role=PROFESSEUR`, date du jour par défaut, heures et statut facultatifs), filtres par professeur, statut et période (`dateDebut` / `dateFin`), tableau paginé (10 lignes par page) avec édition en ligne (envoi de `null` pour vider une heure) et suppression réservée au `DIRECTEUR` confirmée en deux clics en ligne (sans `window.confirm`).

## Gestion des erreurs

Toutes les erreurs HTTP de l'API (routes REST) passent par un filtre global enregistré via `APP_FILTER` (`GlobalHttpExceptionFilter` dans `backend/src/common/filters/http-exception.filter.ts`). Elles respectent le schéma OpenAPI `ApiErrorResponseDto` avec **exactement 5 champs** :

```json
{
  "statusCode": 400,
  "message": [
    "L’adresse email doit être une adresse email valide",
    "Le mot de passe ne doit pas être vide"
  ],
  "error": "Bad Request",
  "timestamp": "2026-12-28T10:30:00.000Z",
  "path": "/auth/login"
}
```

- `message` est une **chaîne** (erreur métier ou technique traduite) ou un **tableau de chaînes dédupliquées** (erreurs de validation `class-validator`), toujours en **français**. Les messages métier explicites levés par les services (`ConflictException`, `NotFoundException`, `ForbiddenException`…) sont conservés.
- `error` contient le libellé HTTP standard (`Bad Request`, `Unauthorized`, `Conflict`…). Ce contrat est aussi celui lu par le client frontend (`frontend/src/services/erreurs.ts`).
- `path` reprend l'URL demandée (`originalUrl`) et `timestamp` est un horodatage ISO 8601.

| Statut | Cas couverts |
| --- | --- |
| `400 Bad Request` | Validation DTO (`whitelist: true`, `transform: true`), corps JSON syntaxiquement invalide, paramètre d'URL mal encodé, erreur Prisma de format ou de valeur (`P2023`, `P2000`, `P2005`–`P2007`, `PrismaClientValidationError`), requête d'upload multipart invalide (Multer hors taille de fichier). |
| `401 Unauthorized` | Jeton JWT absent (`Token manquant`), invalide ou expiré, identifiants de connexion incorrects. |
| `403 Forbidden` | Rôle insuffisant (`RolesGuard`) ou action interdite par la politique métier. |
| `404 Not Found` | Route inconnue (`La ressource demandée est introuvable (GET /…)`), ressource métier inexistante ou erreur Prisma `P2001` / `P2025`. |
| `409 Conflict` | Doublon ou conflit métier (ex. email déjà inscrit), contraintes Prisma `P2002` (unicité), `P2003` (clé étrangère), `P2014` (relation requise) ou `P2034` (écriture concurrente). |
| `413 Payload Too Large` | Corps JSON supérieur à la limite `body-parser` (100 ko par défaut) et fichiers dépassant la taille maximale (`MulterError` `LIMIT_FILE_SIZE`). |
| `415 Unsupported Media Type` | Encodage ou charset du corps non pris en charge. |
| `422 Unprocessable Entity` | Règles métier refusant des données syntaxiquement valides (`UnprocessableEntityException`). |
| `429 Too Many Requests` | Limitation de débit `@nestjs/throttler` (message français + en-tête **`Retry-After`** conservé en secondes). |
| `500 Internal Server Error` | Toute erreur non maîtrisée ou `5xx` : message générique `Une erreur interne est survenue. Veuillez réessayer plus tard.` |

> **Sécurité des erreurs `5xx`** : le détail technique (stack trace, requêtes SQL, messages de connexion PostgreSQL, codes Prisma non mappés comme `P1001`) n'est **jamais** renvoyé au client ; il est uniquement journalisé côté serveur via `Logger.error`. Les erreurs renvoyées par `body-parser` ne divulguent pas non plus le contenu brut de la requête. Les contextes non HTTP (WebSocket `/messagerie`, RPC) ne sont pas affectés par la sérialisation HTTP : pour Socket.io, le filtre conserve le comportement natif `BaseWsExceptionFilter` (`emit('exception', …)`).

## Journalisation et corrélation

Le backend journalise au format **JSON structuré** via **`nestjs-pino` / `pino-http`** (`LoggingModule` dans `backend/src/common/logging/`). En production et en développement lancé via `main.ts`, le logger Nest est remplacé par Pino (`NestFactory.create(..., { bufferLogs: true })` puis `app.useLogger(app.get(Logger))`) : tous les `Logger` de NestJS produisent des lignes JSON exploitables par un agrégateur (Loki, ELK, Datadog…).

### En-tête `X-Request-Id` (corrélation)

- **Chaque réponse HTTP** possède un en-tête `X-Request-Id` (succès `2xx`, erreurs `4xx`, `429`, `5xx`).
- Si le client envoie un en-tête entrant `x-request-id` **sûr** (1 à 128 caractères parmi `A-Z a-z 0-9 . _ : -`), il est **repris** pour faciliter le suivi de bout en bout depuis le frontend ou un reverse proxy. Sinon (caractères spéciaux, espaces, longueur excessive), un **UUID v4** est généré côté serveur.
- `X-Request-Id` est inclus dans `allowedHeaders` et `exposedHeaders` de la configuration CORS : le frontend peut donc l'envoyer et le lire sur une origine différente.
- Côté serveur, l'identifiant est disponible partout dans la requête via `getRequestId()` (`backend/src/common/logging/request-context.ts`, basé sur `AsyncLocalStorage`), même dans les services ou le filtre d'exceptions sans recevoir `req`.

### Contenu des journaux et confidentialité

- **Logs de requête HTTP automatiques** : une ligne à la fin de chaque requête avec `reqId`, `req: { id, method, url }` (**sans la query string** ni les en-têtes), `res: { statusCode }` et `responseTime`. Niveau automatique : `info` pour les succès, `warn` pour les `4xx`, `error` pour les `5xx`. Les assets de Swagger (`/api`, `/api/...`, `/api-json`) et `/favicon.ico` sont exclus de ce log automatique.
- **Logs applicatifs** : dans le contexte d'une requête, chaque ligne émise via un `Logger` Nest ou `PinoLogger` contient automatiquement `reqId` et `context` (nom de la classe). Les erreurs `5xx` du filtre global incluent en plus `[requête <requestId>]` dans le message serveur, **sans modifier** le contrat JSON à 5 clés renvoyé au client.
- **Masquage des secrets (`redact`)** : les champs `motDePasse`, `motDePasseActuel`, `nouveauMotDePasse`, `password`, `token`, `accessToken`, `refreshToken`, `secret`, `jwtSecret` (jusqu'à 6 niveaux d'imbrication) ainsi que les en-têtes `authorization` et `cookie` sont remplacés par `"[REDACTED]"`.
- **Niveau global** : variable `LOG_LEVEL` (`fatal`, `error`, `warn`, `info`, `debug`, `trace`, `silent`). Par défaut `info`, ou `silent` lorsque `NODE_ENV=test` pour garder la sortie des tests lisible.

Exemple de ligne de log de fin de requête :

```json
{"level":30,"time":1767000000000,"reqId":"corr-123","req":{"id":"corr-123","method":"GET","url":"/eleve"},"res":{"statusCode":200},"responseTime":8,"msg":"request completed"}
```

> **Lecture formatée en développement (optionnel)** : les logs sont écrits en JSON brut sur la sortie standard. Pour les colorer en local sans ajouter de dépendance de production, on peut utiliser `npx pino-pretty` à la demande : `npm run start:dev --workspace=backend | npx pino-pretty`.

## Journal d'audit (AuditLog)

En complément des logs techniques Pino, EduGest conserve un **journal d'audit métier persistant en base PostgreSQL** (table `audit_log`, modèle Prisma `AuditLog`).

### Écriture automatique transversale

- `AuditLogInterceptor` est enregistré globalement (`APP_INTERCEPTOR` dans `PkgPersistenceModule`).
- **Périmètre tracé** : uniquement les contextes **HTTP** dont la méthode est `POST`, `PUT`, `PATCH` ou `DELETE` et dont la réponse est un succès **`2xx`** (`200`, `201`, `204`…). Les lectures (`GET`), les erreurs métier (`4xx`, `5xx`, exceptions) et les routes `/audit-log` ne génèrent pas d'entrée automatique.
- **Exclusion explicite** : le décorateur `@SkipAuditLog()` (exporté par `audit-log.interceptor.ts`) exclut une route ou un contrôleur de l'audit automatique.
- **Contenu enregistré** :
  - `action` : méthode HTTP et gabarit de route (ex. `POST /niveau`, `PATCH /niveau/:id`, max 100 caractères) ;
  - `entite` : nom du contrôleur sans le suffixe `Controller` (ex. `Niveau`, `Eleve`), sinon premier segment de l'URL (max 50 caractères) ;
  - `entiteId` : UUID de l'entité concernée (`params.id` prioritaire, sinon `resultat.id` ou `resultat.utilisateur.id` si ce sont des UUID valides), sinon `null` ;
  - `utilisateurId` : `sub` du JWT vérifié comme existant en base ; pour les routes publiques (`login`, `register`), l'identifiant de l'utilisateur retourné ; sinon `null` (évite toute violation de clé étrangère) ;
  - `ipAdresse` : adresse IP de la requête ; `dateAction` : horodatage automatique ;
  - `nouvelleValeur` : corps de la requête **sanitisé et borné**, ou `{ methode, query, params }` si le corps est vide. **La réponse métier n'est jamais copiée** : un jeton `accessToken` retourné par `/auth/login` ou `/auth/register` n'est donc jamais persisté.
- **Confidentialité et bornes** : toute clé correspondant à `motDePasse`, `password`, `token`, `accessToken`, `refreshToken`, `secret`, `jwtSecret`, `Authorization`, `Cookie`, `apiKey` (insensible à la casse, aux `_`, `-`, `.` et espaces) est remplacée par `"[REDACTED]"` à toute profondeur. Chaînes limitées à 500 caractères, profondeur à 5 niveaux, objets à 50 clés, tableaux à 50 éléments, JSON total borné à 16 Ko ; références circulaires, `Date`, `bigint`, `Buffer` et `NaN` gérés sans erreur.
- **Fiabilité non bloquante** : l'écriture est attendue avant l'envoi de la réponse HTTP (pour qu'un test ou client puisse lire l'audit juste après le succès), mais toute erreur de persistance de l'audit est capturée et journalisée en `warn` — **elle ne fait jamais échouer ni modifier la réponse métier**.

### Consultation et sécurisation du journal

- **Réservé au rôle `DIRECTEUR`** (`@Roles(RoleUtilisateur.DIRECTEUR)` au niveau du contrôleur) : `401` sans jeton valide, `403` pour tout autre rôle.
- **Isolation par établissement** : `AuditLog` n'a pas de colonne `etablissementId` ; le filtrage passe par la relation `utilisateur: { is: { etablissementId } }`.
  - `GET /audit-log` ne renvoie que les entrées des utilisateurs de l'établissement du directeur (tri `dateAction` décroissant, 500 entrées max).
  - Filtres optionnels : `action` et `entite` (recherche partielle insensible à la casse), `utilisateurId` (UUID validé), `dateDebut` et `dateFin` (dates ISO 8601 validées, période cohérente sinon `400`).
  - `GET /audit-log/:id` renvoie `400` si l'UUID est invalide et `404` si l'entrée n'existe pas ou appartient à un utilisateur d'un autre établissement (ou est orpheline sans utilisateur).
- **Immuabilité** : les méthodes `PATCH` et `DELETE` sur `/audit-log/:id` ont été supprimées (elles renvoient `404`) ainsi que `AuditLogService.update`/`remove` et `UpdateAuditLogDto`. Une entrée d'audit ne peut plus être modifiée ni effacée via l'API.
- **Données utilisateur sûres** : la relation `utilisateur` est systématiquement incluse via une projection limitée à `id, nom, prenom, email, role, etablissementId` — le mot de passe haché n'est **jamais** renvoyé.
- `POST /audit-log` (création manuelle d'une note d'audit par le directeur) force `utilisateurId` à l'utilisateur connecté et `ipAdresse` à l'IP de la requête, masque également les secrets des valeurs fournies et n'est pas dupliqué par l'intercepteur.

## Principaux endpoints de l'API

L'API REST n'utilise **pas** de préfixe global `/api` (ce préfixe est réservé à Swagger). Toutes les routes ci-dessous sont à la racine du backend (`http://localhost:3000` en dev, domaine du reverse proxy en prod).

Documentation interactive complète : **`/api`** (Swagger UI). Pour tester une route protégée : se connecter via `POST /auth/login`, copier le champ `accessToken` de la réponse, puis cliquer sur **Authorize** dans Swagger et le coller.

| Domaine | Préfixes / exemples d'endpoints |
| --- | --- |
| Authentification | `POST /auth/login`, `POST /auth/register`, `POST /auth/token`, `POST /auth/mot-de-passe-oublie`, `POST /auth/reinitialiser-mot-de-passe` (publics), `GET /auth/profile`, `PATCH /auth/profile`, `PATCH /auth/password` |
| Utilisateurs & profils | `/utilisateur` (protégé, scopé établissement, filtres `search`/`role`/`roles`/`actif` sur `GET /utilisateur`, `PATCH /utilisateur/:id/statut`), `/eleve` (inscription publique à matricule auto, `POST /eleve/:id/valider`, `POST /eleve/:id/refuser`, `GET /eleve/export/csv` et `POST /eleve/import/csv` pour `DIRECTEUR`/`SECRETAIRE`), `/parent` |
| Pointage du personnel | `POST /pointage/moi/arrivee` et `POST /pointage/moi/depart` (`PROFESSEUR`), `GET /pointage/moi` (`PROFESSEUR`), `GET /pointage/professeur/:professeurId` (`DIRECTEUR`/`SECRETAIRE`), `GET /pointage` et `POST /pointage` (`DIRECTEUR`/`SECRETAIRE`), `GET /pointage/:id` (dont `PROFESSEUR` pour le sien), `PATCH /pointage/:id` (`DIRECTEUR`/`SECRETAIRE`), `DELETE /pointage/:id` (`DIRECTEUR`) |
| Structure scolaire | `/etablissement`, `/niveau`, `/classe`, `/matiere`, `/professeur-matiere`, `/emploi-du-temps` |
| Pédagogie & évaluations | `/cours`, `/cours-media` (upload MinIO), `/evaluation`, `/note`, `/parametre-notation`, `/bulletin`, `/bulletin-detail` |
| Finance & paiements | `/transaction-financiere`, `/api-mvola`, `/api-orange-money` |
| Communication | `/communication` (annonces), `/message`, `/discussion`, `/discussion-membre`, `/service-email` |
| Clubs & événements | `/club-evenement`, `/club-evenement-membre`, `/club-evenement-organisateur`, `/activite`, `/fourniture` |
| Pilotage & transverse | `/dashboard`, `/reporting`, `/audit-log`, `/service-min-io-s3` |
| Racine | `GET /` (message de l'API, soumis au jeton JWT — renvoie `401` sans token) |

## Temps réel (Socket.io)

La messagerie instantanée et les notifications utilisent **Socket.io** sur le namespace **`/messagerie`** :

- **URL de connexion en dev** : `http://localhost:3000/messagerie` (transport WebSocket/polling standard sur `/socket.io/`).
- **Authentification** : jeton JWT transmis à la connexion (géré côté frontend par le client de messagerie).
- **Fonctionnalités** : discussions privées et de groupe, membres, envoi/réception de messages en direct, notifications push des annonces.
- En production, le reverse proxy Nginx transmet `/socket.io/` au backend avec les en-têtes `Upgrade` et `Connection` et des timeouts longs (`3600s`).

## Scripts npm

À exécuter depuis la **racine** du dépôt. Les scripts utilitaires sont documentés en détail dans **[install.md](install.md#8-référence-complète-des-scripts-npm)**.

| Commande racine | Équivalent / description |
| --- | --- |
| `npm run start` / `npm run start:dev` | Démarre l'API NestJS (simple / mode watch, port 3000, Swagger `/api`) — délègue à `backend` |
| `npm run build` / `npm run build:backend` / `npm run build:frontend` | Compile le backend **et** le frontend / backend seul / frontend seul |
| `npm run start:prod` | Lance `backend/dist/main.js` (après `npm run build:backend`) |
| `npm run frontend:dev` | Lance Vite (`npm run dev --workspace=frontend`, port 5173) |
| `npm run lint` / `npm run lint:all` | ESLint backend (`lint:ci`) + oxlint frontend |
| `npm run format` / `npm run format:check` | Formate / vérifie le formatage Prettier (backend + `prisma`) |
| `npm run prisma:generate` | Génère Prisma Client |
| `npm run prisma:migrate` / `npm run prisma:migrate:deploy` | `prisma migrate dev` / `prisma migrate deploy` sur `prisma/schema.prisma` |
| `npm run prisma:db:push` / `npm run prisma:studio` | `prisma db push` / interface Prisma Studio |
| `npm run db:seed` (ou `npm run prisma:seed`) | Seed de référence et de démonstration idempotent (`prisma/seed.ts`) |
| `npm run db:backup` / `npm run db:restore` | Sauvegarde / restauration compressée de PostgreSQL (voir `docs/sauvegardes.md`) |
| `npm run docker:up` / `npm run docker:down` | Démarre / arrête `docker-compose.yml` |
| `npm run docker:prod:up` / `npm run docker:prod:down` | Stack `docker-compose.prod.yml` complète (avec profil `backup`) |
| `npm test` / `npm run test:cov` | Tests unitaires backend / couverture backend |
| `npm run test:e2e` | Tests end-to-end backend sur PostgreSQL réel |
| `npm run test:frontend` / `npm run test:frontend:cov` | Tests frontend Vitest / couverture frontend |
| `npm run test:all` | Enchaîne tests unitaires backend, e2e et frontend |
| `npm run coverage:check` | Vérifie les seuils de couverture backend et frontend (CI) |

## Tests et couverture

- **Backend unitaire** : `npm test` — suites Jest couvrant contrôleurs, services, gardes, filtre d'exception global (`http-exception.filter.spec.ts`) et logique métier.
- **Backend e2e** : `npm run test:e2e` — nécessite PostgreSQL démarré et `DATABASE_URL` valide ; couvre les parcours clés, la sécurité HTTP (`securite.e2e-spec.ts`, dont le `429` et `Retry-After`) et la normalisation des erreurs (`erreurs.e2e-spec.ts` : 400/401/403/404/409/413, JSON malformé, `P2023`, format à 5 clés) ; utilise des données préfixées `E2E-` / `e2e-` nettoyées après exécution.
- **Frontend** : `npm run test:frontend` — tests de composants, pages et hooks avec Vitest et Testing Library (seuils de couverture configurés).
- **CI** : `.github/workflows/ci.yml` exécute le lint, les builds, les tests avec couverture (seuils globaux backend : statements 70 %, branches 60 %, fonctions 42 %, lignes 70 %) et les tests frontend.

## Dépannage

**`Error: JWT_SECRET is required` ou erreurs 401 au démarrage**
Vérifiez que `.env` existe à la racine et contient un `JWT_SECRET` non vide. Le fichier `.env` n'est pas copié dans l'image Docker : en conteneur, passez les variables via `environment` du compose (déjà configuré).

**`PrismaClientInitializationError` / `Can't reach database server`**
- Vérifiez que PostgreSQL tourne : `docker compose ps postgres` ou `pg_isready -h localhost -p 5432`.
- En local hors Docker, `DATABASE_URL` doit pointer vers `localhost` ; dans `docker-compose.yml`, le backend utilise l'hôte `postgres` (pas `localhost`).
- Vérifiez que le mot de passe dans `DATABASE_URL` correspond à `POSTGRES_PASSWORD` (attention : modifier `POSTGRES_PASSWORD` après le premier démarrage ne change pas le mot de passe du volume déjà initialisé).

**Migrations en attente ou schéma désynchronisé (`The column ... does not exist`)**
Appliquez les migrations : `npx prisma migrate deploy --schema=prisma/schema.prisma`, puis regénérez le client : `npx prisma generate --schema=prisma/schema.prisma`.

**Port déjà utilisé (`EADDRINUSE: address already in use :::3000` ou `5173`)**
Arrêtez le processus qui occupe le port (`lsof -i :3000`) ou changez `PORT` (backend) / `--port` (frontend Vite).

**Erreurs CORS depuis le frontend**
En développement, CORS n'autorise que les origines Vite locales (`localhost` / `127.0.0.1` ports `5173` et `4173`) et `APP_URL` (modifiable via `CORS_ORIGIN`). En production, définissez `CORS_ORIGIN` avec l'origine exacte du frontend (ex. `https://ecole.example.com`, sans `/` final) ou `APP_URL`. Si le frontend et l'API passent par le même domaine via le reverse proxy Nginx, laissez `VITE_API_URL` vide au build : les requêtes sont alors same-origin.

**`HTTP 400` (`Le corps de la requête JSON est malformé ou invalide.`) ou `HTTP 413`**
Vérifiez que le corps envoyé est un JSON valide avec `Content-Type: application/json` (sans virgule finale ni guillemets simples). Un corps JSON de plus de 100 ko (limite par défaut de `express.json()`) renvoie `413 Payload Too Large` : pour les fichiers, utilisez l'envoi `multipart/form-data` prévu par l'endpoint concerné.

**Uploads ou liens de fichiers MinIO inaccessibles depuis le navigateur**
Le backend joint MinIO via `MINIO_ENDPOINT:9000` (nom interne Docker), mais le navigateur a besoin d'une URL publique : réglez `MINIO_PUBLIC_URL=http://localhost:9000/<bucket>` (et publiez le port `9000`). Sans `SMTP_HOST` ou `SMTP_FROM`, l'envoi d'emails est volontairement inactif (aucune erreur bloquante) ; hors production, le lien de réinitialisation de mot de passe est alors renvoyé directement dans la réponse de `POST /auth/mot-de-passe-oublie` et affiché sur la page `/mot-de-passe-oublie`.

**Rechargement à chaud du backend lent ou inactif sous Docker**
`docker-compose.yml` configure `CHOKIDAR_USEPOLLING=true` et `WATCHPACK_POLLING=true` et utilise l'étape `builder` du Dockerfile. Après modification de `package.json` ou du lockfile, reconstruisez : `docker compose up -d --build backend`.

## Structure du dépôt

```text
.
├── backend/                  # API NestJS
│   ├── src/
│   │   ├── modules/          # 9 packages métier (auth, utilisateurs, structure, pédagogie, finance, communication, clubs, services…)
│   │   ├── common/           # Filtres d'erreurs (filters/), sécurité (security/), validation DTO (validation/), Swagger (swagger/)
│   │   ├── prisma/           # Module et service Prisma
│   │   ├── storage/          # Intégration MinIO / S3
│   │   ├── app.module.ts     # Gardes globales (throttler, JWT, rôles), filtre global d'erreurs (APP_FILTER), imports
│   │   └── main.ts           # Bootstrap HTTP, ValidationPipe, sécurité HTTP (Helmet/CORS), Swagger
│   ├── test/                 # Tests e2e (Jest + Supertest : parcours, sécurité, erreurs)
│   └── Dockerfile            # Image multi-stage (builder / runner non-root)
├── frontend/                 # Application React + Vite
│   ├── src/
│   │   ├── pages/            # Écrans par domaine et par rôle
│   │   ├── components/       # Composants réutilisables
│   │   ├── hooks/            # Hooks (authentification, données…)
│   │   ├── services/         # Client HTTP et Socket.io
│   │   └── App.tsx           # Routage protégé par rôle
│   ├── nginx.conf            # Configuration Nginx de l'image frontend
│   └── Dockerfile            # Build Vite + image Nginx statique
├── docker/
│   ├── reverse-proxy/        # Configuration Nginx du reverse proxy de production
│   └── backup/               # Boucle de sauvegarde planifiée du service « backup »
├── docs/
│   └── sauvegardes.md        # Guide sauvegardes et procédure de restauration
├── scripts/
│   ├── backup-db.sh          # Sauvegarde PostgreSQL compressée + rotation
│   └── restore-db.sh         # Restauration PostgreSQL transactionnelle sécurisée
├── prisma/
│   ├── schema.prisma         # Modèle de données (modèles, enums, index)
│   ├── seed.ts               # Seed de référence et comptes de démonstration (idempotent)
│   └── migrations/           # Migrations SQL versionnées
├── docker-compose.yml        # Stack de développement
├── docker-compose.prod.yml   # Stack de production (avec reverse proxy)
└── todo.txt                  # Suivi détaillé des fonctionnalités et de l'avancement
```

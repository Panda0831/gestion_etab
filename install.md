# Guide d'installation, seed et scripts npm — Gestion Établissement (EduGest)

Ce guide explique comment installer le projet from scratch (monorepo npm workspaces : `backend` NestJS, `frontend` React + Vite, base PostgreSQL gérée par Prisma), initialiser les données de référence et utiliser les scripts npm utilitaires.

---

## Sommaire

- [1. Prérequis](#1-prérequis)
- [2. Installation des dépendances](#2-installation-des-dépendances)
- [3. Configuration de l'environnement (`.env`)](#3-configuration-de-lenvironnement-env)
- [4. Démarrage de l'infrastructure Docker](#4-démarrage-de-linfrastructure-docker)
- [5. Migrations Prisma et client Prisma](#5-migrations-prisma-et-client-prisma)
- [6. Seed de référence et de démonstration (`db:seed`)](#6-seed-de-référence-et-de-démonstration-dbseed)
- [7. Lancer l'application en développement](#7-lancer-lapplication-en-développement)
- [8. Référence complète des scripts npm](#8-référence-complète-des-scripts-npm)
- [9. Build et démarrage en production](#9-build-et-démarrage-en-production)
- [10. Sauvegardes PostgreSQL](#10-sauvegardes-postgresql)
- [11. Dépannage courant](#11-dépannage-courant)

---

## 1. Prérequis

- **Node.js >= 20** (22 recommandé, version des images Docker du projet) et **npm >= 10**.
- **Docker** et **Docker Compose** (commande `docker compose`, plugin v2) — recommandé pour PostgreSQL 15, Redis 7 et MinIO.
- Facultatif en mode local hors Docker : clients PostgreSQL 15 (`psql`, `pg_dump`) pour les scripts de sauvegarde `--mode local` (sinon les scripts utilisent automatiquement les binaires du conteneur Docker).

> Toutes les commandes de ce guide s'exécutent **depuis la racine du dépôt** (là où se trouve `package.json` racine et `prisma/schema.prisma`), sauf mention explicite du contraire.

## 2. Installation des dépendances

Le dépôt est un monorepo utilisant les **workspaces npm** définis dans `package.json` (`backend` et `frontend`). Il n'est pas nécessaire d'installer globalement le CLI NestJS.

```bash
git clone <url-du-depot>
cd gestion_etab
npm ci
```

`npm ci` installe en une seule fois les dépendances de la racine, de `backend` et de `frontend` dans le `node_modules` de la racine (remontées par les workspaces) et respecte strictement `package-lock.json`.

## 3. Configuration de l'environnement (`.env`)

Copiez le modèle `.env.example` :

```bash
cp .env.example .env
```

Variables essentielles à vérifier dans `.env` :

| Variable | Valeur de développement (Docker local) | Rôle |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql://postgres:postgres123@localhost:5432/gestion_etab?schema=public` | Connexion Prisma (côté application et scripts CLI) |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | `postgres` / `postgres123` / `gestion_etab` | Identifiants du conteneur PostgreSQL |
| `POSTGRES_HOST` / `POSTGRES_PORT` | `localhost` / `5432` | Hôte et port vus depuis la machine locale |
| `JWT_SECRET` | chaîne longue et aléatoire | **Obligatoire** pour signer les jetons JWT |
| `REDIS_HOST` / `REDIS_PORT` | `localhost` / `6379` | Redis (cache et files Bull) |
| `MINIO_ENDPOINT` / `MINIO_PORT` | `localhost` / `9000` | MinIO (supports de cours S3) |
| `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` | `minioadmin` / `minioadmin123` | Identifiants MinIO |
| `MINIO_BUCKET` / `MINIO_PUBLIC_URL` | `cours` / `http://localhost:9000/cours` | Bucket et URL publique des fichiers |
| `CORS_ORIGIN` | (vide → origines Vite dev ; `APP_URL` en prod) | Origines cross-origin autorisées, séparées par des virgules |
| `THROTTLE_LIMIT` / `THROTTLE_TTL_MS` | `100` / `60000` | Rate limiting général par IP et par route (requêtes / fenêtre en ms) |
| `AUTH_THROTTLE_LIMIT` / `AUTH_THROTTLE_TTL_MS` | `20` / `60000` | Rate limiting renforcé sur `/auth/login`, `/auth/register`, `/auth/token` |
| `TRUST_PROXY` | (auto : `1` en prod, `false` sinon) | Proxys de confiance Express (`req.ip` réel derrière le reverse proxy) |
Générer un `JWT_SECRET` robuste en une ligne :

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

> **Important** : `DATABASE_URL` (utilisée par `npm run start:dev`, `npm run db:seed` et Prisma CLI) doit pointer vers `localhost` lorsque vous lancez le backend **sur votre machine** avec PostgreSQL dans Docker. Si vous lancez le backend **dans un conteneur Docker**, `DATABASE_URL` doit utiliser l'hôte `postgres` (déjà configuré automatiquement dans les fichiers Compose).

## 4. Démarrage de l'infrastructure Docker

```bash
# Démarre postgres, redis et minio en arrière-plan (docker compose up -d)
npm run docker:up

# Vérifier l'état et la santé des conteneurs
docker compose ps
```

Le conteneur PostgreSQL s'appelle `gestion_etab_postgres` et écoute sur `localhost:5432`. Pour n'arrêter que ces services : `npm run docker:down` (les données restent conservées dans le volume Docker).

## 5. Migrations Prisma et client Prisma

Toujours à la racine du dépôt (le schéma `prisma/schema.prisma` est configuré explicitement dans les scripts npm) :

```bash
# 1. Générer le client TypeScript Prisma
npm run prisma:generate

# 2. Appliquer les migrations versionnées existantes sans en créer de nouvelle
npm run prisma:migrate:deploy

# (Alternative en développement actif : crée une migration si le schéma a changé puis l'applique)
# npm run prisma:migrate -- --name ma_modification
```

## 6. Seed de référence et de démonstration (`db:seed`)

Le script `prisma/seed.ts` crée un jeu de données cohérent et utilisable immédiatement pour se connecter et tester l'application :

- **Établissement** de démonstration (`contact@demo.edugest.mg`, type `LYCEE`, grille tarifaire par défaut) et ses `ParametreNotation` (`DEFAUT`, seuil de rattrapage 10) ;
- **7 niveaux** (`6ème` à `Terminale`), **6 matières** (`MATH`, `FR`, `PC`, `SVT`, `HG`, `ANG` avec coefficients) et **2 classes** (`6ème A` et `Terminale C` pour l'année scolaire courante, ex. `2026-2027`) ;
- **6 comptes utilisateurs, un par rôle** de l'application, avec profils `Eleve` (matricule `DEMO-2026-0001`, affecté en `6ème A`, rattaché au parent, statut `INSCRIT`) et `Parent`, plus l'affectation `ProfesseurMatiere` (professeur ↔ Mathématiques).

Lancer le seed :

```bash
npm run db:seed
# Commandes équivalentes :
# npm run prisma:seed
# npx prisma db seed
```

### Comptes créés par le seed

| Rôle | Adresse email | Mot de passe initial (défaut) |
| --- | --- | --- |
| `DIRECTEUR` | `directeur@demo.edugest.mg` | `EduGest@2026` |
| `SECRETAIRE` | `secretaire@demo.edugest.mg` | `EduGest@2026` |
| `COMPTABLE` | `comptable@demo.edugest.mg` | `EduGest@2026` |
| `PROFESSEUR` | `professeur@demo.edugest.mg` | `EduGest@2026` |
| `ELEVE` | `eleve@demo.edugest.mg` | `EduGest@2026` |
| `PARENT` | `parent@demo.edugest.mg` | `EduGest@2026` |

Variables d'environnement optionnelles du seed :

- `SEED_DEFAULT_PASSWORD` : mot de passe initial appliqué **aux comptes nouvellement créés** ;
- `SEED_ETABLISSEMENT_NOM` / `SEED_ETABLISSEMENT_EMAIL` : nom / email de l'établissement de démonstration ;
- `SEED_ANNEE_SCOLAIRE` : année scolaire des classes créées (ex. `2026-2027`).

**Propriétés garanties du seed :**

- **Idempotent** : on peut le relancer autant de fois que souhaité — aucun doublon n'est créé (`upsert` sur les contraintes uniques métier et recherche préalable pour les classes).
- **Non destructif** : il ne supprime rien et n'écrase aucun enregistrement existant. En particulier, relancer `npm run db:seed` après avoir changé le mot de passe d'un compte de démonstration **ne réinitialise pas** ce mot de passe.
- Les mots de passe sont hachés avec **bcryptjs** (`10` tours), exactement comme dans `AuthService`.

> **Sécurité production** : en déploiement réel, renseignez un `SEED_DEFAULT_PASSWORD` fort et non public (ou changez immédiatement les mots de passe des comptes créés) et supprimez/désactivez les comptes de démonstration non utilisés.

## 7. Lancer l'application en développement

Dans deux terminaux distincts depuis la racine du dépôt :

```bash
# Terminal 1 — API NestJS avec rechargement à chaud (http://localhost:3000, Swagger sur /api)
npm run start:dev

# Terminal 2 — Frontend Vite avec rechargement à chaud (http://localhost:5173)
npm run frontend:dev
```

Vous pouvez ensuite vous connecter avec `directeur@demo.edugest.mg` / `EduGest@2026` (ou un autre compte du tableau ci-dessus).

Les scripts racine `start:dev`, `start:debug`, `start` et `start:prod` délèguent directement au workspace `backend` : inutile de préciser `--workspace=backend`.

---

## 8. Référence complète des scripts npm

### 8.1 Scripts principaux (racine)

Tous les anciens scripts racine mal pointés (`nest build` lancé à la racine où il n'y a pas de `src/`) ont été corrigés pour appeler les workspaces ou les bons chemins :

| Script npm | Action exacte exécutée | Description |
| --- | --- | --- |
| `npm run build` | `npm run build:backend && npm run build:frontend` | Compile le backend (`backend/dist`) **et** le build statique frontend (`frontend/dist`) |
| `npm run build:backend` | `npm run build --workspace=backend` (`nest build`) | Compile uniquement l'API NestJS |
| `npm run build:frontend` | `npm run build --workspace=frontend` (`vite build`) | Compile uniquement le frontend statique |
| `npm start` | `npm run start --workspace=backend` | Démarre l'API NestJS sans watch (`nest start`) |
| `npm run start:dev` | `npm run start:dev --workspace=backend` | Démarre l'API en mode watch (`nest start --watch`) |
| `npm run start:debug` | `npm run start:debug --workspace=backend` | Démarre l'API en mode watch + débogueur Node (`--debug --watch`) |
| `npm run start:prod` | `npm run start:prod --workspace=backend` (`node dist/main`) | Lance l'API compilée depuis `backend/dist/main.js` (après `npm run build:backend`) |
| `npm run format` | Prettier sur `backend/src`, `backend/test` puis `prisma/**/*.ts` | Reformate le code TypeScript du backend et du seed |
| `npm run format:check` | `prettier --check` sur les mêmes dossiers | Vérifie le formatage sans modifier les fichiers (code retour 1 si écarts) |

### 8.2 Base de données (Prisma, seed, sauvegardes)

| Script npm | Description |
| --- | --- |
| `npm run prisma:generate` | Génère Prisma Client à partir de `prisma/schema.prisma` |
| `npm run prisma:db:push` | Synchronise le schéma Prisma directement avec la base **sans** créer de fichier de migration (prototypage uniquement) |
| `npm run prisma:migrate` | `prisma migrate dev` : crée et applique les migrations en développement (accepter `-- --name <nom>`) |
| `npm run prisma:migrate:deploy` | `prisma migrate deploy` : applique les migrations déjà versionnées (déploiement, CI, production) |
| `npm run prisma:studio` | Ouvre l'interface web Prisma Studio pour explorer la base |
| `npm run prisma:seed` | Exécute `ts-node --project tsconfig.seed.json prisma/seed.ts` |
| `npm run db:seed` | Alias pratique de `npm run prisma:seed` |
| `npm run db:backup` | Lance `scripts/backup-db.sh` (sauvegarde `.sql.gz` compressée, vérifiée, rotation automatique) |
| `npm run db:restore` | Lance `scripts/restore-db.sh` (restauration transactionnelle sécurisée, confirmation `--yes` ou `OUI`) |

> **Passer des options à un script shell ou Prisma via npm** : utiliser le séparateur `--`. Exemples :
> `npm run db:backup -- --compose-file docker-compose.prod.yml`
> `npm run db:restore -- ./backups/archive.sql.gz --yes`
> `npm run prisma:migrate -- --name ajout_table`

### 8.3 Lint et formatage

| Script npm | Description |
| --- | --- |
| `npm run lint` | Alias de `npm run lint:all` (convention habituelle des projets npm) |
| `npm run lint:all` | ESLint backend en mode CI (`lint:ci --workspace=backend`, warnings ignorés par `--quiet`, erreurs bloquantes) **puis** oxlint frontend (`lint --workspace=frontend`) |
| `npm run lint --workspace=backend` | ESLint backend complet (affiche aussi les warnings) |
| `npm run lint --workspace=backend -- --fix` | Corrige automatiquement les erreurs ESLint auto-corrigibles du backend |
| `npm run lint --workspace=frontend` | oxlint frontend seul |

### 8.4 Tests et couverture

| Script npm | Description |
| --- | --- |
| `npm test` | Tests unitaires backend (Jest) |
| `npm run test:watch` | Tests unitaires backend en mode watch interactif |
| `npm run test:cov` | Tests unitaires backend avec couverture (seuils bloquants configurés) |
| `npm run test:e2e` | Tests end-to-end backend sur PostgreSQL réel (`DATABASE_URL` doit être définie dans l'environnement ou `.env`) |
| `npm run test:frontend` | Tests frontend (Vitest + Testing Library) |
| `npm run test:frontend:cov` | Couverture des tests frontend |
| `npm run test:all` | Enchaîne `test` + `test:e2e` + `test:frontend` (commande de validation globale avant push) |
| `npm run coverage:check` | Vérifie les seuils de couverture backend et frontend (utilisé par la CI) |

### 8.5 Docker et frontend

| Script npm | Description |
| --- | --- |
| `npm run docker:up` | `docker compose up -d` : démarre toute la stack de développement (`docker-compose.yml`) |
| `npm run docker:down` | `docker compose down` : arrête et supprime les conteneurs de développement (volumes conservés) |
| `npm run docker:prod:up` | `docker compose -f docker-compose.prod.yml --profile backup up -d --build` : stack de production complète **avec sauvegardes planifiées** |
| `npm run docker:prod:down` | Arrête la stack de production (y compris le service `backup`) |
| `npm run frontend:dev` | Alias de `npm run dev --workspace=frontend` (serveur de dev Vite) |
| `npm run frontend:build` | Alias de `npm run build --workspace=frontend` |
| `npm run frontend:preview` | Sert le build de production frontend localement pour vérification (`vite preview`) |

### 8.6 Utiliser directement les commandes par workspace

Toutes les délégations racine reposent sur la syntaxe npm workspaces standard :

```bash
npm run <script> --workspace=backend     # ex. npm run test:cov --workspace=backend
npm run <script> --workspace=frontend    # ex. npm run test:watch --workspace=frontend
```

---

## 9. Build et démarrage en production

### Option A — Tout avec Docker Compose (recommandé)

La stack de production (`docker-compose.prod.yml`) construit les images multi-stage du backend et du frontend, applique `prisma migrate deploy` au démarrage du backend, sert le frontend via Nginx et expose le tout derrière un reverse proxy Nginx :

1. Renseignez un `.env` de production complet (`POSTGRES_PASSWORD`, `MINIO_ROOT_PASSWORD`, `JWT_SECRET` forts obligatoires, `CORS_ORIGIN`, `APP_URL`, `MINIO_PUBLIC_URL`).
2. Lancez :

   ```bash
   npm run docker:prod:up
   ```

3. (Première mise en route uniquement, si vous souhaitez les comptes initiaux) exécutez le seed depuis le conteneur backend ou en local pointant vers la base exposée, avec un `SEED_DEFAULT_PASSWORD` fort.

Pour les détails HTTPS et proxy, consultez [README.md](README.md#déploiement-docker-de-production).

### Option B — Sans Docker (hors infrastructure)

```bash
npm run prisma:generate
npm run prisma:migrate:deploy
npm run build
NODE_ENV=production npm run start:prod
```

Le frontend compilé (`frontend/dist`) est servi par le serveur statique de votre choix (Nginx, Caddy…), avec une règle de repli SPA vers `index.html`.

## 10. Sauvegardes PostgreSQL

Le projet intègre des sauvegardes automatisées et une procédure de restauration éprouvée :

- Sauvegarde immédiate : `npm run db:backup` (ou `./scripts/backup-db.sh --compose-file docker-compose.prod.yml` en production).
- Restauration : `npm run db:restore -- <archive.sql.gz> --yes` (arrêtez le backend avant de restaurer en production).
- Sauvegardes planifiées : profil Docker Compose `backup` (`npm run docker:prod:up`) ou tâche cron sur l'hôte.

Procédure complète et conseils hors site : **[docs/sauvegardes.md](docs/sauvegardes.md)**.

## 11. Dépannage courant

**`Error: JWT_SECRET is required` au démarrage**
Créez `.env` à la racine (`cp .env.example .env`) et renseignez `JWT_SECRET`.

**`PrismaClientInitializationError: Can't reach database server at localhost:5432`**
PostgreSQL n'est pas démarré ou `DATABASE_URL` ne correspond pas au port hôte : lancez `npm run docker:up` puis vérifiez `docker compose ps`.

**`Migration ... has been modified` ou dérive de schéma en développement**
N'éditez pas un fichier de migration déjà appliqué ailleurs. Utilisez `npm run prisma:migrate` pour créer une migration corrective versionnée.

**`npm run db:seed` échoue avec une erreur de connexion ou `Environment variable not found: DATABASE_URL`**
`prisma/seed.ts` charge `.env` à la racine via `dotenv` ; vous pouvez aussi exporter explicitement `DATABASE_URL` dans le terminal avant de lancer la commande.

**Port `3000` ou `5173` déjà utilisé**
Un ancien processus Node tourne encore : vérifiez avec `ss -ltnp | grep -E '3000|5173'` et arrêtez-le.

**L'API renvoie `HTTP 429` (`Trop de requêtes effectuées, veuillez patienter avant de réessayer.`)**
Le middleware `@nestjs/throttler` limite chaque IP et chaque route à 100 requêtes/minute en général, et 20 requêtes/minute sur `/auth/login`, `/auth/register` et `/auth/token`. Patientez le délai indiqué dans l'en-tête `Retry-After`, ou augmentez `THROTTLE_LIMIT` / `AUTH_THROTTLE_LIMIT` dans `.env` (notamment en développement ou en tests de charge).

**Comprendre les réponses d'erreur JSON de l'API**
Un filtre global (`GlobalHttpExceptionFilter`) renvoie toutes les erreurs HTTP au même format `{ statusCode, message, error, timestamp, path }` (schéma `ApiErrorResponseDto` dans Swagger `/api`), avec `message` en français (chaîne ou tableau de messages de validation).
- `400` : champ DTO invalide (`message` est alors la liste des contraintes en français), JSON malformé (`Le corps de la requête JSON est malformé ou invalide.`), ou identifiant UUID mal formé dans l'URL (Prisma `P2023` traduit en 400).
- `409` : doublon ou conflit (ex. email déjà utilisé, contrainte d'unicité `P2002` ou de clé étrangère `P2003`).
- `413` : corps JSON supérieur à 100 ko (limite par défaut d'`express.json`) ou fichier dépassant la taille maximale autorisée.
- `5xx` : le serveur renvoie volontairement un message générique sans détail technique ; consultez les journaux du backend (`docker compose logs backend` ou la console du serveur) pour la stack trace exacte.

**Le client Prisma semble obsolète après modification de `schema.prisma`**
Relancez `npm run prisma:generate` (et recompilez avec `npm run build:backend` si nécessaire).

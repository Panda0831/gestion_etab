# Sauvegardes PostgreSQL et procédure de restauration

Ce document décrit comment sauvegarder la base PostgreSQL de **Gestion Établissement (EduGest)**, comment planifier ces sauvegardes en production et comment restaurer les données en cas d'incident.

## Sommaire

- [1. Principes et périmètre](#1-principes-et-périmètre)
- [2. Sauvegarde manuelle](#2-sauvegarde-manuelle)
- [3. Automatisation des sauvegardes](#3-automatisation-des-sauvegardes)
- [4. Procédure de restauration (incident en production)](#4-procédure-de-restauration-incident-en-production)
- [5. Restaurer sur un serveur neuf ou une base jetable](#5-restaurer-sur-un-serveur-neuf-ou-une-base-jetable)
- [6. Sauvegarder les fichiers MinIO (supports de cours)](#6-sauvegarder-les-fichiers-minio-supports-de-cours)
- [7. Bonnes pratiques et vérifications périodiques](#7-bonnes-pratiques-et-vérifications-périodiques)
- [8. Dépannage](#8-dépannage)

---

## 1. Principes et périmètre

### Scripts fournis

| Fichier | Rôle |
| --- | --- |
| `scripts/backup-db.sh` | Sauvegarde compressée `.sql.gz` atomique, vérifiée par `gzip -t`, avec rotation des anciennes archives |
| `scripts/restore-db.sh` | Restauration transactionnelle sécurisée (`ON_ERROR_STOP=1 --single-transaction`) avec confirmation obligatoire |
| `docker/backup/backup-loop.sh` | Boucle de sauvegarde planifiée exécutée par le service Docker `backup` (profil `backup`) |
| `npm run db:backup` / `npm run db:restore` | Alias npm des deux premiers scripts (à lancer depuis la racine du dépôt) |

### Format et options de `pg_dump`

Les sauvegardes sont des dumps SQL compressés (`.sql.gz`) produits avec :

- `--clean --if-exists` : l'archive contient les `DROP TABLE/TYPE/... IF EXISTS` nécessaires avant recréation, ce qui permet de restaurer sur une base existante ;
- `--no-owner --no-privileges` : aucun rattachement à un rôle PostgreSQL spécifique, ce qui facilite la restauration sur un autre serveur ou avec un autre utilisateur ;
- `--format=plain` : format texte SQL lisible et auditable, compressé avec `gzip`.

### Modes de connexion (`auto` par défaut)

Les scripts acceptent `--mode auto|compose|docker|local` :

- **`auto` (par défaut)** :
  1. mode `docker` si `--container <nom>` ou `PG_CONTAINER` est fourni ;
  2. mode `compose` si un service `postgres` est en cours d'exécution dans `docker-compose.prod.yml` ou `docker-compose.yml` ;
  3. mode `docker` sur le conteneur `gestion_etab_postgres` s'il est démarré ;
  4. mode `local` sinon (`pg_dump`/`psql` installés sur la machine).
- **`compose`** : exécute `pg_dump` / `psql` **dans** le conteneur via `docker compose exec -T`. Aucun client PostgreSQL n'est requis sur la machine hôte et **la version des outils correspond exactement à celle du serveur**.
- **`docker`** : idem via `docker exec` sur un conteneur nommé (`--container`).
- **`local`** : utilise les binaires `pg_dump` et `psql` locaux. Connexion via `DATABASE_URL` (le paramètre Prisma `?schema=...` est automatiquement retiré, libpq le refusant) ou `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `POSTGRES_DB`. **Exigence** : la version majeure des clients doit correspondre à celle du serveur (ex. client 15 contre serveur 15 ; voir [Dépannage](#8-dépannage)).

### Ce qui est sauvegardé — et ce qui ne l'est pas

- **Inclus dans le dump** : toutes les données scolaires et financières (établissements, utilisateurs, élèves, parents, classes, notes, bulletins, paiements, présences, clubs, annonces, messages, journaux d'audit) ainsi que l'historique des migrations Prisma (`_prisma_migrations`).
- **Non inclus dans le dump** :
  - les **fichiers binaires** (vidéos, PDF, images de cours) stockés dans **MinIO** → voir la [section 6](#6-sauvegarder-les-fichiers-minio-supports-de-cours) ;
  - les secrets et configurations présents dans le fichier **`.env`** (à conserver dans un coffre-fort de secrets hors du serveur) ;
  - Redis (cache et files Bull) : non critique pour la donnée métier persistée en PostgreSQL, la persistance AOF est déjà activée.

---

## 2. Sauvegarde manuelle

### Cas courant : PostgreSQL tourne dans Docker (développement ou production)

Depuis la racine du dépôt :

```bash
# Mode auto (détecte Compose ou le conteneur gestion_etab_postgres)
npm run db:backup

# En production avec docker-compose.prod.yml (explicite)
./scripts/backup-db.sh --compose-file docker-compose.prod.yml

# Sur un conteneur nommé explicitement
./scripts/backup-db.sh --container gestion_etab_postgres
```

Sortie attendue :

```text
[sauvegarde] Démarrage de la sauvegarde de « gestion_etab » (mode : compose)…
[sauvegarde] Archive créée et vérifiée : ./backups/gestion_etab_gestion_etab_20261228_140000.sql.gz (12K)
./backups/gestion_etab_gestion_etab_20261228_140000.sql.gz
```

Le script affiche **uniquement le chemin de l'archive sur la sortie standard** (les journaux vont sur stderr), ce qui permet de le composer dans d'autres commandes. En cas d'échec de `pg_dump`, le code retour est non nul et le fichier temporaire est supprimé (jamais d'archive tronquée présentée comme valide).

### Mode local (client PostgreSQL installé sur la machine)

```bash
DATABASE_URL="postgresql://postgres:motdepasse@localhost:5432/gestion_etab?schema=public" \
  npm run db:backup -- --mode local --output-dir ./backups
```

### Options utiles

```bash
./scripts/backup-db.sh --help

# Conserver 30 jours d'archives dans /var/backups/edugest
./scripts/backup-db.sh --compose-file docker-compose.prod.yml \
  --output-dir /var/backups/edugest --retention-days 30
```

Variables d'environnement correspondantes (déjà documentées dans `.env.example`) :

| Variable | Défaut | Description |
| --- | --- | --- |
| `BACKUP_DIR` | `./backups` | Dossier de destination des archives |
| `BACKUP_RETENTION_DAYS` | `7` | Nombre de jours de conservation avant purge (`0` = conservation illimitée) |
| `BACKUP_INTERVAL_HOURS` | `24` | Intervalle entre deux sauvegardes (service conteneur uniquement) |
| `BACKUP_INITIAL_DELAY_SECONDS` | `30` | Délai avant la première sauvegarde au démarrage du conteneur |

> **Attention** : le dossier local `backups/` et les fichiers `*.sql.gz` sont ignorés par Git (`.gitignore`) afin de ne jamais committer de données personnelles.

---

## 3. Automatisation des sauvegardes

Deux mécanismes au choix (ou les deux en complément). **Recommandation** : planifier la sauvegarde la nuit (ex. 2h00) et copier périodiquement les archives **hors du serveur** (NAS, stockage objet externe, autre machine).

### Option A — Service Docker dédié `backup` (profil Compose)

`docker-compose.prod.yml` définit un service `backup` basé sur `postgres:15-alpine`, placé sous le profil Compose `backup` pour ne pas être lancé par défaut. Il s'exécute dans le réseau interne, se connecte à `postgres:5432` avec les identifiants de l'environnement et écrit dans le volume nommé `pg_backups` (aucun montage du socket Docker sur l'hôte).

Démarrer la stack de production **avec** les sauvegardes automatiques :

```bash
docker compose -f docker-compose.prod.yml --profile backup up -d --build
```

Ajouter le profil sur une stack déjà démarrée (sans toucher aux autres services) :

```bash
docker compose -f docker-compose.prod.yml --profile backup up -d backup
```

Configurer l'intervalle et la rétention dans `.env` :

```dotenv
BACKUP_INTERVAL_HOURS=24
BACKUP_RETENTION_DAYS=14
BACKUP_INITIAL_DELAY_SECONDS=60
```

Vérifier le fonctionnement :

```bash
# Journaux du service de sauvegarde
docker compose -f docker-compose.prod.yml logs -f backup

# Lister les archives présentes dans le volume Docker pg_backups
docker run --rm -v gestion_etab_pg_backups:/b:ro alpine ls -lh /b
```

> Le nom exact du volume préfixé par le nom du projet Compose peut différer (`docker volume ls | grep pg_backups` pour l'identifier).
>
> Le service s'arrête proprement en moins d'une seconde (`docker compose -f docker-compose.prod.yml stop backup`) et purge automatiquement les archives de plus de `BACKUP_RETENTION_DAYS` jours après chaque sauvegarde réussie.

### Option B — `cron` sur la machine hôte (Linux)

Pour lancer la sauvegarde tous les jours à **2h00 du matin** avec conservation de **30 jours**, via `crontab -e` (utilisateur disposant des droits Docker) :

```cron
0 2 * * * cd /chemin/vers/gestion_etab && ./scripts/backup-db.sh --compose-file docker-compose.prod.yml --output-dir /var/backups/edugest --retention-days 30 >> /var/log/edugest-backup.log 2>&1
```

Vérifications recommandées avec `cron` :

- le dossier cible (`/var/backups/edugest`) doit exister avec les permissions d'écriture du compte cron (`sudo install -d -m 750 -o <utilisateur> /var/backups/edugest`) ;
- l'entrée `PATH` de cron contient `/usr/bin` (où se trouvent `docker`, `gzip`, `find`) ;
- la première exécution est déclenchée manuellement pour confirmer l'absence d'erreur dans `/var/log/edugest-backup.log`.

### Copie hors site (fortement recommandée)

Un volume Docker `pg_backups` reste sur le même disque physique que la base : en cas de panne matérielle ou de perte du serveur, les deux sont perdus. Exemples de réplication hors site après sauvegarde :

```bash
# Vers un serveur distant en SSH (clé SSH dédiée en lecture seule de préférence)
rsync -avz --delete ./backups/ sauvegarde@backup.exemple.mg:/srv/backups/edugest/

# Ou vers un bucket S3 externe (chiffré côté client de préférence)
# aws s3 sync ./backups s3://mon-bucket-sauvegardes/edugest/ --sse AES256
```

---

## 4. Procédure de restauration (incident en production)

### Garde-fous intégrés à `scripts/restore-db.sh`

- Le fichier doit exister, être non vide et passer le test d'intégrité `gzip -t` **avant** toute connexion à la base.
- **Confirmation obligatoire** : en interactif, l'opérateur doit taper exactement `OUI` ; en non interactif (script, CI, cron), l'option `--yes` (ou `-y`) est **obligatoire**, sinon le script quitte avec le code `1` sans rien modifier.
- Exécution avec `psql -v ON_ERROR_STOP=1 --single-transaction` : si une seule instruction échoue, **toute la transaction est annulée** et la base reste dans son état précédent.

### Étapes pas à pas

#### Étape 1 — Identifier l'incident et choisir l'archive

```bash
ls -lh ./backups/
# Vérifier l'intégrité de l'archive choisie
gzip -t ./backups/gestion_etab_gestion_etab_20261228_020000.sql.gz && echo "Archive OK"
```

Si plusieurs archives sont disponibles, privilégier la plus récente **antérieure** au moment de l'incident (corruption logique, suppression accidentelle, erreur de migration).

#### Étape 2 — Prévenir l'équipe et figer l'écriture (fenêtre de maintenance)

Arrêter le backend (et optionnellement le frontend) pour empêcher toute écriture pendant la restauration. **Ne pas arrêter PostgreSQL** : le script en a besoin.

```bash
docker compose -f docker-compose.prod.yml stop backend frontend reverse-proxy
docker compose -f docker-compose.prod.yml ps
```

#### Étape 3 — Sauvegarder l'état courant (filet de sécurité)

Même corrompue ou partiellement supprimée, l'état actuel peut contenir des écritures récentes à récupérer manuellement (ex. paiements encaissés depuis la dernière sauvegarde). Prenez un dump de sécurité avant d'écraser :

```bash
./scripts/backup-db.sh --compose-file docker-compose.prod.yml --output-dir /tmp/secours-avant-restauration --retention-days 0
```

#### Étape 4 — Lancer la restauration

Avec Docker Compose de production (sans confirmation interactive grâce à `--yes`, ou retirer `--yes` en terminal pour taper `OUI`) :

```bash
./scripts/restore-db.sh ./backups/gestion_etab_gestion_etab_20261228_020000.sql.gz \
  --compose-file docker-compose.prod.yml --yes
```

Ou via le conteneur Docker de développement :

```bash
./scripts/restore-db.sh ./backups/gestion_etab_gestion_etab_20261228_140000.sql.gz \
  --container gestion_etab_postgres --yes
```

En cas d'erreur SQL, le message `Échec de la restauration (transaction annulée...)` s'affiche avec un code retour `1` : corrigez la cause (espace disque, permissions, archive incompatible) puis relancez l'étape.

#### Étape 5 — Vérifier l'état de la base restaurée

```bash
# Compter les tables applicatives (29 attendues actuellement, hors vues)
docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U postgres -d gestion_etab -c "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';"

# Vérifier que les tables clés contiennent des données cohérentes
docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U postgres -d gestion_etab -c 'SELECT (SELECT count(*) FROM utilisateur) AS utilisateurs, (SELECT count(*) FROM eleve) AS eleves, (SELECT count(*) FROM etablissement) AS etablissements;'

# Vérifier les dernières migrations Prisma appliquées (aucune ligne avec finished_at NULL / rolled_back)
docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U postgres -d gestion_etab -c "SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY started_at DESC LIMIT 5;"
```

#### Étape 6 — Redémarrer l'application et tester fonctionnellement

```bash
docker compose -f docker-compose.prod.yml up -d backend frontend reverse-proxy
docker compose -f docker-compose.prod.yml ps
```

Puis contrôler depuis un navigateur ou `curl` :

1. la page de connexion s'affiche et se connecte avec un compte directeur connu ;
2. la liste des élèves et des classes s'affiche avec les effectifs attendus ;
3. l'ouverture d'un bulletin ou d'un paiement affiche des données cohérentes ;
4. les liens vers les fichiers de cours MinIO répondent (si les fichiers n'ont pas été perdus, sinon voir [section 6](#6-sauvegarder-les-fichiers-minio-supports-de-cours)).

---

## 5. Restaurer sur un serveur neuf ou une base jetable

### 5.1 Sur une base PostgreSQL neuve (nouvelle machine)

1. Installer Docker et cloner le dépôt.
2. Créer un `.env` de production avec un **nouveau** `JWT_SECRET` (ou l'ancien pour ne pas invalider les sessions volontairement — les deux fonctionnent) et les identifiants PostgreSQL/MinIO.
3. Démarrer **uniquement** PostgreSQL :

   ```bash
   docker compose -f docker-compose.prod.yml up -d postgres
   docker compose -f docker-compose.prod.yml ps postgres   # attendre healthy
   ```

4. Restaurer l'archive (utiliser le `--user` et `--db` correspondant à `.env`) :

   ```bash
   ./scripts/restore-db.sh ./gestion_etab_gestion_etab_20261228_020000.sql.gz \
     --compose-file docker-compose.prod.yml --user postgres --db gestion_etab --yes
   ```

   > L'archive créée avec `--no-owner --no-privileges` ne contient pas `CREATE DATABASE` ni de privilèges attachés à un ancien rôle : elle se restaure directement dans la base créée par `POSTGRES_DB`.

5. Démarrer le reste de la stack (`backend` exécutera `prisma migrate deploy` au démarrage, qui ne rejouera aucune migration déjà inscrite dans `_prisma_migrations`) :

   ```bash
   docker compose -f docker-compose.prod.yml up -d --build
   ```

### 5.2 Tester une restauration sur une base jetable (sans toucher à la production)

Cette méthode est recommandée pour **vérifier régulièrement** qu'une archive est restaurable :

```bash
# 1. Créer une base temporaire
docker exec gestion_etab_postgres psql -U postgres -d postgres -c "CREATE DATABASE gestion_etab_restore_test"

# 2. Restaurer l'archive dedans
./scripts/restore-db.sh ./backups/gestion_etab_gestion_etab_20261228_140000.sql.gz \
  --container gestion_etab_postgres --db gestion_etab_restore_test --yes

# 3. Contrôler des comptages
docker exec gestion_etab_postgres psql -U postgres -d gestion_etab_restore_test \
  -c 'SELECT count(*) AS utilisateurs FROM utilisateur'

# 4. Supprimer la base temporaire
docker exec gestion_etab_postgres psql -U postgres -d postgres -c "DROP DATABASE IF EXISTS gestion_etab_restore_test"
```

---

## 6. Sauvegarder les fichiers MinIO (supports de cours)

Le dump PostgreSQL contient les métadonnées des fichiers (`cours_media`, URLs, noms), mais **pas** leur contenu binaire stocké dans MinIO. Sans sauvegarde de MinIO, les liens de cours pointeraient vers des fichiers manquants après une restauration complète sur un nouveau serveur.

### Sauvegarde des fichiers MinIO via `mc mirror`

À exécuter sur l'hôte Docker de production (utilise l'image officielle `minio/mc` à la volée) :

```bash
set -a && . ./.env && set +a   # charge MINIO_ROOT_USER / MINIO_ROOT_PASSWORD / MINIO_BUCKET depuis .env
mkdir -p /var/backups/edugest-minio

NET_NAME=$(docker inspect "$(docker compose -f docker-compose.prod.yml ps -q postgres)" \
  --format '{{range $k, $v := .NetworkSettings.Networks}}{{println $k}}{{end}}' | head -n 1)

docker run --rm --network "$NET_NAME" \
  -e MINIO_ROOT_USER -e MINIO_ROOT_PASSWORD -e MINIO_BUCKET \
  -v /var/backups/edugest-minio:/dest \
  --entrypoint /bin/sh minio/mc -c '
    mc alias set src http://minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" &&
    mc mirror --overwrite "src/${MINIO_BUCKET:-cours}" /dest
  '
```

(le nom réel du réseau Docker est lu depuis le conteneur `postgres` en cours d'exécution). Seul le bucket `MINIO_BUCKET` (défaut `cours`) est copié vers `/dest` ; relancez la commande pour chaque bucket supplémentaire le cas échéant.

### Restauration de MinIO

Dans le sens inverse, `mc mirror /src/cours dst/cours` depuis un volume de sauvegarde vers `http://minio:9000` restitue les fichiers dans le bucket `cours`.

---

## 7. Bonnes pratiques et vérifications périodiques

- **Règle 3-2-1** : conserver au moins 3 copies de la sauvegarde, sur 2 supports différents, dont 1 **hors du serveur** (autre site ou cloud externe).
- **Chiffrement hors site** : les archives contiennent des données personnelles (élèves, parents, coordonnées, paiements). Avant un transfert non fiable, chiffrez-les : `gpg --symmetric --cipher-algo AES256 archive.sql.gz` (ou stockage objet chiffré côté serveur).
- **Droits d'accès** : restreindre le dossier de sauvegarde (`chmod 750 backups`) car tout compte pouvant lire une archive peut en extraire toutes les données.
- **Alerting** : surveiller les codes retour non nuls et l'absence d'archive récente (`find backups -name '*.sql.gz' -mtime -1` vide = alerte). Avec cron, rediriger stderr vers un email ou un webhook de supervision.
- **Test de restauration trimestriel** : une sauvegarde qui n'a jamais été restaurée n'est pas une sauvegarde garantie. Planifiez un exercice trimestriel selon la procédure de la [section 5.2](#52-tester-une-restauration-sur-une-base-jetable-sans-toucher-à-la-production) et chronométrez le RTO (temps de restauration complet).

---

## 8. Dépannage

**`pg_dump introuvable localement. Installez postgresql-client ou utilisez --container <nom> / --compose-file <fichier>.`**
Aucun client PostgreSQL n'est installé sur l'hôte. Utilisez le mode par défaut (`auto`) qui passe par Docker/Compose, ou `--container gestion_etab_postgres`.

**`ERROR: unrecognized configuration parameter "transaction_timeout"` (en mode `local`)**
Vous utilisez un client PostgreSQL **17 ou supérieur** (`pg_dump` 17+ écrit `SET transaction_timeout = 0;`) pour restaurer sur un serveur **PostgreSQL 15**, qui ne connaît pas ce paramètre. Deux solutions :

- utiliser le mode `compose` ou `docker` (recommandé, version garantie identique) : `./scripts/restore-db.sh archive.sql.gz --compose-file docker-compose.prod.yml --yes` ;
- ou installer `postgresql-client-15` et forcer `--mode local`.

**`docker compose` échoue avec `POSTGRES_PASSWORD requis`**
En production, le fichier `.env` doit contenir `POSTGRES_PASSWORD`. Placez-vous dans le dossier du dépôt où se trouve `.env` (Compose lit `.env` dans le dossier courant) ou passez `--env-file /chemin/.env` en adaptant le script.

**`psql: error: connection to server ... FATAL: database "..." does not exist`**
La base cible indiquée par `--db` (ou `POSTGRES_DB`) n'existe pas. Créez-la d'abord :

```bash
docker compose -f docker-compose.prod.yml exec -T postgres \
  psql -U postgres -d postgres -c "CREATE DATABASE gestion_etab"
```

**La restauration échoue et affiche `Échec de la restauration (transaction annulée...)`**
Grâce à `--single-transaction`, aucune modification partielle n'a été appliquée. Les messages `ERROR: ...` imprimés juste au-dessus donnent la cause exacte (espace disque plein `df -h`, objet en cours d'utilisation par des connexions actives — arrêtez le backend avant de restaurer, etc.).

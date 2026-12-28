#!/usr/bin/env bash
# Sauvegarde compressée (SQL + gzip) d'une base PostgreSQL de gestion_etab.
# Modes supportés :
#   - local   : pg_dump installé sur la machine (DATABASE_URL ou PGHOST/PGUSER/PGPASSWORD)
#   - docker  : docker exec dans un conteneur PostgreSQL (--container gestion_etab_postgres)
#   - compose : docker compose exec dans le service postgres (--compose-file docker-compose.prod.yml)
set -euo pipefail

MODE="${BACKUP_MODE:-auto}"
CONTAINER="${PG_CONTAINER:-}"
COMPOSE_FILE="${COMPOSE_FILE:-}"
SERVICE="${POSTGRES_SERVICE:-postgres}"
DB_USER="${POSTGRES_USER:-postgres}"
DB_NAME="${POSTGRES_DB:-gestion_etab}"
DB_HOST="${PGHOST:-localhost}"
DB_PORT="${PGPORT:-5432}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
PREFIX="${BACKUP_PREFIX:-gestion_etab}"

usage() {
  cat <<'EOF'
Usage : ./scripts/backup-db.sh [options]

Options :
  --mode <local|docker|compose|auto>
                                Mode d'exécution de pg_dump (défaut : auto — privilégie Compose/conteneur
                                en cours d'exécution pour garantir la même version de pg_dump)
  --container <nom>             Conteneur Docker PostgreSQL (implique --mode docker)
  --compose-file <chemin>       Fichier docker-compose (implique --mode compose)
  --service <nom>               Service PostgreSQL Compose (défaut : postgres)
  --user <role>                 Rôle PostgreSQL (défaut : POSTGRES_USER ou postgres)
  --db <nom>                    Base à sauvegarder (défaut : POSTGRES_DB ou gestion_etab)
  --host <hôte>                 Hôte en mode local (défaut : PGHOST ou localhost)
  --port <port>                 Port en mode local (défaut : PGPORT ou 5432)
  --output-dir <dossier>        Dossier de destination (BACKUP_DIR, défaut : ./backups)
  --retention-days <jours>      Rétention des archives en jours (BACKUP_RETENTION_DAYS, défaut : 7 ; 0 = pas de purge)
  -h, --help                    Affiche cette aide

Variables d'environnement :
  DATABASE_URL          URL PostgreSQL (mode local ; les paramètres Prisma ?schema=... sont retirés)
  PGPASSWORD            Mot de passe PostgreSQL (mode local, si DATABASE_URL n'en contient pas)
EOF
}

log() { printf '[sauvegarde] %s\n' "$*" >&2; }
die() { printf '[sauvegarde] ERREUR : %s\n' "$*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode) MODE="${2:?--mode attend une valeur}"; shift 2 ;;
    --container) CONTAINER="${2:?--container attend une valeur}"; MODE="docker"; shift 2 ;;
    --compose-file) COMPOSE_FILE="${2:?--compose-file attend une valeur}"; MODE="compose"; shift 2 ;;
    --service) SERVICE="${2:?--service attend une valeur}"; shift 2 ;;
    --user) DB_USER="${2:?--user attend une valeur}"; shift 2 ;;
    --db) DB_NAME="${2:?--db attend une valeur}"; shift 2 ;;
    --host) DB_HOST="${2:?--host attend une valeur}"; shift 2 ;;
    --port) DB_PORT="${2:?--port attend une valeur}"; shift 2 ;;
    --output-dir) BACKUP_DIR="${2:?--output-dir attend une valeur}"; shift 2 ;;
    --retention-days) RETENTION_DAYS="${2:?--retention-days attend une valeur}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) die "Option inconnue : $1 (utilisez --help)" ;;
  esac
done

resolve_auto_mode() {
  if [[ -n "$CONTAINER" ]]; then
    MODE="docker"
    return
  fi
  if command -v docker >/dev/null 2>&1; then
    local candidats=()
    if [[ -n "$COMPOSE_FILE" ]]; then
      candidats=("$COMPOSE_FILE")
    else
      candidats=("docker-compose.prod.yml" "docker-compose.yml")
    fi
    local f cid
    for f in "${candidats[@]}"; do
      [[ -f "$f" ]] || continue
      cid="$(docker compose -f "$f" ps --status running -q "$SERVICE" 2>/dev/null | head -n 1 || true)"
      if [[ -n "$cid" ]]; then
        COMPOSE_FILE="$f"
        MODE="compose"
        return
      fi
    done
    if docker ps --format '{{.Names}}' 2>/dev/null | grep -qx "gestion_etab_postgres"; then
      CONTAINER="gestion_etab_postgres"
      MODE="docker"
      return
    fi
  fi
  MODE="local"
}

if [[ "$MODE" == "auto" ]]; then
  resolve_auto_mode
fi

[[ "$RETENTION_DAYS" =~ ^[0-9]+$ ]] || die "BACKUP_RETENTION_DAYS doit être un entier positif ou nul."

if [[ "$MODE" == "local" && -n "${DATABASE_URL:-}" ]]; then
  # libpq refuse le paramètre Prisma « ?schema=public » : on retire la partie requête.
  DB_URL_CLEAN="${DATABASE_URL%%\?*}"
fi

PG_DUMP_ARGS=(--clean --if-exists --no-owner --no-privileges --format=plain)

run_pg_dump() {
  case "$MODE" in
    local)
      command -v pg_dump >/dev/null 2>&1 || die "pg_dump introuvable localement. Installez postgresql-client ou utilisez --container <nom> / --compose-file <fichier>."
      if [[ -n "${DATABASE_URL:-}" ]]; then
        pg_dump "${PG_DUMP_ARGS[@]}" "$DB_URL_CLEAN"
      else
        PGHOST="$DB_HOST" PGPORT="$DB_PORT" PGUSER="$DB_USER" PGDATABASE="$DB_NAME" \
          pg_dump "${PG_DUMP_ARGS[@]}"
      fi
      ;;
    docker)
      command -v docker >/dev/null 2>&1 || die "docker est introuvable."
      [[ -n "$CONTAINER" ]] || die "--container (ou PG_CONTAINER) est obligatoire en mode docker."
      docker exec -i "$CONTAINER" pg_dump -U "$DB_USER" -d "$DB_NAME" "${PG_DUMP_ARGS[@]}"
      ;;
    compose)
      command -v docker >/dev/null 2>&1 || die "docker est introuvable."
      if [[ -z "$COMPOSE_FILE" ]]; then
        if [[ -f "docker-compose.prod.yml" ]]; then
          COMPOSE_FILE="docker-compose.prod.yml"
        else
          COMPOSE_FILE="docker-compose.yml"
        fi
      fi
      [[ -f "$COMPOSE_FILE" ]] || die "Fichier Compose introuvable : $COMPOSE_FILE"
      docker compose -f "$COMPOSE_FILE" exec -T "$SERVICE" pg_dump -U "$DB_USER" -d "$DB_NAME" "${PG_DUMP_ARGS[@]}"
      ;;
    *)
      die "Mode inconnu : $MODE (attendu : auto, local, docker ou compose)"
      ;;
  esac
}

mkdir -p "$BACKUP_DIR"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
FINAL_FILE="${BACKUP_DIR%/}/${PREFIX}_${DB_NAME}_${TIMESTAMP}.sql.gz"
TMP_FILE="${BACKUP_DIR%/}/.tmp_${TIMESTAMP}_$$.sql.gz"

cleanup() {
  [[ -f "$TMP_FILE" ]] && rm -f "$TMP_FILE"
}
trap cleanup EXIT

log "Démarrage de la sauvegarde de « $DB_NAME » (mode : $MODE)…"
if ! LC_ALL=C run_pg_dump | gzip -6 > "$TMP_FILE"; then
  die "Échec de pg_dump : aucune archive finale n'a été produite."
fi

[[ -s "$TMP_FILE" ]] || die "L'archive générée est vide."
gzip -t "$TMP_FILE" || die "L'archive gzip est corrompue."
mv -f "$TMP_FILE" "$FINAL_FILE"
trap - EXIT

log "Archive créée et vérifiée : $FINAL_FILE ($(du -h "$FINAL_FILE" | cut -f1))"

if (( RETENTION_DAYS > 0 )); then
  # find -mtime +N correspond à « strictement plus de N+1 périodes de 24 h » arrondies à l'inférieur.
  DELETED="$(find "$BACKUP_DIR" -maxdepth 1 -type f -name "${PREFIX}_*.sql.gz" -mtime "+$((RETENTION_DAYS - 1))" -print -delete)"
  if [[ -n "$DELETED" ]]; then
    log "Rétention ($RETENTION_DAYS j) — anciennes archives supprimées :" >&2
    while IFS= read -r f; do log "  - $f"; done <<< "$DELETED"
  fi
fi

printf '%s\n' "$FINAL_FILE"

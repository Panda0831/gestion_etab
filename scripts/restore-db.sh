#!/usr/bin/env bash
# Restauration d'une archive .sql.gz créée par scripts/backup-db.sh (ou pg_dump --clean --if-exists).
# La restauration écrase les objets de la base cible : confirmation explicite requise (--yes ou « OUI »).
set -euo pipefail

MODE="${RESTORE_MODE:-${BACKUP_MODE:-auto}}"
CONTAINER="${PG_CONTAINER:-}"
COMPOSE_FILE="${COMPOSE_FILE:-}"
SERVICE="${POSTGRES_SERVICE:-postgres}"
DB_USER="${POSTGRES_USER:-postgres}"
DB_NAME="${POSTGRES_DB:-gestion_etab}"
DB_HOST="${PGHOST:-localhost}"
DB_PORT="${PGPORT:-5432}"
ASSUME_YES=0
ARCHIVE=""

usage() {
  cat <<'EOF'
Usage : ./scripts/restore-db.sh <archive.sql.gz> [options]

Arguments :
  <archive.sql.gz>              Archive compressée produite par scripts/backup-db.sh

Options :
  -y, --yes                     Confirme la restauration sans invite interactive (scripts / cron)
  --mode <local|docker|compose|auto>
                                Mode d'exécution de psql (défaut : auto — privilégie Compose/conteneur
                                en cours d'exécution pour garantir la même version de psql)
  --container <nom>             Conteneur Docker PostgreSQL (implique --mode docker)
  --compose-file <chemin>       Fichier docker-compose (implique --mode compose)
  --service <nom>               Service PostgreSQL Compose (défaut : postgres)
  --user <role>                 Rôle PostgreSQL (défaut : POSTGRES_USER ou postgres)
  --db <nom>                    Base cible à restaurer (défaut : POSTGRES_DB ou gestion_etab)
  --host <hôte>                 Hôte en mode local (défaut : PGHOST ou localhost)
  --port <port>                 Port en mode local (défaut : PGPORT ou 5432)
  -h, --help                    Affiche cette aide

Attention : les objets présents dans l'archive sont supprimés puis recréés (--clean --if-exists).
Arrêtez l'application (ou passez-la en maintenance) pendant la restauration en production.
EOF
}

log() { printf '[restauration] %s\n' "$*" >&2; }
die() { printf '[restauration] ERREUR : %s\n' "$*" >&2; exit 1; }

while [[ $# -gt 0 ]]; do
  case "$1" in
    -y|--yes) ASSUME_YES=1; shift ;;
    --mode) MODE="${2:?--mode attend une valeur}"; shift 2 ;;
    --container) CONTAINER="${2:?--container attend une valeur}"; MODE="docker"; shift 2 ;;
    --compose-file) COMPOSE_FILE="${2:?--compose-file attend une valeur}"; MODE="compose"; shift 2 ;;
    --service) SERVICE="${2:?--service attend une valeur}"; shift 2 ;;
    --user) DB_USER="${2:?--user attend une valeur}"; shift 2 ;;
    --db) DB_NAME="${2:?--db attend une valeur}"; shift 2 ;;
    --host) DB_HOST="${2:?--host attend une valeur}"; shift 2 ;;
    --port) DB_PORT="${2:?--port attend une valeur}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    -* ) die "Option inconnue : $1 (utilisez --help)" ;;
    *)
      [[ -z "$ARCHIVE" ]] || die "Un seul fichier d'archive peut être fourni (reçu aussi : $1)."
      ARCHIVE="$1"
      shift
      ;;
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

[[ -n "$ARCHIVE" ]] || { usage >&2; die "Veuillez fournir le chemin d'une archive .sql.gz."; }
[[ -f "$ARCHIVE" ]] || die "Fichier introuvable : $ARCHIVE"
[[ -s "$ARCHIVE" ]] || die "Le fichier d'archive est vide : $ARCHIVE"
command -v gzip >/dev/null 2>&1 || die "gzip est introuvable."
gzip -t "$ARCHIVE" || die "L'archive gzip est illisible ou corrompue : $ARCHIVE"

if [[ "$MODE" == "local" && -n "${DATABASE_URL:-}" ]]; then
  DB_URL_CLEAN="${DATABASE_URL%%\?*}"
fi

run_psql() {
  case "$MODE" in
    local)
      command -v psql >/dev/null 2>&1 || die "psql introuvable localement. Installez postgresql-client ou utilisez --container <nom> / --compose-file <fichier>."
      if [[ -n "${DATABASE_URL:-}" ]]; then
        psql -X -v ON_ERROR_STOP=1 --single-transaction "$DB_URL_CLEAN"
      else
        PGHOST="$DB_HOST" PGPORT="$DB_PORT" PGUSER="$DB_USER" PGDATABASE="$DB_NAME" \
          psql -X -v ON_ERROR_STOP=1 --single-transaction
      fi
      ;;
    docker)
      command -v docker >/dev/null 2>&1 || die "docker est introuvable."
      [[ -n "$CONTAINER" ]] || die "--container (ou PG_CONTAINER) est obligatoire en mode docker."
      docker exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 --single-transaction -U "$DB_USER" -d "$DB_NAME"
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
      docker compose -f "$COMPOSE_FILE" exec -T "$SERVICE" psql -X -v ON_ERROR_STOP=1 --single-transaction -U "$DB_USER" -d "$DB_NAME"
      ;;
    *)
      die "Mode inconnu : $MODE (attendu : auto, local, docker ou compose)"
      ;;
  esac
}

if (( ASSUME_YES == 0 )); then
  printf '[restauration] ATTENTION : la base « %s » (mode %s) va être écrasée par %s.\n' "$DB_NAME" "$MODE" "$ARCHIVE" >&2
  if [[ -t 0 ]]; then
    read -r -p "Tapez OUI en majuscules pour confirmer : " REPONSE
    [[ "$REPONSE" == "OUI" ]] || die "Confirmation refusée : restauration annulée."
  else
    die "Confirmation non interactive impossible sans --yes. Relancez avec --yes pour confirmer."
  fi
fi

log "Restauration de $ARCHIVE vers « $DB_NAME » (mode : $MODE)…"
if ! LC_ALL=C gzip -dc "$ARCHIVE" | run_psql >&2; then
  die "Échec de la restauration (transaction annulée grâce à ON_ERROR_STOP=1 --single-transaction)."
fi

log "Restauration terminée avec succès dans la base « $DB_NAME »."

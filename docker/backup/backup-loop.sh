#!/bin/sh
# Boucle de sauvegarde planifiée exécutée dans le service « backup » (image postgres:15-alpine).
# Variables attendues :
#   PGHOST (défaut postgres), PGPORT (défaut 5432), POSTGRES_USER, PGPASSWORD, POSTGRES_DB
#   BACKUP_DIR (/backups), BACKUP_INTERVAL_HOURS (24), BACKUP_RETENTION_DAYS (7),
#   BACKUP_INITIAL_DELAY_SECONDS (30)
set -eu

# En PID 1 sous BusyBox ash, un sleep en avant-plan retarde le trap jusqu'à la fin du sleep.
# On lance donc sleep en tâche de fond et on l'interrompt explicitement au signal (arrêt < 1 s).
SLEEP_PID=""
arret_propre() {
  echo "[backup] Arrêt demandé, fermeture du service de sauvegarde."
  if [ -n "$SLEEP_PID" ]; then
    kill "$SLEEP_PID" 2>/dev/null || true
  fi
  exit 0
}
trap arret_propre TERM INT

dormir() {
  sleep "$1" &
  SLEEP_PID=$!
  wait "$SLEEP_PID" 2>/dev/null || true
  SLEEP_PID=""
}

PGHOST="${PGHOST:-postgres}"
PGPORT="${PGPORT:-5432}"
POSTGRES_USER="${POSTGRES_USER:-postgres}"
POSTGRES_DB="${POSTGRES_DB:-gestion_etab}"
BACKUP_DIR="${BACKUP_DIR:-/backups}"
INTERVAL_HOURS="${BACKUP_INTERVAL_HOURS:-24}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-7}"
INITIAL_DELAY="${BACKUP_INITIAL_DELAY_SECONDS:-30}"

: "${PGPASSWORD:?PGPASSWORD (mot de passe PostgreSQL) est requis}"

INTERVAL_SECONDS=$((INTERVAL_HOURS * 3600))
if [ "$INTERVAL_SECONDS" -le 0 ]; then
  echo "[backup] ERREUR : BACKUP_INTERVAL_HOURS doit être supérieur à 0." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
echo "[backup] Service de sauvegarde démarré : base=$POSTGRES_DB hôte=$PGHOST intervalle=${INTERVAL_HOURS}h rétention=${RETENTION_DAYS}j."

if [ "$INITIAL_DELAY" -gt 0 ]; then
  dormir "$INITIAL_DELAY"
fi

while true; do
  TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
  FINAL_FILE="$BACKUP_DIR/gestion_etab_${POSTGRES_DB}_${TIMESTAMP}.sql.gz"
  TMP_SQL="$BACKUP_DIR/.dump_${TIMESTAMP}.$$.sql"
  TMP_GZ="$BACKUP_DIR/.dump_${TIMESTAMP}.$$.sql.gz"

  echo "[backup] $(date -Iseconds) — Sauvegarde de $POSTGRES_DB…"
  if pg_dump -h "$PGHOST" -p "$PGPORT" -U "$POSTGRES_USER" -d "$POSTGRES_DB" \
      --clean --if-exists --no-owner --no-privileges --format=plain -f "$TMP_SQL"; then
    if gzip -6 -c "$TMP_SQL" > "$TMP_GZ" && gzip -t "$TMP_GZ"; then
      mv -f "$TMP_GZ" "$FINAL_FILE"
      rm -f "$TMP_SQL"
      echo "[backup] Archive créée : $FINAL_FILE"

      if [ "$RETENTION_DAYS" -gt 0 ]; then
        find "$BACKUP_DIR" -maxdepth 1 -type f -name 'gestion_etab_*.sql.gz' \
          -mtime "+$((RETENTION_DAYS - 1))" -delete
      fi
    else
      echo "[backup] ERREUR : compression ou vérification gzip échouée." >&2
      rm -f "$TMP_SQL" "$TMP_GZ"
    fi
  else
    echo "[backup] ERREUR : échec de pg_dump." >&2
    rm -f "$TMP_SQL" "$TMP_GZ"
  fi

  dormir "$INTERVAL_SECONDS"
done

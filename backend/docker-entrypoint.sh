#!/bin/sh
set -e

echo "[entrypoint] Application des migrations Prisma…"
node node_modules/prisma/build/index.js migrate deploy --schema=./prisma/schema.prisma

echo "[entrypoint] Démarrage de l'API NestJS…"
exec node backend/dist/main.js

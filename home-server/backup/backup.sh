#!/usr/bin/env bash
# Backup fuori casa di /mnt/dati con restic.
# Configurazione in /etc/restic/env (vedi restic.env.example).
set -euo pipefail

set -a
# shellcheck disable=SC1091
. /etc/restic/env
set +a

restic backup /mnt/dati \
  --exclude-caches \
  --exclude '/mnt/dati/immich/postgres' \
  --exclude '/mnt/dati/nextcloud' \
  --exclude '/mnt/dati/immich/library/thumbs' \
  --exclude '/mnt/dati/immich/library/encoded-video' \
  --tag automatico

# Conserva: 7 giornalieri, 4 settimanali, 12 mensili
restic forget --keep-daily 7 --keep-weekly 4 --keep-monthly 12 --prune

# Verifica a campione il 5% dei dati
restic check --read-data-subset=5%

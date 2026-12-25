#!/usr/bin/env bash
# Membangun websitenya lalu memasangnya di server: bash deploy/website.sh NAMA_SSH
set -euo pipefail
cd "$(dirname "$0")/.."
host=${1:?Sebutkan nama SSH servernya}
grep -qE '^VITE_BASEFORGE_URL=https://' .env.production.local

npm run build
tar czf - -C dist . | ssh "$host" 'set -e
  web=/var/www/space
  new=$(mktemp -d "$web/.baru-XXXX")
  trap "rm -rf $new" EXIT
  tar xzf - -C "$new"
  test -s "$new/index.html"
  chmod -R u=rwX,go=rX "$new"
  # Halaman yang masih terbuka tetap memakai berkas versi lama, jadi yang lama
  # baru dibuang setelah 30 hari. index.html dipasang terakhir.
  mkdir -p "$web/assets"
  cp -p "$new"/assets/* "$web/assets/"
  find "$new" -maxdepth 1 -type f ! -name index.html -exec cp -p {} "$web/" \;
  mv "$new/index.html" "$web/index.html"
  find "$web/assets" -type f -mtime +30 -delete'
echo "Terpasang."

#!/usr/bin/env bash
# Bagian deploy yang berjalan di server; dipanggil scripts/deploy.mjs.
#   install.sh pasang VERSI FOLDER   memasang website dan server MCP dari FOLDER
#   install.sh kembalikan            kembali ke versi sebelumnya
set -euo pipefail

web=${WEB_DIR:-/var/www/space}
mcp=${MCP_DIR:-$HOME/wekanzspace-mcp}
old=$mcp/web.prev
health=${HEALTH_URL:-http://127.0.0.1:5121/oauth/health}

restart() {
  systemctl --user restart wekanzspace-mcp
  for _ in $(seq 40); do
    # Tanpa argumen, versi apa pun diterima.
    if curl -fs "$health" | grep -q "${1:-\"ok\":true}"; then return 0; fi
    sleep 0.5
  done
  return 1
}

# index.html dipasang terakhir dan sekaligus, karena menunjuk berkas lainnya.
show_web() {
  cp "$1/version.json" "$web/version.json" 2>/dev/null || rm -f "$web/version.json"
  cp "$1/index.html" "$web/.index.new"
  chmod 644 "$web/.index.new"
  mv "$web/.index.new" "$web/index.html"
}

go_back() {
  if [ -d "$mcp/dist-mcp.prev" ]; then
    rm -rf "$mcp/dist-mcp.gagal"
    [ ! -d "$mcp/dist-mcp" ] || mv "$mcp/dist-mcp" "$mcp/dist-mcp.gagal"
    mv "$mcp/dist-mcp.prev" "$mcp/dist-mcp"
    restart || echo "Server MCP versi sebelumnya juga tidak menyala." >&2
  fi
  [ ! -f "$old/index.html" ] || show_web "$old"
}

case ${1:-} in
kembalikan)
  go_back
  ;;
pasang)
  version=$2
  new=$3
  # Semua diperiksa dulu sebelum ada yang diganti.
  test -s "$new/dist/index.html"
  grep -qF "\"$version\"" "$new/dist/version.json"
  for file in "$new"/dist-mcp/*.js "$new"/dist-mcp/assets/*.js; do
    node --check "$file"
  done

  # Berkas versi lama tetap ada selama 30 hari sejak diganti, untuk tab yang
  # masih terbuka dan untuk pengembalian.
  if [ -f "$mcp/web.files" ]; then
    (cd "$web/assets" && xargs -r touch -c < "$mcp/web.files")
  fi
  chmod -R u=rwX,go=rX "$new/dist"
  mkdir -p "$web/assets"
  cp "$new"/dist/assets/* "$web/assets/"
  find "$new/dist" -maxdepth 1 -type f ! -name index.html ! -name version.json \
    -exec cp {} "$web/" \;

  rm -rf "$old"
  mkdir -p "$old"
  for file in index.html version.json; do
    [ ! -f "$web/$file" ] || cp "$web/$file" "$old/"
  done

  chmod -R u=rwX,go= "$new/dist-mcp"
  rm -rf "$mcp/dist-mcp.prev" "$mcp/dist-mcp.new"
  cp -r "$new/dist-mcp" "$mcp/dist-mcp.new"
  [ ! -d "$mcp/dist-mcp" ] || mv "$mcp/dist-mcp" "$mcp/dist-mcp.prev"
  mv "$mcp/dist-mcp.new" "$mcp/dist-mcp"
  if ! restart "\"version\":\"$version\"" || ! show_web "$new/dist"; then
    echo "Versi $version tidak menyala, jadi versi sebelumnya dikembalikan." >&2
    go_back
    exit 1
  fi
  ls "$new/dist/assets" > "$mcp/web.files"
  find "$web/assets" -type f -mtime +30 -delete
  ;;
*)
  echo "Pilih pasang atau kembalikan." >&2
  exit 2
  ;;
esac

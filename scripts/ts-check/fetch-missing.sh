#!/usr/bin/env bash
# Fallback de instalación cuando `bun install` no converge contra el mirror
# privado (ver docs/ts-check-workaround.md). Descarga UNO A UNO cada tarball
# faltante desde su URL pinneada en bun.lock, verifica el sha512 y lo extrae
# en la ruta correcta dentro de node_modules.
#
# NO toca package.json, bunfig.toml ni bun.lock. Solo escribe en node_modules
# (ignorado por git).
#
# Uso:  bash scripts/ts-check/fetch-missing.sh
set -u
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
TSV="$TMP/missing.tsv"
FAIL="$TMP/failures.txt"; : > "$FAIL"

node scripts/ts-check/list-missing.mjs > "$TSV"
TOTAL=$(wc -l < "$TSV" | tr -d ' ')
echo "paquetes faltantes: $TOTAL"
[ "$TOTAL" -eq 0 ] && { echo "nada que hacer"; exit 0; }

N=0; OK=0; BAD=0
while IFS=$'\t' read -r rel url integ; do
  N=$((N+1))
  tgz="$TMP/pkg.tgz"
  code=""
  for attempt in 1 2 3; do
    code=$(curl -sL -o "$tgz" -w '%{http_code}' "$url")
    [ "$code" = "200" ] && [ -s "$tgz" ] && break
    sleep $((attempt*2))
  done
  if [ "$code" != "200" ] || [ ! -s "$tgz" ]; then
    echo "DLFAIL  $rel (http=$code)" | tee -a "$FAIL"; BAD=$((BAD+1)); sleep 2; continue
  fi
  if [ -n "$integ" ] && [[ "$integ" == sha512-* ]]; then
    want="${integ#sha512-}"
    got=$(openssl dgst -sha512 -binary "$tgz" | openssl base64 -A)
    if [ "$want" != "$got" ]; then
      echo "HASHFAIL $rel" | tee -a "$FAIL"; BAD=$((BAD+1)); sleep 2; continue
    fi
  fi
  mkdir -p "$rel"
  if tar -xzf "$tgz" -C "$rel" --strip-components=1 2>/dev/null; then
    OK=$((OK+1))
    [ $((N % 10)) -eq 0 ] && echo "  $N/$TOTAL  ok=$OK bad=$BAD"
  else
    echo "EXTRACTFAIL $rel" | tee -a "$FAIL"; BAD=$((BAD+1))
  fi
  sleep 2   # pausa: el mirror cierra conexiones si se lo satura
done < "$TSV"

echo "=== listo: total=$TOTAL ok=$OK bad=$BAD ==="
if [ "$BAD" -gt 0 ]; then echo "fallos:"; cat "$FAIL"; exit 1; fi

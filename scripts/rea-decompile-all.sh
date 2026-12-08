#!/usr/bin/env bash
# Regenerates the decompile dump of DRACULA.EXE (about 741 functions, a few
# minutes) into .tools/decompiled/, one file per function. Run via
# `npm run decompile`; grep the output instead of calling the MCP per question.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXE="${1:-$ROOT/.cd-en/DRACULA.EXE}"
OUT="${2:-$ROOT/.tools/decompiled}"

[ -f "$EXE" ] || { echo "rea-decompile-all: $EXE not found (see docs/ASSETS.md)" >&2; exit 1; }
if [ -e "$OUT" ]; then
  echo "rea-decompile-all: $OUT already exists; delete it to regenerate the dump." >&2
  exit 1
fi
mkdir -p "$(dirname "$OUT")"
exec "$ROOT/scripts/rea.sh" decompile-all "$EXE" --provider ghidra --output "$OUT"

#!/usr/bin/env bash
# Runs the REA CLI/MCP server with the Ghidra and JDK from .tools/ (see
# `npm run setup:re`). Used by .mcp.json (`rea mcp`) and `npm run rea -- <args>`.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TOOLS="$ROOT/.tools"

GHIDRA_DIR=("$TOOLS"/ghidra_*_PUBLIC)
JDK_DIRS=("$TOOLS"/jdk-*)
if [ ! -d "${GHIDRA_DIR[0]}" ] || [ ! -d "${JDK_DIRS[0]}" ]; then
  echo "rea.sh: Ghidra/JDK not found in .tools/; run 'npm run setup:re' first." >&2
  exit 1
fi

export GHIDRA_INSTALL_DIR="${GHIDRA_DIR[0]}"
export JAVA_HOME="${JDK_DIRS[0]}"
# Keeps renames and comments made in Ghidra when a binary is closed.
export REA_GHIDRA_CHECKPOINT_DIR="${REA_GHIDRA_CHECKPOINT_DIR:-$TOOLS/ghidra-checkpoints}"
mkdir -p "$REA_GHIDRA_CHECKPOINT_DIR"

exec npx --yes rea-agents@6 "$@"

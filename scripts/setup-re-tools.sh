#!/usr/bin/env bash
# Installs the reverse-engineering toolchain (Ghidra + a JDK) into the
# gitignored .tools/ directory at the repo root. Safe to re-run: a tool that is
# already installed is skipped. Run via `npm run setup:re`.
set -euo pipefail

GHIDRA_VERSION="12.2"
GHIDRA_DATE="20261016"
GHIDRA_URL="https://github.com/NationalSecurityAgency/ghidra/releases/download/Ghidra_${GHIDRA_VERSION}_build/ghidra_${GHIDRA_VERSION}_PUBLIC_${GHIDRA_DATE}.zip"
GHIDRA_SHA256="2c2cd776db3c1f6a097ba418922378ac3649cadd5e844a6f5f088ae628a7be67"

# Eclipse Temurin; Ghidra 12.2 needs JDK 21+.
JDK_DIR="jdk-25.0.5.1+2"
JDK_URL="https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5.1%2B2/OpenJDK25U-jdk_x64_linux_hotspot_25.0.5.1_2.tar.gz"
JDK_SHA256="760f91b22c3efc9bd1b64ff950598231be82928cc807e30691a0e7a2995a62c0"

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TOOLS="$ROOT/.tools"
DL="$TOOLS/dl"

if [ "$(uname -s)-$(uname -m)" != "Linux-x86_64" ]; then
  echo "setup-re-tools: only Linux x86_64 is supported (the pinned JDK is for it)." >&2
  exit 1
fi
for cmd in curl sha256sum unzip tar; do
  command -v "$cmd" >/dev/null || { echo "setup-re-tools: '$cmd' is required" >&2; exit 1; }
done

mkdir -p "$DL"

# fetch <url> <sha256> <file>: download into .tools/dl and verify the hash.
fetch() {
  local url="$1" sha="$2" file="$DL/$3"
  if [ -f "$file" ] && echo "$sha  $file" | sha256sum -c --status; then
    return
  fi
  echo "Downloading $url"
  curl -fL --retry 3 --progress-bar -o "$file.part" "$url"
  if ! echo "$sha  $file.part" | sha256sum -c --status; then
    rm -f "$file.part"
    echo "setup-re-tools: SHA-256 mismatch for $url" >&2
    exit 1
  fi
  mv "$file.part" "$file"
}

if [ -x "$TOOLS/ghidra_${GHIDRA_VERSION}_PUBLIC/ghidraRun" ]; then
  echo "Ghidra $GHIDRA_VERSION already installed"
else
  fetch "$GHIDRA_URL" "$GHIDRA_SHA256" ghidra.zip
  rm -rf "$TOOLS/ghidra_${GHIDRA_VERSION}_PUBLIC"
  unzip -q "$DL/ghidra.zip" -d "$TOOLS"
  echo "Installed Ghidra $GHIDRA_VERSION"
fi

if [ -x "$TOOLS/$JDK_DIR/bin/java" ]; then
  echo "JDK $JDK_DIR already installed"
else
  fetch "$JDK_URL" "$JDK_SHA256" jdk.tar.gz
  rm -rf "${TOOLS:?}/$JDK_DIR"
  tar -xzf "$DL/jdk.tar.gz" -C "$TOOLS"
  echo "Installed JDK $JDK_DIR"
fi

echo "Done. Check with: npm run rea -- doctor"

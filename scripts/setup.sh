#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="$(tr -d '[:space:]' < "$REPO_ROOT/.node-version")"
TOOLS_DIR="$REPO_ROOT/.tools"
NODE_DIR="$TOOLS_DIR/node"

OS="$(uname -s)"
ARCH="$(uname -m)"

case "$OS" in
  Linux) PLATFORM="linux" ;;
  Darwin) PLATFORM="darwin" ;;
  *) echo "Unsupported OS: $OS" >&2; exit 1 ;;
esac

case "$ARCH" in
  x86_64|amd64) NODE_ARCH="x64" ;;
  arm64|aarch64) NODE_ARCH="arm64" ;;
  *) echo "Unsupported architecture: $ARCH" >&2; exit 1 ;;
esac

if [ ! -x "$NODE_DIR/bin/node" ] || [ "$("$NODE_DIR/bin/node" -v)" != "v$VERSION" ]; then
  echo "Installing portable Node.js v$VERSION into .tools/node..."
  mkdir -p "$TOOLS_DIR"
  rm -rf "$NODE_DIR"
  ARCHIVE="node-v$VERSION-$PLATFORM-$NODE_ARCH.tar.gz"
  URL="https://nodejs.org/dist/v$VERSION/$ARCHIVE"
  TMP_DIR="$(mktemp -d)"
  curl -fsSL "$URL" -o "$TMP_DIR/$ARCHIVE"
  tar -xzf "$TMP_DIR/$ARCHIVE" -C "$TMP_DIR"
  mv "$TMP_DIR/node-v$VERSION-$PLATFORM-$NODE_ARCH" "$NODE_DIR"
  rm -rf "$TMP_DIR"
fi

export PATH="$NODE_DIR/bin:$PATH"

if [ -f "$REPO_ROOT/package.json" ]; then
  cd "$REPO_ROOT"
  if [ -f "$REPO_ROOT/package-lock.json" ]; then
    npm ci
  else
    npm install
  fi
fi

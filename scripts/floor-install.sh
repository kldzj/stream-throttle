#!/usr/bin/env bash
# Installs a packed tarball into an empty directory with the npm of the Node.js on PATH, then runs the floor smoke
# script against it. Usage: scripts/floor-install.sh path/to/kldzj-stream-throttle-1.2.0.tgz
set -euo pipefail

tarball=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
smoke=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/floor-smoke.cjs
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT

echo "Node $(node --version), npm $(npm --version)"
cd "$dir"
npm init -y > /dev/null
npm install --ignore-scripts --no-audit --no-fund "$tarball"
cp "$smoke" floor-smoke.cjs
node floor-smoke.cjs

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
# SPDX-License-Identifier: AGPL-3.0-only
# Additional terms (section 7): NOTICE.md
# Packs the built app and the service for install.sh (npm run package:service).
set -euo pipefail
cd "$(dirname "$0")/.."

DIR=$(mktemp -d)
trap 'rm -rf "$DIR"' EXIT
OUT=$DIR/strataprox-service
mkdir "$OUT"
cp -r dist "$OUT/app"
rm -f "$OUT/app/sw.js"
cp dist-service/strataprox.mjs service/install.sh service/strataprox.service LICENSE NOTICE.md "$OUT/"
# Which build this is, for the first line of the log: 1.0.0 for a release, otherwise the commit.
build=${VERSION:-sha-$(git rev-parse --short=7 HEAD)}
[ -n "${VERSION:-}" ] || git diff --quiet HEAD || build=$build-changed
echo "$build" > "$OUT/version"
# No files and attributes of macOS in the archive.
find "$OUT" -name .DS_Store -delete
export COPYFILE_DISABLE=1
extra=()
tar --version | grep -q bsdtar && extra=(--no-xattrs)
tar "${extra[@]+"${extra[@]}"}" -czf strataprox-service.tar.gz -C "$DIR" strataprox-service
echo "strataprox-service.tar.gz"

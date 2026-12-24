#!/usr/bin/env bash
# Copyright (c) 2026 JBAConsult - Architekturberatung Johannes Bayer-Albert
# SPDX-License-Identifier: MIT
#
# Every file the fork adds on top of the upstream base commit carries the MIT
# header of the fork (see CONTRIBUTING.md, "Copyright header"). Files that come
# from dcr-js are not checked: they keep their own notice.
#
# Usage: tools/check-mit-header.sh [<base-commit>] [<head>]

set -euo pipefail

BASE="${1:-723b0c42614dfc35693100bd10ac6b732e9079cc}"
HEAD="${2:-HEAD}"

COPYRIGHT_RE='Copyright \(c\) 20[0-9]{2}(-20[0-9]{2})? JBAConsult - Architekturberatung Johannes Bayer-Albert'
SPDX_RE='SPDX-License-Identifier: MIT'
HEADER_LINES=10

# Formats that cannot carry a comment.
exempt() {
  case "$1" in
    *.json | */yarn.lock | yarn.lock | */package-lock.json | package-lock.json | */pnpm-lock.yaml | pnpm-lock.yaml) return 0 ;;
    *) return 1 ;;
  esac
}

added="$(git diff --no-renames --diff-filter=A --name-only "$BASE" "$HEAD")"

# The file is written whole to a temporary file and its head is read from
# there: a pipe into `head` would close before `git show` is done with a large
# file, and under pipefail the check would end with 141 (SIGPIPE).
blob="$(mktemp)"
trap 'rm -f "$blob"' EXIT

missing=0
checked=0
while IFS= read -r file; do
  [ -n "$file" ] || continue
  if exempt "$file"; then
    echo "exempt   $file"
    continue
  fi
  git show "$HEAD:$file" >"$blob"
  top="$(head -n "$HEADER_LINES" "$blob")"
  checked=$((checked + 1))
  if grep -Eq "$COPYRIGHT_RE" <<<"$top" && grep -Fq "$SPDX_RE" <<<"$top"; then
    echo "ok       $file"
  else
    echo "MISSING  $file"
    missing=$((missing + 1))
  fi
done <<<"$added"

echo "checked $checked new file(s) against $BASE, $missing without the MIT header"
if [ "$missing" -ne 0 ]; then
  echo "::error::$missing new file(s) without the MIT header of the fork (see CONTRIBUTING.md)"
  exit 1
fi

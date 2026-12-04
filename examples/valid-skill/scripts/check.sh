#!/usr/bin/env bash
# Placeholder-free example checker: verifies the export file exists and is non-empty.
set -euo pipefail
file="${1:?usage: check.sh <export-file>}"
test -s "$file" || { echo "export missing or empty: $file" >&2; exit 1; }
echo "export looks fine: $file"

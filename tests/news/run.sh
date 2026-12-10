#!/bin/sh
set -eu
root=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
cd "$root/frontend"
export NODE_PATH="$root/frontend/node_modules"
exec node node_modules/@playwright/test/cli.js test --config "$root/tests/news/playwright.config.ts" "$@"

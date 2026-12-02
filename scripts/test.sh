#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
TASK_ROOT="$PWD"
trap 'cd "$TASK_ROOT"; docker compose -p volga-tests -f compose.test.yaml down -v' EXIT INT TERM
docker compose -p volga-tests -f compose.test.yaml up -d --wait
export TEST_DATABASE_URL=postgresql+asyncpg://volga:volga-test@localhost:55432/volga_test
export DATABASE_URL="$TEST_DATABASE_URL"
export ORGANIZER_KEY=test-organizer-only
cd platform
uv run alembic upgrade head
uv run alembic check
uv run alembic downgrade base
uv run alembic upgrade head
uv run pytest "$@"

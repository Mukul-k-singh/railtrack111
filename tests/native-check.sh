#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
mkdir -p .local
exec > >(tee .local/native-check.log) 2>&1
export PATH="$PWD/node_modules/.bin:$PATH"
bash tests/start-postgres.sh
redis-cli ping | grep -x PONG
export DATABASE_URL="postgresql://railcheck:$(cat .local/verify-password)@127.0.0.1:55441/postgres?schema=verify_$(date +%s)_$$&connection_limit=8"
export TEST_DATABASE_URL="$DATABASE_URL" LOCAL_DEMO=0 API_PORT=4011 WEB_PORT=5181 ORIGIN=http://localhost:5181
prisma migrate deploy
vitest run tests/core.test.ts --reporter=verbose
node --import tsx backend/server.ts > .local/native-api.log 2>&1 &
api=$!
web=''
cleanup(){ kill "$api" 2>/dev/null || true; if [ -n "$web" ]; then kill "$web" 2>/dev/null || true; fi; }
trap cleanup EXIT
vite frontend > .local/native-web.log 2>&1 &
web=$!
for i in {1..40}; do
  if curl -fsS "$ORIGIN/api/stations" -o /dev/null 2>/dev/null; then break; fi
  sleep .5
done
kill -0 "$api" "$web"
curl -fsS "$ORIGIN/api/stations" -o /dev/null
playwright test --reporter=list

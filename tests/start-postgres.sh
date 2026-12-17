#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
umask 077
mkdir -p .local
if [ -x .local/package/native/bin/initdb ]; then
  PATH="$PWD/.local/package/native/bin:$PATH"
fi
pgdir="$PWD/.local/verify-postgres"
if [ ! -f "$pgdir/PG_VERSION" ]; then
  openssl rand -hex 24 > .local/verify-password
  initdb -U railcheck -D "$pgdir" --locale=C -E UTF8 -A scram-sha-256 --pwfile=.local/verify-password
fi
if ! pg_ctl -D "$pgdir" status; then
  pg_ctl -D "$pgdir" -l "$PWD/.local/native-server.log" -o "-h 127.0.0.1 -p 55441 -k /tmp -c shared_buffers=32MB -c max_connections=24" -w start
fi

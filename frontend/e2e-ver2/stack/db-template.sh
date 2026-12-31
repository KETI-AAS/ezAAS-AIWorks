#!/usr/bin/env bash
# aiworks_tpl = engine schema.sql + this repository's database/migrations + reference.sql.
# Rebuilt only when one of those inputs changes. Usage: db-template.sh <container> <schema.sql> <migrations dir> <reference.sql>
set -euo pipefail
pg=$1; schema=$2; migrations=$3; reference=$4
q() { docker exec -i "$pg" psql -h 127.0.0.1 -U aas -d postgres -v ON_ERROR_STOP=1 -qAt -c "$1"; }
# CR is stripped: a CRLF checkout would otherwise end up inside function bodies
into() { tr -d '\r' | docker exec -i "$pg" psql -h 127.0.0.1 -U aas -d aiworks_tpl -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -q; }
for _ in $(seq 1 80); do q 'select 1' >/dev/null 2>&1 && break; sleep 0.5; done
mapfile -t extra < <(find "$migrations" -mindepth 2 -maxdepth 2 -name '*.sql' -printf '%f %p\n' | sort | cut -d' ' -f2-)
hash=$(cat "$0" "$schema" "${extra[@]}" "$reference" | tr -d '\r' | sha256sum | cut -c1-16)
mark=$(q "select coalesce(shobj_description(oid,'pg_database'),'') from pg_database where datname='aiworks_tpl'")
[ "$mark" = "e2e372 template $hash" ] && { echo "template  kept ($hash)"; exit 0; }
if [ "$(q "select count(*) from pg_database where datname='aiworks_tpl'")" = 1 ]; then
  case "$mark" in e2e372\ *) q 'drop database aiworks_tpl' ;; *) echo "REFUSED: aiworks_tpl has no e2e372 mark"; exit 2 ;; esac
fi
q 'create database aiworks_tpl'
q "comment on database aiworks_tpl is 'e2e372 building'"
into < "$schema" >/dev/null
for f in "${extra[@]}"; do
  if err=$(into < "$f" 2>&1); then echo "migration applied $(basename "$f")"
  elif grep -q 'ERROR:  42701' <<<"$err"; then echo "migration already in schema.sql $(basename "$f")"
  else echo "$err"; echo "migration failed $(basename "$f")"; exit 1; fi
done
into < "$reference" >/dev/null
q "comment on database aiworks_tpl is 'e2e372 template $hash'"
echo "template  built ($hash)"

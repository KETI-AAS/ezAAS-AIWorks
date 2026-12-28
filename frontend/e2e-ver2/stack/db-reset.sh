#!/usr/bin/env bash
# Usage: db-reset.sh <container> check|keep|fresh
#   check  only verify the marks      keep  create aiworks if missing      fresh  drop it and copy the template again
# Nothing is dropped unless the database carries the e2e372 mark and nobody is connected. No WITH (FORCE).
set -euo pipefail
pg=$1; mode=$2
q() { docker exec -i "$pg" psql -h 127.0.0.1 -U aas -d postgres -v ON_ERROR_STOP=1 -qAt -c "$1"; }
mark() { q "select coalesce(shobj_description(oid,'pg_database'),'') from pg_database where datname='$1'"; }
exists() { [ "$(q "select count(*) from pg_database where datname='$1'")" = 1 ]; }
q 'select 1' >/dev/null 2>&1 || { echo 'the database server of this stack is not running (run up first). Nothing was done.'; exit 1; }
case "$(mark aiworks_tpl)" in e2e372\ template\ *) ;; *) echo 'REFUSED: no marked template aiworks_tpl. Nothing was done.'; exit 2 ;; esac
if exists aiworks; then
  [ "$(mark aiworks)" = 'e2e372 test database' ] || { echo 'REFUSED: database aiworks has no e2e372 mark. Nothing was done.'; exit 2; }
fi
[ "$mode" = check ] && { echo 'database  marks ok'; exit 0; }
if [ "$mode" = fresh ] && exists aiworks; then
  n=1
  for _ in $(seq 1 40); do n=$(q "select count(*) from pg_stat_activity where datname='aiworks'"); [ "$n" = 0 ] && break; sleep 0.5; done
  [ "$n" = 0 ] || { echo "$n connections are still open on aiworks. Nothing was dropped."; exit 1; }
  q 'drop database aiworks'
fi
if ! exists aiworks; then
  q 'create database aiworks template aiworks_tpl'
  q 'alter database aiworks set search_path = aiworks, public'
  q "comment on database aiworks is 'e2e372 test database'"
  echo 'database  created from the template'
else
  echo 'database  kept'
fi

#!/usr/bin/env bash
# Schema of our template against a reference database, schema aiworks only. The reference is only read.
# The catalog listing is by name, so column order does not count; the dump diff shows the order as well.
# Usage: db-compare.sh <our container> <reference container> <reference database> <output dir>
set -euo pipefail
ours=$1; ref=$2; refdb=$3; out=$4
mkdir -p "$out"
ro() { docker exec -e PGOPTIONS='-c default_transaction_read_only=on' "$@"; }
dump() { ro "$1" pg_dump -h 127.0.0.1 -U aas -d "$2" --schema-only --no-owner --no-privileges -n aiworks | grep -vE '^(\\(un)?restrict|--|$)'; }
catalog() { ro "$1" psql -h 127.0.0.1 -U aas -d "$2" -v ON_ERROR_STOP=1 -qAt -c "
  select 'column '||table_name||'.'||column_name||' '||data_type||' null='||is_nullable||' default='||coalesce(column_default,'')||' identity='||is_identity||' generated='||is_generated from information_schema.columns where table_schema='aiworks'
  union all select 'constraint '||conrelid::regclass::text||' '||conname||' '||pg_get_constraintdef(oid) from pg_constraint where connamespace='aiworks'::regnamespace
  union all select 'index '||indexdef from pg_indexes where schemaname='aiworks'
  union all select 'trigger '||pg_get_triggerdef(t.oid) from pg_trigger t join pg_class r on r.oid=t.tgrelid where r.relnamespace='aiworks'::regnamespace and not t.tgisinternal
  union all select 'function '||proname||' '||md5(replace(pg_get_functiondef(oid),chr(13),'')) from pg_proc where pronamespace='aiworks'::regnamespace
  union all select 'view '||viewname||' '||md5(definition) from pg_views where schemaname='aiworks'
  union all select 'comment '||c.relname||' '||coalesce(a.attname,'')||' '||d.description from pg_description d join pg_class c on c.oid=d.objoid left join pg_attribute a on a.attrelid=d.objoid and a.attnum=d.objsubid where c.relnamespace='aiworks'::regnamespace
  union all select 'schema-comment '||coalesce(obj_description('aiworks'::regnamespace,'pg_namespace'),'')" | LC_ALL=C sort; }
dump "$ours" aiworks_tpl > "$out/ours.sql"; dump "$ref" "$refdb" > "$out/reference.sql"
catalog "$ours" aiworks_tpl > "$out/ours.catalog"; catalog "$ref" "$refdb" > "$out/reference.catalog"
echo "catalog lines ours=$(wc -l < "$out/ours.catalog") reference=$(wc -l < "$out/reference.catalog")"
echo "catalog diff lines $(diff "$out/ours.catalog" "$out/reference.catalog" | grep -c '^[<>]' || true)"
diff "$out/ours.catalog" "$out/reference.catalog" | head -60 || true
echo "dump diff lines $(diff "$out/ours.sql" "$out/reference.sql" | grep -c '^[<>]' || true)"
diff "$out/ours.sql" "$out/reference.sql" | head -60 || true

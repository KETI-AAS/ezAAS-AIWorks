#!/usr/bin/env bash
# Row count of every table of the test database that is not empty, plus the number of tables. Usage: db-counts.sh <container>
set -euo pipefail
# one query for all tables: a docker exec per table takes more than a minute on this PC
docker exec -i "$1" psql -h 127.0.0.1 -U aas -d aiworks -v ON_ERROR_STOP=1 -qAt -c "
  with t as (select tablename, (xpath('/row/c/text()', query_to_xml(format('select count(*) c from aiworks.%I', tablename), false, true, '')))[1]::text::bigint n
             from pg_tables where schemaname='aiworks')
  select line from (select 1 o, 'rows '||tablename||' '||n line from t where n > 0
                    union all select 2, 'tables '||count(*)||' rows-total '||sum(n) from t) x order by o, line"

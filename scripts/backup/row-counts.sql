-- Exact row count of every table in the public, auth and storage schemas, one "schema.table|count" line each.
-- Used by the production backup (.github/workflows/prod-backup.yml) to write the manifest, and by the weekly
-- restore check to compare a restored copy against it. Read-only.
--   psql "$DB_URL" -At -v ON_ERROR_STOP=1 -f scripts/backup/row-counts.sql
select t.table_schema || '.' || t.table_name,
       (xpath('/row/c/text()',
              query_to_xml(format('select count(*) as c from %I.%I', t.table_schema, t.table_name), false, true, '')))[1]::text::bigint
  from information_schema.tables t
 where t.table_schema in ('public', 'auth', 'storage')
   and t.table_type = 'BASE TABLE'
 order by 1;

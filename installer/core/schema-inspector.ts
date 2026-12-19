import { execFileSync } from 'node:child_process';
import { resolveDockerBin } from './docker-bin';
import type { SchemaExpected } from './types';

export const INSPECT_PUBLIC_SCHEMA_SQL = `
WITH public_tables AS (
  SELECT c.oid, c.relname AS table_name
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relkind IN ('r', 'p')
    AND c.relname NOT LIKE '_timescaledb_%'
    AND c.relname NOT LIKE '_hyper_%'
),
cols AS (
  SELECT
    ic.table_name,
    jsonb_object_agg(
      ic.column_name,
      jsonb_build_object(
        'type', CASE
          WHEN ic.data_type = 'USER-DEFINED' THEN ic.udt_name
          WHEN ic.data_type = 'ARRAY' THEN ic.udt_name
          ELSE ic.data_type
        END,
        'nullable', (ic.is_nullable = 'YES'),
        'default', ic.column_default,
        'maxLength', ic.character_maximum_length
      )
      ORDER BY ic.ordinal_position
    ) AS columns_json
  FROM information_schema.columns ic
  JOIN public_tables pt ON pt.table_name = ic.table_name
  WHERE ic.table_schema = 'public'
  GROUP BY ic.table_name
),
pks AS (
  SELECT
    pt.table_name,
    jsonb_agg(a.attname ORDER BY k.ord) AS pk_cols
  FROM public_tables pt
  JOIN pg_constraint con ON con.conrelid = pt.oid AND con.contype = 'p'
  CROSS JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord)
  JOIN pg_attribute a ON a.attrelid = pt.oid AND a.attnum = k.attnum
  GROUP BY pt.table_name
),
uqs AS (
  SELECT
    sub.table_name,
    jsonb_agg(sub.uq_cols ORDER BY sub.conname) AS uniques_json
  FROM (
    SELECT
      pt.table_name,
      con.conname,
      jsonb_agg(a.attname ORDER BY k.ord) AS uq_cols
    FROM public_tables pt
    JOIN pg_constraint con ON con.conrelid = pt.oid AND con.contype = 'u'
    CROSS JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord)
    JOIN pg_attribute a ON a.attrelid = pt.oid AND a.attnum = k.attnum
    GROUP BY pt.table_name, con.conname
  ) sub
  GROUP BY sub.table_name
),
fks AS (
  SELECT
    pt.table_name,
    jsonb_object_agg(con.conname, pg_get_constraintdef(con.oid, true) ORDER BY con.conname) AS fks_json
  FROM public_tables pt
  JOIN pg_constraint con ON con.conrelid = pt.oid AND con.contype = 'f'
  GROUP BY pt.table_name
),
idxs AS (
  SELECT
    pt.table_name,
    jsonb_object_agg(ic.relname, pg_get_indexdef(i.indexrelid) ORDER BY ic.relname) AS idxs_json
  FROM public_tables pt
  JOIN pg_index i ON i.indrelid = pt.oid
  JOIN pg_class ic ON ic.oid = i.indexrelid
  WHERE NOT i.indisprimary
    AND NOT EXISTS (
      SELECT 1 FROM pg_constraint con
      WHERE con.conindid = i.indexrelid AND con.contype IN ('p', 'u')
    )
  GROUP BY pt.table_name
),
tables_agg AS (
  SELECT COALESCE(
    jsonb_object_agg(
      pt.table_name,
      jsonb_build_object(
        'columns', COALESCE(cols.columns_json, '{}'::jsonb),
        'primaryKey', COALESCE(pks.pk_cols, '[]'::jsonb),
        'uniques', COALESCE(uqs.uniques_json, '[]'::jsonb),
        'indexes', COALESCE(idxs.idxs_json, '{}'::jsonb),
        'foreignKeys', COALESCE(fks.fks_json, '{}'::jsonb)
      )
      ORDER BY pt.table_name
    ),
    '{}'::jsonb
  ) AS tables_json
  FROM public_tables pt
  LEFT JOIN cols ON cols.table_name = pt.table_name
  LEFT JOIN pks ON pks.table_name = pt.table_name
  LEFT JOIN uqs ON uqs.table_name = pt.table_name
  LEFT JOIN idxs ON idxs.table_name = pt.table_name
  LEFT JOIN fks ON fks.table_name = pt.table_name
),
exts AS (
  SELECT COALESCE(
    jsonb_agg(extname ORDER BY extname),
    '[]'::jsonb
  ) AS exts_json
  FROM pg_extension
  WHERE extname <> 'plpgsql'
)
SELECT jsonb_build_object(
  'tables', (SELECT tables_json FROM tables_agg),
  'extensions', (SELECT exts_json FROM exts)
)::text;
`;

export function inspectSchemaInDockerPostgres(args: {
  dockerBin?: string;
  container: string;
  dbUser?: string;
  dbName?: string;
}): SchemaExpected {
  const docker = resolveDockerBin(args.dockerBin);
  const runPsql = (sql: string): string => {
    const envArgs = args.dbName ? ['-e', `POSTGRES_DB=${args.dbName}`] : [];
    const userExpr = args.dbUser ? args.dbUser : '$POSTGRES_USER';
    const dbExpr = args.dbName ? args.dbName : '$POSTGRES_DB';
    return execFileSync(
      docker,
      [
        'exec',
        '-i',
        ...envArgs,
        args.container,
        'sh',
        '-c',
        `psql -X -q -At -v ON_ERROR_STOP=1 -U "${userExpr}" -d "${dbExpr}"`,
      ],
      { input: sql, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
    ).trim();
  };

  const baseRaw = runPsql(INSPECT_PUBLIC_SCHEMA_SQL);
  const base = JSON.parse(baseRaw) as {
    tables: SchemaExpected['tables'];
    extensions: string[];
  };

  let hypertables: SchemaExpected['hypertables'] = {};
  const hasTimescale = runPsql(
    "SELECT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'timescaledb');",
  );
  if (hasTimescale === 't') {
    const htRaw = runPsql(`
      SELECT COALESCE(
        jsonb_object_agg(
          h.hypertable_name,
          jsonb_build_object(
            'timeColumn', COALESCE(d.column_name, ''),
            'compression', COALESCE(h.compression_enabled, false)
          )
          ORDER BY h.hypertable_name
        ),
        '{}'::jsonb
      )::text
      FROM timescaledb_information.hypertables h
      LEFT JOIN timescaledb_information.dimensions d
        ON d.hypertable_schema = h.hypertable_schema
       AND d.hypertable_name = h.hypertable_name
       AND d.dimension_number = 1
      WHERE h.hypertable_schema = 'public';
    `);
    hypertables = JSON.parse(htRaw || '{}');
  }

  let migrationLedger: SchemaExpected['migrationLedger'] = [];
  const hasLedger = runPsql(
    "SELECT to_regclass('public.syncdrive_schema_migrations') IS NOT NULL;",
  );
  if (hasLedger === 't') {
    const ledgerColCheck = runPsql(`
      SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'syncdrive_schema_migrations'
      ORDER BY ordinal_position;
    `);
    const cols = new Set(ledgerColCheck.split('\n').map((s) => s.trim()));
    const idCol = cols.has('migration_id') ? 'migration_id' : cols.has('filename') ? 'filename' : 'id';
    const sumCol = cols.has('checksum') ? 'checksum' : 'sha256';
    const ledgerRaw = runPsql(`
      SELECT COALESCE(
        jsonb_agg(
          jsonb_build_object('id', ${idCol}, 'checksum', 'sha256:' || REPLACE(${sumCol}, 'sha256:', ''))
          ORDER BY applied_at ASC, ${idCol} ASC
        ),
        '[]'::jsonb
      )::text
      FROM public.syncdrive_schema_migrations;
    `);
    migrationLedger = JSON.parse(ledgerRaw || '[]');
  }

  return {
    tables: base.tables ?? {},
    hypertables,
    extensions: base.extensions ?? [],
    migrationLedger,
  };
}

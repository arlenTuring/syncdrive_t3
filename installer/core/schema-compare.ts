import type {
  ProgressEvent,
  SchemaColumnSpec,
  SchemaDiff,
  SchemaDiscrepancy,
  SchemaExpected,
} from './types';

// 時序表與 uuid_generate_v4() 預設值要用到，缺了資料寫不進去
const REQUIRED_EXTENSIONS = new Set(['timescaledb', 'uuid-ossp']);

function isInternalTimescaleTable(tableName: string): boolean {
  return tableName.startsWith('_timescaledb_') || tableName.startsWith('_hyper_');
}

function formatColumnType(col: SchemaColumnSpec): string {
  if (col.maxLength && (col.type === 'character varying' || col.type === 'character')) {
    return `${col.type}(${col.maxLength})`;
  }
  return col.type;
}

function normalizeSqlDef(def: string | null | undefined): string {
  if (def === null || def === undefined) return '';
  return def
    .replace(/\bpublic\./g, '')
    .replace(/\('([^']*)'::character varying\)::text/g, "'$1'")
    .replace(/'([^']*)'::character varying/g, "'$1'")
    .replace(/'([^']*)'::text/g, "'$1'")
    .replace(/\(ARRAY\[([^\]]*)\]\)::(?:text|character varying)\[\]/g, 'ARRAY[$1]')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripOuterParens(s: string): string {
  while (s.startsWith('(') && s.endsWith(')')) {
    let depth = 0;
    for (let i = 0; i < s.length; i += 1) {
      if (s[i] === '(') depth += 1;
      else if (s[i] === ')') depth -= 1;
      if (depth === 0 && i < s.length - 1) return s;
    }
    s = s.slice(1, -1);
  }
  return s;
}

// 預設值寫法不同但結果相同：常數轉型、uuid 產生函式、轉成欄位自己的型別
function normalizeDefault(def: string | null | undefined, columnType: string): string {
  let s = normalizeSqlDef(def)
    .replace(/'(-?\d+(?:\.\d+)?)'::(?:bigint|integer|smallint|numeric|real|double precision)/g, '$1')
    .replace(/\buuid_generate_v4\(\)/g, 'gen_random_uuid()');
  if (s.endsWith(`::${columnType}`)) s = s.slice(0, -`::${columnType}`.length);
  return stripOuterParens(s);
}

// 索引用定義比對、不看名稱：舊主機由 migration 建（未加引號＝小寫名、DESC），全新安裝另有 TypeORM 同義索引
function indexSignature(def: string): string {
  return normalizeSqlDef(def)
    .replace(/^CREATE (UNIQUE )?INDEX \S+ ON /, 'CREATE $1INDEX ON ')
    .replace(/USING btree \(([^()]*)\)/, (m, cols: string) => {
      const parts = cols.split(', ');
      // 全部欄位同一方向的 btree 可反向掃描，與全正向等價
      return parts.every((p) => p.endsWith(' DESC'))
        ? `USING btree (${parts.map((p) => p.slice(0, -' DESC'.length)).join(', ')})`
        : m;
    });
}

// 唯一限制與同欄位、無條件的唯一索引等價
function uniqueSignature(table: string, cols: string): string {
  return `CREATE UNIQUE INDEX ON ${table} USING btree (${cols.split(',').join(', ')})`;
}

function normalizeUniques(uniques: string[][]): string[] {
  return uniques.map((cols) => cols.join(',')).sort();
}

export function compareExpectedAndActualSchema(
  expected: SchemaExpected,
  actual: SchemaExpected,
  onEvent?: (e: ProgressEvent) => void,
): SchemaDiff {
  const emit = (stage: string, label: string, done: number, total: number, detail?: string) => {
    onEvent?.({ type: 'progress', stage, label, done, total, detail });
  };

  const items: SchemaDiscrepancy[] = [];

  const expTables = Object.keys(expected.tables)
    .filter((t) => !isInternalTimescaleTable(t))
    .sort();
  const actTables = Object.keys(actual.tables)
    .filter((t) => !isInternalTimescaleTable(t))
    .sort();
  const expTableSet = new Set(expTables);
  const actTableSet = new Set(actTables);

  // 1. 比對資料表
  emit('tables', '比對資料表', 1, 6);
  for (const t of expTables) {
    if (!actTableSet.has(t)) {
      items.push({
        kind: 'missing',
        objectType: 'table',
        objectName: t,
        expected: '存在',
        actual: '—',
      });
    }
  }
  for (const t of actTables) {
    if (!expTableSet.has(t)) {
      items.push({
        kind: 'extra',
        objectType: 'table',
        objectName: t,
        expected: '—',
        actual: '存在',
      });
    }
  }

  // 2. 比對欄位
  emit('columns', '比對欄位', 2, 6);
  let actualColumnCount = 0;
  for (const t of actTables) {
    actualColumnCount += Object.keys(actual.tables[t]?.columns ?? {}).length;
  }

  for (const t of expTables) {
    if (!actTableSet.has(t)) continue;
    const expCols = expected.tables[t].columns ?? {};
    const actCols = actual.tables[t].columns ?? {};

    for (const colName of Object.keys(expCols).sort()) {
      const eCol = expCols[colName];
      const aCol = actCols[colName];
      if (!aCol) {
        items.push({
          kind: 'missing',
          objectType: 'column',
          objectName: `${t}.${colName}`,
          expected: formatColumnType(eCol),
          actual: '—',
        });
        continue;
      }

      const eType = formatColumnType(eCol);
      const aType = formatColumnType(aCol);
      if (eType !== aType) {
        items.push({
          kind: 'different',
          objectType: 'column',
          objectName: `${t}.${colName} 型別`,
          expected: eType,
          actual: aType,
        });
      } else if (eCol.nullable !== aCol.nullable) {
        items.push({
          kind: 'different',
          objectType: 'column',
          objectName: `${t}.${colName} 空值限制`,
          expected: eCol.nullable ? 'NULL' : 'NOT NULL',
          actual: aCol.nullable ? 'NULL' : 'NOT NULL',
        });
      } else if (normalizeDefault(eCol.default, eCol.type) !== normalizeDefault(aCol.default, aCol.type)) {
        items.push({
          kind: 'different',
          objectType: 'column',
          objectName: `${t}.${colName} 預設值`,
          expected: eCol.default ?? 'NULL',
          actual: aCol.default ?? 'NULL',
        });
      }
    }

    for (const colName of Object.keys(actCols).sort()) {
      if (!expCols[colName]) {
        items.push({
          kind: 'extra',
          objectType: 'column',
          objectName: `${t}.${colName}`,
          expected: '—',
          actual: formatColumnType(actCols[colName]),
        });
      }
    }
  }

  // 3. 比對索引與限制（PK、Unique、Index、FK）
  emit('indexes', '比對索引與限制', 3, 6);
  let actualIndexCount = 0;
  for (const t of actTables) {
    const spec = actual.tables[t];
    if (!spec) continue;
    actualIndexCount +=
      (spec.primaryKey.length > 0 ? 1 : 0) +
      spec.uniques.length +
      Object.keys(spec.indexes).length;
  }

  for (const t of expTables) {
    if (!actTableSet.has(t)) continue;
    const eSpec = expected.tables[t];
    const aSpec = actual.tables[t];

    const ePk = eSpec.primaryKey.join(', ');
    const aPk = aSpec.primaryKey.join(', ');
    if (ePk !== aPk) {
      if (ePk && !aPk) {
        items.push({
          kind: 'missing',
          objectType: 'primaryKey',
          objectName: `${t} 主鍵`,
          expected: `(${ePk})`,
          actual: '—',
        });
      } else if (!ePk && aPk) {
        items.push({
          kind: 'extra',
          objectType: 'primaryKey',
          objectName: `${t} 主鍵`,
          expected: '—',
          actual: `(${aPk})`,
        });
      } else {
        items.push({
          kind: 'different',
          objectType: 'primaryKey',
          objectName: `${t} 主鍵`,
          expected: `(${ePk})`,
          actual: `(${aPk})`,
        });
      }
    }

    const eUqs = new Set(normalizeUniques(eSpec.uniques ?? []));
    const aUqs = new Set(normalizeUniques(aSpec.uniques ?? []));
    const eIdx = eSpec.indexes ?? {};
    const aIdx = aSpec.indexes ?? {};
    const eSigs = new Set([
      ...Object.values(eIdx).map(indexSignature),
      ...Array.from(eUqs, (u) => uniqueSignature(t, u)),
    ]);
    const aSigs = new Set([
      ...Object.values(aIdx).map(indexSignature),
      ...Array.from(aUqs, (u) => uniqueSignature(t, u)),
    ]);
    for (const u of eUqs) {
      if (!aSigs.has(uniqueSignature(t, u))) {
        items.push({
          kind: 'missing',
          objectType: 'unique',
          objectName: `${t} 唯一限制 (${u})`,
          expected: `UNIQUE (${u})`,
          actual: '—',
        });
      }
    }
    for (const u of aUqs) {
      if (!eSigs.has(uniqueSignature(t, u))) {
        items.push({
          kind: 'extra',
          objectType: 'unique',
          objectName: `${t} 唯一限制 (${u})`,
          expected: '—',
          actual: `UNIQUE (${u})`,
        });
      }
    }

    const aNameByLower = new Map(Object.keys(aIdx).map((n) => [n.toLowerCase(), n]));
    const eNamesLower = new Set(Object.keys(eIdx).map((n) => n.toLowerCase()));
    for (const idxName of Object.keys(eIdx).sort()) {
      const eDef = eIdx[idxName];
      if (aSigs.has(indexSignature(eDef))) continue;
      const aName = aNameByLower.get(idxName.toLowerCase());
      if (!aName) {
        items.push({
          kind: 'missing',
          objectType: 'index',
          objectName: idxName,
          expected: eDef,
          actual: '—',
        });
      } else {
        items.push({
          kind: 'different',
          objectType: 'index',
          objectName: idxName,
          expected: eDef,
          actual: aIdx[aName],
        });
      }
    }
    for (const idxName of Object.keys(aIdx).sort()) {
      if (!eSigs.has(indexSignature(aIdx[idxName])) && !eNamesLower.has(idxName.toLowerCase())) {
        items.push({
          kind: 'extra',
          objectType: 'index',
          objectName: idxName,
          expected: '—',
          actual: aSpec.indexes[idxName],
        });
      }
    }

    for (const fkName of Object.keys(eSpec.foreignKeys ?? {}).sort()) {
      const eFk = eSpec.foreignKeys[fkName];
      const aFk = aSpec.foreignKeys?.[fkName];
      if (!aFk) {
        items.push({
          kind: 'missing',
          objectType: 'foreignKey',
          objectName: `${t}.${fkName}`,
          expected: eFk,
          actual: '—',
        });
      } else if (normalizeSqlDef(eFk) !== normalizeSqlDef(aFk)) {
        items.push({
          kind: 'different',
          objectType: 'foreignKey',
          objectName: `${t}.${fkName}`,
          expected: eFk,
          actual: aFk,
        });
      }
    }
    for (const fkName of Object.keys(aSpec.foreignKeys ?? {}).sort()) {
      if (!eSpec.foreignKeys?.[fkName]) {
        items.push({
          kind: 'extra',
          objectType: 'foreignKey',
          objectName: `${t}.${fkName}`,
          expected: '—',
          actual: aSpec.foreignKeys[fkName],
        });
      }
    }
  }

  // 4. 比對時序表設定與擴充套件
  emit('hypertables', '比對時序表設定', 4, 6);
  const eExts = new Set(expected.extensions ?? []);
  const aExts = new Set(actual.extensions ?? []);
  for (const ext of Array.from(eExts).sort()) {
    if (!aExts.has(ext)) {
      items.push({
        kind: 'missing',
        objectType: 'extension',
        objectName: ext,
        expected: '已啟用',
        actual: '—',
      });
    }
  }

  for (const htName of Object.keys(expected.hypertables ?? {}).sort()) {
    const eHt = expected.hypertables[htName];
    const aHt = actual.hypertables?.[htName];
    if (!aHt) {
      items.push({
        kind: 'missing',
        objectType: 'hypertable',
        objectName: htName,
        expected: `time=${eHt.timeColumn}, compress=${eHt.compression}`,
        actual: '—',
      });
    } else if (eHt.timeColumn !== aHt.timeColumn || eHt.compression !== aHt.compression) {
      items.push({
        kind: 'different',
        objectType: 'hypertable',
        objectName: htName,
        expected: `time=${eHt.timeColumn}, compress=${eHt.compression}`,
        actual: `time=${aHt.timeColumn}, compress=${aHt.compression}`,
      });
    }
  }

  // 5. 比對 Migration 紀錄
  emit('migrations', '比對 Migration 紀錄', 5, 6);
  const expMigMap = new Map(expected.migrationLedger.map((m) => [m.id, m.checksum]));
  const actMigMap = new Map(actual.migrationLedger.map((m) => [m.id, m.checksum]));
  for (const [id, eSum] of expMigMap.entries()) {
    const aSum = actMigMap.get(id);
    if (!aSum) {
      items.push({
        kind: 'missing',
        objectType: 'migration',
        objectName: id,
        expected: eSum.slice(0, 19),
        actual: '—',
      });
    } else if (eSum.toLowerCase() !== aSum.toLowerCase()) {
      items.push({
        kind: 'different',
        objectType: 'migration',
        objectName: id,
        expected: eSum.slice(0, 19),
        actual: aSum.slice(0, 19),
      });
    }
  }
  for (const [id, aSum] of actMigMap.entries()) {
    if (!expMigMap.has(id)) {
      items.push({
        kind: 'extra',
        objectType: 'migration',
        objectName: id,
        expected: '—',
        actual: aSum.slice(0, 19),
      });
    }
  }

  const orderRank: Record<SchemaDiscrepancy['kind'], number> = {
    missing: 1,
    different: 2,
    extra: 3,
  };
  items.sort((a, b) => {
    if (orderRank[a.kind] !== orderRank[b.kind]) {
      return orderRank[a.kind] - orderRank[b.kind];
    }
    return a.objectName.localeCompare(b.objectName);
  });

  // 一般索引只影響查詢速度、pgcrypto 等系統沒用到的擴充套件：列出但不鎖資料同步（使用者 2026-12-19 決定）
  const isAdvisory = (i: SchemaDiscrepancy): boolean =>
    (i.objectType === 'index' && !/^CREATE UNIQUE/.test(i.expected) && !/^CREATE UNIQUE/.test(i.actual)) ||
    (i.objectType === 'extension' && !REQUIRED_EXTENSIONS.has(i.objectName));
  const missing = items.filter((i) => i.kind === 'missing').length;
  const different = items.filter((i) => i.kind === 'different').length;
  const extra = items.filter((i) => i.kind === 'extra').length;

  emit('done', '比對完成', 6, 6);

  return {
    consistent: missing === 0 && different === 0 && extra === 0,
    blocking: items.some((i) => i.kind !== 'extra' && !isAdvisory(i)),
    counts: {
      tables: actTables.length,
      columns: actualColumnCount,
      indexes: actualIndexCount,
      migrations: actual.migrationLedger.length,
    },
    summary: { missing, different, extra },
    items,
  };
}

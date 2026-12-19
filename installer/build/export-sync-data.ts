import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  extractJsonPathValues,
  flattenSyncTables,
  loadSyncTablesConfig,
  querySyncTableRowsInDockerPostgres,
} from '../core/sync-data-export';
import type { BundleDataSourceInfo } from '../core/types';

interface CliOptions {
  outDir: string;
  container: string;
  noData: boolean;
  mapsDir?: string;
  mediaDir?: string;
}

function parseArgs(argv: string[]): CliOptions {
  let outDir = '';
  let container = 'syncdrive_postgres';
  let noData = false;
  let mapsDir: string | undefined;
  let mediaDir: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--out-dir' && argv[i + 1]) {
      outDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--data-from' && argv[i + 1]) {
      container = argv[i + 1];
      i += 1;
    } else if (arg === '--no-data') {
      noData = true;
    } else if (arg === '--maps-dir' && argv[i + 1]) {
      mapsDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (arg === '--media-dir' && argv[i + 1]) {
      mediaDir = path.resolve(argv[i + 1]);
      i += 1;
    }
  }

  if (!outDir) {
    throw new Error(
      '用法：export-sync-data.ts --out-dir <stageRoot> [--data-from <dbContainer>] [--no-data]',
    );
  }
  return { outDir, container, noData, mapsDir, mediaDir };
}

function formatLocalIsoWithOffset(d: Date): string {
  const pad = (n: number) => String(Math.abs(Math.trunc(n))).padStart(2, '0');
  const tzMin = -d.getTimezoneOffset();
  const sign = tzMin >= 0 ? '+' : '-';
  const hh = pad(Math.floor(Math.abs(tzMin) / 60));
  const mm = pad(Math.abs(tzMin) % 60);
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` +
    `T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${sign}${hh}:${mm}`
  );
}

function main(): void {
  const opts = parseArgs(process.argv.slice(2));
  const repoRoot = path.resolve(__dirname, '..', '..');
  const syncConfigPath = path.join(repoRoot, 'deploy', 'sync-tables.json');
  const config = loadSyncTablesConfig(syncConfigPath);
  const allTables = flattenSyncTables(config);

  const dataDir = path.join(opts.outDir, 'data');
  const mapsOutDir = path.join(opts.outDir, 'files', 'maps');
  const mediaOutDir = path.join(opts.outDir, 'files', 'media');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(mapsOutDir, { recursive: true });
  fs.mkdirSync(mediaOutDir, { recursive: true });

  const metaOutPath = path.join(opts.outDir, '.data-source.json');

  if (opts.noData) {
    fs.writeFileSync(metaOutPath, JSON.stringify({ dataSource: null }, null, 2) + '\n', 'utf8');
    console.log('==> 已指定 --no-data：略過可同步資料與地圖／媒體檔匯出');
    return;
  }

  const mapsSrcDir = opts.mapsDir ?? path.join(repoRoot, 'backend', 'data', 'published-maps');
  const mediaSrcDir = opts.mediaDir ?? path.join(repoRoot, 'backend', 'data', 'media', 'objects');

  let totalRows = 0;
  let populatedTables = 0;
  let copiedMaps = 0;
  let copiedMedia = 0;

  for (const { tableConfig } of allTables) {
    const records = querySyncTableRowsInDockerPostgres({
      container: opts.container,
      tableConfig,
    });
    const ndjsonPath = path.join(dataDir, `${tableConfig.table}.ndjson`);
    const content = records.length > 0 ? records.map((r) => JSON.stringify(r)).join('\n') + '\n' : '';
    fs.writeFileSync(ndjsonPath, content, 'utf8');

    if (records.length > 0) {
      populatedTables += 1;
      totalRows += records.length;
    }

    if (tableConfig.files?.kind === 'published-map' && fs.existsSync(mapsSrcDir)) {
      const keyCol = tableConfig.files.keyColumn ?? 'map_id';
      for (const rec of records) {
        const mapId = String(rec.row[keyCol] ?? '').trim();
        if (!mapId) continue;
        for (const candidate of [`${mapId}.json`, `${mapId}.meta.json`]) {
          const src = path.join(mapsSrcDir, candidate);
          if (fs.existsSync(src) && fs.statSync(src).isFile()) {
            fs.copyFileSync(src, path.join(mapsOutDir, candidate));
            if (!candidate.endsWith('.meta.json')) copiedMaps += 1;
          }
        }
      }
      const activeMapSrc = path.join(mapsSrcDir, 'active-map.json');
      if (fs.existsSync(activeMapSrc) && fs.statSync(activeMapSrc).isFile()) {
        fs.copyFileSync(activeMapSrc, path.join(mapsOutDir, 'active-map.json'));
      }
    }

    if (tableConfig.files?.kind === 'media-object' && fs.existsSync(mediaSrcDir)) {
      const jsonPath = tableConfig.files.jsonPath ?? 'body.file.storageKey';
      for (const rec of records) {
        const keys = extractJsonPathValues(rec.row, jsonPath);
        for (const rawKey of keys) {
          const storageKey = String(rawKey ?? '').trim();
          if (!storageKey || storageKey.includes('..') || storageKey.startsWith('/')) continue;
          const src = path.join(mediaSrcDir, storageKey);
          if (fs.existsSync(src) && fs.statSync(src).isFile()) {
            const dst = path.join(mediaOutDir, storageKey);
            fs.mkdirSync(path.dirname(dst), { recursive: true });
            fs.copyFileSync(src, dst);
            copiedMedia += 1;
          }
        }
      }
    }
  }

  const dataSource: BundleDataSourceInfo = {
    host: os.hostname(),
    exportedAt: formatLocalIsoWithOffset(new Date()),
    hasData: true,
  };
  fs.writeFileSync(metaOutPath, JSON.stringify({ dataSource }, null, 2) + '\n', 'utf8');

  console.log(
    `  ✓ 已從 ${opts.container} 匯出 ${allTables.length} 張可同步表（${populatedTables} 張有資料，共 ${totalRows} 筆）、${copiedMaps} 張已發布地圖、${copiedMedia} 個媒體檔`,
  );
}

try {
  main();
} catch (err) {
  console.error('匯出可同步資料失敗：', err);
  process.exit(1);
}

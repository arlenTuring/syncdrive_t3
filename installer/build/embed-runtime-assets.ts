import * as fs from 'node:fs';
import * as path from 'node:path';

const MIME_BY_EXT: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function walkFiles(dir: string, baseDir = dir): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.DS_Store') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, baseDir));
    } else if (entry.isFile()) {
      out.push(path.relative(baseDir, full).split(path.sep).join('/'));
    }
  }
  return out.sort();
}

function main(): void {
  const installerRoot = path.resolve(__dirname, '..');
  const repoRoot = path.resolve(installerRoot, '..');
  const uiDistDir = path.join(installerRoot, 'dist', 'ui');
  const workerCjsPath = path.join(installerRoot, 'dist', 'job-worker.cjs');
  const syncTablesPath = path.join(repoRoot, 'deploy', 'sync-tables.json');
  const stubPath = path.join(installerRoot, 'server', 'embedded-runtime.generated.ts');

  const stubLines = [
    '// 預設空殼（建置時由 embed-runtime-assets.ts 注入至 dist/cli.cjs，建置後自動還原）',
    '',
    'export interface EmbeddedUiAsset {',
    '  mime: string;',
    '  base64: string;',
    '}',
    '',
    'export const EMBEDDED_UI_FILES: Record<string, EmbeddedUiAsset> = {};',
    "export const EMBEDDED_JOB_WORKER_CJS_BASE64 = '';",
    "export const EMBEDDED_SYNC_TABLES_JSON = '';",
    '',
  ];

  if (process.argv.includes('--clean-stub')) {
    fs.writeFileSync(stubPath, stubLines.join('\n'), 'utf8');
    return;
  }

  if (!fs.existsSync(path.join(uiDistDir, 'index.html'))) {
    throw new Error(`找不到前端建置產物：${path.join(uiDistDir, 'index.html')}（請先執行 npm run build:ui）`);
  }
  if (!fs.existsSync(workerCjsPath)) {
    throw new Error(`找不到背景工作建置產物：${workerCjsPath}`);
  }
  if (!fs.existsSync(syncTablesPath)) {
    throw new Error(`找不到可同步資料表設定：${syncTablesPath}`);
  }

  const uiFiles: Record<string, { mime: string; base64: string }> = {};
  for (const rel of walkFiles(uiDistDir)) {
    const full = path.join(uiDistDir, rel);
    const ext = path.extname(rel).toLowerCase();
    const mime = MIME_BY_EXT[ext] ?? 'application/octet-stream';
    const base64 = fs.readFileSync(full).toString('base64');
    uiFiles[rel] = { mime, base64 };
  }

  const workerBase64 = fs.readFileSync(workerCjsPath).toString('base64');
  const syncTablesRaw = fs.readFileSync(syncTablesPath, 'utf8');

  const lines = [
    '// 自動生成檔案（由 installer/build/embed-runtime-assets.ts 產出），請勿手動編輯',
    '',
    'export interface EmbeddedUiAsset {',
    '  mime: string;',
    '  base64: string;',
    '}',
    '',
    `export const EMBEDDED_UI_FILES: Record<string, EmbeddedUiAsset> = ${JSON.stringify(uiFiles, null, 2)};`,
    '',
    `export const EMBEDDED_JOB_WORKER_CJS_BASE64 = ${JSON.stringify(workerBase64)};`,
    '',
    `export const EMBEDDED_SYNC_TABLES_JSON = ${JSON.stringify(syncTablesRaw)};`,
    '',
  ];

  fs.writeFileSync(stubPath, lines.join('\n'), 'utf8');
  console.log(
    `  ✓ 已內嵌執行時期資產：UI 檔案 ${Object.keys(uiFiles).length} 個、背景 Worker (${Math.round(workerBase64.length / 1024)} KB)`,
  );
}

main();

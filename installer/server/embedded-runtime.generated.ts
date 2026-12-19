// 預設空殼（建置時由 embed-runtime-assets.ts 注入至 dist/cli.cjs，建置後自動還原）

export interface EmbeddedUiAsset {
  mime: string;
  base64: string;
}

export const EMBEDDED_UI_FILES: Record<string, EmbeddedUiAsset> = {};
export const EMBEDDED_JOB_WORKER_CJS_BASE64 = '';
export const EMBEDDED_SYNC_TABLES_JSON = '';

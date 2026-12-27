export interface BundleImageEntry {
  ref: string;
  id: string;
  /** Docker 29（containerd 儲存）的映像編號用這個，不是 id；舊更新包沒有 */
  manifestDigest?: string;
  file: string;
}

export interface BundleMigrationEntry {
  id: string;
  checksum: string;
}

export interface BundleFileEntry {
  path: string;
  size: number;
  sha256: string;
}

export interface BundleDataSourceInfo {
  host: string;
  exportedAt: string;
  hasData?: boolean;
}

export interface BundleManifest {
  format: 1;
  appVersion: string;
  gitSha: string;
  builtAt: string;
  arch: 'linux-x64';
  minAgentProtocol: number;
  images: BundleImageEntry[];
  migrations: BundleMigrationEntry[];
  dataSource: BundleDataSourceInfo | null;
  files: BundleFileEntry[];
}

export interface SchemaColumnSpec {
  type: string;
  nullable: boolean;
  default: string | null;
  maxLength?: number | null;
}

export interface SchemaTableSpec {
  columns: Record<string, SchemaColumnSpec>;
  primaryKey: string[];
  uniques: string[][];
  indexes: Record<string, string>;
  foreignKeys: Record<string, string>;
}

export interface SchemaHypertableSpec {
  timeColumn: string;
  compression: boolean;
}

export interface SchemaExpected {
  tables: Record<string, SchemaTableSpec>;
  hypertables: Record<string, SchemaHypertableSpec>;
  extensions: string[];
  migrationLedger: BundleMigrationEntry[];
}

export interface SyncDependencyRule {
  category: string;
  table: string;
  via: string;
  unlessTrue?: string;
}

export interface SyncFileAttachmentRule {
  kind: 'published-map' | 'media-object';
  keyColumn?: string;
  jsonPath?: string;
}

export interface SyncTableConfig {
  table: string;
  where?: string;
  primaryKey: string[];
  matchKey: string[];
  preserveTargetColumns?: string[];
  parentTable?: string;
  parentKeyColumn?: string;
  parentTargetIdColumn?: string;
  labelColumn: string;
  updatedAtColumn?: string;
  ignoreColumns: string[];
  dependsOn?: SyncDependencyRule[];
  files?: SyncFileAttachmentRule;
}

export interface SyncCategoryConfig {
  id: string;
  label: { 'zh-TW': string; 'en-US': string };
  groupByTable?: string;
  tables: SyncTableConfig[];
}

export interface SyncTablesConfig {
  version: 1;
  categories: SyncCategoryConfig[];
}

export interface SyncRowRecord {
  key: Record<string, unknown>;
  label: string;
  updatedAt: string | null;
  hash: string;
  row: Record<string, unknown>;
}

export type StreamEvent =
  | ProgressEvent
  | { type: 'result'; data: unknown }
  | { type: 'error'; code: string; message: string };

export interface ProgressEvent {
  type: 'progress';
  stage: string;
  label: string;
  done?: number;
  total?: number;
  detail?: string;
  /** 系統檢查：這一節剛做完的一項 */
  item?: { label: string; ok: boolean | null; detail?: string };
}

export interface BundleSummary {
  bundleId: string;
  filePath: string;
  totalBytes: number;
  manifest: BundleManifest;
  schema: SchemaExpected;
  tableRowCounts: Record<string, number>;
  mapFileCount: number;
  mediaFileCount: number;
}

export interface TargetHello {
  agentVersion: string;
  protocol: number;
  hostname: string;
  installed: boolean;
  appVersion: string | null;
  busy: { active: boolean; source?: string; startedAt?: string } | false;
}

export interface TargetState {
  installed: boolean;
  /** 上次全新安裝中途斷掉：視為未安裝，重跑時接著補做 */
  incompleteInstall?: boolean;
  hostname: string;
  installRoot?: string;
  osInfo?: string;
  dockerInstalled?: boolean;
  appVersion: string | null;
  backendImageId: string | null;
  webImageId: string | null;
  appliedMigrations: BundleMigrationEntry[];
  schema: SchemaExpected | null;
  diskAvailableBytes: number;
  diskRequiredBytes: number;
  activeVehicles: string[];
  tableRowCounts?: Record<string, number>;
  syncRowDigests?: Record<
    string,
    Array<{ keyStr: string; hash: string; updatedAt: string | null }>
  >;
}

export interface ReleaseRowDigest {
  key: Record<string, unknown>;
  keyStr: string;
  label: string;
  updatedAt: string | null;
  hash: string;
  parentKeyStr?: string;
}

export interface ReleaseMetadata {
  format: 1;
  bundleId: string;
  fileName: string;
  totalBytes: number;
  bundleSha256?: string;
  manifestRaw: string;
  manifestSigBase64: string;
  manifest: BundleManifest;
  schema: SchemaExpected;
  tableRowCounts: Record<string, number>;
  mapFileCount: number;
  mediaFileCount: number;
  syncRowDigests: Record<string, ReleaseRowDigest[]>;
  syncDataGzipBase64?: string;
}

export interface ReleaseCatalogEntry {
  appVersion: string;
  gitSha: string;
  builtAt: string;
  totalBytes: number;
  bundleId: string;
  fileName: string;
  migrationCount: number;
  tableCount: number;
  syncRowCount: number;
  hasData: boolean;
  dataSourceHost: string | null;
  dataSourceExportedAt: string | null;
  isLatest: boolean;
  source: 'remote-repo' | 'local-repo';
  metadataUrl: string;
  bundleUrl: string;
  localBundlePath?: string;
  localMetadataPath?: string;
}

export interface ReleaseRepoIndex {
  format: 1;
  repoUrl: string;
  updatedAt: string;
  latestVersion: string | null;
  releases: ReleaseCatalogEntry[];
  /** latest/ 裡的更新器執行檔（檔名 → 雜湊），更新器用來判斷自己要不要換新 */
  updaters?: Record<string, { sha256: string; bytes: number }>;
}

export interface UpdateResult {
  previousVersion: string | null;
  newVersion: string;
  freshInstall: boolean;
  backupDir: string | null;
  healthcheckPassed: number;
  healthcheckFailed: number;
  agentToken?: string;
  portalUrl?: string;
}

export interface SchemaDiscrepancy {
  kind: 'missing' | 'different' | 'extra';
  objectType: 'table' | 'column' | 'primaryKey' | 'unique' | 'index' | 'foreignKey' | 'hypertable' | 'extension' | 'migration';
  objectName: string;
  expected: string;
  actual: string;
}

export interface SchemaDiff {
  consistent: boolean;
  blocking: boolean;
  counts: {
    tables: number;
    columns: number;
    indexes: number;
    migrations: number;
  };
  summary: {
    missing: number;
    different: number;
    extra: number;
  };
  items: SchemaDiscrepancy[];
}

export type SyncItemStatus = 'added' | 'updated' | 'identical' | 'target_only';

export interface SyncFieldChange {
  field: string;
  currentValue: unknown;
  nextValue: unknown;
  changedTopKeys?: string[];
}

export interface SyncDiffItem {
  itemId: string;
  categoryId: string;
  table: string;
  key: Record<string, unknown>;
  label: string;
  status: SyncItemStatus;
  targetNewer: boolean;
  bundleUpdatedAt: string | null;
  targetUpdatedAt: string | null;
  fieldChanges: SyncFieldChange[];
  dependencies: string[];
  fileBytes: number;
}

export interface DataDiff {
  categories: Array<{
    id: string;
    label: { 'zh-TW': string; 'en-US': string };
    addedCount: number;
    updatedCount: number;
    identicalCount: number;
    targetOnlyCount: number;
    items: SyncDiffItem[];
  }>;
}

export interface Selection {
  itemIds: string[];
}

export interface ApplyResult {
  addedCount: number;
  updatedCount: number;
  copiedMapFiles: number;
  copiedMediaFiles: number;
  backupDir: string | null;
  healthcheckPassed: number;
}

export interface Target {
  hello(): Promise<TargetHello>;
  analyze(onEvent: (e: ProgressEvent) => void): Promise<TargetState>;
  uploadBundle?(bundlePath: string, bundleId: string, onEvent: (e: ProgressEvent) => void): Promise<void>;
  update(bundleId: string, onEvent: (e: ProgressEvent) => void): Promise<UpdateResult>;
  compareSchema(bundleId: string, onEvent: (e: ProgressEvent) => void): Promise<SchemaDiff>;
  diffData(bundleId: string, onEvent: (e: ProgressEvent) => void): Promise<DataDiff>;
  applyData(bundleId: string, selection: Selection, onEvent: (e: ProgressEvent) => void): Promise<ApplyResult>;
}

import { BundleReader } from './bundle';
import { applySelectedDataToTarget } from './data-apply';
import { diffBundleAndTargetData } from './data-diff';
import { resolveDockerBin } from './docker-bin';
import { UpdaterLogger } from './logger';
import { compareExpectedAndActualSchema } from './schema-compare';
import { inspectSchemaInDockerPostgres } from './schema-inspector';
import { analyzeLocalSystem } from './target-analyzer';
import type {
  ApplyResult,
  DataDiff,
  ProgressEvent,
  SchemaDiff,
  Selection,
  Target,
  TargetHello,
  TargetState,
  UpdateResult,
} from './types';
import { executeSystemUpdate, reapplyTargetMigrationsAndCompare } from './updater';

export const INSTALLER_PROTOCOL_VERSION = 1;
export const INSTALLER_AGENT_VERSION = '1.0.0';

export class LocalTarget implements Target {
  private readonly bundles = new Map<string, BundleReader>();
  public readonly installRoot: string;
  public readonly dockerBin: string;

  constructor(opts?: { installRoot?: string; dockerBin?: string }) {
    this.installRoot = opts?.installRoot ?? process.env.SYNCDRIVE_INSTALL_DIR ?? '/opt/syncdrive_t3';
    this.dockerBin = resolveDockerBin(opts?.dockerBin);
  }

  registerBundle(bundlePath: string): { bundleId: string; reader: BundleReader } {
    const reader = BundleReader.open(bundlePath);
    const summary = reader.verifyAndAnalyze();
    this.bundles.set(summary.bundleId, reader);
    return { bundleId: summary.bundleId, reader };
  }

  private getBundle(bundleId: string): BundleReader {
    const reader = this.bundles.get(bundleId);
    if (!reader) {
      throw new Error(`找不到已載入的更新包 (${bundleId})`);
    }
    return reader;
  }

  async hello(): Promise<TargetHello> {
    const state = analyzeLocalSystem({
      installRoot: this.installRoot,
      dockerBin: this.dockerBin,
    });
    return {
      agentVersion: INSTALLER_AGENT_VERSION,
      protocol: INSTALLER_PROTOCOL_VERSION,
      hostname: state.hostname,
      installed: state.installed,
      appVersion: state.appVersion,
      busy: false,
    };
  }

  async analyze(onEvent: (e: ProgressEvent) => void): Promise<TargetState> {
    return analyzeLocalSystem({
      installRoot: this.installRoot,
      dockerBin: this.dockerBin,
      onEvent,
    });
  }

  async update(bundleId: string, onEvent: (e: ProgressEvent) => void): Promise<UpdateResult> {
    const bundle = this.getBundle(bundleId);
    const logger = new UpdaterLogger({ installRoot: this.installRoot, prefix: 'update' });
    return executeSystemUpdate({
      bundle,
      installRoot: this.installRoot,
      dockerBin: this.dockerBin,
      logger,
      onEvent,
    });
  }

  async compareSchema(bundleId: string, onEvent: (e: ProgressEvent) => void): Promise<SchemaDiff> {
    const bundle = this.getBundle(bundleId);
    const summary = bundle.verifyAndAnalyze();
    onEvent({ type: 'progress', stage: 'current', label: '讀取目前結構', done: 0, total: 6 });
    const actual = inspectSchemaInDockerPostgres({
      dockerBin: this.dockerBin,
      container: 'syncdrive_postgres',
    });
    return compareExpectedAndActualSchema(summary.schema, actual, onEvent);
  }

  async reapplyMigrations(bundleId: string, onEvent: (e: ProgressEvent) => void): Promise<SchemaDiff> {
    const bundle = this.getBundle(bundleId);
    const logger = new UpdaterLogger({ installRoot: this.installRoot, prefix: 'reapply-migration' });
    return reapplyTargetMigrationsAndCompare({
      bundle,
      installRoot: this.installRoot,
      dockerBin: this.dockerBin,
      logger,
      onEvent,
    });
  }

  async diffData(bundleId: string, onEvent: (e: ProgressEvent) => void): Promise<DataDiff> {
    const schemaCheck = await this.compareSchema(bundleId, () => {});
    if (schemaCheck.blocking) {
      throw new Error('資料庫結構不一致，請先完成結構比對並修復後再進入資料同步');
    }
    const bundle = this.getBundle(bundleId);
    return diffBundleAndTargetData({
      bundle,
      installRoot: this.installRoot,
      dockerBin: this.dockerBin,
      onEvent,
    });
  }

  async applyData(
    bundleId: string,
    selection: Selection,
    onEvent: (e: ProgressEvent) => void,
  ): Promise<ApplyResult> {
    const schemaCheck = await this.compareSchema(bundleId, () => {});
    if (schemaCheck.blocking) {
      throw new Error('資料庫結構不一致，已鎖定資料同步');
    }
    const bundle = this.getBundle(bundleId);
    const logger = new UpdaterLogger({ installRoot: this.installRoot, prefix: 'data-sync' });
    return applySelectedDataToTarget({
      bundle,
      selection,
      installRoot: this.installRoot,
      dockerBin: this.dockerBin,
      logger,
      onEvent,
    });
  }
}

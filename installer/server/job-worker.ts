import * as fs from 'node:fs';
import * as path from 'node:path';
import { parentPort, workerData } from 'node:worker_threads';
import { BundleReader, BundleVerificationError } from '../core/bundle';
import { applySelectedDataToTarget, DataSyncFailedError } from '../core/data-apply';
import {
  diffBundleAndTargetData,
  diffReleaseMetadataAndTargetData,
} from '../core/data-diff';
import { resolveDockerBin } from '../core/docker-bin';
import { UpdaterLogger } from '../core/logger';
import {
  ensureReleaseBundleDownloaded,
  loadReleaseMetadataForEntry,
  loadReleaseRepository,
  setRepoAccessToken,
} from '../core/release-repo';
import { RemoteHttpError, RemoteTarget, RemoteTlsError } from '../core/remote-target';
import { compareExpectedAndActualSchema } from '../core/schema-compare';
import { inspectSchemaInDockerPostgres } from '../core/schema-inspector';
import { analyzeLocalSystem, computeSystemDiff } from '../core/target-analyzer';
import type {
  BundleSummary,
  ProgressEvent,
  ReleaseCatalogEntry,
  ReleaseMetadata,
  Selection,
  TargetState,
} from '../core/types';
import { runOnlineCheck, type CheckSectionId } from '../core/online-check';
import { installSimulator, removeSimulator, simulatorPreflight } from '../core/simulator';
import { resetDatabase } from '../core/db-reset';
import { executeFullWipe, scanWipeResidue } from '../core/wipe';
import {
  executeSystemUpdate,
  reapplyTargetMigrationsAndCompare,
  UpdateManualInterventionError,
  UpdateRolledBackError,
  withUpdateLock,
} from '../core/updater';

export type WorkerJobKind =
  | 'startup-scan'
  | 'refresh-repo'
  | 'select-repo-version'
  | 'analyze-bundle'
  | 'analyze-target'
  | 'analyze-target-only'
  | 'verify-remote-bundle'
  | 'update'
  | 'compare-schema'
  | 'reapply-migrations'
  | 'diff-data'
  | 'apply-data'
  | 'remote-analyze'
  | 'remote-update'
  | 'remote-compare-schema'
  | 'remote-reapply-migrations'
  | 'remote-diff-data'
  | 'remote-apply-data'
  | 'online-check'
  | 'wipe'
  | 'wipe-scan'
  | 'simulator-install'
  | 'simulator-update'
  | 'simulator-preflight'
  | 'simulator-remove'
  | 'db-reset';

export interface RemoteConfigInput {
  host: string;
  port: number;
  token: string;
}

export interface WorkerJobInput {
  kind: WorkerJobKind;
  installRoot: string;
  bundlePath?: string;
  bundleId?: string;
  cachedBundleSummary?: BundleSummary;
  cachedReleaseMetadata?: ReleaseMetadata;
  cachedTargetState?: TargetState;
  repoUrl?: string;
  selectedVersion?: string;
  repoEntry?: ReleaseCatalogEntry;
  targetMode?: 'local' | 'remote';
  verifiedMarkerPath?: string;
  confirmText?: string;
  selection?: Selection;
  remote?: RemoteConfigInput;
  repoToken?: string;
  /** 上線檢查只測這幾節 */
  checkSections?: CheckSectionId[];
  /** 模擬器入口密碼（＝共用密碼） */
  sharedPassword?: string;
}

function emitProgress(e: ProgressEvent): void {
  parentPort?.postMessage({ type: 'progress', event: e });
}

async function resolveLocalBundlePathOrDownload(
  input: WorkerJobInput,
): Promise<string> {
  if (input.bundlePath && fs.existsSync(input.bundlePath)) {
    return input.bundlePath;
  }
  if (input.repoEntry) {
    return ensureReleaseBundleDownloaded(input.repoEntry, {
      installRoot: input.installRoot,
      onEvent: emitProgress,
    });
  }
  throw new Error('找不到更新包檔案，請先從更新倉庫選擇版次或指定離線更新包');
}

async function runWorkerJob(input: WorkerJobInput): Promise<void> {
  setRepoAccessToken(input.repoToken);
  const dockerBin = resolveDockerBin();
  const installRoot = input.installRoot;

  try {
    // ── 開啟時自動掃描系統狀況 + 取得更新檔倉庫資訊並比對差異 ──
    if (input.kind === 'startup-scan') {
      const mode = input.targetMode ?? 'local';
      let targetState: TargetState;
      if (mode === 'remote') {
        if (!input.remote?.host) throw new Error('請輸入遠端目標 IP');
        const remote = new RemoteTarget({
          host: input.remote.host,
          port: input.remote.port,
          token: input.remote.token,
        });
        targetState = await remote.analyze(emitProgress);
      } else {
        targetState = analyzeLocalSystem({
          installRoot,
          dockerBin,
          onEvent: emitProgress,
        });
      }

      const { index, localMetadataMap, remoteReachable, remoteAuthRequired } =
        await loadReleaseRepository({
        repoUrl: input.repoUrl,
        installRoot,
        onEvent: emitProgress,
      });

      const chosenEntry =
        (input.selectedVersion
          ? index.releases.find((r) => r.appVersion === input.selectedVersion)
          : undefined) ??
        index.releases.find((r) => r.isLatest) ??
        index.releases[0] ??
        null;

      let bundleSummary: BundleSummary | null = input.cachedBundleSummary ?? null;
      let releaseMetadata: ReleaseMetadata | null = input.cachedReleaseMetadata ?? null;
      let localBundlePath: string | null = input.bundlePath ?? null;

      if (chosenEntry) {
        const loaded = await loadReleaseMetadataForEntry(
          chosenEntry,
          localMetadataMap,
          emitProgress,
        );
        releaseMetadata = loaded.metadata;
        bundleSummary = loaded.summary;
        localBundlePath =
          chosenEntry.localBundlePath && fs.existsSync(chosenEntry.localBundlePath)
            ? chosenEntry.localBundlePath
            : null;
      }

      const systemDiff = bundleSummary
        ? computeSystemDiff(bundleSummary, targetState, releaseMetadata)
        : null;

      parentPort?.postMessage({
        type: 'result',
        data: {
          targetState,
          repoIndex: index,
          remoteReachable,
          remoteAuthRequired,
          selectedVersion: chosenEntry?.appVersion ?? null,
          bundleSummary,
          releaseMetadata,
          localBundlePath,
          systemDiff,
        },
      });
      return;
    }

    // ── 獨立重新整理更新倉庫版次清單（不觸碰遠端目標 9443 埠）──
    if (input.kind === 'refresh-repo') {
      const { index, localMetadataMap, remoteReachable, remoteAuthRequired } =
        await loadReleaseRepository({
        repoUrl: input.repoUrl,
        installRoot,
        onEvent: emitProgress,
      });

      const chosenEntry =
        (input.selectedVersion
          ? index.releases.find((r) => r.appVersion === input.selectedVersion)
          : undefined) ??
        index.releases.find((r) => r.isLatest) ??
        index.releases[0] ??
        null;

      let bundleSummary: BundleSummary | null = input.cachedBundleSummary ?? null;
      let releaseMetadata: ReleaseMetadata | null = input.cachedReleaseMetadata ?? null;
      let localBundlePath: string | null = input.bundlePath ?? null;

      if (chosenEntry) {
        const loaded = await loadReleaseMetadataForEntry(
          chosenEntry,
          localMetadataMap,
          emitProgress,
        );
        releaseMetadata = loaded.metadata;
        bundleSummary = loaded.summary;
        localBundlePath =
          chosenEntry.localBundlePath && fs.existsSync(chosenEntry.localBundlePath)
            ? chosenEntry.localBundlePath
            : null;
      }

      const systemDiff =
        bundleSummary && input.cachedTargetState
          ? computeSystemDiff(bundleSummary, input.cachedTargetState, releaseMetadata)
          : null;

      parentPort?.postMessage({
        type: 'result',
        data: {
          repoIndex: index,
          remoteReachable,
          remoteAuthRequired,
          selectedVersion: chosenEntry?.appVersion ?? null,
          bundleSummary,
          releaseMetadata,
          localBundlePath,
          systemDiff,
        },
      });
      return;
    }

    // ── 進階模式：切換倉庫版次（免下載 .sdpkg 即時比對差異）──
    if (input.kind === 'select-repo-version') {
      if (!input.repoEntry) throw new Error('未指定要載入的倉庫版次');
      const { metadata, summary } = await loadReleaseMetadataForEntry(
        input.repoEntry,
        undefined,
        emitProgress,
      );
      const targetState =
        input.cachedTargetState ??
        analyzeLocalSystem({
          installRoot,
          bundleBytes: summary.totalBytes,
          dockerBin,
          onEvent: emitProgress,
        });
      const systemDiff = computeSystemDiff(summary, targetState, metadata);
      const localBundlePath =
        input.repoEntry.localBundlePath && fs.existsSync(input.repoEntry.localBundlePath)
          ? input.repoEntry.localBundlePath
          : null;
      parentPort?.postMessage({
        type: 'result',
        data: {
          selectedVersion: input.repoEntry.appVersion,
          bundleSummary: summary,
          releaseMetadata: metadata,
          localBundlePath,
          targetState,
          systemDiff,
        },
      });
      return;
    }

    // ── Agent 端專用：無需更新包即可先分析目標系統 ──
    if (input.kind === 'analyze-target-only') {
      const targetState = analyzeLocalSystem({
        installRoot,
        dockerBin,
        onEvent: emitProgress,
      });
      parentPort?.postMessage({ type: 'result', data: targetState });
      return;
    }

    // ── Agent 端專用：驗證已上傳之 .sdpkg 簽章與逐檔 SHA-256 ──
    if (input.kind === 'verify-remote-bundle') {
      if (!input.bundlePath) throw new Error('未指定更新包路徑');
      const summary = BundleReader.open(input.bundlePath).verifyAndAnalyze(emitProgress);
      if (input.verifiedMarkerPath) {
        fs.mkdirSync(path.dirname(input.verifiedMarkerPath), { recursive: true });
        fs.writeFileSync(
          input.verifiedMarkerPath,
          JSON.stringify({ verifiedAt: new Date().toISOString(), appVersion: summary.manifest.appVersion }) + '\n',
          'utf8',
        );
      }
      parentPort?.postMessage({
        type: 'result',
        data: { ok: true, appVersion: summary.manifest.appVersion },
      });
      return;
    }

    // ── 操作員遠端模式：呼叫 RemoteTarget ──
    if (input.kind.startsWith('remote-')) {
      if (!input.remote) throw new Error('缺少遠端連線參數');
      const remote = new RemoteTarget({
        host: input.remote.host,
        port: input.remote.port,
        token: input.remote.token,
      });

      if (input.kind === 'remote-analyze') {
        const targetState = await remote.analyze(emitProgress);
        const bundleSummary =
          input.cachedBundleSummary ??
          (input.bundlePath && fs.existsSync(input.bundlePath)
            ? BundleReader.open(input.bundlePath).verifyAndAnalyze()
            : null);
        const systemDiff = bundleSummary
          ? computeSystemDiff(bundleSummary, targetState, input.cachedReleaseMetadata)
          : null;
        parentPort?.postMessage({ type: 'result', data: { targetState, systemDiff } });
        return;
      }

      if (input.kind === 'remote-compare-schema') {
        const bundleSummary =
          input.cachedBundleSummary ??
          (input.bundlePath && fs.existsSync(input.bundlePath)
            ? BundleReader.open(input.bundlePath).verifyAndAnalyze()
            : null);
        // 結構比對只需要更新包內的預期結構（摘要裡就有），不必等 2 GB 更新包傳到遠端
        if (bundleSummary) {
          const remoteState = await remote.analyze(emitProgress);
          if (!remoteState.schema) {
            throw new Error('無法讀取遠端主機資料庫結構');
          }
          const res = compareExpectedAndActualSchema(
            bundleSummary.schema,
            remoteState.schema,
            emitProgress,
          );
          parentPort?.postMessage({ type: 'result', data: res });
          return;
        }
        const resolvedBundlePath = await resolveLocalBundlePathOrDownload(input);
        const resolvedSummary =
          bundleSummary ?? BundleReader.open(resolvedBundlePath).verifyAndAnalyze();
        const bundleId = input.bundleId ?? resolvedSummary.bundleId;
        const res = await remote.compareSchema(bundleId, emitProgress);
        parentPort?.postMessage({ type: 'result', data: res });
        return;
      }

      const resolvedBundlePath = await resolveLocalBundlePathOrDownload(input);
      const bundleSummary =
        input.cachedBundleSummary ?? BundleReader.open(resolvedBundlePath).verifyAndAnalyze();
      const bundleId = input.bundleId ?? bundleSummary.bundleId;

      if (input.kind === 'remote-update') {
        await remote.uploadBundle(resolvedBundlePath, bundleId, emitProgress);
        const res = await remote.update(bundleId, emitProgress, input.confirmText);
        parentPort?.postMessage({ type: 'result', data: res });
        return;
      }
      if (input.kind === 'remote-reapply-migrations') {
        const res = await remote.reapplyMigrations(bundleId, emitProgress);
        parentPort?.postMessage({ type: 'result', data: res });
        return;
      }
      if (input.kind === 'remote-diff-data') {
        const res = await remote.diffData(bundleId, emitProgress);
        parentPort?.postMessage({ type: 'result', data: res });
        return;
      }
      if (input.kind === 'remote-apply-data') {
        const res = await remote.applyData(
          bundleId,
          input.selection ?? { itemIds: [] },
          emitProgress,
        );
        parentPort?.postMessage({ type: 'result', data: res });
        return;
      }
    }

    if (input.kind === 'analyze-bundle') {
      if (!input.bundlePath) throw new Error('未指定更新包路徑');
      const reader = BundleReader.open(input.bundlePath);
      const summary = reader.verifyAndAnalyze(emitProgress);
      parentPort?.postMessage({ type: 'result', data: summary });
      return;
    }

    if (input.kind === 'analyze-target') {
      const bundleSummary =
        input.cachedBundleSummary ??
        (input.bundlePath && fs.existsSync(input.bundlePath)
          ? BundleReader.open(input.bundlePath).verifyAndAnalyze()
          : null);
      const targetState = analyzeLocalSystem({
        installRoot,
        bundleBytes: bundleSummary?.totalBytes,
        dockerBin,
        onEvent: emitProgress,
      });
      const systemDiff = bundleSummary
        ? computeSystemDiff(bundleSummary, targetState, input.cachedReleaseMetadata)
        : null;
      parentPort?.postMessage({
        type: 'result',
        data: { targetState, systemDiff },
      });
      return;
    }

    if (input.kind === 'online-check') {
      const data = await runOnlineCheck({ installRoot, dockerBin, only: input.checkSections, onEvent: emitProgress });
      parentPort?.postMessage({ type: 'result', data });
      return;
    }

    if (input.kind === 'wipe') {
      const data = executeFullWipe({ installRoot, dockerBin, onEvent: emitProgress });
      parentPort?.postMessage({ type: 'result', data });
      return;
    }

    if (input.kind === 'simulator-preflight') {
      emitProgress({ type: 'progress', stage: 'preflight', label: '安裝前檢查', done: 0, total: 1 });
      parentPort?.postMessage({ type: 'result', data: await simulatorPreflight(installRoot, dockerBin) });
      return;
    }

    if (input.kind === 'simulator-install' || input.kind === 'simulator-update') {
      const data = await installSimulator({
        installRoot,
        dockerBin,
        sharedPassword: input.sharedPassword ?? '',
        updateOnly: input.kind === 'simulator-update',
        onEvent: emitProgress,
      });
      parentPort?.postMessage({ type: 'result', data });
      return;
    }

    if (input.kind === 'simulator-remove') {
      const data = removeSimulator({ installRoot, dockerBin, onEvent: emitProgress });
      parentPort?.postMessage({ type: 'result', data });
      return;
    }

    if (input.kind === 'db-reset') {
      const data = withUpdateLock(installRoot, () =>
        resetDatabase({ installRoot, dockerBin, onEvent: emitProgress }),
      );
      parentPort?.postMessage({ type: 'result', data });
      return;
    }

    if (input.kind === 'wipe-scan') {
      const scan = scanWipeResidue({ installRoot, dockerBin });
      parentPort?.postMessage({ type: 'result', data: { steps: [], scan, clean: scan.every((i) => i.ok !== false) } });
      return;
    }

    if (input.kind === 'update') {
      const resolvedBundlePath = await resolveLocalBundlePathOrDownload(input);
      const bundle = BundleReader.open(resolvedBundlePath);
      const logger = new UpdaterLogger({
        installRoot,
        mirrorToOperatorHome: true,
        prefix: 'update',
      });
      try {
        const result = executeSystemUpdate({
          bundle,
          installRoot,
          dockerBin,
          logger,
          onEvent: emitProgress,
          sharedPassword: input.repoToken || undefined,
        });
        parentPort?.postMessage({
          type: 'result',
          data: result,
          logPath: logger.logPath,
        });
      } catch (err) {
        if (err instanceof UpdateRolledBackError) {
          parentPort?.postMessage({
            type: 'error',
            code: err.code,
            message: `更新失敗，已還原為 ${err.rolledBackTo}`,
            extra: {
              rolledBackTo: err.rolledBackTo,
              failedStage: err.failedStage,
              reason: err.reason,
              backupDir: err.backupDir,
              logPath: err.logPath,
            },
            logPath: err.logPath,
          });
          return;
        }
        if (err instanceof UpdateManualInterventionError) {
          parentPort?.postMessage({
            type: 'error',
            code: err.code,
            message: '需要人工處理',
            extra: {
              failedStage: err.failedStage,
              reason: err.reason,
              rollbackReason: err.rollbackReason,
              backupDir: err.backupDir,
              logPath: err.logPath,
            },
            logPath: err.logPath,
          });
          return;
        }
        throw err;
      }
      return;
    }

    if (input.kind === 'compare-schema') {
      const summary =
        input.cachedBundleSummary ??
        (input.bundlePath && fs.existsSync(input.bundlePath)
          ? BundleReader.open(input.bundlePath).verifyAndAnalyze()
          : null);
      if (!summary) {
        throw new Error('請先載入更新版次或更新包');
      }
      emitProgress({
        type: 'progress',
        stage: 'current',
        label: '讀取目前結構',
        done: 0,
        total: 6,
      });
      const actual = inspectSchemaInDockerPostgres({
        dockerBin,
        container: 'syncdrive_postgres',
      });
      const schemaDiff = compareExpectedAndActualSchema(summary.schema, actual, emitProgress);
      parentPort?.postMessage({ type: 'result', data: schemaDiff });
      return;
    }

    if (input.kind === 'reapply-migrations') {
      const resolvedBundlePath = await resolveLocalBundlePathOrDownload(input);
      const bundle = BundleReader.open(resolvedBundlePath);
      const logger = new UpdaterLogger({
        installRoot,
        mirrorToOperatorHome: true,
        prefix: 'reapply',
      });
      const schemaDiff = reapplyTargetMigrationsAndCompare({
        bundle,
        installRoot,
        dockerBin,
        logger,
        onEvent: emitProgress,
      });
      parentPort?.postMessage({
        type: 'result',
        data: schemaDiff,
        logPath: logger.logPath,
      });
      return;
    }

    if (input.kind === 'diff-data') {
      // 免下載 .sdpkg：若已有 ReleaseMetadata（且本地尚無 .sdpkg），直接用元資料比對業務資料
      if (
        input.cachedReleaseMetadata &&
        (!input.bundlePath || !fs.existsSync(input.bundlePath))
      ) {
        const actual = inspectSchemaInDockerPostgres({
          dockerBin,
          container: 'syncdrive_postgres',
        });
        const schemaCheck = compareExpectedAndActualSchema(
          input.cachedReleaseMetadata.schema,
          actual,
        );
        if (schemaCheck.blocking) {
          parentPort?.postMessage({
            type: 'error',
            code: 'SCHEMA_BLOCKING',
            message: '資料庫結構不一致',
          });
          return;
        }
        const dataDiff = diffReleaseMetadataAndTargetData({
          metadata: input.cachedReleaseMetadata,
          installRoot,
          dockerBin,
          onEvent: emitProgress,
        });
        parentPort?.postMessage({ type: 'result', data: dataDiff });
        return;
      }

      const resolvedBundlePath = await resolveLocalBundlePathOrDownload(input);
      const bundle = BundleReader.open(resolvedBundlePath);
      const summary = bundle.verifyAndAnalyze();
      const actual = inspectSchemaInDockerPostgres({
        dockerBin,
        container: 'syncdrive_postgres',
      });
      const schemaCheck = compareExpectedAndActualSchema(summary.schema, actual);
      if (schemaCheck.blocking) {
        parentPort?.postMessage({
          type: 'error',
          code: 'SCHEMA_BLOCKING',
          message: '資料庫結構不一致',
        });
        return;
      }
      const dataDiff = diffBundleAndTargetData({
        bundle,
        installRoot,
        dockerBin,
        onEvent: emitProgress,
      });
      parentPort?.postMessage({ type: 'result', data: dataDiff });
      return;
    }

    if (input.kind === 'apply-data') {
      const resolvedBundlePath = await resolveLocalBundlePathOrDownload(input);
      const bundle = BundleReader.open(resolvedBundlePath);
      const logger = new UpdaterLogger({
        installRoot,
        mirrorToOperatorHome: true,
        prefix: 'sync',
      });
      try {
        const applyRes = applySelectedDataToTarget({
          bundle,
          selection: input.selection ?? { itemIds: [] },
          installRoot,
          dockerBin,
          logger,
          onEvent: emitProgress,
        });
        parentPort?.postMessage({
          type: 'result',
          data: applyRes,
          logPath: logger.logPath,
        });
      } catch (err) {
        if (err instanceof DataSyncFailedError) {
          parentPort?.postMessage({
            type: 'error',
            code: err.code,
            message: '同步失敗，資料未變更',
            extra: {
              failedItem: err.failedItem,
              reason: err.reason,
              logPath: err.logPath,
            },
            logPath: err.logPath,
          });
          return;
        }
        throw err;
      }
      return;
    }
  } catch (err) {
    if (err instanceof RemoteTlsError) {
      parentPort?.postMessage({
        type: 'error',
        code: err.code,
        message: err.message,
        extra: {
          fingerprint256: err.fingerprint256,
          expectedFingerprint256: err.expectedFingerprint256,
        },
      });
      return;
    }
    if (err instanceof RemoteHttpError) {
      parentPort?.postMessage({
        type: 'error',
        code: err.code,
        message: err.message,
        extra: err.extra,
      });
      return;
    }
    if (err instanceof BundleVerificationError) {
      parentPort?.postMessage({
        type: 'error',
        code: err.code,
        message: err.message,
      });
      return;
    }
    parentPort?.postMessage({
      type: 'error',
      code: 'JOB_FAILED',
      message: err instanceof Error ? err.message : String(err),
    });
  }
}

runWorkerJob(workerData as WorkerJobInput);

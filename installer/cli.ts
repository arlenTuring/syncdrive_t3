import * as path from 'node:path';
import { restoreFromBackup } from './core/backup-restore';
import { BundleReader } from './core/bundle';
import { DataSyncFailedError } from './core/data-apply';
import { LocalTarget } from './core/local-target';
import { UpdaterLogger } from './core/logger';
import {
  buildSyncPreviewSummary,
  createDefaultSelectionState,
  resolveSelectionWithDependencies,
} from './core/selection-resolver';
import { computeSystemDiff } from './core/target-analyzer';
import { removeStaleSeaCaches } from './core/wipe';
import type { ProgressEvent } from './core/types';
import { UpdateManualInterventionError, UpdateRolledBackError, withUpdateLock } from './core/updater';
import { startUpdateAgentServer } from './server/agent-server';
import { startInstallerUiServer } from './server/ui-server';

function printProgress(e: ProgressEvent): void {
  const ratio =
    typeof e.done === 'number' && typeof e.total === 'number' && e.total > 0
      ? ` [${e.done}/${e.total}]`
      : '';
  const detail = e.detail ? ` — ${e.detail}` : '';
  console.error(`  ◐ ${e.label}${ratio}${detail}`);
}

async function runCli(argv: string[]): Promise<void> {
  const cmd = argv[0];
  const installRoot = process.env.SYNCDRIVE_INSTALL_DIR ?? '/opt/syncdrive_t3';

  if (cmd === 'agent') {
    let port: number | undefined;
    for (let i = 1; i < argv.length; i += 1) {
      if (argv[i] === '--port' && argv[i + 1]) {
        port = Number(argv[i + 1]);
        i += 1;
      }
    }
    const agent = await startUpdateAgentServer({ port, installRoot, embeddedUi: true });
    console.log(
      `SyncDrive T3 遠端更新代理服務已啟動：https://0.0.0.0:${agent.port} (指紋 ${agent.fingerprint256})`,
    );
    await new Promise<void>(() => {
      // keep agent server alive
    });
    return;
  }

  if (!cmd || cmd === 'ui' || cmd.endsWith('.sdpkg') || cmd.startsWith('--')) {
    const uiArgs = cmd === 'ui' ? argv.slice(1) : argv;
    removeStaleSeaCaches();
    let autoOpenBrowser = true;
    let port: number | undefined;
    let accessKey: string | undefined;
    let requireAccessKey = true;
    let initialBundlePath: string | undefined;

    for (let i = 0; i < uiArgs.length; i += 1) {
      const a = uiArgs[i];
      if (a === '--no-open') {
        autoOpenBrowser = false;
      } else if (a === '--no-auth') {
        requireAccessKey = false;
      } else if (a === '--port' && uiArgs[i + 1]) {
        port = Number(uiArgs[i + 1]);
        i += 1;
      } else if (a === '--key' && uiArgs[i + 1]) {
        accessKey = uiArgs[i + 1];
        i += 1;
      } else if (!a.startsWith('-')) {
        initialBundlePath = path.resolve(a);
      }
    }

    const started = await startInstallerUiServer({
      port,
      accessKey,
      requireAccessKey,
      installRoot,
      initialBundlePath,
      autoOpenBrowser,
    });
    console.log(`SyncDrive T3 安裝更新器已啟動：${started.url}`);
    await new Promise<void>(() => {
      // keep server alive until closed
    });
    return;
  }

  const target = new LocalTarget({ installRoot });

  if (cmd === 'restore') {
    const backupDirArg = argv[1];
    if (!backupDirArg) {
      throw new Error('用法：syncdrive-installer restore <備份資料夾>');
    }
    const backupDir = path.resolve(backupDirArg);
    const logger = new UpdaterLogger({ installRoot, prefix: 'restore' });
    console.error(`==> 從備份還原系統與資料庫：${backupDir}`);
    const meta = withUpdateLock(installRoot, () =>
      restoreFromBackup({ backupDir, installRoot, restoreDb: true, logger }),
    );
    console.log(
      JSON.stringify(
        {
          ok: true,
          restoredVersion: meta.previousVersion,
          restoredImageTag: meta.previousImageTag,
          backupDir,
          logPath: logger.logPath,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (cmd === 'analyze-target') {
    const state = await target.analyze(printProgress);
    console.log(JSON.stringify(state, null, 2));
    return;
  }

  if (cmd === 'analyze-bundle') {
    const bundlePath = argv[1];
    if (!bundlePath) throw new Error('用法：cli.ts analyze-bundle <file.sdpkg>');
    const summary = BundleReader.open(path.resolve(bundlePath)).verifyAndAnalyze(printProgress);
    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  if (cmd === 'diff') {
    const bundlePath = argv[1];
    if (!bundlePath) throw new Error('用法：cli.ts diff <file.sdpkg>');
    const bundleSummary = BundleReader.open(path.resolve(bundlePath)).verifyAndAnalyze(printProgress);
    const targetState = await target.analyze(printProgress);
    const diff = computeSystemDiff(bundleSummary, targetState);
    console.log(JSON.stringify(diff, null, 2));
    return;
  }

  if (cmd === 'update') {
    const bundlePath = argv[1];
    if (!bundlePath) throw new Error('用法：cli.ts update <file.sdpkg>');
    const { bundleId } = target.registerBundle(path.resolve(bundlePath));
    try {
      const result = await target.update(bundleId, printProgress);
      console.log(JSON.stringify({ ok: true, result }, null, 2));
    } catch (err) {
      if (err instanceof UpdateRolledBackError) {
        console.log(
          JSON.stringify(
            {
              ok: false,
              code: err.code,
              message: `更新失敗，已還原為 ${err.rolledBackTo}`,
              detail: err.message,
              rolledBackTo: err.rolledBackTo,
              failedStage: err.failedStage,
              reason: err.reason,
              backupDir: err.backupDir,
              logPath: err.logPath,
            },
            null,
            2,
          ),
        );
        process.exit(1);
      }
      if (err instanceof UpdateManualInterventionError) {
        console.log(
          JSON.stringify(
            {
              ok: false,
              code: err.code,
              message: '需要人工處理',
              detail: err.message,
              backupDir: err.backupDir,
              logPath: err.logPath,
            },
            null,
            2,
          ),
        );
        process.exit(2);
      }
      throw err;
    }
    return;
  }

  if (cmd === 'compare-schema') {
    const bundlePath = argv[1];
    if (!bundlePath) throw new Error('用法：cli.ts compare-schema <file.sdpkg>');
    const { bundleId } = target.registerBundle(path.resolve(bundlePath));
    const schemaDiff = await target.compareSchema(bundleId, printProgress);
    console.log(
      JSON.stringify(
        {
          ...schemaDiff,
          step6Locked: schemaDiff.blocking,
        },
        null,
        2,
      ),
    );
    if (schemaDiff.blocking) {
      process.exit(3);
    }
    return;
  }

  if (cmd === 'reapply-migrations') {
    const bundlePath = argv[1];
    if (!bundlePath) throw new Error('用法：cli.ts reapply-migrations <file.sdpkg>');
    const { bundleId } = target.registerBundle(path.resolve(bundlePath));
    const schemaDiff = await target.reapplyMigrations(bundleId, printProgress);
    console.log(
      JSON.stringify(
        {
          ...schemaDiff,
          step6Locked: schemaDiff.blocking,
        },
        null,
        2,
      ),
    );
    if (schemaDiff.blocking) {
      process.exit(3);
    }
    return;
  }

  if (cmd === 'diff-data') {
    const bundlePath = argv[1];
    if (!bundlePath) throw new Error('用法：cli.ts diff-data <file.sdpkg> [--select <id1,id2>]');
    const { bundleId } = target.registerBundle(path.resolve(bundlePath));
    const diff = await target.diffData(bundleId, printProgress);

    let selectionState = createDefaultSelectionState(diff);
    const selectIdx = argv.indexOf('--select');
    if (selectIdx >= 0 && argv[selectIdx + 1] !== undefined) {
      const explicit = argv[selectIdx + 1]
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      selectionState = resolveSelectionWithDependencies(diff, explicit);
    }
    const preview = buildSyncPreviewSummary(diff, selectionState.effectiveIds);

    console.log(
      JSON.stringify(
        {
          diff,
          selectionState,
          preview,
        },
        null,
        2,
      ),
    );
    return;
  }

  if (cmd === 'apply-data') {
    const bundlePath = argv[1];
    if (!bundlePath) {
      throw new Error('用法：cli.ts apply-data <file.sdpkg> [--default | --none | --items <id1,id2>]');
    }
    const { bundleId } = target.registerBundle(path.resolve(bundlePath));
    const diff = await target.diffData(bundleId, printProgress);

    let itemIds: string[] = [];
    if (argv.includes('--none')) {
      itemIds = [];
    } else if (argv.includes('--default')) {
      itemIds = createDefaultSelectionState(diff).effectiveIds;
    } else {
      const itemsIdx = argv.indexOf('--items');
      if (itemsIdx >= 0 && argv[itemsIdx + 1] !== undefined) {
        itemIds = argv[itemsIdx + 1]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      } else {
        throw new Error('請明確指定 --default、--none 或 --items <id1,id2>');
      }
    }

    try {
      const result = await target.applyData(bundleId, { itemIds }, printProgress);
      console.log(JSON.stringify({ ok: true, result }, null, 2));
    } catch (err) {
      if (err instanceof DataSyncFailedError) {
        console.log(
          JSON.stringify(
            {
              ok: false,
              code: err.code,
              message: '同步失敗，資料未變更',
              detail: err.message,
              failedItem: err.failedItem,
              reason: err.reason,
              logPath: err.logPath,
            },
            null,
            2,
          ),
        );
        process.exit(1);
      }
      throw err;
    }
    return;
  }

  throw new Error(
    '用法：cli.ts <analyze-bundle|analyze-target|diff|update|compare-schema|reapply-migrations|diff-data|apply-data|restore> [參數]',
  );
}

runCli(process.argv.slice(2)).catch((err) => {
  console.error('執行失敗：', err instanceof Error ? err.message : err);
  process.exit(1);
});

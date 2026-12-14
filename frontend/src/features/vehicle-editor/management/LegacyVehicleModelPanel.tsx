import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { VEHICLE_DEFINITIONS_STORAGE_KEY } from '../../../lib/canvasCacheReset';
import {
  fetchVehicleDefinitions,
  saveVehicleDefinition,
  VehicleDefinitionConflictError,
} from '../api/vehicleDefinitionsApi';
import { VehicleDefinitionMapView } from '../elements/VehicleDefinitionMapView';
import {
  fetchVehicleModelMigrations,
  rollbackVehicleModelMigration,
  runVehicleModelMigration,
  type VehicleModelMigrationReport,
} from '../model/mapVehicleSettingsApi';
import type { VehicleDefinition } from '../types';
import { migrateVehicleDefinition } from '../utils/migrateVehicleDefinition';
import { cloneVehicleDefinition } from '../utils/vehicleDefinitionIO';
import { readLegacyVehicleCache } from '../storage/vehicleDefinitionStorage';
import { systemConfirm } from '../../../lib/systemDialog';
import { Button } from '../../../components/ui';

type CacheEntry = {
  local: VehicleDefinition;
  server: VehicleDefinition | null;
  state: 'only-local' | 'same' | 'different';
};

/** 比對用：只看外觀內容，不看時間與版本 */
function contentKey(v: VehicleDefinition): string {
  return JSON.stringify({
    name: v.name,
    width: v.width,
    height: v.height,
    backgroundColor: v.backgroundColor ?? null,
    elements: v.elements,
    previewData: v.previewData ?? null,
    rearAxleFromTailRatio: v.rearAxleFromTailRatio ?? null,
  });
}

/** 此瀏覽器的舊模型：另存的舊快取（被後端內容覆寫前保全下來的）＋目前快取，同 ID 以另存的為準 */
function readBrowserCache(): VehicleDefinition[] {
  const stash = readLegacyVehicleCache();
  let current: VehicleDefinition[] = [];
  try {
    const raw = window.localStorage.getItem(VEHICLE_DEFINITIONS_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as VehicleDefinition[]) : [];
    current = Array.isArray(parsed) ? parsed.map(migrateVehicleDefinition) : [];
  } catch {
    current = [];
  }
  const seen = new Set(stash.map((v) => v.id));
  return [...stash, ...current.filter((v) => !seen.has(v.id))];
}

/**
 * 舊資料匯入與遷移。
 *
 * 1. 此瀏覽器的舊模型：只看得到<strong>這台瀏覽器</strong>的快取，別台瀏覽器裡的模型這裡拿不到，
 *    要到那台瀏覽器開這一頁匯入。逐一比對後端：
 *    - 只在本機：可以匯入（以原 ID 新增）。
 *    - 同 ID 內容相同：不用處理。
 *    - 同 ID 內容不同：不自動蓋。可以「以新 ID 匯入」保留兩份，或明確確認後覆蓋後端。
 *    程式內建的範例模型不是使用者資料，不列在這裡。
 * 2. 儀表板設定遷移：把儀表板圖台上載具容器的模型與尺寸搬成地圖設定。先試跑看報告，
 *    再正式執行；只新增地圖設定、不改儀表板，可重複執行，每次都留紀錄可回復。
 */
export function LegacyVehicleModelPanel() {
  const { t, i18n } = useTranslation();
  const dateLocale = i18n.language.startsWith('en') ? 'en-US' : 'zh-TW';
  const [server, setServer] = useState<VehicleDefinition[] | null>(null);
  const [cache, setCache] = useState<VehicleDefinition[]>(() => readBrowserCache());
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [report, setReport] = useState<VehicleModelMigrationReport | null>(null);
  const [history, setHistory] = useState<VehicleModelMigrationReport[]>([]);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    setCache(readBrowserCache());
    const [list, migrations] = await Promise.all([fetchVehicleDefinitions(), fetchVehicleModelMigrations()]);
    // 兩邊都經過同一個格式升級再比，避免只因舊格式欄位不同被判成「內容不同」
    setServer(list.map(migrateVehicleDefinition));
    setHistory(migrations);
  }, []);
  useEffect(() => {
  // eslint-disable-next-line react-hooks/set-state-in-effect -- 後端讀取是非同步，回來之後才寫狀態
    void reload().catch((error: Error) => setMessage({ tone: 'error', text: error.message }));
  }, [reload]);

  const entries = useMemo<CacheEntry[]>(() => {
    if (!server) return [];
    return cache.map((local) => {
      const match = server.find((s) => s.id === local.id) ?? null;
      return {
        local,
        server: match,
        state: !match ? 'only-local' : contentKey(match) === contentKey(local) ? 'same' : 'different',
      };
    });
  }, [cache, server]);

  const act = async (label: string, run: () => Promise<unknown>) => {
    setBusy(true);
    setMessage(null);
    try {
      await run();
      await reload();
      setMessage({ tone: 'ok', text: label });
    } catch (error) {
      const text =
        error instanceof VehicleDefinitionConflictError
          ? t('mapFenceExt.vehicleEditorExt.legacy.conflictNotOverwritten', { message: error.message })
          : error instanceof Error
            ? error.message
            : t('mapFenceExt.vehicleEditorExt.legacy.actionFailed');
      setMessage({ tone: 'error', text });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="mx-auto max-w-5xl space-y-8 text-body-xs text-text-secondary">
        {message ? (
          <p role="status" className={message.tone === 'ok' ? 'text-status-success' : 'text-status-error-emphasis'}>
            {message.text}
          </p>
        ) : null}

        <section className="space-y-3">
          <h2 className="text-body-m-bold text-text-primary">
            {t('mapFenceExt.vehicleEditorExt.legacy.browserCacheHeading')}
          </h2>
          <p className="text-text-quaternary">
            {t('mapFenceExt.vehicleEditorExt.legacy.browserCacheHint')}
          </p>
          {server === null ? (
            <p className="text-text-quaternary">{t('mapFenceExt.vehicleEditorExt.legacy.loadingServer')}</p>
          ) : entries.length === 0 ? (
            <p className="text-text-quaternary">{t('mapFenceExt.vehicleEditorExt.legacy.emptyCache')}</p>
          ) : (
            <table className="t3-table w-full overflow-hidden rounded-xl border border-border-quaternary">
              <thead className="bg-surface-sub-background text-caption-2 text-text-quaternary">
                <tr>
                  <th className="px-3 py-2 text-left">{t('mapFenceExt.vehicleEditorExt.legacy.colBrowser')}</th>
                  <th className="px-3 py-2 text-left">{t('mapFenceExt.vehicleEditorExt.legacy.colServer')}</th>
                  <th className="px-3 py-2 text-left">{t('mapFenceExt.vehicleEditorExt.legacy.colState')}</th>
                  <th className="px-3 py-2 text-right">{t('mapFenceExt.vehicleEditorExt.legacy.colAction')}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.local.id} className="border-t border-border-quaternary">
                    <td className="px-3 py-2">
                      <Thumb vehicle={entry.local} />
                      <div className="mt-1">{entry.local.name}</div>
                      <div className="font-mono text-caption-2 text-text-disabled">{entry.local.id}</div>
                    </td>
                    <td className="px-3 py-2">
                      {entry.server ? (
                        <>
                          <Thumb vehicle={entry.server} />
                          <div className="mt-1">
                            {t('mapFenceExt.vehicleEditorExt.legacy.serverNameVersion', {
                              name: entry.server.name,
                              version: entry.server.serverVersion,
                            })}
                          </div>
                        </>
                      ) : (
                        <span className="text-text-disabled">{t('mapFenceExt.vehicleEditorExt.legacy.noneOnServer')}</span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {entry.state === 'same' ? (
                        <span className="text-status-success">{t('mapFenceExt.vehicleEditorExt.legacy.stateSame')}</span>
                      ) : entry.state === 'only-local' ? (
                        <span className="text-status-warning">{t('mapFenceExt.vehicleEditorExt.legacy.stateOnlyLocal')}</span>
                      ) : (
                        <span className="text-status-error-emphasis">{t('mapFenceExt.vehicleEditorExt.legacy.stateDifferent')}</span>
                      )}
                    </td>
                    <td className="space-x-2 px-3 py-2 text-right">
                      {entry.state === 'only-local' ? (
                        <Button
                          hierarchy="subordinate"
                          variant="standard"
                          disabled={busy}
                          onPress={() =>
                            void act(
                              t('mapFenceExt.vehicleEditorExt.legacy.importedMsg', { name: entry.local.name }),
                              () => saveVehicleDefinition({ ...entry.local, serverVersion: undefined }, null),
                            )
                          }
                        >
                          {t('mapFenceExt.vehicleEditorExt.legacy.importBtn')}
                        </Button>
                      ) : null}
                      {entry.state === 'different' ? (
                        <>
                          <Button
                            hierarchy="subordinate"
                            variant="outlined"
                            disabled={busy}
                            onPress={() => {
                              const copy = cloneVehicleDefinition(entry.local);
                              void act(
                                t('mapFenceExt.vehicleEditorExt.legacy.importedNewIdMsg', { id: copy.id }),
                                () =>
                                  saveVehicleDefinition(
                                    {
                                      ...copy,
                                      name: t('mapFenceExt.vehicleEditorExt.legacy.browserCopyName', {
                                        name: entry.local.name,
                                      }),
                                      serverVersion: undefined,
                                    },
                                    null,
                                  ),
                              );
                            }}
                          >
                            {t('mapFenceExt.vehicleEditorExt.legacy.importNewIdBtn')}
                          </Button>
                          <Button
                            hierarchy="danger"
                            variant="outlined"
                            disabled={busy}
                            onPress={async () => {
                              if (
                                !(await systemConfirm(
                                  t('mapFenceExt.vehicleEditorExt.legacy.confirmOverwrite', {
                                    name: entry.server?.name,
                                    version: entry.server?.serverVersion,
                                  }),
                                  { tone: 'danger' },
                                ))
                              )
                                return;
                              void act(t('mapFenceExt.vehicleEditorExt.legacy.overwrittenMsg'), () =>
                                saveVehicleDefinition(entry.local, entry.server?.serverVersion ?? null),
                              );
                            }}
                          >
                            {t('mapFenceExt.vehicleEditorExt.legacy.overwriteBtn')}
                          </Button>
                        </>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="space-y-3">
          <h2 className="text-body-m-bold text-text-primary">
            {t('mapFenceExt.vehicleEditorExt.legacy.migrationHeading')}
          </h2>
          <p className="text-text-quaternary">
            {t('mapFenceExt.vehicleEditorExt.legacy.migrationHint')}
          </p>
          <div className="flex gap-2">
            <Button
              hierarchy="subordinate"
              variant="outlined"
              disabled={busy}
              onPress={() =>
                void act(t('mapFenceExt.vehicleEditorExt.legacy.dryRunDone'), async () =>
                  setReport(await runVehicleModelMigration(true)),
                )
              }
            >
              {t('mapFenceExt.vehicleEditorExt.legacy.dryRunBtn')}
            </Button>
            <Button
              hierarchy="subordinate"
              variant="standard"
              disabled={busy || !report?.dryRun}
              title={report?.dryRun ? undefined : t('mapFenceExt.vehicleEditorExt.legacy.dryRunFirstTitle')}
              onPress={() =>
                void act(t('mapFenceExt.vehicleEditorExt.legacy.migrationDone'), async () =>
                  setReport(await runVehicleModelMigration(false)),
                )
              }
            >
              {t('mapFenceExt.vehicleEditorExt.legacy.executeBtn')}
            </Button>
          </div>
          {report ? <MigrationReportView report={report} /> : null}
          {history.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-body-xs-bold text-text-tertiary">
                {t('mapFenceExt.vehicleEditorExt.legacy.historyHeading')}
              </h3>
              {history.map((item) => (
                <div key={item.migrationId ?? item.at} className="flex items-center justify-between rounded-lg border border-border-quaternary px-3 py-2">
                  <span>
                    {new Date(item.at).toLocaleString(dateLocale)}
                    {t('mapFenceExt.vehicleEditorExt.legacy.historyCreated', { count: item.created.length })}
                    {item.defaultSet
                      ? t('mapFenceExt.vehicleEditorExt.legacy.historyDefaultSet', { key: item.defaultSet })
                      : ''}
                    {item.rolledBackAt
                      ? t('mapFenceExt.vehicleEditorExt.legacy.historyRolledBack', {
                          time: new Date(item.rolledBackAt).toLocaleString(dateLocale),
                        })
                      : ''}
                  </span>
                  {!item.rolledBackAt && item.migrationId ? (
                    <Button
                      hierarchy="subordinate"
                      variant="outlined"
                      disabled={busy}
                      onPress={async () => {
                        if (
                          !(await systemConfirm(
                            t('mapFenceExt.vehicleEditorExt.legacy.confirmRollback'),
                            { tone: 'danger' },
                          ))
                        )
                          return;
                        void act(t('mapFenceExt.vehicleEditorExt.legacy.rolledBackShort'), async () => {
                          const result = await rollbackVehicleModelMigration(item.migrationId!);
                          setMessage({
                            tone: 'ok',
                            text:
                              t('mapFenceExt.vehicleEditorExt.legacy.rolledBackDetail', {
                                removed: result.removed.length,
                              })
                              + (result.kept.length
                                ? t('mapFenceExt.vehicleEditorExt.legacy.rolledBackKept', {
                                    kept: result.kept.length,
                                  })
                                : ''),
                          });
                        });
                      }}
                    >
                      {t('mapFenceExt.vehicleEditorExt.legacy.rollbackBtn')}
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function Thumb({ vehicle }: { vehicle: VehicleDefinition }) {
  return (
    <div className="flex h-9 w-28 items-center justify-center overflow-hidden rounded bg-surface-sub-background">
      <VehicleDefinitionMapView definition={vehicle} displayWidth={104} displayHeight={32} />
    </div>
  );
}

function MigrationReportView({ report }: { report: VehicleModelMigrationReport }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2 rounded-xl border border-border-quaternary bg-surface-primary p-3">
      <p className="font-semibold">
        {report.dryRun
          ? t('mapFenceExt.vehicleEditorExt.legacy.reportDryRun')
          : t('mapFenceExt.vehicleEditorExt.legacy.reportExecuted', { id: report.migrationId ?? '—' })}
      </p>
      <ul className="list-disc space-y-1 pl-5">
        {report.created.map((item) => (
          <li key={item.mapId}>
            {t('mapFenceExt.vehicleEditorExt.legacy.reportItemLine', {
              verb: report.dryRun
                ? t('mapFenceExt.vehicleEditorExt.legacy.willAdd')
                : t('mapFenceExt.vehicleEditorExt.legacy.added'),
              mapId: item.mapId,
              model: item.setting.definitionKey,
              w: item.setting.displayWidthPx,
              h: item.setting.displayHeightPx,
              rules: item.setting.actionIconRules?.length ?? 0,
            })}
            {item.setting.migratedFrom
              ? t('mapFenceExt.vehicleEditorExt.legacy.reportItemSource', {
                  planeId: item.setting.migratedFrom.planeId,
                  elementId: item.setting.migratedFrom.childId ?? item.setting.migratedFrom.elementId,
                })
              : ''}
            {item.note ? `; ${item.note}` : ''}
          </li>
        ))}
        {report.defaultSet ? (
          <li>{t('mapFenceExt.vehicleEditorExt.legacy.reportDefaultLine', { key: report.defaultSet })}</li>
        ) : null}
        {report.skipped.map((item) => (
          <li key={`s-${item.mapId}`} className="text-text-tertiary">
            {t('mapFenceExt.vehicleEditorExt.legacy.reportSkipped', { mapId: item.mapId, reason: item.reason })}
          </li>
        ))}
        {report.conflicts.map((item) => (
          <li key={`c-${item.mapId}`} className="text-status-error-emphasis">
            {t('mapFenceExt.vehicleEditorExt.legacy.reportConflict', { mapId: item.mapId, reason: item.reason })}
          </li>
        ))}
        {report.created.length + report.skipped.length + report.conflicts.length === 0 ? (
          <li className="text-text-quaternary">{t('mapFenceExt.vehicleEditorExt.legacy.reportNothing')}</li>
        ) : null}
      </ul>
    </div>
  );
}

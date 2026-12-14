import { SiteSelect } from '../../../components/SiteSelect';
import { useState } from 'react';
import { X, Database, Plus, Trash2, CheckCircle, AlertCircle, Loader, Edit2, Save } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DashboardPlane, PlaneDataSettings } from '../types';
import { PlaneDataSettingsPanel } from './PlaneDataSettingsPanel';
import { planesUsingDefinition } from '../utils/planeDataSources';
import {
  useDataSourceStore,
  seedDashboardAll,
  getDataSourceTypeLabel,
  type DataSourceConfig,
  type DataSourceType,
} from '../store/useDataSourceStore';
import { systemAlert, systemConfirm } from '../../../lib/systemDialog';
import { Button, Dialog, IconButton, Tabs, tabPanelProps } from '../../../components/ui';
import { translateDashboardText } from '../utils/translateDashboardDisplay';

interface Props {
  onClose: () => void;
  onClearAll: () => void;
  /** 目前開啟的儀表板：有給就是「資料設定」（本儀表板的來源選擇＋共用連線定義） */
  plane?: DashboardPlane | null;
  planes?: DashboardPlane[];
  onChangePlaneDataSettings?: (settings: PlaneDataSettings) => void;
}

type PingState = 'idle' | 'loading' | 'ok' | 'error';

const inputCls = `w-full bg-surface-secondary border border-border-quaternary rounded-lg px-3 py-2 text-text-primary text-body-s
  focus:outline-none focus:border-border-theme focus:ring-1 focus:ring-border-theme-light transition-colors`;

export function SettingsModal({ onClose, onClearAll, plane, planes = [], onChangePlaneDataSettings }: Props) {
  const { t, i18n } = useTranslation();
  const {
    dataSources, loading: dataSourcesLoading, error: dataSourcesError, legacySources,
    importLegacyDataSources, addDataSource, updateDataSource, deleteDataSource,
  } = useDataSourceStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [pingStates, setPingStates] = useState<Record<string, PingState>>({});
  const [activeTab, setActiveTab] = useState<'plane' | 'datasource' | 'general'>(plane ? 'plane' : 'datasource');
  const [seedState, setSeedState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');

  const dataSourceSections: {
    type: DataSourceType;
    title: string;
    hint: string;
  }[] = [
    {
      type: 'internal',
      title: t('dashboard.settings.sectionSqlTitle'),
      hint: t('dashboard.settings.sectionSqlHint'),
    },
    {
      type: 'mqtt',
      title: t('dashboard.settings.sectionMqttTitle'),
      hint: t('dashboard.settings.sectionMqttHint'),
    },
  ];

  async function pingDataSource(ds: DataSourceConfig) {
    if (ds.type !== 'internal') return;
    setPingStates(p => ({ ...p, [ds.id]: 'loading' }));
    try {
      const res = await fetch(`${ds.backendUrl}/syncdrive-api/datasource/ping`);
      const { ok } = await res.json();
      setPingStates(p => ({ ...p, [ds.id]: ok ? 'ok' : 'error' }));
    } catch {
      setPingStates(p => ({ ...p, [ds.id]: 'error' }));
    }
    setTimeout(() => setPingStates(p => ({ ...p, [ds.id]: 'idle' })), 4000);
  }

  const localizedPlaneName = plane ? translateDashboardText(plane.name, i18n.language) : '';
  const dialogTitle = plane
    ? t('dashboardExt.settingsModal.titleWithPlane', { name: localizedPlaneName, defaultValue: `資料設定 · ${localizedPlaneName}` })
    : t('dashboardExt.settingsModal.title', { defaultValue: '資料設定' });

  return (
    <Dialog headerless padded={false} title={dialogTitle} onClose={() => onClose()} widthClassName="w-[680px]" heightClassName="max-h-[80vh]">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border-quaternary">
          <div className="flex items-center gap-4">
            {plane && (
              <span className="text-body-s-bold text-text-primary pr-2 border-r border-border-quaternary -mb-0">
                {dialogTitle}
              </span>
            )}
            <Tabs
              idBase="dashboard-settings"
              label={t('dashboardExt.settingsModal.categoryAria', { defaultValue: '資料設定分類' })}
              className="-mb-4"
              value={activeTab}
              onChange={setActiveTab}
              items={[
                ...(plane && onChangePlaneDataSettings
                  ? [{ id: 'plane' as const, label: t('dashboardExt.settingsModal.tabThisPlane', { defaultValue: '本儀表板' }) }]
                  : []),
                { id: 'datasource' as const, label: t('dashboard.settings.tabDatasource') },
                { id: 'general' as const, label: t('dashboard.settings.tabGeneral') },
              ]}
            />
          </div>
          <IconButton hierarchy="subordinate" variant="standard" onPress={onClose} type="submit" label={t('common.close')} icon={<X />} />
        </div>

        <div {...tabPanelProps('dashboard-settings', activeTab)} className="flex-1 overflow-y-auto p-6 space-y-3">
          {activeTab === 'plane' && plane && onChangePlaneDataSettings ? (
            <PlaneDataSettingsPanel plane={plane} planes={planes} onChange={onChangePlaneDataSettings} />
          ) : activeTab === 'datasource' ? (
            <>
              <div className="bg-purple-900/20 border border-purple-800/40 rounded-lg px-4 py-3 text-body-xs text-purple-300">
                {t('dashboard.settings.datasourceIntro')}
              </div>
              {dataSourcesLoading && (
                <div className="text-body-xs text-text-tertiary">
                  {t('dashboardExt.settingsModal.loadingSources', { defaultValue: '正在讀取伺服器資料來源…' })}
                </div>
              )}
              {dataSourcesError && (
                <div className="rounded border border-border-danger-light bg-status-error-light p-2 text-body-xs text-status-error-emphasis">
                  {t('dashboardExt.settingsModal.loadFailed', { error: dataSourcesError, defaultValue: `讀取失敗：${dataSourcesError}` })}
                </div>
              )}
              {legacySources.length > 0 && (
                <div className="rounded border border-status-warning-light bg-status-warning-light p-3 text-body-xs text-status-warning">
                  {t('dashboardExt.settingsModal.legacyDetected', { defaultValue: '偵測到這個瀏覽器的舊資料來源設定。伺服器同 ID 的設定不會被覆寫。' })}
                  <Button hierarchy="subordinate" variant="text" className="ml-2" onPress={async () => {
                      try {
                        const conflicts = await importLegacyDataSources();
                        void systemAlert(
                          conflicts.length
                            ? t('dashboardExt.settingsModal.importCompleteWithConflicts', {
                                conflicts: conflicts.join('\n'),
                                defaultValue: `匯入完成：\n${conflicts.join('\n')}`,
                              })
                            : t('dashboardExt.settingsModal.importLegacyOk', { defaultValue: '舊資料來源已匯入伺服器' }),
                        );
                      } catch (e) {
                        const err = e instanceof Error ? e.message : String(e);
                        void systemAlert(t('dashboardExt.settingsModal.importFailed', { error: err, defaultValue: `匯入失敗：${err}` }));
                      }
                    }}>{t('dashboardExt.settingsModal.importLegacyBtn', { defaultValue: '匯入舊設定' })}</Button>
                </div>
              )}

              {dataSourceSections.map(section => {
                const sectionSources = dataSources.filter(ds => ds.type === section.type);
                return (
                  <div key={section.type} className="space-y-2">
                    <div className="flex items-center gap-2 pt-1">
                      <h3 className="text-text-secondary text-body-s-bold">{section.title}</h3>
                      <span className="text-caption-2 px-1.5 py-0.5 rounded bg-surface-secondary text-text-quaternary border border-border-quaternary">
                        {getDataSourceTypeLabel(section.type)}
                      </span>
                    </div>
                    <p className="text-text-quaternary text-body-xs -mt-1">{section.hint}</p>
                    {sectionSources.length === 0 ? (
                      <div className="text-text-disabled text-body-xs px-3 py-2 border border-dashed border-border-quaternary rounded-lg">
                        {t('dashboard.settings.emptySection')}
                      </div>
                    ) : (
                      sectionSources.map(ds => (
                        <DataSourceCard
                          key={ds.id}
                          ds={ds}
                          pingState={pingStates[ds.id] ?? 'idle'}
                          isEditing={editingId === ds.id}
                          onEdit={() => setEditingId(editingId === ds.id ? null : ds.id)}
                          onSave={async (patch) => {
                            try { await updateDataSource(ds.id, patch); setEditingId(null); }
                            catch (e) {
                              const err = e instanceof Error ? e.message : String(e);
                              void systemAlert(t('dashboardExt.settingsModal.saveFailed', { error: err, defaultValue: `儲存失敗：${err}` }));
                            }
                          }}
                          onDelete={async () => {
                            try { await deleteDataSource(ds.id); }
                            catch (e) {
                              const err = e instanceof Error ? e.message : String(e);
                              void systemAlert(t('dashboardExt.settingsModal.deleteFailed', { error: err, defaultValue: `刪除失敗：${err}` }));
                            }
                          }}
                          onPing={() => pingDataSource(ds)}
                          usedBy={planesUsingDefinition(planes, ds.id).map((p) => translateDashboardText(p.name, i18n.language))}
                        />
                      ))
                    )}
                  </div>
                );
              })}

              {showAddForm
                ? <AddDataSourceForm
                    onAdd={async (cfg) => {
                      try { await addDataSource(cfg); setShowAddForm(false); }
                      catch (e) {
                        const err = e instanceof Error ? e.message : String(e);
                        void systemAlert(t('dashboardExt.settingsModal.addFailed', { error: err, defaultValue: `新增失敗：${err}` }));
                      }
                    }}
                    onCancel={() => setShowAddForm(false)}
                  />
                : (
                  <Button hierarchy="subordinate" variant="outlined" className="w-full" leadingIcon={<Plus />} onPress={() => setShowAddForm(true)} type="submit">{t('dashboard.settings.addDatasource')}</Button>
                )
              }
            </>
          ) : (
            <div className="space-y-6">
              <div className="p-4 border border-border-quaternary bg-link-standard rounded-xl">
                <div className="text-text-secondary text-body-s-bold">{t('dashboard.settings.restoreExamplesTitle')}</div>
                <p className="text-text-quaternary text-body-xs mt-1">
                  {t('dashboard.settings.restoreExamplesBody')}
                </p>
              </div>
              <div>
                <h3 className="text-text-primary text-body-s-bold mb-2">{t('dashboard.settings.demoDataTitle')}</h3>
                <div className="p-4 border border-border-theme-light bg-surface-theme rounded-xl flex items-center justify-between gap-4">
                  <div>
                    <div className="text-text-theme text-body-s-bold">{t('dashboard.settings.seedTitle')}</div>
                    <div className="text-text-quaternary text-body-xs mt-1">{t('dashboard.settings.seedHint')}</div>
                  </div>
                  <Button variant="outlined" disabled={seedState === 'loading'} onPress={async () => {
                      setSeedState('loading');
                      try {
                        await seedDashboardAll();
                        setSeedState('ok');
                        void systemAlert(t('dashboard.settings.seedOkAlert'));
                      } catch (e: unknown) {
                        setSeedState('error');
                        void systemAlert(e instanceof Error ? e.message : t('dashboard.settings.seedFailAlert'));
                      }
                      setTimeout(() => setSeedState('idle'), 3000);
                    }}>{seedState === 'loading'
                      ? t('dashboard.settings.seedLoading')
                      : seedState === 'ok'
                        ? t('dashboard.settings.seedDone')
                        : seedState === 'error'
                          ? t('dashboard.settings.seedError')
                          : t('dashboard.settings.seedIdle')}</Button>
                </div>
              </div>
              <div>
                <h3 className="text-text-primary text-body-s-bold mb-2">{t('dashboard.settings.dangerZone')}</h3>
                <div className="p-4 border border-border-danger-light bg-status-error-light rounded-xl space-y-4">
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-status-error-emphasis text-body-s-bold">{t('dashboard.settings.clearAllTitle')}</div>
                      <div className="text-text-quaternary text-body-xs mt-1">{t('dashboard.settings.clearAllHint')}</div>
                    </div>
                    <Button hierarchy="danger" onPress={async () => { if((await systemConfirm(t('dashboard.settings.clearAllConfirm'), { tone: 'danger' }))) { onClearAll(); onClose(); } }} type="submit">{t('dashboard.settings.clearAllAction')}</Button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-border-quaternary flex justify-end">
          <Button hierarchy="subordinate" variant="outlined" onPress={onClose} type="submit">{t('dashboard.settings.close')}</Button>
        </div>
      </Dialog>
  );
}

function DataSourceCard({ ds, pingState, isEditing, onEdit, onSave, onDelete, onPing, usedBy = [] }: {
  ds: DataSourceConfig;
  pingState: PingState;
  isEditing: boolean;
  onEdit: () => void;
  onSave: (patch: Partial<DataSourceConfig>) => void | Promise<void>;
  onDelete: () => void | Promise<void>;
  onPing: () => void;
  /** 實際用到這份連線的儀表板（直接綁定或經資料設定對應） */
  usedBy?: string[];
}) {
  const { t, i18n } = useTranslation();
  const [form, setForm] = useState({
    name: ds.name,
    backendUrl: ds.backendUrl,
    description: ds.description,
    mqttTopic: ds.mqttTopic ?? '',
  });
  const isDefault = ds.id === 'default-internal' || ds.id === 'default-mqtt';
  const listSep = t('common.listSeparator', { defaultValue: '、' });

  const pingIcon = {
    idle: null,
    loading: <Loader size={13} className="animate-spin text-status-warning" />,
    ok: <CheckCircle size={13} className="text-status-success" />,
    error: <AlertCircle size={13} className="text-status-error-emphasis" />,
  }[pingState];

  const pingLabel = {
    idle: t('dashboard.settings.pingIdle'),
    loading: t('dashboard.settings.pingLoading'),
    ok: t('dashboard.settings.pingOk'),
    error: t('dashboard.settings.pingError'),
  }[pingState];

  const quotedNames = i18n.language.startsWith('en')
    ? usedBy.map((n) => `"${n}"`).join(listSep)
    : usedBy.map((n) => `「${n}」`).join(listSep);

  return (
    <div className="border border-border-quaternary rounded-xl bg-link-standard overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3">
        <div className="w-8 h-8 rounded-lg bg-purple-900/40 border border-purple-800/40 flex items-center justify-center flex-shrink-0">
          <Database size={14} className="text-purple-400" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-text-primary text-body-s-bold truncate">{ds.name}</span>
            {isDefault && <span className="text-body-xs px-1.5 py-0.5 rounded bg-purple-900/40 text-purple-400 border border-purple-800/40">{t('dashboard.settings.defaultBadge')}</span>}
            <span className="text-body-xs px-1.5 py-0.5 rounded bg-link-standard-hover text-text-tertiary">
              {ds.type === 'internal' ? 'PostgreSQL' : ds.type === 'mqtt' ? 'Socket.IO' : 'REST'}
            </span>
          </div>
          <div className="text-text-quaternary text-body-xs mt-0.5 truncate">
            {ds.type === 'internal' ? ds.backendUrl : ''} {ds.description && `· ${ds.description}`}
          </div>
          <div className="text-body-xs mt-0.5 text-text-quaternary">
            {usedBy.length > 0
              ? t('dashboardExt.settingsModal.usedByPlanes', { names: usedBy.join(listSep), defaultValue: `使用中的儀表板：${usedBy.join('、')}` })
              : t('dashboardExt.settingsModal.unusedByPlanes', { defaultValue: '目前沒有儀表板使用' })}
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          {ds.type === 'internal' && (
            <Button hierarchy="subordinate" variant="outlined" leadingIcon={pingIcon ?? <CheckCircle />} onPress={onPing} type="submit">{pingLabel}</Button>
          )}
          {!isDefault && (
            <>
              <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={onEdit} type="submit" label={t('common.edit')} icon={<Edit2 />} />
              <IconButton size="small" hierarchy="danger" variant="standard" onPress={onDelete} type="submit" label={t('common.delete')} icon={<Trash2 />} />
            </>
          )}
          {isDefault && (
            <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={onEdit} type="submit" label={t('common.edit')} icon={<Edit2 />} />
          )}
        </div>
      </div>

      {isEditing && (
        <div className="border-t border-border-quaternary px-4 py-4 space-y-3 bg-surface-secondary">
          {usedBy.length > 1 && (
            <div className="rounded-lg border border-status-warning-light bg-status-warning-light px-3 py-2 text-body-xs text-status-warning">
              {t('dashboardExt.settingsModal.sharedWarning', {
                names: quotedNames,
                defaultValue: `這是共用連線，修改會同時影響 ${quotedNames}。只想改目前這張儀表板，請到「本儀表板」分頁按「建立本儀表板專用連線」。`,
              })}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-text-quaternary text-body-xs mb-1">{t('dashboard.settings.name')}</label>
              <input value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} className={inputCls} />
            </div>
            <div>
              <label className="block text-text-quaternary text-body-xs mb-1">{t('dashboard.settings.backendUrl')}</label>
              <input value={form.backendUrl} onChange={e => setForm(f => ({ ...f, backendUrl: e.target.value }))} className={inputCls} placeholder="http://localhost:3000" />
            </div>
          </div>
          {ds.type === 'mqtt' && (
            <div>
              <label className="block text-text-quaternary text-body-xs mb-1">{t('dashboard.settings.mqttTopic')}</label>
              <input
                value={form.mqttTopic ?? ''}
                onChange={e => setForm(f => ({ ...f, mqttTopic: e.target.value }))}
                className={inputCls}
                placeholder="v1/vtms/+/telemetry/update"
              />
            </div>
          )}
          <div>
            <label className="block text-text-quaternary text-body-xs mb-1">{t('dashboard.settings.description')}</label>
            <input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} className={inputCls} />
          </div>
          <div className="flex gap-2 pt-1">
            <Button leadingIcon={<Save />} onPress={() => onSave(form)} type="submit">{t('dashboard.settings.save')}</Button>
            <Button hierarchy="subordinate" variant="outlined" onPress={onEdit} type="submit">{t('dashboard.settings.cancel')}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

function AddDataSourceForm({ onAdd, onCancel }: {
  onAdd: (cfg: Omit<DataSourceConfig, 'id' | 'createdAt'>) => void | Promise<void>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    name: '',
    type: 'internal' as DataSourceType,
    backendUrl: '',
    description: '',
    mqttTopic: 'v1/vtms/+/telemetry/update',
  });

  return (
    <div className="border-2 border-purple-700/40 rounded-xl bg-purple-900/10 p-4 space-y-3">
      <h3 className="text-purple-300 text-body-s-bold">{t('dashboard.settings.addFormTitle')}</h3>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-text-quaternary text-body-xs mb-1">{t('dashboard.settings.nameRequired')}</label>
          <input
            value={form.name}
            onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
            className={inputCls}
            placeholder={form.type === 'mqtt' ? t('dashboard.settings.namePlaceholderMqtt') : t('dashboard.settings.namePlaceholderSql')}
          />
        </div>
        <div>
          <label className="block text-text-quaternary text-body-xs mb-1">{t('dashboard.settings.typeRequired')}</label>
          <SiteSelect
            value={form.type}
            onChange={e => setForm(f => ({ ...f, type: e.target.value as DataSourceType }))}
            className={inputCls}
          >
            <option value="internal">{t('dashboard.settings.typeSql')}</option>
            <option value="mqtt">{t('dashboard.settings.typeMqtt')}</option>
          </SiteSelect>
        </div>
      </div>
      <div>
        <label className="block text-text-quaternary text-body-xs mb-1">{t('dashboard.settings.backendUrlOptional')}</label>
        <input value={form.backendUrl} onChange={e => setForm(f => ({ ...f, backendUrl: e.target.value }))} className={inputCls} placeholder={t('dashboard.settings.backendUrlPlaceholder')} />
      </div>
      {form.type === 'mqtt' && (
        <div>
          <label className="block text-text-quaternary text-body-xs mb-1">{t('dashboard.settings.mqttTopic')}</label>
          <input
            value={form.mqttTopic}
            onChange={e => setForm(f => ({ ...f, mqttTopic: e.target.value }))}
            className={inputCls}
            placeholder="v1/vtms/+/telemetry/update"
          />
        </div>
      )}
      <div>
        <label className="block text-text-quaternary text-body-xs mb-1">{t('dashboard.settings.description')}</label>
        <input value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} className={inputCls} />
      </div>
      <div className="flex gap-2 pt-1">
        <Button leadingIcon={<Plus />} onPress={() => {
            if (!form.name) return;
            const { mqttTopic, ...rest } = form;
            onAdd(
              rest.type === 'mqtt'
                ? { ...rest, mqttTopic: mqttTopic || undefined }
                : rest,
            );
          }} disabled={!form.name} type="submit">{t('dashboard.settings.add')}</Button>
        <Button hierarchy="subordinate" variant="outlined" onPress={onCancel} type="submit">{t('dashboard.settings.cancel')}</Button>
      </div>
    </div>
  );
}

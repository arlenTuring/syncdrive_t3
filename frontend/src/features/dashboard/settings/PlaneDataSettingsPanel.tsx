import { SiteSelect } from '../../../components/SiteSelect';
import { useState } from 'react';
import { Copy, Link2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { DashboardPlane, PlaneDataSettings } from '../types';
import {
  getDataSourceTypeLabel,
  useDataSourceStore,
  type DataSourceConfig,
} from '../store/useDataSourceStore';
import { resolvePlaneSourceId } from '../context/PlaneDataSourceContext';
import {
  collectPlaneSourceRefs,
  planesUsingDefinition,
  withSourceSelection,
} from '../utils/planeDataSources';
import { systemAlert } from '../../../lib/systemDialog';
import { Button } from '../../../components/ui';
import { translateDashboardText } from '../utils/translateDashboardDisplay';

interface Props {
  plane: DashboardPlane;
  planes: DashboardPlane[];
  onChange: (settings: PlaneDataSettings) => void;
}

const selectCls = `w-full bg-surface-secondary border border-border-quaternary rounded-lg px-3 py-2 text-text-primary text-body-s
  focus:outline-none focus:border-border-theme focus:ring-1 focus:ring-border-theme-light transition-colors`;

/** 給新的專用定義取一個不撞號的 ID（只能英數、點、底線、連字號） */
function planeCopyId(sourceId: string, plane: DashboardPlane, existing: DataSourceConfig[]): string {
  const slug = plane.id.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 40) || 'plane';
  let id = `${sourceId}--${slug}`.slice(0, 120);
  let n = 2;
  while (existing.some((ds) => ds.id === id)) id = `${sourceId}--${slug}-${n++}`.slice(0, 128);
  return id;
}

export function PlaneDataSettingsPanel({ plane, planes, onChange }: Props) {
  const { t, i18n } = useTranslation();
  const { dataSources, addDataSource } = useDataSourceStore();
  const [busy, setBusy] = useState<string | null>(null);
  const refs = collectPlaneSourceRefs(plane);
  const rows: Array<{ boundId: string; kind: 'sql' | 'mqtt' }> = [
    ...refs.sql.map((boundId) => ({ boundId, kind: 'sql' as const })),
    ...refs.mqtt.map((boundId) => ({ boundId, kind: 'mqtt' as const })),
  ];

  const optionsFor = (kind: 'sql' | 'mqtt') =>
    dataSources.filter((ds) => (kind === 'sql' ? ds.type === 'internal' : ds.type === 'mqtt'));

  const localizedPlaneName = translateDashboardText(plane.name, i18n.language);
  const listSep = t('common.listSeparator', { defaultValue: '、' });

  async function makePlaneCopy(boundId: string, selected: DataSourceConfig) {
    const id = planeCopyId(selected.id, plane, dataSources);
    setBusy(boundId);
    try {
      const { createdAt: _createdAt, updatedAt: _updatedAt, ...definition } = selected;
      const saved = await addDataSource({
        ...definition,
        id,
        name: t('dashboardExt.settingsModal.planeDedicatedName', {
          source: selected.name,
          plane: localizedPlaneName,
          defaultValue: `${selected.name}（${localizedPlaneName} 專用）`,
        }),
      });
      onChange(withSourceSelection(plane.dataSettings, boundId, saved.id));
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e);
      void systemAlert(
        t('dashboardExt.settingsModal.createDedicatedFailed', {
          error: err,
          defaultValue: `建立專用連線失敗：${err}`,
        }),
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="bg-surface-theme border border-border-theme-light rounded-lg px-4 py-3 text-body-xs text-text-theme-light">
        {t('dashboardExt.settingsModal.planeIntro', {
          name: localizedPlaneName,
          defaultValue: `這裡的選擇只屬於「${localizedPlaneName}」，存在伺服器上：其他帳號或瀏覽器打開同一張儀表板會讀到同一份設定，改這張不會影響其他儀表板。連線定義本身是共用的，要改連線內容又不想影響別張，請先「建立本儀表板專用連線」。`,
        })}
      </div>
      {rows.map(({ boundId, kind }) => {
        const selectedId = resolvePlaneSourceId(plane.dataSettings, boundId);
        const selected = dataSources.find((ds) => ds.id === selectedId);
        const sharedWith = selected
          ? planesUsingDefinition(planes, selected.id).filter((p) => p.id !== plane.id)
          : [];
        const options = optionsFor(kind);
        const othersText = i18n.language.startsWith('en')
          ? sharedWith.map((p) => `"${translateDashboardText(p.name, i18n.language)}"`).join(listSep)
          : sharedWith.map((p) => `「${p.name}」`).join(listSep);
        return (
          <div key={`${kind}-${boundId}`} className="rounded-xl border border-border-quaternary bg-link-standard p-4 space-y-2">
            <div className="flex items-center gap-2 text-body-s">
              <Link2 size={14} className="text-text-quaternary" />
              <span className="text-text-secondary">
                {t('dashboardExt.settingsModal.referencedSource', { defaultValue: '元件引用的來源' })}
              </span>
              <code className="text-body-xs text-text-tertiary">{boundId}</code>
              <span className="text-caption-2 px-1.5 py-0.5 rounded bg-surface-secondary text-text-quaternary border border-border-quaternary">
                {getDataSourceTypeLabel(kind === 'sql' ? 'internal' : 'mqtt')}
              </span>
              {boundId === 'default-internal' && (
                <span className="text-body-xs text-text-quaternary">
                  {t('dashboardExt.settingsModal.alsoRestBackend', { defaultValue: '（也決定站內 REST 載入的後端）' })}
                </span>
              )}
              {boundId === 'default-mqtt' && (
                <span className="text-body-xs text-text-quaternary">
                  {t('dashboardExt.settingsModal.alsoFleetMqtt', { defaultValue: '（也決定車隊與圖台即時資料）' })}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SiteSelect
                className={selectCls}
                value={selected ? selectedId : ''}
                onChange={(e) => onChange(withSourceSelection(plane.dataSettings, boundId, e.target.value))}
              >
                {!selected && (
                  <option value="">
                    {t('dashboardExt.settingsModal.missingSourceOption', { id: selectedId, defaultValue: `（找不到「${selectedId}」，請改選）` })}
                  </option>
                )}
                {options.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.name} ({ds.id}){ds.id === boundId ? t('dashboardExt.settingsModal.originalSourceSuffix', { defaultValue: '・元件原本的來源' }) : ''}
                  </option>
                ))}
              </SiteSelect>
              {selected && (
                <Button
                  variant="outlined"
                  className="shrink-0"
                  leadingIcon={<Copy />}
                  disabled={busy === boundId}
                  onPress={() => makePlaneCopy(boundId, selected)}
                  title={t('dashboardExt.settingsModal.createDedicatedTitle', { defaultValue: '複製目前選的連線定義，只給這張儀表板用' })}
                >
                  {t('dashboardExt.settingsModal.createDedicatedBtn', { defaultValue: '建立本儀表板專用連線' })}
                </Button>
              )}
            </div>
            {selected && sharedWith.length > 0 && (
              <p className="text-body-xs text-status-warning">
                {t('dashboardExt.settingsModal.alsoUsedByWarning', {
                  source: selected.name,
                  others: othersText,
                  defaultValue: `「${selected.name}」也被 ${othersText} 使用；在「連線定義（共用）」分頁修改它會一起影響這些儀表板。`,
                })}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

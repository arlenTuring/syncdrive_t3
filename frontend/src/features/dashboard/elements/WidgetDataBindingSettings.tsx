import { SiteSelect } from '../../../components/SiteSelect';
import React from 'react';
import { useTranslation } from 'react-i18next';
import type { CanvasElementProps, ChildWidget, FreshnessPolicy, GroupDataSource, WidgetDataBinding } from '../types';
import { resolveFreshness, FRESHNESS_POLICY_OPTIONS } from '../utils/resolveFreshness';
import { DataSourcePicker } from './DataSourcePicker';
import { DataSourceIdSelect } from './DataSourceIdSelect';
import { getDataSourceById } from '../store/useDataSourceStore';
import { dataSourceSelectionPatch, describeWidgetDataLineage } from '../utils/widgetDataLineage';
import { getRowSourceMetadata } from '../utils/rowRules';
import { getPostProcessorDefinition } from '../hooks/useShiftSourcePostProcessors';
import { SegmentedControl } from '../../../components/ui';

const inputCls = `w-full bg-surface-secondary border border-border-quaternary rounded-md px-2.5 py-1.5 text-text-primary text-body-xs
  focus:outline-none focus:border-border-theme focus:ring-1 focus:ring-border-theme-light transition-colors`;
const readonlyCls = `${inputCls} bg-black-30 text-text-secondary font-mono`;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><label className="block text-text-quaternary text-caption-2 uppercase">{label}</label>{children}</div>;
}

export interface WidgetDataBindingContextValue {
  widget: ChildWidget;
  group: CanvasElementProps | null;
  previewRow: Record<string, unknown> | null;
  loading: boolean;
  error: string | null;
  stale: boolean;
}

// 這個 context 必須與面板共用；它不含可熱更新的狀態。
// eslint-disable-next-line react-refresh/only-export-components
export const WidgetDataBindingContext = React.createContext<WidgetDataBindingContextValue | null>(null);

type Mode = 'sql' | 'mqtt' | 'rest';

function activeGroupSources(group: CanvasElementProps | null, previewRow: Record<string, unknown> | null): GroupDataSource[] {
  if (!group) return [];
  if (!group.genericGroup?.enabled) return [group as GroupDataSource];
  const sourceId = getRowSourceMetadata(previewRow)?.sourceId;
  const sources = group.genericGroup.sources ?? [];
  return sourceId ? sources.filter((source) => source.id === sourceId) : sources;
}

function sourceName(id: string | undefined, notSetText: string): string {
  if (!id) return notSetText;
  const source = getDataSourceById(id);
  return source ? `${source.name} (${id})` : id;
}

function updateText(binding: WidgetDataBinding, t: ReturnType<typeof useTranslation>['t']): string {
  const policy = (binding.freshnessPolicy ?? 'auto') as FreshnessPolicy;
  const resolved = resolveFreshness(binding);
  return `${t(`dashboard.properties.freshnessOpt.${policy}`)} · ${t('dashboard.properties.freshnessCurrent', {
    reason: t(`dashboard.properties.freshnessReason.${resolved.reasonKey}`, resolved.reasonParams),
  })}`;
}

function ReadonlyValue({ label, value, multiline = false }: { label: string; value: string; multiline?: boolean }) {
  const { t } = useTranslation();
  const notSet = t('dashboardExt.dataBinding.notSet', { defaultValue: '未設定' });
  return (
    <Field label={label}>
      {multiline
        ? <textarea readOnly value={value || notSet} rows={5} className={`${readonlyCls} resize-y leading-relaxed`} />
        : <input readOnly value={value || notSet} className={readonlyCls} />}
    </Field>
  );
}

function InheritedSource({ source, mode, fields }: { source: GroupDataSource; mode: Mode; fields: string[] }) {
  const { t } = useTranslation();
  const notSet = t('dashboardExt.dataBinding.notSet', { defaultValue: '未設定' });
  const label = source.label || source.id || t('dashboardExt.dataBinding.groupSourceFallback', { defaultValue: '群組來源' });
  return (
    <div className="space-y-2 rounded-md border border-purple-700/40 bg-purple-950/20 p-2.5">
      <div className="flex flex-wrap items-center gap-1.5 text-caption-2">
        <span className="rounded bg-purple-500/20 px-1.5 py-0.5 font-bold text-purple-200">
          {t('dashboardExt.dataBinding.inheritedBadge', { defaultValue: '繼承群組' })}
        </span>
        <span className="text-text-secondary">{label}</span>
        <span className="text-text-quaternary">{t('dashboardExt.dataBinding.baseData', { defaultValue: '基礎資料' })}</span>
      </div>
      {mode === 'sql' && (
        <>
          <ReadonlyValue label={t('dashboardExt.dataBinding.sqlSource', { defaultValue: 'SQL 資料來源' })} value={sourceName(source.dataSourceId, notSet)} />
          <ReadonlyValue label={t('dashboardExt.dataBinding.sqlQuery', { defaultValue: 'SQL 查詢' })} value={source.sqlQuery ?? ''} multiline />
        </>
      )}
      {mode === 'mqtt' && (
        <>
          <ReadonlyValue label={t('dashboardExt.dataBinding.mqttSource', { defaultValue: 'MQTT 資料來源' })} value={sourceName(source.mqttDataSourceId, notSet)} />
          <ReadonlyValue label="MQTT Topic" value={source.mqttTopic ?? ''} />
          <ReadonlyValue label="JSON Path" value={source.mqttValuePath ?? ''} />
        </>
      )}
      {mode === 'rest' && <ReadonlyValue label="REST URL" value={source.dataUrl ?? ''} />}
      <ReadonlyValue label={t('dashboardExt.dataBinding.groupRowFields', { defaultValue: '對應群組列欄位' })} value={fields.join(', ')} />
      <ReadonlyValue label={t('dashboardExt.dataBinding.actualUpdate', { defaultValue: '實際更新方式' })} value={updateText(source, t)} />
    </div>
  );
}

function PostProcessMqtt({ source, fields }: { source: GroupDataSource; fields: string[] }) {
  const { t } = useTranslation();
  const notSet = t('dashboardExt.dataBinding.notSet', { defaultValue: '未設定' });
  const definition = getPostProcessorDefinition(source.postProcessId);
  if (!definition?.mqtt) return null;
  const inputs = fields.flatMap((field) => definition.mqtt?.inputsByOutput[field] ?? []);
  if (inputs.length === 0) return null;
  const defLabel = definition.id === 'mainline-mqtt-merge'
    ? t('dashboardExt.dataBinding.postProcessMainlineLabel', { defaultValue: definition.label })
    : definition.label;
  const defDesc = definition.id === 'mainline-mqtt-merge'
    ? t('dashboardExt.dataBinding.postProcessMainlineDesc', { defaultValue: definition.description })
    : definition.description;
  return (
    <div className="space-y-2 rounded-md border border-border-theme-light bg-surface-theme p-2.5">
      <div className="flex flex-wrap items-center gap-1.5 text-caption-2">
        <span className="rounded bg-surface-theme px-1.5 py-0.5 font-bold text-text-theme-light">
          {t('dashboardExt.dataBinding.liveOverride', { defaultValue: '即時覆寫' })}
        </span>
        <span className="text-text-secondary">
          {t('dashboardExt.dataBinding.postProcessPrefix', { label: defLabel, defaultValue: `後處理：${defLabel}` })}
        </span>
      </div>
      <ReadonlyValue label={t('dashboardExt.dataBinding.mqttSource', { defaultValue: 'MQTT 資料來源' })} value={sourceName(definition.mqtt.dataSourceId, notSet)} />
      <ReadonlyValue label="MQTT Topic" value={definition.mqtt.topic} />
      <ReadonlyValue label={t('dashboardExt.dataBinding.inputsLabel', { defaultValue: 'JSON Path／輸入欄位' })} value={[...new Set(inputs)].join(', ')} />
      <ReadonlyValue label={t('dashboardExt.dataBinding.ruleLabel', { defaultValue: '處理規則' })} value={defDesc} />
      <ReadonlyValue
        label={t('dashboardExt.dataBinding.actualUpdate', { defaultValue: '實際更新方式' })}
        value={t('dashboardExt.dataBinding.liveStreamMqtt', { defaultValue: '即時串流（MQTT operation/update）' })}
      />
    </div>
  );
}

export function WidgetDataBindingSettings({ w, onUpdate }: { w: WidgetDataBinding; onUpdate: (p: Partial<WidgetDataBinding>) => void }) {
  const { t } = useTranslation();
  const context = React.useContext(WidgetDataBindingContext);
  const groupSources = activeGroupSources(context?.group ?? null, context?.previewRow ?? null);
  const lineage = context ? describeWidgetDataLineage(context.widget, context.group, context.previewRow) : null;
  const fields = lineage?.fields.map((field) => field.name) ?? [];
  const inheritedSources = fields.length > 0 ? groupSources : [];
  const inheritedByMode: Record<Mode, GroupDataSource[]> = {
    sql: inheritedSources.filter((source) => !!source.sqlQuery),
    mqtt: inheritedSources.filter((source) => !!source.mqttTopic),
    rest: inheritedSources.filter((source) => !!source.dataUrl),
  };
  const postProcessSources = inheritedSources.filter((source) => {
    const definition = getPostProcessorDefinition(source.postProcessId);
    return fields.some((field) => (definition?.mqtt?.inputsByOutput[field]?.length ?? 0) > 0);
  });

  const ownSql = !!(w.dataSourceId || w.sqlQuery?.trim());
  const ownMqtt = !!(w.mqttDataSourceId || w.mqttTopic?.trim());
  const ownRest = !!w.dataUrl?.trim();
  const hasOwn = ownSql || ownMqtt || ownRest;
  const hasInherited = inheritedSources.length > 0;
  const initialMode: Mode = ownSql || inheritedByMode.sql.length > 0 ? 'sql' : ownMqtt || inheritedByMode.mqtt.length > 0 || postProcessSources.length > 0 ? 'mqtt' : 'rest';
  const bindingKey = `${(context?.widget as { id?: string } | undefined)?.id ?? ''}:${getRowSourceMetadata(context?.previewRow)?.sourceId ?? ''}`;
  const [modeChoice, setModeChoice] = React.useState<{ key: string; mode: Mode }>(() => ({ key: bindingKey, mode: initialMode }));
  const mode = modeChoice.key === bindingKey ? modeChoice.mode : initialMode;

  const policy = (w.freshnessPolicy ?? 'auto') as FreshnessPolicy;
  const fr = resolveFreshness(w);
  const showOwnEditor = hasOwn || !hasInherited;
  const editableValueField = Object.prototype.hasOwnProperty.call(w, 'valueField')
    ? String((w as WidgetDataBinding & { valueField?: string }).valueField ?? '')
    : null;
  const editableMqttProgressPath = Object.prototype.hasOwnProperty.call(w, 'mqttProgressPath')
    ? String((w as WidgetDataBinding & { mqttProgressPath?: string }).mqttProgressPath ?? '')
    : null;

  const notSet = t('dashboardExt.dataBinding.notSet', { defaultValue: '未設定' });
  const ownBindingLabel = t('dashboardExt.dataBinding.ownBinding', { defaultValue: '元件自身綁定' });
  const ownValueFieldLabel = t('dashboardExt.dataBinding.ownValueField', { defaultValue: '元件自身對應欄位' });

  return (
    <div className="border border-border-quaternary rounded-lg p-3 space-y-3 bg-surface-primary">
      {!hasOwn && !hasInherited && (
        <div className="rounded border border-border-quaternary bg-black-30 px-2.5 py-2 text-caption-2 text-text-tertiary">
          {t('dashboardExt.dataBinding.unboundStatic', { defaultValue: '未綁定／固定內容' })}
        </div>
      )}
      {context?.group && (
        <div className={`text-caption-2 ${context.error ? (context.stale ? 'text-status-warning' : 'text-status-error-emphasis') : 'text-text-quaternary'}`}>
          {context.error
            ? (context.stale
                ? t('dashboardExt.dataBinding.staleRetained', { error: context.error, defaultValue: `本次更新失敗，保留上次資料：${context.error}` })
                : t('dashboardExt.dataBinding.connFailed', { error: context.error, defaultValue: `連線失敗：${context.error}` }))
            : context.loading
              ? t('dashboardExt.dataBinding.loadingGroup', { defaultValue: '正在讀取群組資料…' })
              : !context.previewRow
                ? t('dashboardExt.dataBinding.noDataRetained', { defaultValue: '目前無資料（已保留綁定設定）' })
                : t('dashboardExt.dataBinding.usingLiveRow', { defaultValue: '已自動使用目前樣板的真實資料列' })}
        </div>
      )}

      <SegmentedControl
        label={t('dashboardExt.dataBinding.bindingModeAria', { defaultValue: '資料綁定方式' })}
        className="flex w-full bg-surface-secondary [&>button]:flex-1 [&>button]:uppercase"
        value={mode}
        onChange={(item) => setModeChoice({ key: bindingKey, mode: item })}
        options={(['sql', 'mqtt', 'rest'] as const).map((item) => {
          const active = item === 'sql' ? ownSql || inheritedByMode.sql.length > 0 : item === 'mqtt' ? ownMqtt || inheritedByMode.mqtt.length > 0 || postProcessSources.length > 0 : ownRest || inheritedByMode.rest.length > 0;
          return { id: item, label: `${item}${active ? ' •' : ''}` };
        })}
      />

      {mode === 'sql' && (
        <div className="space-y-2.5">
          {showOwnEditor && (
            <div className="space-y-2">
              {ownSql && <div className="text-caption-2 text-status-success">{ownBindingLabel}</div>}
              <DataSourcePicker
                dataSourceId={w.dataSourceId ?? ''}
                sqlQuery={w.sqlQuery ?? ''}
                onChangeDataSource={(id) => onUpdate(dataSourceSelectionPatch('sql', id))}
                onChangeSqlQuery={(sqlQuery) => onUpdate({ sqlQuery })}
              />
            </div>
          )}
          {inheritedByMode.sql.map((source) => <InheritedSource key={source.id} source={source} mode="sql" fields={fields} />)}
          {!showOwnEditor && inheritedByMode.sql.length === 0 && (
            <p className="text-caption-2 text-text-quaternary">
              {t('dashboardExt.dataBinding.noSqlBinding', { defaultValue: '未設定 SQL 綁定' })}
            </p>
          )}
        </div>
      )}

      {mode === 'mqtt' && (
        <div className="space-y-2.5">
          {showOwnEditor && (
            <div className="space-y-2">
              {ownMqtt && <div className="text-caption-2 text-status-success">{ownBindingLabel}</div>}
              <DataSourceIdSelect kind="mqtt" value={w.mqttDataSourceId ?? ''} onChange={(id) => onUpdate(dataSourceSelectionPatch('mqtt', id))} />
              <Field label={t('dashboard.properties.mqttTopic')}>
                <input value={w.mqttTopic ?? ''} onChange={(event) => onUpdate({ mqttTopic: event.target.value })} className={inputCls} placeholder={notSet} />
              </Field>
              <Field label={t('dashboard.properties.mqttPath')}>
                <input value={w.mqttValuePath ?? ''} onChange={(event) => onUpdate({ mqttValuePath: event.target.value })} className={inputCls} placeholder={notSet} />
              </Field>
              {editableMqttProgressPath !== null && (
                <Field label={t('dashboardExt.dataBinding.mqttProgressPath', { defaultValue: 'MQTT 進度 JSON Path' })}>
                  <input
                    value={editableMqttProgressPath}
                    onChange={(event) => onUpdate({ mqttProgressPath: event.target.value } as Partial<WidgetDataBinding>)}
                    className={inputCls}
                    placeholder={notSet}
                  />
                </Field>
              )}
            </div>
          )}
          {inheritedByMode.mqtt.map((source) => <InheritedSource key={source.id} source={source} mode="mqtt" fields={fields} />)}
          {postProcessSources.map((source) => <PostProcessMqtt key={`post-${source.id}`} source={source} fields={fields} />)}
          {!showOwnEditor && inheritedByMode.mqtt.length === 0 && postProcessSources.length === 0 && (
            <p className="text-caption-2 text-text-quaternary">
              {t('dashboardExt.dataBinding.noMqttBinding', { defaultValue: '未設定 MQTT 綁定' })}
            </p>
          )}
        </div>
      )}

      {mode === 'rest' && (
        <div className="space-y-2.5">
          {showOwnEditor && (
            <div className="space-y-2">
              {ownRest && <div className="text-caption-2 text-status-success">{ownBindingLabel}</div>}
              <Field label={t('dashboard.properties.restUrl')}>
                <input value={w.dataUrl ?? ''} onChange={(event) => onUpdate({ dataUrl: event.target.value })} className={inputCls} placeholder={notSet} />
              </Field>
            </div>
          )}
          {inheritedByMode.rest.map((source) => <InheritedSource key={source.id} source={source} mode="rest" fields={fields} />)}
          {!showOwnEditor && inheritedByMode.rest.length === 0 && (
            <p className="text-caption-2 text-text-quaternary">
              {t('dashboardExt.dataBinding.noRestBinding', { defaultValue: '未設定 REST 綁定' })}
            </p>
          )}
        </div>
      )}

      {fields.length > 0 && (
        <ReadonlyValue label={t('dashboardExt.dataBinding.usedFields', { defaultValue: '元件使用欄位' })} value={fields.join(', ')} />
      )}
      {editableValueField !== null && (
        <Field label={ownValueFieldLabel}>
          <input
            aria-label={ownValueFieldLabel}
            value={editableValueField}
            onChange={(event) => onUpdate({ valueField: event.target.value } as Partial<WidgetDataBinding>)}
            className={inputCls}
          />
          {!editableValueField && hasInherited && (
            <p className="text-caption-2 text-text-quaternary">
              {t('dashboardExt.dataBinding.usingGroupFieldHint', { defaultValue: '未設定獨立欄位；目前使用上方群組列欄位。' })}
            </p>
          )}
        </Field>
      )}
      {hasOwn && (
        <Field label={t('dashboard.properties.freshness')}>
          <SiteSelect value={policy} onChange={(event) => onUpdate({ freshnessPolicy: event.target.value as FreshnessPolicy })} className={inputCls}>
            {FRESHNESS_POLICY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>{t(`dashboard.properties.freshnessOpt.${option.value}`)}</option>
            ))}
          </SiteSelect>
          <p className="text-text-quaternary text-caption-2 mt-1">
            {t(`dashboard.properties.freshnessHint.${policy}`)}
            <span className="block text-text-disabled mt-0.5">
              {t('dashboard.properties.freshnessCurrent', { reason: t(`dashboard.properties.freshnessReason.${fr.reasonKey}`, fr.reasonParams) })}
            </span>
          </p>
          {policy === 'interval' && (
            <input type="number" min={1} value={w.refreshInterval || 15} onChange={(event) => onUpdate({ refreshInterval: +event.target.value })} className={`${inputCls} mt-1.5`} />
          )}
        </Field>
      )}
    </div>
  );
}

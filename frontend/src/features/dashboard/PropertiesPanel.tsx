import { SiteColorInput } from '../../components/SiteColorInput';
import { SiteDateTimeInput } from '../../components/SiteDateTimeInput';
import { SiteSelect } from '../../components/SiteSelect';
import { NumberInput } from '../../components/NumberInput'
import React, { useEffect, useState } from 'react';
import { usePlaneSourceResolver } from './context/PlaneDataSourceContext';
import { getDataSourceById } from './store/useDataSourceStore';
import { resolvePlaneRestUrl } from './elements/useWidgetData';
import { DEFAULT_EMPHASIS_SECONDS, stationEtaUrl, stationEvents } from './elements/stationEtaModel';
import { useTranslation } from 'react-i18next';
import { useBindingIssueMap } from './context/BindingHealthContext';
import type { 
  DashboardPlane, CanvasElementProps, ChildWidget, TextWidget, ImageWidget, 
  LineChartWidget, LineChartSeriesConfig, LineChartEventLabelStyle, ChartAxisBandConfig, ChartAxisBandColorRule, ChartAxisConfig, ChartAxisUnit, ChartViewportMode, DatabaseWidget, GaugeWidget, SlotGridWidget, MaintenanceDistributionWidget, ColorRule, WidgetDataBinding,
  ColorBlockWidget, StatusBadgeWidget, StatusBadgeRule,
  StatCardWidget, ProgressBarWidget, ClockWidget, StationEtaWidget, EmptyStateWidget, SegmentBarWidget, SegmentBarColorRule, BarChartWidget, MapCanvasWidget,
  AlertBannerWidget, AlertRule, AlertTriggerMode, AlertDisplayMode,
  UnitTelemetryCardWidget,
  VehicleContainerWidget,
  TabListWidget,
  TabListTab,
  TabListColumn,
} from './types';
import { BUILTIN_BACKGROUND_IMAGES, canvasBackgroundCss } from './constants/backgroundImages';
import { OBSTACLE_DIRECTION_LABELS } from './utils/obstacleDirection';
import { OBSTACLE_DIRECTIONS, type ObstacleDirection, type ObstacleDirectionBinding, type ObstacleRingWidget } from './types';
import { VehicleBehaviorSettingsFields } from '../vehicle-editor/model/VehicleBehaviorSettingsFields';
import { useVehicleModelList } from '../vehicle-editor/model/useVehicleModelList';
import { useMapVehicleModel } from '../vehicle-editor/model/useMapVehicleModel';
import { requestOpenVehicleModels } from '../../lib/vehicleModelNavigation';
import { WidgetDataBindingContext, WidgetDataBindingSettings } from './elements/WidgetDataBindingSettings';
import { createEmptyAlertRule, coerceAlertRule, getEditorAlertRules } from './utils/alertTrigger';
import { newSeriesId, resolveLineChartSeries, syncSeriesToLegacyFields } from './elements/lineChartSeries';
import * as LucideIcons from 'lucide-react';
import { 
  Layers, Trash2, Settings, Type, Image, TrendingUp, Database, 
  Gauge, LayoutGrid, Plus, X, Palette,
  Square, Tag, Hash, AlignJustify, Clock, BarChart2, Map, AlertTriangle, CircleOff, Monitor, Zap, List, Edit3,
  AlignLeft, AlignCenter, AlignRight, ExternalLink,
} from 'lucide-react';
import { getAvailableMaps, getAvailableMapsAsync } from './elements/mapCanvasStorage';
import { RouteProgressSettings } from './route-progress/RouteProgressSettings';
import { TextAlignmentControls } from '../../components/TextAlignmentControls';
import {
  resolveTextHorizontalAlign,
  resolveTextVerticalAlign,
} from '../../lib/textAlignment';
import { IconImageField } from './components/IconImageField';
import { DualCanvasSettings } from './components/DualCanvasSettings';
import { GenericGroupSettings } from './components/GenericGroupSettings';
import { VehicleRoofIndicatorSettings } from './components/VehicleRoofIndicatorSettings';
import { applyTabListContentFontSize } from './elements/TabListWidget';
import { systemConfirm } from '../../lib/systemDialog';
import { Button, Checkbox, IconButton, Slider } from '../../components/ui';
// ─── 共用 UI ────────────────────────────────────────────────────────

const inputCls = `w-full bg-surface-secondary border border-border-quaternary rounded-md px-2.5 py-1.5 text-text-primary text-body-xs
  focus:outline-none focus:border-border-theme focus:ring-1 focus:ring-border-theme-light transition-colors`;

const selectCls = `w-full bg-surface-secondary border border-border-quaternary rounded-md px-2 py-1.5 text-text-primary text-body-xs
  focus:outline-none focus:border-border-theme transition-colors cursor-pointer`;

function SH({ icon, label, color }: { icon: React.ReactNode; label: string; color?: string }) {
  return (
    <div className="flex items-center gap-1.5 text-body-xs-bold uppercase pb-1 border-b border-border-quaternary"
         style={{ color: color ?? '#71717B' }}>
      {icon} {label}
    </div>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="space-y-1"><label className="block text-text-quaternary text-caption-2 uppercase">{label}</label>{children}</div>;
}
function gcd(a: number, b: number): number { return b === 0 ? a : gcd(b, a % b); }

function GroupInheritedVariablesSection({
  group,
  onInsertToken,
}: {
  group: CanvasElementProps;
  onInsertToken?: (token: string) => void;
}) {
  const { t } = useTranslation();
  const rowVar = group.variableName || 'item';
  const indexMode = (group.groupVariableMode ?? 'row') === 'index';
  const hasListSql = !!(group.dataSourceId && group.sqlQuery?.trim());
  const token = `{${rowVar}}`;

  return (
    <div className="mb-4 p-3 rounded-lg bg-purple-950/25 border border-purple-700/40 space-y-2.5">
      <div className="text-caption-2 uppercase text-purple-300">
        {t('dashboard.properties.inheritedVars')}
      </div>
      {indexMode ? (
        <p className="text-caption-2 text-text-tertiary">
          {t('dashboard.properties.inheritedIndex', { token })}
          <code className="block mt-1 text-caption-2 text-text-quaternary font-mono">
            LIMIT 1 OFFSET {'{'}{rowVar}{'}'}
          </code>
        </p>
      ) : (
        <p className="text-caption-2 text-text-tertiary">
          {t('dashboard.properties.inheritedRow', {
            token: t('dashboard.properties.fieldNameToken'),
          })}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <code className="px-2 py-1 rounded bg-purple-500/20 border border-purple-500/35 text-purple-200 text-body-xs font-mono">
          {token}
        </code>
        {onInsertToken && (
          <Button variant="text" onPress={() => onInsertToken(token)}>{t('dashboard.properties.insertIntoQuery')}</Button>
        )}
      </div>
      {hasListSql && indexMode && (
        <p className="text-caption-2 text-text-quaternary">
          {t('dashboard.properties.groupSqlHint')}
        </p>
      )}
    </div>
  );
}

// ─── 資料綁定元件 ────────────────────────────────────────────────────

function DataBindingSettings({ 
  w, onUpdate 
}: { 
  w: WidgetDataBinding; 
  onUpdate: (p: Partial<WidgetDataBinding>) => void 
}) {
  return <WidgetDataBindingSettings w={w} onUpdate={onUpdate} />;
}

function AlertRulesEditor({
  rules,
  onChange,
}: {
  rules: AlertRule[];
  onChange: (next: AlertRule[]) => void;
}) {
  const { t } = useTranslation();
  const add = () => onChange([...rules, createEmptyAlertRule()]);
  const remove = (idx: number) => onChange(rules.filter((_, i) => i !== idx));
  const patch = (idx: number, p: Partial<AlertRule>) =>
    onChange(rules.map((r, i) => (i === idx ? { ...r, ...p } : r)));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-text-quaternary text-caption-2 uppercase">{t('dashboard.properties.alertRules.title')}</label>
        <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={(e) => { e.preventDefault(); e.stopPropagation(); add(); }} title={t('dashboard.properties.alertRules.addTitle')} label={t('dashboard.properties.alertRules.addTitle')} icon={<Plus />} />
      </div>
      <p className="text-caption-2 text-text-quaternary">
        {t('dashboard.properties.alertRules.hint')}<strong className="text-text-tertiary">{t('dashboard.properties.alertRules.hintMulti')}</strong>
      </p>
      {rules.length === 0 && (
        <p className="text-caption-2 text-status-warning">{t('dashboard.properties.alertRules.empty')}</p>
      )}
      {rules.map((rule, i) => (
        <div key={rule.id} className="p-2.5 bg-surface-secondary rounded-md border border-border-quaternary space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-caption-2 text-text-tertiary">{t('dashboard.properties.alertRules.ruleN', { n: i + 1 })}</span>
            <IconButton size="small" hierarchy="danger" variant="standard" onPress={() => remove(i)} label={t('dashboardExt.propsExt.remove', { defaultValue: '移除' })} icon={<X />} />
          </div>

          <Field label={t('dashboard.properties.alertRules.content')}>
            <textarea
              value={rule.content}
              onChange={e => patch(i, { content: e.target.value })}
              className={`${inputCls} h-12 resize-none`}
              placeholder={t('dashboard.properties.alertRules.contentPlaceholder')}
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('dashboard.properties.textColor')}>
              <SiteColorInput value={rule.textColor} onChange={e => patch(i, { textColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  />
            </Field>
            <Field label={t('dashboard.properties.backgroundColor')}>
              <SiteColorInput value={hexFromRgba(rule.backgroundColor)} onChange={e => patch(i, { backgroundColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  />
            </Field>
          </div>
          <Field label={t('dashboard.properties.alertRules.borderColor')}>
            <SiteColorInput value={hexFromRgba(rule.borderColor)} onChange={e => patch(i, { borderColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  />
          </Field>
          <Field label={t('dashboard.properties.alertRules.displayMode')}>
            <SiteSelect value={rule.displayMode} onChange={e => patch(i, { displayMode: e.target.value as AlertDisplayMode })} className={selectCls}>
              <option value="blink">{t('dashboard.properties.alertRules.blink')}</option>
              <option value="static">{t('dashboard.properties.alertRules.static')}</option>
            </SiteSelect>
          </Field>

          <div className="pt-1 border-t border-border-quaternary space-y-2">
            <p className="text-caption-2 text-status-success">{t('dashboard.properties.alertRules.startCondition')}</p>
            <Field label={t('dashboard.properties.alertRules.watchField')}>
              <input value={rule.startField} onChange={e => patch(i, { startField: e.target.value })} className={inputCls} placeholder="alert_message" />
            </Field>
            <Field label={t('dashboard.properties.alertRules.triggerMode')}>
              <SiteSelect value={rule.startMode} onChange={e => patch(i, { startMode: e.target.value as AlertTriggerMode })} className={selectCls}>
                <option value="non-empty">{t('dashboard.properties.alertRules.nonEmpty')}</option>
                <option value="equals">{t('dashboard.properties.alertRules.equals')}</option>
                <option value="not-equals">{t('dashboard.properties.alertRules.notEquals')}</option>
              </SiteSelect>
            </Field>
            {(rule.startMode === 'equals' || rule.startMode === 'not-equals') && (
              <Field label={t('dashboard.properties.alertRules.compareValue')}>
                <input value={rule.startValue ?? ''} onChange={e => patch(i, { startValue: e.target.value })} className={inputCls} />
              </Field>
            )}
          </div>

          <div className="pt-1 border-t border-border-quaternary space-y-2">
            <label className="flex items-center gap-2 text-caption-2 text-text-tertiary">
              <Checkbox checked={rule.endEnabled} onCheckedChange={e => patch(i, { endEnabled: e })} />
              {t('dashboard.properties.alertRules.enableEnd')}
            </label>
            {rule.endEnabled && (
              <>
                <Field label={t('dashboard.properties.alertRules.endField')}>
                  <input value={rule.endField ?? ''} onChange={e => patch(i, { endField: e.target.value })} className={inputCls} placeholder="health_status" />
                </Field>
                <Field label={t('dashboard.properties.alertRules.endMode')}>
                  <SiteSelect value={rule.endMode ?? 'non-empty'} onChange={e => patch(i, { endMode: e.target.value as AlertTriggerMode })} className={selectCls}>
                    <option value="non-empty">{t('dashboard.properties.alertRules.nonEmpty')}</option>
                    <option value="equals">{t('dashboard.properties.alertRules.equals')}</option>
                    <option value="not-equals">{t('dashboard.properties.alertRules.notEquals')}</option>
                  </SiteSelect>
                </Field>
                {(rule.endMode === 'equals' || rule.endMode === 'not-equals' || !rule.endMode) && (
                  <Field label={t('dashboard.properties.alertRules.endCompareValue')}>
                    <input value={rule.endValue ?? ''} onChange={e => patch(i, { endValue: e.target.value })} className={inputCls} placeholder="OK" />
                  </Field>
                )}
              </>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/** color input 需 #rrggbb；rgba 先轉近似 hex */
function hexFromRgba(color: string): string {
  if (color.startsWith('#')) return color.slice(0, 7);
  const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return '#CA3500';
  const hex = (n: string) => Number(n).toString(16).padStart(2, '0');
  return `#${hex(m[1])}${hex(m[2])}${hex(m[3])}`;
}

// ─── 條件著色編輯器 ──────────────────────────────────────────────────

function ColorRulesEditor({ 
  rules = [], onUpdate, enabled, onToggleEnabled
}: { 
  rules?: ColorRule[]; 
  onUpdate: (rules: ColorRule[]) => void;
  enabled: boolean;
  onToggleEnabled: (e: boolean) => void;
}) {
  const { t } = useTranslation();
  const addRule = () => onUpdate([...rules, { condition: 'gt', threshold: '0', textColor: '#ffffff', bgColor: '#FB2C36', borderColor: '#FB2C36' }]);
  const removeRule = (idx: number) => onUpdate(rules.filter((_, i) => i !== idx));
  const updateRule = (idx: number, patch: Partial<ColorRule>) => onUpdate(rules.map((r, i) => i === idx ? { ...r, ...patch } : r));

  return (
    <div className={`space-y-2 border-t border-border-quaternary pt-3 transition-opacity ${!enabled ? 'opacity-40' : ''}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Checkbox checked={enabled} onCheckedChange={e => onToggleEnabled(e)} />
          <SH icon={<Palette size={12} />} label={t('dashboard.properties.colorRules.title')} color="#F6339A" />
        </div>
        {enabled && (
          <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={addRule} type="submit" label={t('dashboard.properties.add')} icon={<Plus />} />
        )}
      </div>

      {enabled && rules.map((rule, i) => (
        <div key={i} className="p-2 bg-surface-secondary rounded-md border border-border-quaternary space-y-2 relative group">
          <IconButton size="small" hierarchy="subordinate" variant="tonal" className="absolute -top-1.5 -right-1.5 opacity-0 group-hover:opacity-100" onPress={() => removeRule(i)} type="submit" label={t('dashboardExt.propsExt.remove', { defaultValue: '移除' })} icon={<X />} />
          <div className="flex gap-1.5 items-center">
            <SiteSelect value={rule.condition} onChange={e => updateRule(i, { condition: e.target.value as any })} className={`${selectCls} flex-1`}>
              <option value="gt">{t('dashboard.properties.colorRules.opGt')}</option><option value="lt">{t('dashboard.properties.colorRules.opLt')}</option>
              <option value="eq">{t('dashboard.properties.colorRules.opEq')}</option><option value="contains">{t('dashboard.properties.colorRules.opContains')}</option>
              <option value="status_eq">{t('dashboard.properties.colorRules.opStatusEq')}</option>
            </SiteSelect>
            <input value={rule.threshold} onChange={e => updateRule(i, { threshold: e.target.value })} className={`${inputCls} flex-1`} placeholder={t('dashboard.properties.colorRules.thresholdPlaceholder')} />
          </div>
          <div className="grid grid-cols-3 gap-1">
            <div className="flex items-center gap-1 bg-surface-primary p-1 rounded border border-zinc-700/30">
              <SiteColorInput value={rule.textColor} onChange={e => updateRule(i, { textColor: e.target.value })} className="w-3.5 h-3.5 bg-transparent cursor-pointer"  />
              <span className="text-[8px] text-text-quaternary uppercase">{t('dashboard.properties.colorRules.abbrText')}</span>
            </div>
            <div className="flex items-center gap-1 bg-surface-primary p-1 rounded border border-zinc-700/30">
              <SiteColorInput value={rule.bgColor} onChange={e => updateRule(i, { bgColor: e.target.value })} className="w-3.5 h-3.5 bg-transparent cursor-pointer"  />
              <span className="text-[8px] text-text-quaternary uppercase">{t('dashboard.properties.colorRules.abbrBg')}</span>
            </div>
            <div className="flex items-center gap-1 bg-surface-primary p-1 rounded border border-zinc-700/30">
              <SiteColorInput value={rule.borderColor || '#ffffff'} onChange={e => updateRule(i, { borderColor: e.target.value })} className="w-3.5 h-3.5 bg-transparent cursor-pointer"  />
              <span className="text-[8px] text-text-quaternary uppercase">{t('dashboard.properties.colorRules.abbrBorder')}</span>
            </div>
          </div>
        </div>
      ))}
      {rules.length === 0 && <div className="text-caption-2 text-text-disabled text-center py-2 italic">{t('dashboard.properties.colorRules.empty')}</div>}
    </div>
  );
}

// ─── 各元件設定畫面 ──────────────────────────────────────────────────

function TextSettings({
  w,
  onUpdate,
  onDelete,
  editingGroup,
}: {
  w: TextWidget;
  onUpdate: (p: Partial<TextWidget>) => void;
  onDelete: () => void;
  editingGroup?: CanvasElementProps | null;
}) {
  const { t } = useTranslation();
  const commonIcons = ['Activity', 'AlertTriangle', 'Bell', 'Battery', 'Cpu', 'Database', 'Eye', 'Gauge', 'HardDrive', 'Home', 'Info', 'Layers', 'Lock', 'Power', 'Settings', 'Shield', 'Thermometer', 'Wifi'];

  const insertIntoSql = (token: string) => {
    const q = w.sqlQuery ?? '';
    onUpdate({ sqlQuery: q ? `${q}${q.endsWith(' ') ? '' : ' '}${token}` : token });
  };

  return (
    <div className="space-y-5">
      {editingGroup && (
        <GroupInheritedVariablesSection group={editingGroup} onInsertToken={insertIntoSql} />
      )}
      <SH icon={<Type size={13} />} label={t('dashboard.properties.widgets.text.title')} color="#FD9A00" />
      
      <div className="space-y-3">
        <Field label={t('dashboard.properties.widgets.text.defaultContent')}>
          <textarea
            value={w.content}
            onChange={e => onUpdate({ content: e.target.value })}
            className={`${inputCls} h-16 resize-none`}
            placeholder={t('dashboard.properties.widgets.text.defaultPlaceholder')}
          />
          {(w.dataSourceId || w.mqttDataSourceId) && (
            <p className="text-caption-2 text-text-quaternary">
              {t('dashboard.properties.widgets.text.defaultHint')}
            </p>
          )}
        </Field>
        
        <Field label={t('dashboard.properties.icon')}>
          <div className="space-y-2">
            <SiteSelect value={w.icon || ''} onChange={e => onUpdate({ icon: e.target.value })} className={selectCls}>
              <option value="">{t('dashboard.properties.iconBuiltin')}</option>
              {commonIcons.map(icon => <option key={icon} value={icon}>{icon}</option>)}
            </SiteSelect>
            <div className="flex flex-wrap gap-1 mt-2">
              {commonIcons.slice(0, 8).map(icon => (
                <button key={icon} onClick={() => onUpdate({ icon })} 
                  className={`p-1.5 rounded bg-surface-secondary border transition-all ${w.icon === icon ? 'border-border-theme bg-surface-theme' : 'border-border-quaternary hover:border-border-primary'}`}>
                  {React.createElement((LucideIcons as any)[icon] || Type, { size: 14, className: w.icon === icon ? 'text-text-theme' : 'text-text-tertiary' })}
                </button>
              ))}
            </div>
          </div>
        </Field>

        <Field label={t('dashboard.properties.iconImage')}>
          <IconImageField
            value={w.iconImage}
            onChange={(url) => onUpdate({ iconImage: url, icon: url ? undefined : w.icon })}
          />
        </Field>

        {(w.icon || w.iconImage) && (
          <Field label={t('dashboard.properties.iconGapPx')}>
            <NumberInput
              min={0}
              max={32}
              value={w.iconGap ?? (w.textWrap === 'nowrap' ? 4 : 8)}
              onChange={n => onUpdate({ iconGap: Math.max(0, n) })}
              className={inputCls}
            />
          </Field>
        )}
      </div>

      <div className="space-y-4 pt-4 border-t border-border-quaternary">
        <SH icon={<Palette size={13} />} label={t('dashboard.properties.appearanceDefault')} color="#F6339A" />
        
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('dashboard.properties.textColor')}>
            <div className="flex gap-2">
              <SiteColorInput value={w.color.startsWith('#') ? w.color : '#ffffff'} onChange={e => onUpdate({ color: e.target.value })} className="w-8 h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  />
              <input value={w.color} onChange={e => onUpdate({ color: e.target.value })} className={`${inputCls} font-mono`} placeholder="#RRGGBB" />
            </div>
          </Field>
          <Field label={t('dashboard.properties.fontSize')}>
            <NumberInput value={w.fontSize} onChange={n => onUpdate({ fontSize: n })} className={inputCls} />
          </Field>
        </div>

        <Field label={t('dashboard.properties.align')}>
          <TextAlignmentControls
            horizontal={resolveTextHorizontalAlign(w.textAlign)}
            vertical={resolveTextVerticalAlign(w.verticalAlign)}
            onHorizontalChange={(textAlign) => onUpdate({ textAlign })}
            onVerticalChange={(verticalAlign) => onUpdate({ verticalAlign })}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('dashboard.properties.backgroundFill')}>
            <div className="flex gap-2">
              <SiteColorInput value={w.backgroundColor?.startsWith('#') ? w.backgroundColor : '#000000'} onChange={e => onUpdate({ backgroundColor: e.target.value })} className="w-8 h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  />
              <Button hierarchy="subordinate" variant="outlined" onPress={() => onUpdate({ backgroundColor: 'transparent' })} type="submit">{t('dashboard.properties.transparent')}</Button>
            </div>
          </Field>
          <Field label={t('dashboard.properties.borderRadius')}>
            <NumberInput min={0} value={w.borderRadius || 0} onChange={n => onUpdate({ borderRadius: n })} className={inputCls} />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label={t('dashboard.properties.borderColor')}>
            <div className="flex gap-2">
              <SiteColorInput value={w.borderColor?.startsWith('#') ? w.borderColor : '#ffffff'} onChange={e => onUpdate({ borderColor: e.target.value })} className="w-8 h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  />
              <Button hierarchy="subordinate" variant="outlined" onPress={() => onUpdate({ borderColor: 'transparent' })} type="submit">{t('dashboard.properties.transparent')}</Button>
            </div>
          </Field>
          <Field label={t('dashboard.properties.borderWidth')}>
            <NumberInput min={0} value={w.borderWidth || 0} onChange={n => onUpdate({ borderWidth: n })} className={inputCls} />
          </Field>
        </div>
      </div>

      <div className="pt-4 border-t border-border-quaternary">
        <SH icon={<Database size={13} />} label={t('dashboard.properties.dataBinding')} color="#A684FF" />
        <div className="mt-3 space-y-3">
          <DataBindingSettings w={w} onUpdate={onUpdate} />
        </div>
      </div>

      <ColorRulesEditor 
        rules={w.colorRules} 
        enabled={w.colorRulesEnabled}
        onToggleEnabled={e => onUpdate({ colorRulesEnabled: e })}
        onUpdate={rules => onUpdate({ colorRules: rules })} 
      />
      <label className="flex items-center gap-2 text-body-xs text-text-tertiary">
        <Checkbox checked={!!w.severityTextColor} onCheckedChange={e => onUpdate({ severityTextColor: e })} />
        {t('dashboard.properties.widgets.text.severityColor')}
      </label>
      <PositionFields widget={w} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function AlertBannerSettings({ w, onUpdate, onDelete }: { w: AlertBannerWidget; onUpdate: (p: Partial<AlertBannerWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  const rules = w.triggerConditions != null
    ? w.triggerConditions.map((r, i) => coerceAlertRule(r, i))
    : getEditorAlertRules(w);

  const setRules = (next: AlertRule[]) =>
    onUpdate({ triggerConditions: next, triggerField: undefined, triggerMode: undefined, triggerValue: undefined });

  return (
    <div className="space-y-5">
      <SH icon={<Database size={13} />} label={t('dashboard.properties.dataSource')} color="#A684FF" />
      <DataBindingSettings w={w} onUpdate={onUpdate} />

      <div className="pt-2 border-t border-border-quaternary space-y-3">
        <SH icon={<AlertTriangle size={13} />} label={t('dashboard.properties.alertRules.title')} color="#FF6900" />
        <div className="p-2.5 rounded-lg bg-status-warning-light border border-status-warning-light text-caption-2 text-status-warning">
          {t('dashboard.properties.alertRules.previewHint')}
          {(w.alertPresentation ?? 'stack') === 'carousel'
            ? <> {t('dashboard.properties.alertRules.multiCarousel')}</>
            : <> {t('dashboard.properties.alertRules.multiStack')}</>}
        </div>
        <AlertRulesEditor rules={rules} onChange={setRules} />
      </div>

      <div className="pt-2 border-t border-border-quaternary space-y-3">
        <SH icon={<Type size={13} />} label={t('dashboard.properties.displayModeSection')} color="#00BCFF" />
        <Field label={t('dashboard.properties.alertRules.multiHit')}>
          <SiteSelect
            value={w.alertPresentation ?? 'stack'}
            onChange={e => onUpdate({ alertPresentation: e.target.value as 'stack' | 'carousel' })}
            className={inputCls}
          >
            <option value="stack">{t('dashboard.properties.alertRules.stack')}</option>
            <option value="carousel">{t('dashboard.properties.alertRules.carousel')}</option>
          </SiteSelect>
        </Field>
        {(w.alertPresentation ?? 'stack') === 'carousel' && (
          <Field label={t('dashboard.properties.alertRules.carouselMs')}>
            <NumberInput
              min={1200}
              step={100}
              value={w.carouselIntervalMs ?? 3200}
              onChange={n => onUpdate({ carouselIntervalMs: n })}
              className={inputCls}
            />
          </Field>
        )}
      </div>

      <div className="pt-2 border-t border-border-quaternary space-y-3">
        <SH icon={<Type size={13} />} label={t('dashboard.properties.sharedStyle')} color="#99A1AF" />
        <Field label={t('dashboard.properties.alertRules.fontSize')}>
          <NumberInput min={8} value={w.fontSize ?? 10} onChange={n => onUpdate({ fontSize: n })} className={inputCls} />
        </Field>
        <Field label={t('dashboard.properties.iconLucideOptional')}>
          <input value={w.icon ?? ''} onChange={e => onUpdate({ icon: e.target.value })} className={inputCls} placeholder="AlertCircle" />
        </Field>
      </div>

      <PositionFields widget={w} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function GaugeSettings({ w, onUpdate, onDelete }: { w: GaugeWidget; onUpdate: (p: Partial<GaugeWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SH icon={<Gauge size={13} />} label={t('dashboard.properties.widgets.gauge.title')} color="#F6339A" />
      <Field label={t('dashboard.properties.title')}><input value={w.title} onChange={e => onUpdate({ title: e.target.value })} className={inputCls} /></Field>
      
      <DataBindingSettings w={w} onUpdate={onUpdate} />
      <Field label={t('dashboard.properties.valueField')}><input value={w.valueField} onChange={e => onUpdate({ valueField: e.target.value })} className={inputCls} placeholder="speed" /></Field>
      <Field label={t('dashboard.properties.style')}>
        <SiteSelect
          value={w.gaugeVariant ?? 'default'}
          onChange={e => onUpdate({ gaugeVariant: e.target.value as GaugeWidget['gaugeVariant'] })}
          className={selectCls}
        >
          <option value="default">{t('dashboard.properties.widgets.gauge.variantDefault')}</option>
          <option value="semi-arc">{t('dashboard.properties.widgets.gauge.variantSemiArc')}</option>
          <option value="ring">{t('dashboard.properties.widgets.gauge.variantRing')}</option>
          <option value="band">{t('dashboardExt.propsExt.gaugeBandOption', { defaultValue: '數字＋水平色帶' })}</option>
        </SiteSelect>
      </Field>
      {w.gaugeVariant === 'band' || w.gaugeVariant === 'semi-arc' ? (
        <Field label={t('dashboardExt.propsExt.bandDirection', { defaultValue: '色帶方向' })}>
          <SiteSelect
            value={w.arcVariant ?? 'speed'}
            onChange={e => onUpdate({ arcVariant: e.target.value as GaugeWidget['arcVariant'] })}
            className={selectCls}
          >
            <option value="speed">{t('dashboardExt.propsExt.bandSpeed', { defaultValue: '速度：低綠 → 高紅' })}</option>
            <option value="load">{t('dashboardExt.propsExt.bandLoad', { defaultValue: '電量：低紅 → 高綠' })}</option>
          </SiteSelect>
        </Field>
      ) : null}
      {w.gaugeVariant === 'band' ? (
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('dashboardExt.propsExt.decimals', { defaultValue: '小數位數' })}>
            <NumberInput
              min={0}
              max={4}
              value={w.gaugeDecimals ?? 1}
              onChange={n => onUpdate({ gaugeDecimals: Math.max(0, Math.min(4, Math.round(n))) })}
              className={inputCls}
            />
          </Field>
          <Field label={t('dashboardExt.propsExt.bandHeightPx', { defaultValue: '色帶高度（px）' })}>
            <NumberInput
              min={2}
              max={24}
              value={w.gaugeBandHeight ?? 6}
              onChange={n => onUpdate({ gaugeBandHeight: Math.max(2, n) })}
              className={inputCls}
            />
          </Field>
        </div>
      ) : null}
      
      <div className="grid grid-cols-3 gap-1.5">
        <Field label={t('dashboard.properties.min')}><NumberInput value={w.min} onChange={n => onUpdate({ min: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.max')}><NumberInput value={w.max} onChange={n => onUpdate({ max: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.unit')}><input value={w.unit} onChange={e => onUpdate({ unit: e.target.value })} className={inputCls} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.widgets.gauge.valueFontSize')}>
          <NumberInput
            min={8}
            max={96}
            value={w.gaugeValueFontSize ?? 16}
            onChange={n => onUpdate({ gaugeValueFontSize: n })}
            className={inputCls}
          />
        </Field>
        <Field label={t('dashboard.properties.widgets.gauge.unitFontSize')}>
          <NumberInput
            min={7}
            max={48}
            value={w.gaugeUnitFontSize ?? 12}
            onChange={n => onUpdate({ gaugeUnitFontSize: n })}
            className={inputCls}
          />
        </Field>
      </div>
      <Field label={t('dashboard.properties.widgets.gauge.strokeWidth')}>
        <input
          type="number"
          min={1}
          max={32}
          value={w.gaugeArcStrokeWidth ?? ''}
          placeholder={w.gaugeVariant === 'semi-arc' ? t('dashboard.properties.auto') : '12'}
          onChange={e => {
            const v = e.target.value.trim();
            onUpdate({ gaugeArcStrokeWidth: v === '' ? undefined : Math.max(1, +v) });
          }}
          className={inputCls}
        />
        <p className="text-caption-2 text-text-quaternary mt-1">
          {t('dashboard.properties.widgets.gauge.strokeHint')}
        </p>
      </Field>
      <div className="space-y-2">
        <div className="text-caption-2 uppercase text-text-quaternary">{t('dashboard.properties.paddingPx')}</div>
        <div className="grid grid-cols-4 gap-1.5">
          {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
            <Field key={side} label={side === 'top' ? t('dashboard.properties.sideTop') : side === 'right' ? t('dashboard.properties.sideRight') : side === 'bottom' ? t('dashboard.properties.sideBottom') : t('dashboard.properties.sideLeft')}>
              <input
                type="number"
                min={0}
                max={48}
                value={w.gaugeContentPadding?.[side] ?? ''}
                placeholder="0"
                onChange={e => {
                  const v = e.target.value.trim();
                  const next = { ...w.gaugeContentPadding };
                  if (v === '') delete next[side];
                  else next[side] = Math.max(0, +v);
                  const empty = (['top', 'right', 'bottom', 'left'] as const)
                    .every(k => next[k] === undefined);
                  onUpdate({ gaugeContentPadding: empty ? undefined : next });
                }}
                className={inputCls}
              />
            </Field>
          ))}
        </div>
        <p className="text-caption-2 text-text-quaternary">
          {t('dashboard.properties.widgets.gauge.padHint')}
        </p>
      </div>
      <Field label={t('dashboard.properties.widgets.gauge.textGap')}>
        <NumberInput
          min={-24}
          max={48}
          value={w.gaugeTextGap ?? 0}
          onChange={n => onUpdate({ gaugeTextGap: n })}
          className={inputCls}
        />
        <p className="text-caption-2 text-text-quaternary mt-1">
          {t('dashboard.properties.widgets.gauge.textGapHint')}
        </p>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.widgets.gauge.panelBg')}>
          <SiteColorInput
            value={w.panelBackgroundColor?.startsWith('#') ? w.panelBackgroundColor : '#1F262F'}
            onChange={e => onUpdate({ panelBackgroundColor: e.target.value })}
            className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"
           />
        </Field>
        <Field label={t('dashboard.properties.widgets.gauge.panelRadius')}>
          <NumberInput
            min={0}
            value={w.panelBorderRadius ?? 6}
            onChange={n => onUpdate({ panelBorderRadius: n })}
            className={inputCls}
          />
        </Field>
      </div>
      <Button hierarchy="subordinate" variant="text" onPress={() => onUpdate({ panelBackgroundColor: 'transparent', panelBorderRadius: 0 })}>{t('dashboard.properties.widgets.gauge.panelTransparent')}</Button>

      <PositionFields widget={w} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function SegmentBarSettings({ w, onUpdate, onDelete }: { w: SegmentBarWidget; onUpdate: (p: Partial<SegmentBarWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  const rules = w.colorRules ?? [];
  const patchRule = (idx: number, patch: Partial<SegmentBarColorRule>) => {
    const next = rules.map((r, i) => (i === idx ? { ...r, ...patch } : r));
    onUpdate({ colorRules: next });
  };
  return (
    <div className="space-y-4">
      <SH icon={<BarChart2 size={13} />} label={t('dashboard.properties.widgets.segmentBar.title')} color="#00C951" />
      <Field label={t('dashboard.properties.title')}><input value={w.title ?? ''} onChange={e => onUpdate({ title: e.target.value })} className={inputCls} /></Field>
      <Field label={t('dashboard.properties.widgets.segmentBar.titleIcon')}>
        <IconImageField
          value={w.titleIconImage}
          onChange={(url) => onUpdate({ titleIconImage: url })}
        />
      </Field>
      <DataBindingSettings w={w} onUpdate={onUpdate} />
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.statusField')}><input value={w.statusField} onChange={e => onUpdate({ statusField: e.target.value })} className={inputCls} placeholder="status_code" /></Field>
        <Field label={t('dashboard.properties.widgets.segmentBar.pctField')}><input value={w.pctField} onChange={e => onUpdate({ pctField: e.target.value })} className={inputCls} placeholder="pct" /></Field>
        <Field label={t('dashboard.properties.widgets.segmentBar.countField')}><input value={w.countField} onChange={e => onUpdate({ countField: e.target.value })} className={inputCls} placeholder="vehicle_count" /></Field>
        <Field label={t('dashboard.properties.widgets.segmentBar.countUnit')}><input value={w.countUnit ?? t('dashboard.properties.widgets.segmentBar.countUnitDefault')} onChange={e => onUpdate({ countUnit: e.target.value })} className={inputCls} /></Field>
      </div>
      <label className="flex items-center gap-2 text-caption-2 text-text-tertiary">
        <Checkbox checked={w.showLegend !== false} onCheckedChange={e => onUpdate({ showLegend: e })} />
        {t('dashboard.properties.showLegend')}
      </label>
      <p className="text-caption-2 text-text-quaternary">{t('dashboard.properties.widgets.segmentBar.statusLegend')}</p>
      {rules.map((rule, idx) => (
        <div key={idx} className="grid grid-cols-2 gap-2 rounded border border-border-quaternary p-2">
          <Field label={t('dashboard.properties.widgets.segmentBar.statusCode')}><input value={rule.status} onChange={e => patchRule(idx, { status: e.target.value })} className={inputCls} /></Field>
          <Field label={t('dashboard.properties.label')}><input value={rule.label} onChange={e => patchRule(idx, { label: e.target.value })} className={inputCls} /></Field>
          <div className="col-span-2">
            <Field label={t('dashboard.properties.color')}>
              <SiteColorInput value={rule.color} onChange={e => patchRule(idx, { color: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  />
            </Field>
          </div>
        </div>
      ))}
      <PositionFields widget={w} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function SlotGridSettings({ w, onUpdate, onDelete }: { w: SlotGridWidget; onUpdate: (p: Partial<SlotGridWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SH icon={<LayoutGrid size={13} />} label={t('dashboard.properties.widgets.slotGrid.title')} color="#FF2056" />
      <Field label={t('dashboard.properties.title')}><input value={w.title} onChange={e => onUpdate({ title: e.target.value })} className={inputCls} /></Field>
      
      <DataBindingSettings w={w} onUpdate={onUpdate} />
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.widgets.slotGrid.nameField')}><input value={w.nameField} onChange={e => onUpdate({ nameField: e.target.value })} className={inputCls} placeholder="slot_label" /></Field>
        <Field label={t('dashboard.properties.statusField')}><input value={w.statusField} onChange={e => onUpdate({ statusField: e.target.value })} className={inputCls} placeholder="status" /></Field>
      </div>
      <Field label={t('dashboard.properties.widgets.slotGrid.activeValues')}><input value={w.activeValues.join(',')} onChange={e => onUpdate({ activeValues: e.target.value.split(',').map(s => s.trim()) })} className={inputCls} placeholder="OCCUPIED,CHARGING" /></Field>
      <Field label={t('dashboard.properties.variant')}>
        <SiteSelect value={w.variant ?? 'default'} onChange={e => onUpdate({ variant: e.target.value as SlotGridWidget['variant'] })} className={selectCls}>
          <option value="default">{t('dashboard.properties.widgets.slotGrid.variantDefault')}</option>
          <option value="compact-row">{t('dashboard.properties.widgets.slotGrid.variantCompact')}</option>
        </SiteSelect>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.widgets.slotGrid.activeColor')}><SiteColorInput value={w.activeColor} onChange={e => onUpdate({ activeColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
        <Field label={t('dashboard.properties.widgets.slotGrid.inactiveColor')}><SiteColorInput value={w.inactiveColor} onChange={e => onUpdate({ inactiveColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
        <Field label={t('dashboard.properties.widgets.slotGrid.layoutMode')}>
          <SiteSelect value={w.layout} onChange={e => onUpdate({ layout: e.target.value as any })} className={selectCls}>
            <option value="horizontal">{t('dashboard.properties.widgets.slotGrid.layoutHorizontal')}</option><option value="grid">{t('dashboard.properties.widgets.slotGrid.layoutGrid')}</option>
          </SiteSelect>
        </Field>
        <Field label={t('dashboard.properties.widgets.slotGrid.slotGap')}><NumberInput min={0} value={w.slotGap ?? 4} onChange={n => onUpdate({ slotGap: n })} className={inputCls} /></Field>
      </div>
      <p className="text-caption-2 text-text-quaternary">
        {t('dashboard.properties.widgets.slotGrid.hint')}
      </p>

      <PositionFields widget={w} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function MaintenanceDistributionSettings({ w, onUpdate, onDelete }: { w: MaintenanceDistributionWidget; onUpdate: (p: Partial<MaintenanceDistributionWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SH icon={<LayoutGrid size={13} />} label={t('dashboard.properties.widgets.maintenanceDistribution.title')} color="#FF2056" />
      <Field label={t('dashboard.properties.title')}><input value={w.title} onChange={e => onUpdate({ title: e.target.value })} className={inputCls} /></Field>
      <Field label={t('dashboard.properties.widgets.maintenanceDistribution.dataUrl')}>
        <input value={w.dataUrl ?? ''} onChange={e => onUpdate({ dataUrl: e.target.value })} className={inputCls} placeholder="/syncdrive-api/facility/maintenance-distribution" />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.widgets.maintenanceDistribution.columns')}><NumberInput min={1} max={4} value={w.columns ?? 2} onChange={n => onUpdate({ columns: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.widgets.maintenanceDistribution.slotFontSize')}><NumberInput min={8} value={w.slotFontSize ?? 14} onChange={n => onUpdate({ slotFontSize: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.widgets.maintenanceDistribution.titleFontSize')}><NumberInput min={8} value={w.titleFontSize ?? 16} onChange={n => onUpdate({ titleFontSize: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.widgets.maintenanceDistribution.cardTitleFontSize')}><NumberInput min={8} value={w.cardTitleFontSize ?? 16} onChange={n => onUpdate({ cardTitleFontSize: n })} className={inputCls} /></Field>
      </div>
      <p className="text-caption-2 text-text-quaternary">
        {t('dashboard.properties.widgets.maintenanceDistribution.hint')}
      </p>

      <PositionFields widget={w} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

// ─── (舊有元件保持簡化) ──────────────────────────────────────────────

function ImageSettings({ w, onUpdate, onDelete }: { w: ImageWidget; onUpdate: (p: Partial<ImageWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <SH icon={<Image size={13} />} label={t('dashboard.properties.widgets.image.title')} color="#00BC7D" />

      {/* 圖片 URL */}
      <Field label={t('dashboard.properties.widgets.image.url')}>
        <input
          value={w.src}
          onChange={e => onUpdate({ src: e.target.value })}
          className={inputCls}
          placeholder="https://example.com/photo.jpg"
        />
      </Field>
      {w.src?.trim() && (
        <div className="rounded-lg overflow-hidden border border-border-quaternary bg-surface-primary">
          <img
            src={w.src}
            alt={t('dashboard.properties.preview')}
            className="w-full max-h-28 object-contain"
            onError={e => { (e.currentTarget as HTMLImageElement).style.opacity = '0.25'; }}
          />
        </div>
      )}

      {/* 圖片填充模式 */}
      <Field label={t('dashboard.properties.widgets.image.objectFit')}>
        <SiteSelect
          value={w.objectFit}
          onChange={e => onUpdate({ objectFit: e.target.value as ImageWidget['objectFit'] })}
          className={selectCls}
        >
          <option value="cover">{t('dashboard.properties.widgets.image.fitCover')}</option>
          <option value="contain">{t('dashboard.properties.widgets.image.fitContain')}</option>
          <option value="fill">{t('dashboard.properties.widgets.image.fitFill')}</option>
          <option value="none">{t('dashboard.properties.widgets.image.fitNone')}</option>
        </SiteSelect>
      </Field>

      {/* 圓角與透明度 */}
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.borderRadiusPx')}>
          <NumberInput min={0} max={999}
            value={w.borderRadius}
            onChange={n => onUpdate({ borderRadius: n })}
            className={inputCls}
          />
        </Field>
        <Field label={t('dashboard.properties.opacityPct')}>
          <NumberInput min={0} max={100}
            value={w.opacity ?? 100}
            onChange={n => onUpdate({ opacity: n })}
            className={inputCls}
          />
        </Field>
      </div>

      {/* 背景色 */}
      <Field label={t('dashboard.properties.backgroundColorShort')}>
        <div className="flex gap-2 items-center">
          <SiteColorInput
            value={w.backgroundColor ?? '#000000'}
            onChange={e => onUpdate({ backgroundColor: e.target.value })}
            className="w-8 h-7 rounded border border-border-tertiary cursor-pointer bg-transparent"
           />
          <input
            value={w.backgroundColor ?? ''}
            onChange={e => onUpdate({ backgroundColor: e.target.value })}
            className={inputCls}
            placeholder="transparent"
          />
        </div>
      </Field>

      {/* 外框 */}
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.borderWidthPx')}>
          <NumberInput min={0} max={20}
            value={w.borderWidth ?? 0}
            onChange={n => onUpdate({ borderWidth: n })}
            className={inputCls}
          />
        </Field>
        <Field label={t('dashboard.properties.borderColor')}>
          <div className="flex gap-1 items-center">
            <SiteColorInput
              value={w.borderColor ?? '#ffffff'}
              onChange={e => onUpdate({ borderColor: e.target.value })}
              className="w-8 h-7 rounded border border-border-tertiary cursor-pointer bg-transparent"
             />
            <input
              value={w.borderColor ?? ''}
              onChange={e => onUpdate({ borderColor: e.target.value })}
              className={inputCls}
              placeholder="rgba(255,255,255,0.15)"
            />
          </div>
        </Field>
      </div>

      {/* ── 疊加文字 ── */}
      <SH icon={<Type size={13} />} label={t('dashboard.properties.widgets.image.overlay')} color="#A684FF" />

      <Field label={t('dashboard.properties.widgets.image.overlayContent')}>
        <textarea
          rows={2}
          value={w.overlayText ?? ''}
          onChange={e => onUpdate({ overlayText: e.target.value })}
          className={`${inputCls} resize-none`}
          placeholder={t('dashboard.properties.widgets.image.overlayPlaceholder')}
        />
      </Field>

      {(w.overlayText ?? '').trim() !== '' && (
        <>
          <Field label={t('dashboard.properties.widgets.image.textPosition')}>
            <SiteSelect
              value={w.overlayPosition ?? 'bottom-left'}
              onChange={e => onUpdate({ overlayPosition: e.target.value as ImageWidget['overlayPosition'] })}
              className={selectCls}
            >
              <option value="top-left">{t('dashboard.properties.widgets.image.posTopLeft')}</option>
              <option value="top-center">{t('dashboard.properties.widgets.image.posTopCenter')}</option>
              <option value="top-right">{t('dashboard.properties.widgets.image.posTopRight')}</option>
              <option value="center">{t('dashboard.properties.widgets.image.posCenter')}</option>
              <option value="bottom-left">{t('dashboard.properties.widgets.image.posBottomLeft')}</option>
              <option value="bottom-center">{t('dashboard.properties.widgets.image.posBottomCenter')}</option>
              <option value="bottom-right">{t('dashboard.properties.widgets.image.posBottomRight')}</option>
            </SiteSelect>
          </Field>

          <div className="grid grid-cols-2 gap-2">
            <Field label={t('dashboard.properties.fontSizePx')}>
              <NumberInput min={8} max={72}
                value={w.overlayFontSize ?? 13}
                onChange={n => onUpdate({ overlayFontSize: n })}
                className={inputCls}
              />
            </Field>
            <Field label={t('dashboard.properties.fontWeight')}>
              <SiteSelect
                value={w.overlayFontWeight ?? 'normal'}
                onChange={e => onUpdate({ overlayFontWeight: e.target.value as 'normal' | 'bold' })}
                className={selectCls}
              >
                <option value="normal">{t('dashboard.properties.normal')}</option>
                <option value="bold">{t('dashboard.properties.boldWeight')}</option>
              </SiteSelect>
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Field label={t('dashboard.properties.textColor')}>
              <div className="flex gap-1 items-center">
                <SiteColorInput
                  value={w.overlayTextColor ?? '#ffffff'}
                  onChange={e => onUpdate({ overlayTextColor: e.target.value })}
                  className="w-8 h-7 rounded border border-border-tertiary cursor-pointer bg-transparent"
                 />
                <input
                  value={w.overlayTextColor ?? '#ffffff'}
                  onChange={e => onUpdate({ overlayTextColor: e.target.value })}
                  className={inputCls}
                />
              </div>
            </Field>
            <Field label={t('dashboard.properties.widgets.image.textBg')}>
              <div className="flex gap-1 items-center">
                <SiteColorInput
                  value={w.overlayBgColor ?? '#000000'}
                  onChange={e => onUpdate({ overlayBgColor: e.target.value })}
                  className="w-8 h-7 rounded border border-border-tertiary cursor-pointer bg-transparent"
                 />
                <input
                  value={w.overlayBgColor ?? 'rgba(0,0,0,0.45)'}
                  onChange={e => onUpdate({ overlayBgColor: e.target.value })}
                  className={inputCls}
                  placeholder="rgba(0,0,0,0.45)"
                />
              </div>
            </Field>
          </div>
        </>
      )}

      <PositionFields widget={w} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}


function ChartAxisFields({
  label,
  axis,
  onChange,
}: {
  label: string;
  axis: ChartAxisConfig | undefined;
  onChange: (a: ChartAxisConfig) => void;
}) {
  const { t } = useTranslation();
  const unit = axis?.unit ?? 'number';
  const patch = (p: Partial<ChartAxisConfig>) => onChange({ unit, ...axis, ...p });
  const boundInput = (key: 'min' | 'max', placeholder: string) => (
    <input
      value={axis?.[key] ?? ''}
      onChange={e => patch({ [key]: e.target.value === '' ? undefined : e.target.value } as Partial<ChartAxisConfig>)}
      className={inputCls}
      placeholder={placeholder}
    />
  );
  return (
    <div className="space-y-2 rounded-lg border border-border-quaternary p-2.5 bg-surface-primary">
      <p className="text-caption-2 text-text-tertiary uppercase">{label}</p>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.unit')}>
          <SiteSelect value={unit} onChange={e => patch({ unit: e.target.value as ChartAxisUnit })} className={selectCls}>
            <option value="number">{t('dashboard.properties.widgets.chart.unitNumber')}</option>
            <option value="time">{t('dashboard.properties.widgets.chart.unitTime')}</option>
          </SiteSelect>
        </Field>
        <Field label={t('dashboard.properties.widgets.chart.axisLabel')}>
          <input value={axis?.label ?? ''} onChange={e => patch({ label: e.target.value })} className={inputCls} placeholder={t('dashboard.properties.optionalShort')} />
        </Field>
        <Field label={t('dashboard.properties.widgets.chart.axisMin')}>{boundInput('min', unit === 'time' ? '07:00' : '0')}</Field>
        <Field label={t('dashboard.properties.widgets.chart.axisMax')}>{boundInput('max', unit === 'time' ? '12:00' : '100')}</Field>
        {unit === 'time' && (
          <>
            <Field label={t('dashboard.properties.widgets.chart.timeFormat')}>
              <SiteSelect value={axis?.timeStyle ?? 'hm'} onChange={e => patch({ timeStyle: e.target.value as 'hm' })} className={selectCls}>
                <option value="hm">{t('dashboard.properties.widgets.chart.timeHm')}</option>
              </SiteSelect>
            </Field>
            <Field label={t('dashboard.properties.widgets.chart.clockSystem')}>
              <SiteSelect value={axis?.timeClock ?? '24h'} onChange={e => patch({ timeClock: e.target.value as '12h' | '24h' })} className={selectCls}>
                <option value="24h">{t('dashboard.properties.widgets.chart.h24')}</option>
                <option value="12h">{t('dashboard.properties.widgets.chart.h12')}</option>
              </SiteSelect>
            </Field>
            <div className="col-span-2 space-y-2 pt-1 border-t border-border-quaternary">
              <label className="flex items-center gap-2 text-body-xs text-text-tertiary">
                <Checkbox checked={axis?.timeWindow?.enabled === true} onCheckedChange={e => {
                    const tw = axis?.timeWindow ?? {};
                    patch({
                      timeWindow: { ...tw, enabled: e },
                      highlightTime: e ? undefined : axis?.highlightTime,
                    });
                  }} />
                {t('dashboard.properties.widgets.chart.syncNow')}
              </label>
              {axis?.timeWindow?.enabled === true && (
                <div className="grid grid-cols-3 gap-2">
                  <Field label={t('dashboard.properties.widgets.chart.pastRatio')}>
                    <NumberInput
                      min={1}
                      value={axis?.timeWindow?.pastRatio ?? 2}
                      onChange={n =>
                        patch({
                          timeWindow: { ...axis?.timeWindow, enabled: true, pastRatio: n },
                        })
                      }
                      className={inputCls}
                    />
                  </Field>
                  <Field label={t('dashboard.properties.widgets.chart.futureRatio')}>
                    <NumberInput
                      min={1}
                      value={axis?.timeWindow?.futureRatio ?? 4}
                      onChange={n =>
                        patch({
                          timeWindow: { ...axis?.timeWindow, enabled: true, futureRatio: n },
                        })
                      }
                      className={inputCls}
                    />
                  </Field>
                  <Field label={t('dashboard.properties.widgets.chart.windowMin')}>
                    <NumberInput
                      min={60}
                      value={axis?.timeWindow?.totalMinutes ?? 360}
                      onChange={n =>
                        patch({
                          timeWindow: { ...axis?.timeWindow, enabled: true, totalMinutes: n },
                        })
                      }
                      className={inputCls}
                    />
                  </Field>
                </div>
              )}
              {axis?.timeWindow?.enabled !== true && (
                <Field label={t('dashboard.properties.widgets.chart.highlightTime')}>
                  <input
                    value={axis?.highlightTime ?? ''}
                    onChange={e => patch({ highlightTime: e.target.value || undefined })}
                    className={inputCls}
                    placeholder="09:00"
                  />
                </Field>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function LineChartSeriesFields({
  series,
  onChange,
  onRemove,
}: {
  series: LineChartSeriesConfig;
  onChange: (s: LineChartSeriesConfig) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const patch = (p: Partial<LineChartSeriesConfig>) => onChange({ ...series, ...p });
  const patchLabelStyle = (p: Partial<LineChartEventLabelStyle>) =>
    patch({ eventLabelStyle: { ...series.eventLabelStyle, ...p } });

  return (
    <div className="space-y-2 rounded-lg border border-border-quaternary p-2.5 bg-surface-primary relative group">
      <IconButton size="small" hierarchy="danger" variant="standard" className="absolute top-2 right-2 opacity-0 group-hover:opacity-100" onPress={onRemove} title={t('dashboard.properties.widgets.chart.removeSeries')} label={t('dashboard.properties.widgets.chart.removeSeries')} icon={<X />} />
      <p className="text-caption-2 text-text-tertiary uppercase pr-6">{t('dashboard.properties.widgets.chart.seriesTitle')}</p>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.widgets.chart.yField')}>
          <input value={series.yField} onChange={e => patch({ yField: e.target.value })} className={inputCls} placeholder="actual_util" />
        </Field>
        <Field label={t('dashboard.properties.widgets.chart.lineColor')}>
          <SiteColorInput
            value={series.color?.startsWith('#') ? series.color : '#00BCFF'}
            onChange={e => patch({ color: e.target.value })}
            className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"
           />
        </Field>
        <Field label={t('dashboard.properties.widgets.chart.legendName')}>
          <input
            value={series.label ?? ''}
            onChange={e => patch({ label: e.target.value || undefined })}
            className={inputCls}
            placeholder={t('dashboard.properties.optionalShort')}
          />
        </Field>
        <Field label={t('dashboard.properties.widgets.chart.lineWidth')}>
          <NumberInput
            min={1}
            max={8}
            value={series.strokeWidth ?? 2}
            onChange={n => patch({ strokeWidth: n })}
            className={inputCls}
          />
        </Field>
      </div>
      <div className="space-y-2 pt-2 border-t border-border-quaternary">
        <label className="flex items-center gap-2 text-body-xs text-text-tertiary">
          <Checkbox checked={series.showPoints !== false} onCheckedChange={e => patch({ showPoints: e })} />
          {t('dashboard.properties.widgets.chart.showPoints')}
        </label>
        <label className="flex items-center gap-2 text-body-xs text-text-tertiary">
          <Checkbox checked={series.eventLabelsEnabled === true} onCheckedChange={e => patch({ eventLabelsEnabled: e })} />
          {t('dashboard.properties.widgets.chart.eventLabels')}
        </label>
        {series.eventLabelsEnabled === true && (
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('dashboard.properties.widgets.chart.labelField')}>
              <input
                value={series.eventLabelField ?? ''}
                onChange={e => patch({ eventLabelField: e.target.value || undefined })}
                className={inputCls}
                placeholder="anomaly_label"
              />
            </Field>
            <Field label={t('dashboard.properties.widgets.chart.flagField')}>
              <input
                value={series.eventFlagField ?? ''}
                onChange={e => patch({ eventFlagField: e.target.value || undefined })}
                className={inputCls}
                placeholder="is_anomaly"
              />
            </Field>
            <Field label={t('dashboard.properties.fontSizePx')}>
              <input
                type="number"
                min={8}
                max={24}
                value={series.eventLabelStyle?.fontSize ?? ''}
                placeholder="11"
                onChange={e =>
                  patchLabelStyle({ fontSize: e.target.value === '' ? undefined : +e.target.value })
                }
                className={inputCls}
              />
            </Field>
            <Field label={t('dashboard.properties.fontWeight')}>
              <SiteSelect
                value={String(series.eventLabelStyle?.fontWeight ?? 'normal')}
                onChange={e =>
                  patchLabelStyle({
                    fontWeight: e.target.value === 'bold' ? 'bold' : 'normal',
                  })
                }
                className={selectCls}
              >
                <option value="normal">{t('dashboard.properties.normal')}</option>
                <option value="bold">{t('dashboard.properties.boldWeight')}</option>
              </SiteSelect>
            </Field>
            <Field label={t('dashboard.properties.widgets.chart.textColorShort')}>
              <SiteColorInput
                value={series.eventLabelStyle?.fill?.startsWith('#') ? series.eventLabelStyle.fill : '#FFA2A2'}
                onChange={e => patchLabelStyle({ fill: e.target.value })}
                className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"
               />
            </Field>
            <Field label={t('dashboard.properties.widgets.chart.borderColorShort')}>
              <SiteColorInput
                value={series.eventLabelStyle?.stroke?.startsWith('#') ? series.eventLabelStyle.stroke : '#FB2C36'}
                onChange={e => patchLabelStyle({ stroke: e.target.value })}
                className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"
               />
            </Field>
            <Field label={t('dashboard.properties.borderWidth')}>
              <input
                type="number"
                min={0}
                max={4}
                step={0.5}
                value={series.eventLabelStyle?.strokeWidth ?? ''}
                placeholder="1.5"
                onChange={e =>
                  patchLabelStyle({
                    strokeWidth: e.target.value === '' ? undefined : +e.target.value,
                  })
                }
                className={inputCls}
              />
            </Field>
          </div>
        )}
      </div>
    </div>
  );
}

function AxisBandFields({
  band,
  onChange,
}: {
  band: ChartAxisBandConfig;
  onChange: (band: ChartAxisBandConfig) => void;
}) {
  const { t } = useTranslation();
  const patch = (p: Partial<ChartAxisBandConfig>) => onChange({ ...band, ...p });
  const rules = band.colorRules ?? [];
  const addRule = () => patch({ colorRules: [...rules, { value: '', color: '#6A7282' }] });
  const removeRule = (idx: number) => patch({ colorRules: rules.filter((_, i) => i !== idx) });
  const updateRule = (idx: number, p: Partial<ChartAxisBandColorRule>) =>
    patch({ colorRules: rules.map((r, i) => (i === idx ? { ...r, ...p } : r)) });

  return (
    <div className="space-y-2 rounded-lg border border-border-quaternary p-2.5 bg-surface-primary">
      <p className="text-caption-2 text-text-tertiary uppercase">{t('dashboard.properties.widgets.chart.bandTitle', { axis: band.axis.toUpperCase() })}</p>
      <p className="text-caption-2 text-text-quaternary">
        {t('dashboard.properties.widgets.chart.bandHint')}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.widgets.chart.startField')}>
          <input value={band.startField ?? ''} onChange={e => patch({ startField: e.target.value || undefined })} className={inputCls} placeholder={band.axis === 'x' ? 'time' : 'value'} />
        </Field>
        <Field label={t('dashboard.properties.widgets.chart.endField')}>
          <input value={band.endField ?? ''} onChange={e => patch({ endField: e.target.value || undefined })} className={inputCls} placeholder={t('dashboard.properties.widgets.chart.endFieldPlaceholder')} />
        </Field>
        <Field label={t('dashboard.properties.widgets.chart.segmentIdField')}>
          <input value={band.segmentField} onChange={e => patch({ segmentField: e.target.value })} className={inputCls} placeholder="segment_code" />
        </Field>
        <Field label={t('dashboard.properties.widgets.chart.defaultColor')}>
          <SiteColorInput value={band.defaultColor?.startsWith('#') ? band.defaultColor : '#6A7282'} onChange={e => patch({ defaultColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  />
        </Field>
        <Field label={t('dashboard.properties.widgets.chart.thickness')}>
          <NumberInput min={1} max={20} value={band.thickness ?? 4} onChange={n => patch({ thickness: n })} className={inputCls} />
        </Field>
        <Field label={t('dashboard.properties.opacity01')}>
          <NumberInput min={0} max={1} step={0.1} value={band.opacity ?? 1} onChange={n => patch({ opacity: n })} className={inputCls} />
        </Field>
      </div>
      <div className="space-y-1.5 pt-1 border-t border-border-quaternary">
        <div className="flex items-center justify-between">
          <span className="text-caption-2 text-text-quaternary uppercase">{t('dashboard.properties.widgets.chart.valueColorMap')}</span>
          <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={addRule} label={t('dashboard.properties.add')} icon={<Plus />} />
        </div>
        {rules.map((rule, i) => (
          <div key={i} className="flex items-center gap-1.5 p-1.5 bg-surface-secondary rounded border border-border-quaternary relative group">
            <IconButton size="small" hierarchy="subordinate" variant="tonal" className="absolute -top-1.5 -right-1.5 opacity-0 group-hover:opacity-100" onPress={() => removeRule(i)} label={t('dashboardExt.propsExt.remove', { defaultValue: '移除' })} icon={<X />} />
            <input value={rule.value} onChange={e => updateRule(i, { value: e.target.value })} className={`${inputCls} flex-1 font-mono`} placeholder="IN_SERVICE" />
            <SiteColorInput value={rule.color.startsWith('#') ? rule.color : '#6A7282'} onChange={e => updateRule(i, { color: e.target.value })} className="w-8 h-8 rounded border border-border-quaternary bg-transparent cursor-pointer shrink-0"  />
          </div>
        ))}
        {rules.length === 0 && <p className="text-caption-2 text-text-disabled italic text-center py-1">{t('dashboard.properties.widgets.chart.noMapping')}</p>}
      </div>
    </div>
  );
}

function LineChartSettings({ w, onUpdate, onDelete }: { w: LineChartWidget; onUpdate: (p: Partial<LineChartWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  const seriesList = resolveLineChartSeries(w);
  const setSeriesList = (next: LineChartSeriesConfig[]) => {
    const legacy = syncSeriesToLegacyFields(next);
    onUpdate({ series: next, ...legacy });
  };
  const xBand = w.axisBands?.find(b => b.axis === 'x');
  const yBand = w.axisBands?.find(b => b.axis === 'y');
  const setBand = (axis: 'x' | 'y', enabled: boolean) => {
    const rest = (w.axisBands ?? []).filter(b => b.axis !== axis);
    if (!enabled) {
      onUpdate({ axisBands: rest.length ? rest : undefined });
      return;
    }
    const next: ChartAxisBandConfig = {
      axis,
      segmentField: axis === 'x' ? 'segment_code' : 'range_code',
      colorRules: [
        { value: 'IN_SERVICE', color: '#FF6900' },
        { value: 'SCHEDULED', color: '#00C951' },
      ],
      defaultColor: '#6A7282',
      thickness: 4,
      opacity: 1,
    };
    onUpdate({ axisBands: [...rest, next] });
  };
  const updateBand = (axis: 'x' | 'y', band: ChartAxisBandConfig) => {
    const rest = (w.axisBands ?? []).filter(b => b.axis !== axis);
    onUpdate({ axisBands: [...rest, band] });
  };
  return (
    <div className="space-y-4">
      <SH icon={<TrendingUp size={13} />} label={t('dashboard.properties.widgets.chart.lineChartTitle')} color="#00B8DB" />
      <Field label={t('dashboard.properties.title')}><input value={w.title} onChange={e => onUpdate({ title: e.target.value })} className={inputCls} /></Field>
      <DataBindingSettings w={w} onUpdate={onUpdate} />
      <div className="space-y-2 pt-2 border-t border-border-quaternary">
        <SH icon={<TrendingUp size={12} />} label={t('dashboard.properties.widgets.chart.paddingTitle')} color="#6A7282" />
        <p className="text-caption-2 text-text-quaternary">
          {t('dashboard.properties.widgets.chart.paddingHint')}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('dashboard.properties.sideTop')}><input type="number" min={0} max={120} value={w.chartPadding?.top ?? ''} placeholder="16" onChange={e => onUpdate({ chartPadding: { ...w.chartPadding, top: e.target.value === '' ? undefined : +e.target.value } })} className={inputCls} /></Field>
          <Field label={t('dashboard.properties.sideRight')}><input type="number" min={0} max={120} value={w.chartPadding?.right ?? ''} placeholder="16" onChange={e => onUpdate({ chartPadding: { ...w.chartPadding, right: e.target.value === '' ? undefined : +e.target.value } })} className={inputCls} /></Field>
          <Field label={t('dashboard.properties.sideBottom')}><input type="number" min={0} max={120} value={w.chartPadding?.bottom ?? ''} placeholder="36" onChange={e => onUpdate({ chartPadding: { ...w.chartPadding, bottom: e.target.value === '' ? undefined : +e.target.value } })} className={inputCls} /></Field>
          <Field label={t('dashboard.properties.sideLeft')}><input type="number" min={0} max={120} value={w.chartPadding?.left ?? ''} placeholder="48" onChange={e => onUpdate({ chartPadding: { ...w.chartPadding, left: e.target.value === '' ? undefined : +e.target.value } })} className={inputCls} /></Field>
        </div>
      </div>
      <Field label={t('dashboard.properties.widgets.chart.xField')}><input value={w.xField} onChange={e => onUpdate({ xField: e.target.value })} className={inputCls} /></Field>
      <div className="space-y-2 pt-2 border-t border-border-quaternary">
        <div className="flex items-center justify-between">
          <SH icon={<TrendingUp size={12} />} label={t('dashboard.properties.widgets.chart.seriesSection')} color="#00B8DB" />
          <Button variant="outlined" leadingIcon={<Plus />} onPress={() =>
              setSeriesList([
                ...seriesList,
                { id: newSeriesId(), yField: 'value', color: '#00C951', strokeWidth: 2 },
              ])
            }>{t('dashboard.properties.add')}</Button>
        </div>
        {seriesList.map((s, i) => (
          <LineChartSeriesFields
            key={s.id}
            series={s}
            onChange={next => setSeriesList(seriesList.map((x, j) => (j === i ? next : x)))}
            onRemove={() => seriesList.length > 1 && setSeriesList(seriesList.filter((_, j) => j !== i))}
          />
        ))}
      </div>
      <div className="space-y-2 pt-2 border-t border-border-quaternary">
        <SH icon={<TrendingUp size={12} />} label={t('dashboard.properties.widgets.chart.axesSection')} color="#00D3F2" />
        <Field label={t('dashboard.properties.widgets.chart.viewportMode')}>
          <SiteSelect
            value={w.viewportMode ?? 'fixed-axis'}
            onChange={e => onUpdate({ viewportMode: e.target.value as ChartViewportMode })}
            className={selectCls}
          >
            <option value="fixed-axis">{t('dashboard.properties.widgets.chart.viewportFixed')}</option>
            <option value="data-centered">{t('dashboard.properties.widgets.chart.viewportData')}</option>
          </SiteSelect>
        </Field>
        {w.viewportMode === 'data-centered' && (
          <Field label={t('dashboard.properties.widgets.chart.viewportPad')}>
            <NumberInput
              min={0}
              max={45}
              value={Math.round((w.viewportPadding ?? 0.12) * 100)}
              onChange={n => onUpdate({ viewportPadding: Math.min(0.45, Math.max(0, n / 100)) })}
              className={inputCls}
            />
          </Field>
        )}
        <ChartAxisFields label={t('dashboard.properties.widgets.chart.xAxis')} axis={w.xAxis} onChange={xAxis => onUpdate({ xAxis })} />
        <ChartAxisFields label={t('dashboard.properties.widgets.chart.yAxis')} axis={w.yAxis} onChange={yAxis => onUpdate({ yAxis })} />
        <div className="space-y-2 rounded-lg border border-border-quaternary p-2.5 bg-surface-primary">
          <p className="text-caption-2 text-text-tertiary uppercase">{t('dashboard.properties.widgets.chart.bandsSection')}</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex items-center gap-2 text-body-xs text-text-tertiary">
              <Checkbox checked={!!xBand} onCheckedChange={e => setBand('x', e)} />
              {t('dashboard.properties.widgets.chart.enableXBand')}
            </label>
            <label className="flex items-center gap-2 text-body-xs text-text-tertiary">
              <Checkbox checked={!!yBand} onCheckedChange={e => setBand('y', e)} />
              {t('dashboard.properties.widgets.chart.enableYBand')}
            </label>
          </div>
        </div>
        {xBand && <AxisBandFields band={xBand} onChange={b => updateBand('x', b)} />}
        {yBand && <AxisBandFields band={yBand} onChange={b => updateBand('y', b)} />}
        <p className="text-caption-2 text-text-quaternary">
          {t('dashboard.properties.widgets.chart.axisHint')}
        </p>
      </div>
      <PositionFields widget={w} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function DatabaseSettings({ w, onUpdate, onDelete }: { w: DatabaseWidget; onUpdate: (p: Partial<DatabaseWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SH icon={<Database size={13} />} label={t('dashboard.properties.widgets.database.title')} color="#A684FF" />
      <Field label={t('dashboard.properties.title')}><input value={w.title} onChange={e => onUpdate({ title: e.target.value })} className={inputCls} /></Field>
      <DataBindingSettings w={w} onUpdate={onUpdate} />
      <Field label={t('dashboard.properties.widgets.database.maxRows')}><NumberInput value={w.maxRows} onChange={n => onUpdate({ maxRows: n })} className={inputCls} /></Field>
      <PositionFields widget={w} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

// ─── 平面與畫布設定 (保持) ───────────────────────────────────────────

function PlaneSettings({ plane, onUpdate, onDelete }: {
  plane: DashboardPlane;
  onUpdate: (p: Partial<Pick<DashboardPlane, 'name' | 'width' | 'height' | 'viewportMode'>>) => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const g = gcd(plane.width, plane.height);
  const currentMode = plane.viewportMode ?? 'fixed-scale';
  return (
    <div className="space-y-6">
      <div className="bg-surface-theme border border-border-theme-light rounded-xl p-4 mb-2">
        <SH icon={<Settings size={14} className="text-text-theme" />} label={t('dashboard.properties.plane.title')} color="#00D3F2" />
        <p className="text-caption-2 text-text-quaternary mt-1 uppercase">{t('dashboard.properties.plane.subtitle')}</p>
      </div>

      <div className="space-y-4 px-1">
        <Field label={t('dashboard.properties.plane.name')}>
          <input 
            value={plane.name} 
            onChange={e => onUpdate({ name: e.target.value })} 
            className={`${inputCls} text-body-s-bold`} 
            placeholder={t('dashboard.properties.plane.namePlaceholder')}
          />
        </Field>

        <div className="space-y-1.5">
          <label className="text-text-tertiary text-body-xs-bold block">{t('dashboard.properties.plane.viewportMode')}</label>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface-secondary rounded-lg border border-border-quaternary">
            <button
              type="button"
              onClick={() => onUpdate({ viewportMode: 'fixed-scale' })}
              className={`py-2 px-2 rounded-md text-body-xs font-medium flex flex-col items-center gap-1 transition-all ${
                currentMode === 'fixed-scale'
                  ? 'bg-link-theme-filled text-text-primary shadow-sm'
                  : 'text-text-tertiary hover:text-text-primary hover:bg-link-standard-hover'
              }`}
              title={t('dashboard.properties.plane.fixedScaleTitle')}
            >
              <span className="font-bold">{t('dashboard.properties.plane.fixedScale')}</span>
              <span className="text-caption-2 opacity-75">{t('dashboard.properties.plane.fixedScaleSub')}</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdate({ viewportMode: 'fit-width' })}
              className={`py-2 px-2 rounded-md text-body-xs font-medium flex flex-col items-center gap-1 transition-all ${
                currentMode === 'fit-width'
                  ? 'bg-link-theme-filled text-text-primary shadow-sm'
                  : 'text-text-tertiary hover:text-text-primary hover:bg-link-standard-hover'
              }`}
              title={t('dashboard.properties.plane.fitWidthTitle')}
            >
              <span className="font-bold">{t('dashboard.properties.plane.fitWidth')}</span>
              <span className="text-caption-2 opacity-75">{t('dashboard.properties.plane.fitWidthSub')}</span>
            </button>
          </div>
          <p className="text-caption-2 text-text-quaternary px-0.5">
            {currentMode === 'fixed-scale'
              ? t('dashboard.properties.plane.fixedScaleHint')
              : t('dashboard.properties.plane.fitWidthHint')}
          </p>
        </div>
        
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('dashboard.properties.plane.canvasWidth')}>
            <div className="relative">
              <NumberInput min={320} value={plane.width} onChange={n => onUpdate({ width: n })} className={inputCls} />
              <span className="absolute right-2 top-1.5 text-caption-2 text-text-disabled font-mono">PX</span>
            </div>
          </Field>
          <Field label={t('dashboard.properties.plane.canvasHeight')}>
            <div className="relative">
              <NumberInput min={240} value={plane.height} onChange={n => onUpdate({ height: n })} className={inputCls} />
              <span className="absolute right-2 top-1.5 text-caption-2 text-text-disabled font-mono">PX</span>
            </div>
          </Field>
        </div>

        <div className="flex items-center justify-between p-3 bg-link-standard rounded-lg border border-border-quaternary">
          <div className="text-caption-2 text-text-quaternary uppercase">{t('dashboard.properties.plane.aspectRatio')}</div>
          <div className="px-3 py-1 bg-surface-primary rounded text-text-theme font-mono text-body-xs shadow-inner">
            {plane.width / g} : {plane.height / g}
          </div>
        </div>

        <div className="pt-4 border-t border-border-quaternary">
          <Button hierarchy="danger" variant="outlined" className="w-full" leadingIcon={<Trash2 />} onPress={async () => { if((await systemConfirm(t('dashboard.properties.plane.deleteConfirm'), { tone: 'danger' }))) onDelete(); }} type="submit">{t('dashboard.properties.plane.delete')}</Button>
        </div>
      </div>
    </div>
  );
}

/**
 * 八方向障礙指示：共用一個 MQTT 來源／topic（topic 用 ${vehicle_code} 跟著群組的每台車），
 * 每個方向各自一條 JSON 路徑與判定方式。沒填路徑的方向顯示「未知」，不會變紅。
 */
function ObstacleRingSettings({
  w,
  onUpdate,
  onDelete,
}: {
  w: ObstacleRingWidget;
  onUpdate: (p: Partial<ObstacleRingWidget>) => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const patchDirection = (direction: ObstacleDirection, patch: Partial<ObstacleDirectionBinding>) =>
    onUpdate({
      directions: {
        ...w.directions,
        [direction]: { ...(w.directions?.[direction] ?? { path: '', mode: 'boolean' }), ...patch },
      },
    });
  return (
    <div className="space-y-4">
      <SH icon={<AlertTriangle size={13} />} label={t('dashboardExt.propsExt.obstacleTitle', { defaultValue: '八方向障礙指示' })} color="#FF637E" />
      <p className="text-caption-2 text-text-quaternary">
        {t('dashboardExt.propsExt.obstacleHint', {
          defaultValue: '方向以卡片上的車頭（朝上）為準。只有資料明確表示偵測到才變紅；沒填路徑、沒資料、斷線、過期或值看不懂都顯示為半透明（未知），不當成安全。字串 "false" 視為沒有偵測到。',
        })}
      </p>
      <DataBindingSettings w={w} onUpdate={onUpdate} />
      <div className="grid grid-cols-3 gap-2">
        <Field label={t('dashboardExt.propsExt.dotSize', { defaultValue: '點大小' })}>
          <NumberInput min={2} max={40} value={w.dotSize ?? 8} onChange={n => onUpdate({ dotSize: Math.max(2, n) })} className={inputCls} />
        </Field>
        <Field label={t('dashboardExt.propsExt.obstacleIdle', { defaultValue: '無障礙（灰）' })}>
          <SiteColorInput value={w.idleColor} onChange={e => onUpdate({ idleColor: e.target.value })} className="h-8 w-full cursor-pointer rounded border border-border-quaternary bg-transparent"  />
        </Field>
        <Field label={t('dashboardExt.propsExt.obstacleAlert', { defaultValue: '有障礙（紅）' })}>
          <SiteColorInput value={w.alertColor} onChange={e => onUpdate({ alertColor: e.target.value })} className="h-8 w-full cursor-pointer rounded border border-border-quaternary bg-transparent"  />
        </Field>
      </div>
      <div className="space-y-2">
        {OBSTACLE_DIRECTIONS.map((direction) => {
          const binding = w.directions?.[direction] ?? { path: '', mode: 'boolean' as const };
          const dirLabel = t(`dashboardExt.propsExt.directions.${direction}`, {
            defaultValue: OBSTACLE_DIRECTION_LABELS[direction],
          });
          return (
            <div key={direction} className="space-y-1 rounded border border-border-quaternary bg-link-standard p-2">
              <div className="flex items-center gap-2">
                <span className="w-8 shrink-0 text-body-xs-bold text-text-secondary">{dirLabel}</span>
                <input
                  value={binding.path}
                  onChange={e => patchDirection(direction, { path: e.target.value })}
                  placeholder={t('dashboardExt.propsExt.jsonPathUnknown', { defaultValue: 'JSON 路徑（未設定＝未知）' })}
                  className={`${inputCls} font-mono`}
                  style={{ fontSize: 10 }}
                />
              </div>
              <div className="grid grid-cols-2 gap-1">
                <SiteSelect
                  value={binding.mode}
                  onChange={e => patchDirection(direction, { mode: e.target.value as ObstacleDirectionBinding['mode'] })}
                  className={selectCls}
                  style={{ fontSize: 10 }}
                >
                  <option value="boolean">{t('dashboardExt.propsExt.modeBoolean', { defaultValue: '布林：true＝偵測到' })}</option>
                  <option value="distance">{t('dashboardExt.propsExt.modeDistance', { defaultValue: '距離：≤ 門檻＝偵測到' })}</option>
                </SiteSelect>
                {binding.mode === 'distance' ? (
                  <input
                    type="number"
                    value={binding.threshold ?? ''}
                    onChange={e => patchDirection(direction, { threshold: e.target.value === '' ? undefined : Number(e.target.value) })}
                    placeholder={t('dashboardExt.propsExt.thresholdProtocol', { defaultValue: '門檻（單位依協議）' })}
                    className={inputCls}
                    style={{ fontSize: 10 }}
                  />
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
      <PositionFields widget={w as ChildWidget} onUpdate={onUpdate as (p: Partial<ChildWidget>) => void} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

/**
 * 背景圖片：從內建背景清單挑一張，或「無背景圖片」。圖片疊在背景顏色上、等比完整呈現。
 * 群組（子畫布）選的背景會畫在每一張樣板卡片上。
 */
function BackgroundImagePicker({
  value,
  backgroundColor,
  isGroup,
  onChange,
}: {
  value: string;
  backgroundColor: string;
  isGroup: boolean;
  onChange: (url: string) => void;
}) {
  const { t } = useTranslation();
  const options = [
    { id: '', label: t('dashboardExt.propsExt.noBgImage', { defaultValue: '無背景圖片' }), url: '', width: 339, height: 191 },
    ...BUILTIN_BACKGROUND_IMAGES.map((img) => ({
      ...img,
      label: t(`dashboardExt.propsExt.bgImages.${img.id}`, { defaultValue: img.label }),
    })),
  ];
  const bgImageLabel = t('dashboardExt.propsExt.bgImage', { defaultValue: '背景圖片' });
  return (
    <Field label={bgImageLabel}>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={bgImageLabel}>
        {options.map((option) => {
          const selected = (value || '') === option.url;
          return (
            <button
              key={option.id || 'none'}
              type="button"
              role="radio"
              aria-checked={selected}
              title={option.label}
              onClick={() => onChange(option.url)}
              className={`rounded-md border p-1 text-left ${selected ? 'border-border-theme ring-1 ring-border-theme-light' : 'border-border-quaternary hover:border-border-primary'}`}
            >
              <div
                className="w-full rounded"
                style={{
                  aspectRatio: `${option.width} / ${option.height}`,
                  background: canvasBackgroundCss(backgroundColor, option.url, 'contain'),
                }}
              />
              <span className="mt-1 block truncate text-caption-2 text-text-tertiary">{option.label}</span>
            </button>
          );
        })}
      </div>
      {isGroup ? (
        <p className="mt-1 text-caption-2 text-text-quaternary">
          {t('dashboardExt.propsExt.bgGroupHint', { defaultValue: '群組：背景圖畫在每一張樣板卡片上，背景顏色仍是整個群組的底色。' })}
        </p>
      ) : null}
    </Field>
  );
}

function CanvasSettings({ el, onUpdate, onDelete, onEnterEditGroupMode, onEnterTemplateEditMode }: {
  el: CanvasElementProps;
  onUpdate: (p: Partial<CanvasElementProps>) => void;
  onDelete: () => void;
  onEnterEditGroupMode?: () => void;
  onEnterTemplateEditMode?: (templateId: string) => void;
}) {
  const { t } = useTranslation();
  const [maps, setMaps] = React.useState(() => getAvailableMaps());
  React.useEffect(() => {
    // 補上伺服器已發佈的地圖：本機地圖庫是每個瀏覽器各自一份，可能沒有這一張
    let alive = true;
    void getAvailableMapsAsync().then((all) => {
      if (alive) setMaps(all);
    });
    return () => {
      alive = false;
    };
  }, []);
  const isMap = el.canvasKind === 'map-platform';
  const isShiftCenter = el.children.some(child => 'dataUrl' in child && child.dataUrl?.startsWith('/syncdrive-api/operation-metrics/shift-center'));
  const shiftRange = el.shiftCenterRange ?? { dateMode: 'operating' as const, startTime: '00:00', timezone: 'Asia/Taipei' };
  const sectionTitle = isMap
    ? t('dashboard.properties.canvas.mapPlatform')
    : el.isGroup
      ? t('dashboard.properties.canvas.groupTitle')
      : t('dashboard.properties.canvas.canvasTitle');
  return (
    <div className="space-y-4">
      <SH icon={<Layers size={13} />} label={sectionTitle} color={isMap ? '#00A6F4' : el.isGroup ? '#AD46FF' : '#00B8DB'} />
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.label')}><input value={el.label} onChange={e => onUpdate({ label: e.target.value })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.headerTitle')}><input value={el.headerTitle ?? ''} onChange={e => onUpdate({ headerTitle: e.target.value })} className={inputCls} placeholder={t('dashboard.properties.headerTitlePlaceholder')} /></Field>
      </div>
      {el.isGroup ? (
        <Field label={t('dashboard.properties.headerFontSize')}>
          <NumberInput
            min={10}
            max={48}
            value={el.headerTitleFontSize ?? 14}
            onChange={n => onUpdate({ headerTitleFontSize: Math.max(10, Math.min(48, n || 14)) })}
            className={inputCls}
          />
          <p className="mt-1 text-caption-2 text-text-quaternary">
            {t('dashboard.properties.headerFontHint')}
          </p>
        </Field>
      ) : null}

      {isMap && (
        <div className="space-y-3 rounded-lg border border-border-theme-light bg-surface-theme-light p-3">
          <div className="text-caption-2 uppercase text-text-theme">{t('dashboard.properties.canvas.mapSource')}</div>
          <Field label={t('dashboard.properties.canvas.selectMap')}>
            <SiteSelect value={el.mapId ?? ''} onChange={e => onUpdate({ mapId: e.target.value })} className={selectCls}>
              <option value="">{t('dashboard.properties.canvas.selectMapPlaceholder')}</option>
              {maps.map(m => (
                <option key={m.mapId} value={m.mapId}>{m.displayName}</option>
              ))}
            </SiteSelect>
          </Field>
          <p className="text-caption-2 text-text-quaternary">
            {t('dashboard.properties.canvas.mapHint')}
          </p>
        </div>
      )}

      {isMap && <VehicleRoofIndicatorSettings el={el} onUpdate={onUpdate} />}

      <div className="grid grid-cols-2 gap-2">
        <Field label="X"><NumberInput value={el.x} onChange={n => onUpdate({ x: n })} className={inputCls} /></Field>
        <Field label="Y"><NumberInput value={el.y} onChange={n => onUpdate({ y: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.width')}><NumberInput value={el.width} onChange={n => onUpdate({ width: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.height')}><NumberInput value={el.height} onChange={n => onUpdate({ height: n })} className={inputCls} /></Field>
      </div>
      <Field label={t('dashboard.properties.backgroundColor')}><SiteColorInput value={el.backgroundColor} onChange={e => onUpdate({ backgroundColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
      {el.canvasKind !== 'map-platform' ? (
        <BackgroundImagePicker
          value={el.backgroundImage ?? ''}
          backgroundColor={el.backgroundColor}
          isGroup={!!el.isGroup}
          onChange={(url) => onUpdate({ backgroundImage: url, backgroundImageFit: 'contain' })}
        />
      ) : null}
      <Field label={t('dashboard.properties.opacity', { pct: el.opacity })}><Slider value={el.opacity} onChange={(opacity) => onUpdate({ opacity })} showLabel={false} aria-label={t('dashboard.properties.opacity', { pct: el.opacity })} /></Field>

      {isShiftCenter && (
        <div className="space-y-3 rounded-lg border border-border-theme-light-trn bg-surface-theme-light p-3">
          <div className="text-body-xs-bold text-text-theme">
            {t('dashboardExt.propsExt.shiftCenterTimeTitle', { defaultValue: '班次中心統計時間' })}
          </div>
          <Field label={t('dashboardExt.propsExt.statDate', { defaultValue: '統計日期' })}>
            <SiteSelect
              value={shiftRange.dateMode}
              onChange={e => onUpdate({ shiftCenterRange: { ...shiftRange, dateMode: e.target.value as 'operating' | 'fixed' } })}
              className={selectCls}
            >
              <option value="operating">{t('dashboardExt.propsExt.followOperatingDay', { defaultValue: '跟隨目前營運日期' })}</option>
              <option value="fixed">{t('dashboardExt.propsExt.fixedDate', { defaultValue: '選定日期' })}</option>
            </SiteSelect>
          </Field>
          {shiftRange.dateMode === 'fixed' && (
            <Field label={t('dashboardExt.propsExt.date', { defaultValue: '日期' })}>
              <SiteDateTimeInput type="date" value={shiftRange.date ?? ''} onChange={e => onUpdate({ shiftCenterRange: { ...shiftRange, date: e.target.value } })} className={inputCls} />
            </Field>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('dashboardExt.propsExt.startTime', { defaultValue: '起始時間' })}>
              <SiteDateTimeInput type="time" value={shiftRange.startTime} onChange={e => onUpdate({ shiftCenterRange: { ...shiftRange, startTime: e.target.value || '00:00' } })} className={inputCls} />
            </Field>
            <Field label={t('dashboardExt.propsExt.endTime', { defaultValue: '結束時間' })}>
              <input
                readOnly
                value={t('dashboardExt.propsExt.nextDayTime', { time: shiftRange.startTime, defaultValue: `隔日 ${shiftRange.startTime}` })}
                className={inputCls}
              />
            </Field>
          </div>
          <p className="text-caption-2 text-text-tertiary">
            {t('dashboardExt.propsExt.timezoneRangeHint', { tz: shiftRange.timezone, defaultValue: `時區：${shiftRange.timezone}；區間包含起點、不包含終點。` })}
          </p>
        </div>
      )}

      {el.label === '事件中心' && !el.isGroup && (
        <p className="text-caption-2 text-text-quaternary rounded-md border border-border-quaternary bg-zinc-800/40 px-2.5 py-2">
          {t('dashboard.properties.canvas.eventCenterHint')}
        </p>
      )}

      {el.canvasLayer === 'overlay' && (
        <p className="text-caption-2 text-text-quaternary rounded-md border border-border-quaternary bg-zinc-800/40 px-2.5 py-2">
          {t('dashboard.properties.canvas.overlayHint')}
        </p>
      )}

      {el.isGroup && (
        <div className="pt-3 border-t border-purple-500/20 space-y-3">
          {el.genericGroup?.enabled ? (
            // 泛用群組唯一的子畫布編輯入口：不分樣板數量都從這裡進去（預設樣板優先，
            // 沒設預設就用第一套），進去之後在工具列切換要編輯哪一套——不要在這裡
            // 另外每套樣板各放一顆「編輯內容」按鈕，不然使用者搞不清楚點哪顆才是
            // 「正確」入口，也不知道還有其他樣板可以編輯。
            onEnterTemplateEditMode && (el.genericGroup.templates?.length ?? 0) > 0 && (
              <Button hierarchy="subordinate" variant="standard" className="w-full" onPress={() => {
                  const templates = el.genericGroup?.templates ?? [];
                  const defaultTpl = templates.find(t => t.isDefault) ?? templates[0];
                  if (defaultTpl) onEnterTemplateEditMode(defaultTpl.id);
                }}>{t('dashboard.properties.canvas.editSubcanvas')}</Button>
            )
          ) : (
            onEnterEditGroupMode && (
              <Button hierarchy="subordinate" variant="standard" className="w-full" onPress={onEnterEditGroupMode}>{t('dashboard.properties.canvas.editSubcanvas')}</Button>
            )
          )}
          <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-purple-500/10 border border-purple-500/20">
            <Database size={12} className="text-purple-400" />
            <span className="text-caption-2 text-purple-400 uppercase">{t('dashboard.properties.canvas.groupBadge')}</span>
          </div>

          <Field label={t('dashboard.properties.canvas.presentMode')}>
            <SiteSelect
              value={el.groupRepeatMode || 'tile'}
              onChange={e => onUpdate({ groupRepeatMode: e.target.value as 'tile' | 'scroll' | 'slots' })}
              className={selectCls}
            >
              <option value="tile">{t('dashboard.properties.canvas.modeTile')}</option>
              <option value="scroll">{t('dashboard.properties.canvas.modeScroll')}</option>
              <option value="slots">{t('dashboard.properties.canvas.modeSlots')}</option>
            </SiteSelect>
          </Field>

          {(el.groupRepeatMode === 'scroll') && (
            <>
              <Field label={t('dashboard.properties.canvas.scrollInterval')}>
                <NumberInput
                  min={2}
                  value={el.groupScrollInterval ?? 5}
                  onChange={n => onUpdate({ groupScrollInterval: n })}
                  className={inputCls}
                />
              </Field>
              <p className="text-caption-2 text-text-quaternary">
                {el.dualCanvasEnabled
                  ? t('dashboard.properties.canvas.scrollDualHint')
                  : t('dashboard.properties.canvas.scrollHint')}
              </p>
            </>
          )}

          {(el.groupRepeatMode === 'slots') && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Field label={t('dashboard.properties.canvas.slotCount')}>
                  <NumberInput min={1} max={12} value={el.slotCount ?? 6}
                    onChange={n => onUpdate({ slotCount: n })} className={inputCls} />
                </Field>
                <Field label={t('dashboard.properties.canvas.slotKeyField')}>
                  <input value={el.slotKeyField || ''} onChange={e => onUpdate({ slotKeyField: e.target.value })}
                    className={inputCls} placeholder="shift_key" />
                </Field>
              </div>
              <Field label={t('dashboard.properties.canvas.slotAssign')}>
                <SiteSelect
                  value={el.groupSlotAssignment ?? 'sticky-pool'}
                  onChange={e => onUpdate({ groupSlotAssignment: e.target.value as 'index' | 'sticky-pool' })}
                  className={selectCls}
                >
                  <option value="sticky-pool">{t('dashboard.properties.canvas.slotSticky')}</option>
                  <option value="index">{t('dashboard.properties.canvas.slotIndex')}</option>
                </SiteSelect>
              </Field>
              <Field label={t('dashboard.properties.canvas.transition')}>
                <SiteSelect
                  value={el.groupTransition ?? 'flip'}
                  onChange={e => onUpdate({ groupTransition: e.target.value as 'none' | 'fade' | 'flip' })}
                  className={selectCls}
                >
                  <option value="flip">{t('dashboard.properties.canvas.transitionFlip')}</option>
                  <option value="fade">{t('dashboard.properties.canvas.transitionFade')}</option>
                  <option value="none">{t('dashboard.properties.canvas.transitionNone')}</option>
                </SiteSelect>
              </Field>
              <p className="text-caption-2 text-text-quaternary">
                {t('dashboard.properties.canvas.slotPoolHint')}
              </p>
            </>
          )}

          <Field label={t('dashboard.properties.canvas.varMode')}>
            <SiteSelect
              value={el.groupVariableMode ?? 'row'}
              onChange={e => onUpdate({ groupVariableMode: e.target.value as 'index' | 'row' })}
              className={selectCls}
            >
              <option value="index">{t('dashboard.properties.canvas.varModeIndex')}</option>
              <option value="row">{t('dashboard.properties.canvas.varModeRow')}</option>
            </SiteSelect>
          </Field>

          <div className="p-2.5 bg-zinc-800/50 rounded-lg border border-border-quaternary space-y-1.5">
            <div className="text-caption-2 text-text-quaternary uppercase">{t('dashboard.properties.canvas.varInject')}</div>
            <div className="text-caption-2 text-text-tertiary">
              {(el.groupVariableMode ?? 'row') === 'index'
                ? t('dashboard.properties.canvas.varInjectIndex', { token: `{${el.variableName || 'item'}}` })
                : t('dashboard.properties.canvas.varInjectRow', { token: t('dashboard.properties.canvas.fieldNameToken') })}
            </div>
          </div>

          {!el.genericGroup?.enabled && <DualCanvasSettings el={el} onUpdate={onUpdate} />}

          <GenericGroupSettings el={el} onUpdate={onUpdate} />

          <DataBindingSettings w={el as any} onUpdate={onUpdate as any} />

          <div className="grid grid-cols-2 gap-2">
            <Field label={t('dashboard.properties.canvas.iteratorField')}>
              <input value={el.iteratorField || ''} onChange={e => onUpdate({ iteratorField: e.target.value })} className={inputCls} placeholder={t('dashboard.properties.canvas.iteratorPlaceholder')} />
            </Field>
            <Field label={t('dashboard.properties.canvas.variableName')}>
              <input value={el.variableName || ''} onChange={e => onUpdate({ variableName: e.target.value })} className={inputCls} placeholder={t('dashboard.properties.canvas.variablePlaceholder')} />
            </Field>
          </div>

          <Field label={t('dashboard.properties.canvas.tileFit')}>
            <SiteSelect
              value={el.groupTileFit || 'fill'}
              onChange={e => onUpdate({ groupTileFit: e.target.value as 'fixed' | 'fill' | 'slot' })}
              className={selectCls}
            >
              <option value="slot">{t('dashboard.properties.canvas.tileSlot')}</option>
              <option value="fill">{t('dashboard.properties.canvas.tileFill')}</option>
              <option value="fixed">{t('dashboard.properties.canvas.tileFixed')}</option>
            </SiteSelect>
            <p className="mt-1 text-caption-2 text-text-quaternary">
              {(el.groupTileFit || 'fill') === 'slot'
                ? t('dashboard.properties.canvas.tileSlotHint')
                : (el.groupTileFit || 'fill') === 'fill'
                  ? t('dashboard.properties.canvas.tileFillHint')
                  : t('dashboard.properties.canvas.tileFixedHint')}
            </p>
          </Field>

          <Field label={t('dashboard.properties.canvas.templateSize')}>
            <div className="flex gap-2">
              <NumberInput value={el.templateWidth || 300} onChange={n => onUpdate({ templateWidth: n })} className={inputCls} />
              <NumberInput value={el.templateHeight || 180} onChange={n => onUpdate({ templateHeight: n })} className={inputCls} />
            </div>
            {(el.groupTileFit || 'fill') === 'slot' && (
              <p className="mt-1 text-caption-2 text-status-warning">
                {t('dashboard.properties.canvas.templateSuggest', {
                  cols: el.gridColumns || 11,
                  size: (() => {
                  const padX = el.groupTilePadX ?? el.groupTilePadding ?? 4;
                  const padY = el.groupTilePadY ?? el.groupTilePadding ?? 4;
                  const s = Math.floor(
                    ((el.width || 300) - padX * 2 - (el.gapX ?? 12) * ((el.gridColumns || 11) - 1)) /
                      (el.gridColumns || 11),
                  );
                  const h = (el.height || 180) - padY * 2;
                  return `${s}×${h}`;
                })(),
                })}
              </p>
            )}
          </Field>

          {(el.groupTileFit || 'fill') === 'fixed' && (
            <Field label={t('dashboard.properties.canvas.alignFixed')}>
              <SiteSelect
                value={el.groupTileAlign || 'start'}
                onChange={e => onUpdate({ groupTileAlign: e.target.value as 'start' | 'center' })}
                className={selectCls}
              >
                <option value="start">{t('dashboard.properties.canvas.alignStart')}</option>
                <option value="center">{t('dashboard.properties.canvas.alignCenter')}</option>
              </SiteSelect>
            </Field>
          )}

          <Field label={t('dashboard.properties.canvas.layoutMode')}>
            <SiteSelect value={el.layoutMode || 'grid'} onChange={e => onUpdate({ layoutMode: e.target.value as 'free' | 'grid' })} className={selectCls}>
              <option value="grid">{t('dashboard.properties.canvas.layoutGrid')}</option>
              <option value="free">{t('dashboard.properties.canvas.layoutFree')}</option>
            </SiteSelect>
          </Field>

          {(el.layoutMode === 'grid' || !el.layoutMode) ? (
            <div className="grid grid-cols-3 gap-2">
              <Field label={t('dashboard.properties.canvas.columns')}><NumberInput value={el.gridColumns || 1} onChange={n => onUpdate({ gridColumns: n })} className={inputCls} /></Field>
              <Field label={t('dashboard.properties.canvas.gapX')}><NumberInput value={el.gapX ?? 12} onChange={n => onUpdate({ gapX: n })} className={inputCls} /></Field>
              <Field label={t('dashboard.properties.canvas.gapY')}><NumberInput value={el.gapY ?? 12} onChange={n => onUpdate({ gapY: n })} className={inputCls} /></Field>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Field label={t('dashboard.properties.canvas.xField')}><input value={el.xField || ''} onChange={e => onUpdate({ xField: e.target.value })} className={inputCls} placeholder={t('dashboard.properties.canvas.xyPlaceholder', { axis: 'x' })} /></Field>
              <Field label={t('dashboard.properties.canvas.yField')}><input value={el.yField || ''} onChange={e => onUpdate({ yField: e.target.value })} className={inputCls} placeholder={t('dashboard.properties.canvas.xyPlaceholder', { axis: 'y' })} /></Field>
            </div>
          )}
        </div>
      )}

      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function PositionFields({ widget, onUpdate }: { widget: ChildWidget; onUpdate: (p: Partial<ChildWidget>) => void }) {
  const { t } = useTranslation();
  const minSize = 1;
  return (
    <div className="pt-2 border-t border-border-quaternary">
      <div className="text-text-disabled text-caption-2 uppercase mb-2">{t('dashboard.properties.positionSize')}</div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="X"><NumberInput value={widget.x} onChange={n => onUpdate({ x: n } as any)} className={inputCls} /></Field>
        <Field label="Y"><NumberInput value={widget.y} onChange={n => onUpdate({ y: n } as any)} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.width')}><NumberInput min={minSize} value={widget.width} onChange={n => onUpdate({ width: Math.max(minSize, n) } as any)} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.height')}><NumberInput min={minSize} value={widget.height} onChange={n => onUpdate({ height: Math.max(minSize, n) } as any)} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.rotation')}>
          <NumberInput
            value={widget.rotationDeg ?? 0}
            onChange={(n) => onUpdate({ rotationDeg: n } as Partial<ChildWidget>)}
            className={inputCls}
          />
        </Field>
      </div>
    </div>
  );
}
// ─── 新元件設定面板 ───────────────────────────────────────────────────────────

function ColorBlockSettings({ w, onUpdate, onDelete }: { w: ColorBlockWidget; onUpdate: (p: Partial<ColorBlockWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SH icon={<Square size={13} />} label={t('dashboard.properties.widgets.colorBlock.title')} color="#6A7282" />
      
      {/* 快捷線條預設 */}
      <div className="space-y-1.5 p-2 bg-zinc-800/40 rounded-lg border border-zinc-700/40">
        <label className="text-text-tertiary text-caption-2 uppercase block">{t('dashboard.properties.widgets.colorBlock.quickLines')}</label>
        <div className="grid grid-cols-3 gap-1.5">
          <Button hierarchy="subordinate" variant="outlined" onPress={() => onUpdate({ height: 1, borderRadius: 0, borderWidth: 0 })} title={t('dashboard.properties.widgets.colorBlock.line1pxTitle')}>{t('dashboard.properties.widgets.colorBlock.line1px')}</Button>
          <Button hierarchy="subordinate" variant="outlined" onPress={() => onUpdate({ height: 2, borderRadius: 1, borderWidth: 0 })} title={t('dashboard.properties.widgets.colorBlock.line2pxTitle')}>{t('dashboard.properties.widgets.colorBlock.line2px')}</Button>
          <Button hierarchy="subordinate" variant="outlined" onPress={() => onUpdate({ width: 3, borderRadius: 1.5, borderWidth: 0 })} title={t('dashboard.properties.widgets.colorBlock.line3pxTitle')}>{t('dashboard.properties.widgets.colorBlock.line3px')}</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.backgroundColor')}>
          <div className="flex gap-2">
            <SiteColorInput value={w.backgroundColor.startsWith('#') ? w.backgroundColor : '#1D293D'}
              onChange={e => onUpdate({ backgroundColor: e.target.value })} className="w-8 h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  />
            <input value={w.backgroundColor} onChange={e => onUpdate({ backgroundColor: e.target.value })} className={`${inputCls} font-mono`} />
          </div>
        </Field>
        <Field label={t('dashboard.properties.opacityShort', { pct: w.opacity })}>
          <Slider value={w.opacity} onChange={(opacity) => onUpdate({ opacity })} showLabel={false} aria-label={t('dashboard.properties.opacityShort', { pct: w.opacity })} />
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Field label={t('dashboard.properties.borderRadius')}><NumberInput min={0} value={w.borderRadius} onChange={n => onUpdate({ borderRadius: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.borderWidth')}><NumberInput min={0} value={w.borderWidth} onChange={n => onUpdate({ borderWidth: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.borderColor')}><SiteColorInput value={w.borderColor.startsWith('#') ? w.borderColor : '#ffffff'} onChange={e => onUpdate({ borderColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
      </div>
      <label className="flex items-center gap-2 text-body-xs text-text-tertiary">
        <Checkbox checked={!!w.severityStripColor} onCheckedChange={e => onUpdate({ severityStripColor: e })} />
        {t('dashboard.properties.widgets.colorBlock.severityColor')}
      </label>
      {w.severityStripColor && (
        <div className="pt-2 border-t border-border-quaternary">
          <SH icon={<Database size={13} />} label={t('dashboard.properties.widgets.colorBlock.mqttData')} color="#A684FF" />
          <div className="mt-2">
            <DataBindingSettings w={w} onUpdate={onUpdate} />
          </div>
        </div>
      )}
      <label className="flex items-center gap-2 text-body-xs text-text-tertiary">
        <Checkbox checked={!!w.bindBorderFromHealthField} onCheckedChange={e => onUpdate({ bindBorderFromHealthField: e })} />
        {t('dashboard.properties.widgets.colorBlock.healthBorder')}
      </label>
      {w.bindBorderFromHealthField && (
        <Field label={t('dashboard.properties.widgets.colorBlock.healthField')}>
          <input value={w.healthFieldForBorder ?? ''} onChange={e => onUpdate({ healthFieldForBorder: e.target.value })} className={inputCls} placeholder="health_status" />
        </Field>
      )}
      <Field label={t('dashboard.properties.widgets.colorBlock.borderColorVar')}>
        <input value={w.bindBorderColorVar ?? ''} onChange={e => onUpdate({ bindBorderColorVar: e.target.value })} className={inputCls} placeholder="card_border_color" />
      </Field>
      <div className="text-caption-2 text-text-disabled bg-zinc-800/50 p-2 rounded border border-border-quaternary italic">
        {t('dashboard.properties.widgets.colorBlock.zHint')}
      </div>
      <PositionFields widget={w as any} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function StatusBadgeSettings({ w, onUpdate, onDelete }: { w: StatusBadgeWidget; onUpdate: (p: Partial<StatusBadgeWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  const addRule = () => onUpdate({ rules: [...w.rules, { value: 'NEW', label: 'NEW', bgColor: '#314158', textColor: '#51A2FF' }] });
  const removeRule = (i: number) => onUpdate({ rules: w.rules.filter((_, j) => j !== i) });
  const updateRule = (i: number, p: Partial<StatusBadgeRule>) => onUpdate({ rules: w.rules.map((r, j) => j === i ? { ...r, ...p } : r) });

  return (
    <div className="space-y-4">
      <SH icon={<Tag size={13} />} label={t('dashboard.properties.widgets.statusBadge.title')} color="#00C951" />
      <DataBindingSettings w={w as any} onUpdate={onUpdate as any} />
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.dataField')}><input value={w.valueField} onChange={e => onUpdate({ valueField: e.target.value })} className={inputCls} placeholder="status" /></Field>
        <Field label={t('dashboard.properties.widgets.statusBadge.defaultLabel')}><input value={w.defaultLabel} onChange={e => onUpdate({ defaultLabel: e.target.value })} className={inputCls} placeholder="UNKNOWN" /></Field>
        <Field label={t('dashboard.properties.widgets.statusBadge.defaultBg')}><SiteColorInput value={w.defaultBgColor} onChange={e => onUpdate({ defaultBgColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
        <Field label={t('dashboard.properties.widgets.statusBadge.defaultText')}><SiteColorInput value={w.defaultTextColor} onChange={e => onUpdate({ defaultTextColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
        <Field label={t('dashboard.properties.fontSize')}><NumberInput value={w.fontSize} onChange={n => onUpdate({ fontSize: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.borderRadius')}><NumberInput min={0} value={w.borderRadius} onChange={n => onUpdate({ borderRadius: n })} className={inputCls} /></Field>
      </div>
      <div className="flex items-center gap-2">
        <Checkbox checked={w.showDot} onCheckedChange={e => onUpdate({ showDot: e })} />
        <span className="text-text-tertiary text-caption-2">{t('dashboard.properties.widgets.statusBadge.showDot')}</span>
      </div>
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-caption-2 text-text-quaternary uppercase">{t('dashboard.properties.widgets.statusBadge.rules')}</span>
          <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={addRule} type="submit" label={t('dashboard.properties.add')} icon={<Plus />} />
        </div>
        {w.rules.map((rule, i) => (
          <div key={i} className="p-2 bg-surface-secondary rounded border border-border-quaternary space-y-1.5 relative group">
            <IconButton size="small" hierarchy="subordinate" variant="tonal" className="absolute -top-1.5 -right-1.5 opacity-0 group-hover:opacity-100" onPress={() => removeRule(i)} type="submit" label={t('dashboardExt.propsExt.remove', { defaultValue: '移除' })} icon={<X />} />
            <div className="grid grid-cols-2 gap-1">
              <input value={rule.value} onChange={e => updateRule(i, { value: e.target.value })} className={`${inputCls} font-mono`} placeholder={t('dashboard.properties.widgets.statusBadge.valuePlaceholder')} />
              <input value={rule.label} onChange={e => updateRule(i, { label: e.target.value })} className={inputCls} placeholder={t('dashboard.properties.widgets.statusBadge.labelPlaceholder')} />
            </div>
            <div className="flex gap-2">
              <div className="flex items-center gap-1 flex-1"><SiteColorInput value={rule.bgColor} onChange={e => updateRule(i, { bgColor: e.target.value })} className="w-6 h-6 cursor-pointer rounded"  /><span className="text-caption-2 text-text-quaternary">{t('dashboard.properties.widgets.statusBadge.bg')}</span></div>
              <div className="flex items-center gap-1 flex-1"><SiteColorInput value={rule.textColor} onChange={e => updateRule(i, { textColor: e.target.value })} className="w-6 h-6 cursor-pointer rounded"  /><span className="text-caption-2 text-text-quaternary">{t('dashboard.properties.widgets.statusBadge.text')}</span></div>
            </div>
          </div>
        ))}
      </div>
      <PositionFields widget={w as any} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function StatCardSettings({ w, onUpdate, onDelete }: { w: StatCardWidget; onUpdate: (p: Partial<StatCardWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SH icon={<Hash size={13} />} label={t('dashboard.properties.widgets.statCard.title')} color="#ED6BFF" />
      <DataBindingSettings w={w as any} onUpdate={onUpdate as any} />
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.widgets.statCard.labelText')}><input value={w.label} onChange={e => onUpdate({ label: e.target.value })} className={inputCls} placeholder={t('dashboard.properties.widgets.statCard.labelPlaceholder')} /></Field>
        <Field label={t('dashboard.properties.dataField')}><input value={w.valueField} onChange={e => onUpdate({ valueField: e.target.value })} className={inputCls} placeholder="speed" /></Field>
        <Field label={t('dashboard.properties.unit')}><input value={w.unit} onChange={e => onUpdate({ unit: e.target.value })} className={inputCls} placeholder="km/h" /></Field>
        <Field label={t('dashboard.properties.iconLucide')}><input value={w.icon || ''} onChange={e => onUpdate({ icon: e.target.value })} className={inputCls} placeholder="Gauge" /></Field>
        <Field label={t('dashboard.properties.widgets.statCard.valueFontSize')}><NumberInput value={w.valueFontSize} onChange={n => onUpdate({ valueFontSize: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.widgets.statCard.labelFontSize')}><NumberInput value={w.labelFontSize} onChange={n => onUpdate({ labelFontSize: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.widgets.statCard.unitFontSize')}><NumberInput min={8} value={w.unitFontSize ?? Math.max(w.labelFontSize, 10)} onChange={n => onUpdate({ unitFontSize: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.widgets.statCard.labelPosition')}>
          <SiteSelect
            value={w.labelPosition ?? 'top'}
            onChange={e => onUpdate({ labelPosition: e.target.value as StatCardWidget['labelPosition'] })}
            className={selectCls}
          >
            <option value="top">{t('dashboard.properties.sideTop')}</option>
            <option value="bottom">{t('dashboard.properties.sideBottom')}</option>
            <option value="left">{t('dashboard.properties.sideLeft')}</option>
            <option value="right">{t('dashboard.properties.sideRight')}</option>
          </SiteSelect>
        </Field>
        <p className="text-caption-2 text-text-quaternary">
          {t('dashboard.properties.widgets.statCard.labelPositionHint')}
        </p>
        <Field label={t('dashboard.properties.widgets.statCard.contentAlign')}>
          <SiteSelect
            value={w.contentAlign ?? 'center'}
            onChange={e => onUpdate({ contentAlign: e.target.value as StatCardWidget['contentAlign'] })}
            className={selectCls}
          >
            <option value="left">{t('dashboard.properties.alignLeft')}</option>
            <option value="center">{t('dashboard.properties.alignCenter')}</option>
            <option value="right">{t('dashboard.properties.alignRight')}</option>
          </SiteSelect>
        </Field>
        <Field label={t('dashboard.properties.widgets.statCard.layoutGap')}><NumberInput min={0} max={24} value={w.layoutGap ?? 4} onChange={n => onUpdate({ layoutGap: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.widgets.statCard.valueColor')}><SiteColorInput value={w.valueColor} onChange={e => onUpdate({ valueColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
        <Field label={t('dashboard.properties.widgets.statCard.labelColor')}><SiteColorInput value={w.labelColor} onChange={e => onUpdate({ labelColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
        <Field label={t('dashboard.properties.widgets.statCard.unitColor')}><SiteColorInput value={w.unitColor} onChange={e => onUpdate({ unitColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
        <Field label={t('dashboard.properties.borderRadius')}><NumberInput min={0} value={w.borderRadius} onChange={n => onUpdate({ borderRadius: n })} className={inputCls} /></Field>
      </div>
      <label className="flex items-center gap-2 text-body-xs text-text-tertiary">
        <Checkbox checked={w.labelUppercase !== false} onCheckedChange={e => onUpdate({ labelUppercase: e })} />
        {t('dashboard.properties.widgets.statCard.labelUppercase')}
      </label>
      <ColorRulesEditor rules={w.colorRules} enabled={w.colorRulesEnabled} onToggleEnabled={e => onUpdate({ colorRulesEnabled: e })} onUpdate={rules => onUpdate({ colorRules: rules })} />
      <div className="pt-2 border-t border-border-quaternary space-y-2">
        <SH icon={<Hash size={12} />} label={t('dashboard.properties.widgets.statCard.compareTitle')} color="#00BCFF" />
        <p className="text-caption-2 text-text-quaternary">
          {t('dashboard.properties.widgets.statCard.compareHint')}
        </p>
        <Field label={t('dashboard.properties.widgets.statCard.targetField')}>
          <input
            value={w.compareTargetField ?? ''}
            onChange={e => onUpdate({ compareTargetField: e.target.value || undefined })}
            className={inputCls}
            placeholder="target_val"
          />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('dashboard.properties.widgets.statCard.tolerance')}><NumberInput min={0} max={50} value={w.tolerancePct ?? 5} onChange={n => onUpdate({ tolerancePct: n })} className={inputCls} /></Field>
          <Field label={t('dashboard.properties.widgets.statCard.inBand')}><SiteColorInput value={w.inBandColor ?? '#00BCFF'} onChange={e => onUpdate({ inBandColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
          <Field label={t('dashboard.properties.widgets.statCard.outOfBand')}><SiteColorInput value={w.outOfBandColor ?? '#FF6467'} onChange={e => onUpdate({ outOfBandColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
          <Field label={t('dashboard.properties.widgets.statCard.hintField')}><input value={w.hintField ?? ''} onChange={e => onUpdate({ hintField: e.target.value })} className={inputCls} placeholder="avail_hint" /></Field>
        </div>
        <Field label={t('dashboard.properties.widgets.statCard.hintIcon')}>
          <IconImageField
            value={w.hintIconImage}
            onChange={(url) => onUpdate({ hintIconImage: url, hintIcon: url ? undefined : w.hintIcon })}
          />
        </Field>
      </div>
      <PositionFields widget={w as any} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function ProgressBarSettings({ w, onUpdate, onDelete }: { w: ProgressBarWidget; onUpdate: (p: Partial<ProgressBarWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SH icon={<AlignJustify size={13} />} label={t('dashboard.properties.widgets.progressBar.title')} color="#00BCFF" />
      <DataBindingSettings w={w as any} onUpdate={onUpdate as any} />
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.dataField')}><input value={w.valueField} onChange={e => onUpdate({ valueField: e.target.value })} className={inputCls} placeholder="value" /></Field>
        <Field label={t('dashboard.properties.widgets.statCard.labelText')}><input value={w.label} onChange={e => onUpdate({ label: e.target.value })} className={inputCls} placeholder={t('dashboard.properties.widgets.statCard.progressPlaceholder')} /></Field>
        <Field label={t('dashboard.properties.min')}><NumberInput value={w.min} onChange={n => onUpdate({ min: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.max')}><NumberInput value={w.max} onChange={n => onUpdate({ max: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.direction')}>
          <SiteSelect value={w.orientation} onChange={e => onUpdate({ orientation: e.target.value as any })} className={selectCls}>
            <option value="horizontal">{t('dashboard.properties.horizontal')}</option>
            <option value="vertical">{t('dashboard.properties.vertical')}</option>
          </SiteSelect>
        </Field>
        <Field label={t('dashboard.properties.borderRadius')}><NumberInput min={0} value={w.borderRadius} onChange={n => onUpdate({ borderRadius: n })} className={inputCls} /></Field>
      </div>
      <div className="flex gap-4">
        <label className="flex items-center gap-1.5 text-caption-2 text-text-tertiary cursor-pointer">
          <Checkbox checked={w.showValue} onCheckedChange={e => onUpdate({ showValue: e })} /> {t('dashboard.properties.widgets.progressBar.showValue')}
        </label>
        <label className="flex items-center gap-1.5 text-caption-2 text-text-tertiary cursor-pointer">
          <Checkbox checked={w.showLabel} onCheckedChange={e => onUpdate({ showLabel: e })} /> {t('dashboard.properties.widgets.progressBar.showLabel')}
        </label>
      </div>
      <PositionFields widget={w as any} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function EmptyStateSettings({ w, onUpdate, onDelete }: { w: EmptyStateWidget; onUpdate: (p: Partial<EmptyStateWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SH icon={<CircleOff size={13} />} label={t('dashboard.properties.widgets.emptyState.title')} color="#99A1AF" />
      <DataBindingSettings w={w as any} onUpdate={onUpdate as any} />
      <Field label={t('dashboard.properties.widgets.emptyState.mainLabel')}>
        <input value={w.label} onChange={e => onUpdate({ label: e.target.value })} className={inputCls} placeholder={t('dashboard.properties.widgets.emptyState.mainPlaceholder')} />
      </Field>
      <Field label={t('dashboard.properties.widgets.emptyState.subLabel')}>
        <input value={w.subLabel ?? ''} onChange={e => onUpdate({ subLabel: e.target.value })} className={inputCls} placeholder={t('dashboard.properties.widgets.emptyState.subPlaceholder')} />
      </Field>
      <Field label={t('dashboard.properties.widgets.emptyState.when')}>
        <SiteSelect
          value={w.visibilityMode ?? 'when-empty'}
          onChange={e => onUpdate({ visibilityMode: e.target.value as EmptyStateWidget['visibilityMode'] })}
          className={selectCls}
        >
          <option value="when-empty">{t('dashboard.properties.widgets.emptyState.whenEmpty')}</option>
          <option value="when-has-data">{t('dashboard.properties.widgets.emptyState.whenHasData')}</option>
        </SiteSelect>
      </Field>
      <Field label={t('dashboard.properties.borderRadius')}>
        <NumberInput min={0} value={w.borderRadius ?? 8} onChange={n => onUpdate({ borderRadius: n })} className={inputCls} />
      </Field>
      <Field label={t('dashboard.properties.style')}>
        <SiteSelect
          value={w.emptyStateVariant ?? 'default'}
          onChange={e => onUpdate({ emptyStateVariant: e.target.value as EmptyStateWidget['emptyStateVariant'] })}
          className={selectCls}
        >
          <option value="default">{t('dashboard.properties.widgets.emptyState.variantDefault')}</option>
          <option value="minimal-center">{t('dashboard.properties.widgets.emptyState.variantMinimal')}</option>
        </SiteSelect>
      </Field>
      <p className="text-caption-2 text-text-quaternary">
        {t('dashboard.properties.widgets.emptyState.dualHintBefore')}<strong className="text-text-tertiary">{t('dashboard.properties.widgets.emptyState.dualHintStrong')}</strong>{t('dashboard.properties.widgets.emptyState.dualHintAfter')}
      </p>
      <PositionFields widget={w as any} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function ClockSettings({ w, onUpdate, onDelete }: { w: ClockWidget; onUpdate: (p: Partial<ClockWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SH icon={<Clock size={13} />} label={t('dashboard.properties.widgets.clock.title')} color="#9AE600" />
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.widgets.clock.timeFormat')}>
          <SiteSelect value={w.format} onChange={e => onUpdate({ format: e.target.value as any })} className={selectCls}>
            <option value="24h">{t('dashboard.properties.widgets.clock.h24')}</option>
            <option value="12h">{t('dashboard.properties.widgets.clock.h12')}</option>
          </SiteSelect>
        </Field>
        <Field label={t('dashboard.properties.widgets.clock.dateFormat')}>
          <SiteSelect value={w.dateFormat} onChange={e => onUpdate({ dateFormat: e.target.value as any })} className={selectCls}>
            <option value="YYYY-MM-DD">YYYY-MM-DD</option>
            <option value="MM/DD/YYYY">MM/DD/YYYY</option>
            <option value="DD/MM/YYYY">DD/MM/YYYY</option>
          </SiteSelect>
        </Field>
        <Field label={t('dashboard.properties.widgets.clock.timeFontSize')}><NumberInput value={w.fontSize} onChange={n => onUpdate({ fontSize: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.widgets.clock.dateFontSize')}><NumberInput value={w.dateFontSize} onChange={n => onUpdate({ dateFontSize: n })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.widgets.clock.timeColor')}><SiteColorInput value={w.color} onChange={e => onUpdate({ color: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
        <Field label={t('dashboard.properties.widgets.clock.dateColor')}><SiteColorInput value={w.dateColor} onChange={e => onUpdate({ dateColor: e.target.value })} className="w-full h-8 rounded border border-border-quaternary bg-transparent cursor-pointer"  /></Field>
      </div>
      <div className="flex gap-4">
        <label className="flex items-center gap-1.5 text-caption-2 text-text-tertiary cursor-pointer">
          <Checkbox checked={w.showDate} onCheckedChange={e => onUpdate({ showDate: e })} /> {t('dashboard.properties.widgets.clock.showDate')}
        </label>
        <label className="flex items-center gap-1.5 text-caption-2 text-text-tertiary cursor-pointer">
          <Checkbox checked={w.showSeconds} onCheckedChange={e => onUpdate({ showSeconds: e })} /> {t('dashboard.properties.widgets.clock.showSeconds')}
        </label>
      </div>
      <PositionFields widget={w as any} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}
/** 屬性框一行 ↔ 一個停靠點設定：「站點ID=名稱=到站／出發／到站出發」 */
function stationLine(s: StationEtaWidget['stations'][number], isEn = false): string {
  const events = stationEvents(s);
  const mode = events.includes('arrive') && events.includes('depart')
    ? (isEn ? 'both' : '到站出發')
    : events.includes('depart')
      ? (isEn ? 'depart' : '出發')
      : (isEn ? 'arrive' : '到站');
  return `${s.stationId}=${s.label}=${mode}`;
}
function parseStationLine(line: string): StationEtaWidget['stations'][number] {
  const [id = '', label = '', mode = ''] = line.split('=').map((part) => part.trim());
  const events: Array<'arrive' | 'depart'> = [];
  if (/到站|arrive|both/i.test(mode) || !mode) events.push('arrive');
  if (/出發|depart|both/i.test(mode)) events.push('depart');
  return { stationId: id, label: label || id, events };
}
/** 站點到站／出發清單：站點用真實 ID，每列的方向／停靠點名稱另外填；顯示真正採用的資料來源 */
function StationEtaSettings({ w, onUpdate, onDelete }: { w: StationEtaWidget; onUpdate: (p: Partial<StationEtaWidget>) => void; onDelete: () => void }) {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language.toLowerCase().startsWith('en');
  const resolveSource = usePlaneSourceResolver();
  const backendUrl = getDataSourceById(resolveSource('default-internal'))?.backendUrl;
  const effectiveUrl = resolvePlaneRestUrl(stationEtaUrl(w), backendUrl);
  const [stationsText, setStationsText] = useState(() => w.stations.map(s => stationLine(s, isEn)).join('\n'));
  useEffect(() => {
    setStationsText(w.stations.map(s => stationLine(s, isEn)).join('\n'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w.id, isEn]);
  const commitStations = (text: string) => {
    const stations = text.split('\n').map((line) => line.trim()).filter(Boolean).map(parseStationLine).filter((s) => s.stationId);
    onUpdate({ stations });
  };
  const listSep = t('common.listSeparator', { defaultValue: '、' });
  const tagsLabel = (w.invalidateTags ?? []).join(listSep) || t('dashboardExt.propsExt.none', { defaultValue: '無' });
  return (
    <div className="space-y-4">
      <SH icon={<Clock size={13} />} label={t('dashboardExt.propsExt.stationEtaTitle', { defaultValue: '到站動態卡片' })} color="#00D492" />
      <Field label={t('dashboardExt.propsExt.stationEtaHeaderField', { defaultValue: '標題（站名 進站動態；站名放大顯示）' })}>
        <input value={w.title} onChange={e => onUpdate({ title: e.target.value })} className={inputCls} />
      </Field>
      <Field label={t('dashboardExt.propsExt.stationEtaStopsField', { defaultValue: '停靠點（每行：站點ID=方向／停靠點名稱=到站、出發或到站出發；名稱與 ID 相同時顯示圖資站名）' })}>
        <textarea
          value={stationsText}
          rows={4}
          onChange={e => setStationsText(e.target.value)}
          onBlur={e => commitStations(e.target.value)}
          className={`${inputCls} font-mono`}
        />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboardExt.propsExt.stationEtaMaxRows', { defaultValue: '最多幾列（上限 3；兩班放大只排 2）' })}>
          <NumberInput value={w.limit} onChange={n => onUpdate({ limit: Math.max(1, Math.min(3, n)) })} className={inputCls} />
        </Field>
        <Field label={t('dashboardExt.propsExt.stationEtaEmphasisSec', { defaultValue: '到站／出發剩幾秒內放大' })}>
          <NumberInput min={0} max={600} value={w.emphasisSeconds ?? DEFAULT_EMPHASIS_SECONDS} onChange={n => onUpdate({ emphasisSeconds: Math.max(0, Math.min(600, n)) })} className={inputCls} />
        </Field>
        <Field label={t('dashboardExt.propsExt.stationEtaKeepSec', { defaultValue: '沒車的班次過時後保留幾秒' })}>
          <NumberInput min={0} max={3600} value={w.planKeepSeconds ?? 30} onChange={n => onUpdate({ planKeepSeconds: Math.max(0, Math.min(3600, n)) })} className={inputCls} />
        </Field>
        <Field label={t('dashboardExt.propsExt.stationEtaScale', { defaultValue: '字級倍率（12＝設計稿；隨卡片寬度÷320 等比）' })}>
          <NumberInput value={w.fontSize} onChange={n => onUpdate({ fontSize: n })} className={inputCls} />
        </Field>
      </div>
      <Field label={t('dashboardExt.propsExt.stationEtaEndpoint', { defaultValue: '資料端點（登入端內部 API）' })}>
        <input value={w.dataUrl ?? ''} onChange={e => onUpdate({ dataUrl: e.target.value })} className={`${inputCls} font-mono`} />
      </Field>
      <div className="rounded border border-border-quaternary bg-surface-primary p-2 text-caption-2 text-text-tertiary">
        <div className="text-text-secondary">{t('dashboardExt.propsExt.actualSource', { defaultValue: '實際採用的來源' })}</div>
        <div className="break-all font-mono text-status-success">
          {effectiveUrl || t('dashboardExt.propsExt.noStationSetParen', { defaultValue: '（未設定站點）' })}
        </div>
        <div>
          {t('dashboardExt.propsExt.stationEtaSourceHint', {
            tags: tagsLabel,
            defaultValue: `每日計畫站序＋車端即時回報，時間為營運時間；重查：訂單開始／結束、車換路段、營運時鐘、每日計畫切換（${tagsLabel}）`,
          })}
        </div>
      </div>
      <PositionFields widget={w as any} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}
function BarChartSettings({ w, onUpdate, onDelete }: { w: BarChartWidget; onUpdate: (p: Partial<BarChartWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SH icon={<BarChart2 size={13} />} label={t('dashboard.properties.widgets.barChart.title')} color="#FF6900" />
      <Field label={t('dashboard.properties.title')}><input value={w.title} onChange={e => onUpdate({ title: e.target.value })} className={inputCls} /></Field>
      <DataBindingSettings w={w as any} onUpdate={onUpdate as any} />
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('dashboard.properties.widgets.chart.xField')}><input value={w.xField} onChange={e => onUpdate({ xField: e.target.value })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.widgets.barChart.yFields')}><input value={w.yFields.join(',')} onChange={e => onUpdate({ yFields: e.target.value.split(',').map(s => s.trim()) })} className={inputCls} /></Field>
        <Field label={t('dashboard.properties.direction')}>
          <SiteSelect value={w.orientation} onChange={e => onUpdate({ orientation: e.target.value as BarChartWidget['orientation'] })} className={selectCls}>
            <option value="vertical">{t('dashboard.properties.widgets.barChart.vertical')}</option>
            <option value="horizontal">{t('dashboard.properties.widgets.barChart.horizontal')}</option>
          </SiteSelect>
        </Field>
        <Field label={t('dashboard.properties.widgets.barChart.barPadding')}><NumberInput step={0.05} min={0} max={0.9} value={w.barPadding ?? 0.3} onChange={n => onUpdate({ barPadding: n })} className={inputCls} /></Field>
      </div>
      <label className="flex items-center gap-1.5 text-caption-2 text-text-tertiary cursor-pointer">
        <Checkbox checked={w.showValues} onCheckedChange={e => onUpdate({ showValues: e })} /> {t('dashboard.properties.widgets.barChart.showValues')}
      </label>
      <PositionFields widget={w as any} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function UnitTelemetrySettings({
  w,
  onUpdate,
  onDelete,
}: {
  w: UnitTelemetryCardWidget;
  onUpdate: (p: Partial<UnitTelemetryCardWidget>) => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-4">
      <SH icon={<Monitor size={13} />} label={t('dashboard.properties.widgets.unitTelemetry.title')} color="#00D5BE" />
      <Field label={t('dashboard.properties.widgets.unitTelemetry.vehicleLabel')}>
        <input value={w.unitLabel} onChange={e => onUpdate({ unitLabel: e.target.value })} className={inputCls} placeholder="UNIT-03" />
      </Field>
      <DataBindingSettings w={w} onUpdate={onUpdate} />
      <Field label="Telemetry Topic">
        <input value={w.mqttTelemetryTopic ?? ''} onChange={e => onUpdate({ mqttTelemetryTopic: e.target.value })} className={inputCls} placeholder="vehicle/{vehicle_code}/telemetry" />
      </Field>
      <Field label="Health Topic">
        <input value={w.mqttHealthTopic ?? ''} onChange={e => onUpdate({ mqttHealthTopic: e.target.value })} className={inputCls} />
      </Field>
      <Field label={t('dashboard.properties.variant')}>
        <SiteSelect value={w.cardVariant ?? 'default'} onChange={e => onUpdate({ cardVariant: e.target.value as UnitTelemetryCardWidget['cardVariant'] })} className={selectCls}>
          <option value="default">{t('dashboard.properties.widgets.unitTelemetry.variantDefault')}</option>
          <option value="instrument-row">{t('dashboard.properties.widgets.unitTelemetry.variantInstrument')}</option>
        </SiteSelect>
      </Field>
      <PositionFields widget={w} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function MapCanvasSettings({ w, onUpdate, onDelete }: { w: MapCanvasWidget; onUpdate: (p: Partial<MapCanvasWidget>) => void; onDelete: () => void }) {
  const { t } = useTranslation();
  const [maps, setMaps] = React.useState(() => getAvailableMaps());
  React.useEffect(() => {
    // 補上伺服器已發佈的地圖：本機地圖庫是每個瀏覽器各自一份，可能沒有這一張
    let alive = true;
    void getAvailableMapsAsync().then((all) => {
      if (alive) setMaps(all);
    });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <div className="space-y-3">
      <SH icon={<Map size={13} />} label={t('dashboard.properties.widgets.mapCanvas.title')} color="#00A6F4" />
      <Field label={t('dashboard.properties.widgets.mapCanvas.mapSource')}>
        <SiteSelect
          value={w.mapId}
          onChange={e => onUpdate({ mapId: e.target.value })}
          className={selectCls}
        >
          <option value="">{t('dashboard.properties.widgets.mapCanvas.selectMap')}</option>
          {maps.map(m => (
            <option key={m.mapId} value={m.mapId}>{m.displayName}</option>
          ))}
        </SiteSelect>
        {maps.length === 0 && (
          <p className="text-caption-2 text-text-quaternary mt-1">
            {t('dashboard.properties.widgets.mapCanvas.noMaps')}
          </p>
        )}
      </Field>
      <Field label={t('dashboard.properties.widgets.mapCanvas.zoom', { factor: w.zoomFactor?.toFixed(1) ?? '2.0' })}>
        <Slider
          min={0.2} max={5} step={0.1}
          value={w.zoomFactor ?? 2.0}
          onChange={(zoomFactor) => onUpdate({ zoomFactor })}
          showLabel={false}
          aria-label={t('dashboard.properties.widgets.mapCanvas.zoom', { factor: w.zoomFactor?.toFixed(1) ?? '2.0' })}
        />
        <div className="flex justify-between text-caption-2 text-text-quaternary mt-0.5">
          <span>{t('dashboard.properties.widgets.mapCanvas.zoomIn')}</span><span>{t('dashboard.properties.widgets.mapCanvas.zoomOut')}</span>
        </div>
      </Field>
      <PositionFields widget={w as any} onUpdate={onUpdate as any} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

/**
 * 載具容器：儀表板只「使用」模型，不在這裡製作。模型在圖資管理 → 車輛模型新增與編輯。
 *
 * - 一般畫布上的載具容器（獨立展示）：選一個既有模型、資料綁定、行為圖示。
 * - 圖台上的載具容器：這張地圖在圖資管理設定過車輛模型，就以那邊為準（唯讀顯示）；
 *   還沒設定的舊資料才繼續用這個容器上的模型與尺寸（可到圖資管理遷移）。
 */
function VehicleContainerSettings({
  w,
  mapId,
  onUpdate,
  onDelete,
}: {
  w: VehicleContainerWidget;
  /** 容器在圖台上時那張地圖的 ID */
  mapId: string | null;
  onUpdate: (p: Partial<VehicleContainerWidget>) => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const { models, error } = useVehicleModelList();
  const mapModel = useMapVehicleModel(mapId);
  const managedByMap = !!mapId && mapModel.resolution?.source === 'map';
  const current = models?.find((m) => m.id === w.vehicleDefinitionId) ?? null;

  return (
    <div className="space-y-3">
      <Field label={t('dashboard.properties.widgets.vehicleContainer.showLabel')}>
        <input
          value={w.label ?? ''}
          onChange={(e) => onUpdate({ label: e.target.value })}
          className={inputCls}
          placeholder={t('dashboard.properties.widgets.vehicleContainer.labelPlaceholder')}
        />
      </Field>

      {managedByMap ? (
        <div className="space-y-2 rounded-lg border border-border-theme-light-trn bg-surface-theme p-3 text-body-xs text-text-theme">
          <p>{t('dashboardExt.propsExt.managedByMapHint', { defaultValue: '這張地圖的車輛外觀由圖資管理設定（模型、顯示尺寸、行為圖示）。' })}</p>
          <p className="text-text-theme-light">
            {t('dashboardExt.propsExt.currentlyUsing', {
              name: mapModel.resolution?.definition?.name ?? mapModel.resolution?.setting?.definitionKey ?? '',
              defaultValue: `目前使用：${mapModel.resolution?.definition?.name ?? mapModel.resolution?.setting?.definitionKey ?? ''}`,
            })}
            {mapModel.resolution?.setting
              ? ` (${mapModel.resolution.setting.displayWidthPx}×${mapModel.resolution.setting.displayHeightPx})`
              : ''}
          </p>
          <Button className="w-full" leadingIcon={<ExternalLink />} onPress={() =>
              requestOpenVehicleModels({
                definitionKey: mapModel.resolution?.setting?.definitionKey ?? null,
                mapId,
              })
            }>{t('dashboardExt.propsExt.openMapVehicleModels', { defaultValue: '前往圖資管理編輯' })}</Button>
        </div>
      ) : (
        <>
          <Field label={t('dashboardExt.propsExt.vehicleModel', { defaultValue: '車輛模型' })}>
            <SiteSelect
              value={w.vehicleDefinitionId ?? ''}
              onChange={(e) => onUpdate({ vehicleDefinitionId: e.target.value || undefined })}
              className={selectCls}
            >
              <option value="">{t('dashboardExt.propsExt.unselectedParen', { defaultValue: '（未選擇）' })}</option>
              {(models ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
              {w.vehicleDefinitionId && models && !current ? (
                <option value={w.vehicleDefinitionId}>
                  {t('dashboardExt.propsExt.missingModelParen', { id: w.vehicleDefinitionId, defaultValue: `（找不到模型 ${w.vehicleDefinitionId}）` })}
                </option>
              ) : null}
            </SiteSelect>
          </Field>
          {error ? (
            <p className="text-caption-2 text-status-error-emphasis">
              {t('dashboardExt.propsExt.modelListLoadFailed', { error, defaultValue: `模型清單讀取失敗：${error}` })}
            </p>
          ) : null}
          {mapId ? (
            <p className="text-caption-2 text-status-warning">
              {t('dashboardExt.propsExt.unmigratedModelHint', {
                defaultValue: '這張地圖還沒在圖資管理設定車輛模型，暫用這個容器的模型與尺寸。可到圖資管理 → 車輛模型 → 遷移，把它搬成地圖設定。',
              })}
            </p>
          ) : null}
          <Button hierarchy="subordinate" variant="outlined" className="w-full" leadingIcon={<ExternalLink />} onPress={() => requestOpenVehicleModels({ definitionKey: w.vehicleDefinitionId ?? null, mapId })}>
            {t('dashboardExt.propsExt.openMapVehicleModels', { defaultValue: '前往圖資管理編輯' })}
          </Button>
        </>
      )}

      <SH icon={<Zap size={14} className="text-violet-400" />} label={t('dashboard.properties.widgets.vehicleContainer.actions')} color="#A684FF" />
      <WidgetDataBindingSettings w={w} onUpdate={onUpdate} />
      {managedByMap ? null : (
        <VehicleBehaviorSettingsFields value={w} onChange={onUpdate} header={<></>} />
      )}

      <PositionFields widget={w as ChildWidget} onUpdate={onUpdate as (p: Partial<ChildWidget>) => void} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

export function inferColumnFieldKey(col: { name?: string; children?: ChildWidget[]; fieldKey?: string }): string {
  if (col.fieldKey && col.fieldKey.trim()) return col.fieldKey.trim();

  // 1. 從 children 中尋找第一組 {variable_name} 或 status-badge / route-progress
  if (col.children && col.children.length > 0) {
    for (const child of col.children) {
      if (child.type === 'text' && typeof child.content === 'string') {
        const match = child.content.match(/\{([a-zA-Z0-9_-]+)\}/);
        if (match && match[1]) return match[1];
      }
      if (child.type === 'status-badge') {
        const badge = child as any;
        if (badge.valueField && typeof badge.valueField === 'string') return badge.valueField;
      }
      if (child.type === 'route-progress') {
        const rp = child as any;
        if (rp.valueField && typeof rp.valueField === 'string') return rp.valueField;
      }
    }
  }

  // 2. 從欄位標題名稱語意推斷
  const name = (col.name ?? '').toLowerCase();
  if (name.includes('班次') || name.includes('代號') || name.includes('trip')) return 'trip_code';
  if (name.includes('方向') || name.includes('direction')) return 'direction_label';
  if (name.includes('載具') || name.includes('車輛') || name.includes('vehicle')) return 'vehicle_code';
  if (name.includes('路線') || name.includes('進度') || name.includes('station') || name.includes('route')) return 'route_stations';
  if (name.includes('狀態') || name.includes('status')) return 'status_label';
  if (name.includes('發車') || name.includes('時間') || name.includes('預計') || name.includes('time') || name.includes('depart')) return 'depart_time';
  if (name.includes('類型') || name.includes('項目') || name.includes('maint')) return 'maint_type_label';
  if (name.includes('操作') || name.includes('詳情') || name.includes('action') || name.includes('detail') || name.includes('key')) return 'shift_key';

  return 'value';
}

function extractSqlAliases(sql?: string): string[] {
  const defaults = [
    'trip_code',
    'direction_label',
    'vehicle_code',
    'route_stations',
    'status_label',
    'depart_time',
    'shift_key',
    'maint_type_label',
  ];
  const fields = new Set<string>(defaults);
  if (!sql) return Array.from(fields);
  // Match `AS alias` or `AS "alias"`
  const asRegex = /\bAS\s+["']?([a-zA-Z0-9_]+)["']?/gi;
  let match;
  while ((match = asRegex.exec(sql)) !== null) {
    if (match[1]) fields.add(match[1]);
  }
  // Match table.column_name or column_name in select
  const selectRegex = /(?:^|\s|,)([a-zA-Z0-9_]+)\s*(?:,|$)/gi;
  while ((match = selectRegex.exec(sql)) !== null) {
    const k = match[1];
    if (k && !['SELECT', 'FROM', 'WHERE', 'ORDER', 'BY', 'GROUP', 'JOIN', 'LIMIT', 'OFFSET', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'AS', 'AND', 'OR', 'NOT', 'NULL', 'IS', 'IN', 'WITH', 'LEFT', 'RIGHT', 'INNER', 'OUTER', 'LATERAL', 'ON', 'TRUE', 'FALSE'].includes(k.toUpperCase())) {
      fields.add(k);
    }
  }
  return Array.from(fields);
}

function TabListSettings({
  w,
  onUpdate,
  onDelete,
  onEnterEditColumn,
}: {
  w: TabListWidget;
  onUpdate: (p: Partial<TabListWidget>) => void;
  onDelete: () => void;
  onEnterEditColumn?: (tabId: string, columnId: string) => void;
}) {
  const { t } = useTranslation();
  const tabs = w.tabs ?? [];
  const [selectedTabId, setSelectedTabId] = React.useState<string>(tabs[0]?.id ?? '');
  const activeTab = tabs.find(t => t.id === selectedTabId) ?? tabs[0];

  const detectedSqlFields = React.useMemo(() => {
    return extractSqlAliases(activeTab?.sqlQuery);
  }, [activeTab?.sqlQuery]);

  const updateTab = (tabId: string, patch: Partial<TabListTab>) => {
    const updated = tabs.map(t => (t.id === tabId ? { ...t, ...patch } : t));
    onUpdate({ tabs: updated });
  };

  // 自動填入所有未設定 fieldKey 的欄位
  React.useEffect(() => {
    if (!activeTab) return;
    let changed = false;
    const updatedCols = activeTab.columns.map(col => {
      if (!col.fieldKey || !col.fieldKey.trim()) {
        const inferred = inferColumnFieldKey(col);
        if (inferred) {
          changed = true;
          return { ...col, fieldKey: inferred };
        }
      }
      return col;
    });
    if (changed) {
      updateTab(activeTab.id, { columns: updatedCols });
    }
  }, [activeTab?.id]);

  const addTab = () => {
    const newId = `tab-${Date.now()}`;
    const newTab: TabListTab = {
      id: newId,
      label: t('dashboard.properties.widgets.tabList.newTab', { n: tabs.length + 1 }),
      columns: [
        {
          id: `col-${Date.now()}-1`,
          name: t('dashboard.properties.widgets.tabList.columnDefault'),
          fieldKey: 'name',
          width: 120,
          align: 'left',
          children: [],
        },
      ],
    };
    onUpdate({ tabs: [...tabs, newTab] });
    setSelectedTabId(newId);
  };

  const deleteTab = (tabId: string) => {
    if (tabs.length <= 1) return;
    const remaining = tabs.filter(t => t.id !== tabId);
    onUpdate({ tabs: remaining });
    if (selectedTabId === tabId) {
      setSelectedTabId(remaining[0]?.id ?? '');
    }
  };

  const updateColumn = (colId: string, patch: Partial<TabListColumn>) => {
    if (!activeTab) return;
    const updatedCols = activeTab.columns.map(c => (c.id === colId ? { ...c, ...patch } : c));
    updateTab(activeTab.id, { columns: updatedCols });
  };

  const patchColumnTextStyle = (
    colId: string | null,
    style: { fontSize?: number; color?: string },
  ) => {
    const apply = (columns: TabListColumn[]) =>
      columns.map(c => {
        if (colId && c.id !== colId) return c;
        return {
          ...c,
          ...(style.fontSize !== undefined ? { fontSize: style.fontSize } : {}),
          ...(style.color !== undefined ? { textColor: style.color } : {}),
          children: (c.children ?? []).map(ch => {
            if (ch.type === 'text') {
              return {
                ...ch,
                ...(style.fontSize !== undefined ? { fontSize: style.fontSize } : {}),
                ...(style.color !== undefined ? { color: style.color } : {}),
              };
            }
            if (ch.type === 'status-badge' && style.fontSize !== undefined) {
              return { ...ch, fontSize: style.fontSize };
            }
            return ch;
          }),
        };
      });
    if (colId) {
      if (!activeTab) return;
      updateTab(activeTab.id, { columns: apply(activeTab.columns) });
      return;
    }
    onUpdate({
      ...(style.fontSize !== undefined ? { fontSize: style.fontSize } : {}),
      ...(style.color !== undefined ? { textColor: style.color } : {}),
      tabs: tabs.map(t => ({ ...t, columns: apply(t.columns) })),
    });
  };

  const setGlobalAlign = (align: 'left' | 'center' | 'right') => {
    const updatedTabs = tabs.map(tab => ({
      ...tab,
      align,
      columns: tab.columns.map(col => ({
        ...col,
        align,
        children: (col.children ?? []).map(ch => ch.type === 'text' ? { ...ch, textAlign: align } : ch),
      })),
    }));
    onUpdate({
      align,
      tabs: updatedTabs,
    });
  };

  const addColumn = () => {
    if (!activeTab) return;
    const newColId = `col-${Date.now()}`;
    const newCol: TabListColumn = {
      id: newColId,
      name: t('dashboard.properties.widgets.tabList.newColumn', { n: activeTab.columns.length + 1 }),
      fieldKey: '',
      width: 100,
      align: w.align ?? activeTab.align ?? 'left',
      children: [],
    };
    updateTab(activeTab.id, { columns: [...activeTab.columns, newCol] });
  };

  const deleteColumn = (colId: string) => {
    if (!activeTab || activeTab.columns.length <= 1) return;
    const remaining = activeTab.columns.filter(c => c.id !== colId);
    updateTab(activeTab.id, { columns: remaining });
  };

  const selectTab = (tabId: string) => {
    setSelectedTabId(tabId);
    onUpdate({ activeTabId: tabId });
  };

  useEffect(() => {
    if (w.activeTabId && w.activeTabId !== selectedTabId) {
      setSelectedTabId(w.activeTabId);
    }
  }, [w.activeTabId]);

  return (
    <div className="space-y-4 text-body-xs">
      <SH icon={<List size={14} />} label={t('dashboard.properties.widgets.tabList.title')} color="#00BCFF" />

      <label className="flex items-center justify-between gap-2 text-text-secondary">
        <span>{t('dashboardExt.propsExt.showColumnHeaders', { defaultValue: '顯示欄位名稱' })}</span>
        <Checkbox checked={w.showHeader !== false} onCheckedChange={e => onUpdate({ showHeader: e })} />
      </label>

      {/* Tab 管理 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-text-tertiary text-body-xs-bold">{t('dashboard.properties.widgets.tabList.tabList')}</label>
          <Button variant="text" leadingIcon={<Plus />} onPress={addTab}>{t('dashboard.properties.widgets.tabList.addTab')}</Button>
        </div>
        <div className="flex flex-wrap gap-1">
          {tabs.map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => selectTab(tab.id)}
              className={`px-2.5 py-1 rounded text-body-xs font-medium transition-colors ${
                tab.id === (activeTab?.id ?? '')
                  ? 'bg-link-theme-filled text-text-primary'
                  : 'bg-surface-secondary text-text-tertiary hover:text-text-primary'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {activeTab && (
        <div className="p-2.5 rounded-lg bg-zinc-800/40 border border-zinc-700/40 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-body-xs-bold text-text-secondary">
              {t('dashboard.properties.widgets.tabList.configureTab', { label: activeTab.label })}
            </span>
            {tabs.length > 1 && (
              <Button hierarchy="danger" variant="text" leadingIcon={<Trash2 />} onPress={() => deleteTab(activeTab.id)}>{t('dashboard.properties.widgets.tabList.deleteTab')}</Button>
            )}
          </div>

          {/* {t('dashboard.properties.widgets.tabList.tabName')} */}
          <div>
            <label className="text-text-tertiary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.tabName')}</label>
            <input
              type="text"
              value={activeTab.label}
              onChange={e => updateTab(activeTab.id, { label: e.target.value })}
              className={inputCls}
              placeholder={t('dashboard.properties.widgets.tabList.tabNamePlaceholder')}
            />
          </div>

          <WidgetDataBindingSettings w={activeTab} onUpdate={(patch) => updateTab(activeTab.id, patch)} />
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('dashboardExt.propsExt.dataRowJsonPath', { defaultValue: '資料列 JSON 路徑' })}><input value={activeTab.dataRowPath ?? ''} onChange={e => updateTab(activeTab.id, { dataRowPath: e.target.value })} className={inputCls} placeholder="events" /></Field>
            <Field label={t('dashboardExt.propsExt.rowKeyPath', { defaultValue: '每列識別路徑' })}><input value={activeTab.rowKeyField ?? ''} onChange={e => updateTab(activeTab.id, { rowKeyField: e.target.value })} className={inputCls} placeholder="key" /></Field>
          </div>
          <Field label={t('dashboardExt.propsExt.mergeKeyPath', { defaultValue: 'API／MQTT 合併識別路徑' })}>
            <input
              value={activeTab.mergeKeyField ?? ''}
              onChange={e => updateTab(activeTab.id, { mergeKeyField: e.target.value })}
              className={inputCls}
              placeholder={t('dashboardExt.propsExt.mergeKeyPlaceholder', { defaultValue: 'event_id（同時使用兩來源時必填）' })}
            />
          </Field>
          <div className="pt-2 border-t border-border-quaternary space-y-2">
            <label className="flex items-center justify-between gap-2 text-text-secondary">
              <span>{t('dashboardExt.propsExt.coupleSameEvent', { defaultValue: '耦合同一業務事件' })}</span>
              <Checkbox checked={activeTab.rowCoupling?.enabled === true} onCheckedChange={e => updateTab(activeTab.id, {
                  rowCoupling: {
                    enabled: e,
                    relationKeyField: activeTab.rowCoupling?.relationKeyField ?? 'coupling_key',
                    stableKeyField: activeTab.rowCoupling?.stableKeyField ?? 'row_key',
                    statusField: activeTab.rowCoupling?.statusField ?? 'event',
                    statusOrder: activeTab.rowCoupling?.statusOrder ?? ['arrive', 'depart'],
                    fieldMappings: activeTab.rowCoupling?.fieldMappings,
                  },
                })} />
            </label>
            {activeTab.rowCoupling?.enabled && <>
              <div className="grid grid-cols-2 gap-2">
                <Field label={t('dashboardExt.propsExt.relationField', { defaultValue: '關聯欄位' })}><input value={activeTab.rowCoupling.relationKeyField} onChange={e => updateTab(activeTab.id, { rowCoupling: { ...activeTab.rowCoupling!, relationKeyField: e.target.value } })} className={inputCls} /></Field>
                <Field label={t('dashboardExt.propsExt.stableRowKey', { defaultValue: '穩定列識別' })}><input value={activeTab.rowCoupling.stableKeyField} onChange={e => updateTab(activeTab.id, { rowCoupling: { ...activeTab.rowCoupling!, stableKeyField: e.target.value } })} className={inputCls} /></Field>
                <Field label={t('dashboard.properties.statusField')}><input value={activeTab.rowCoupling.statusField} onChange={e => updateTab(activeTab.id, { rowCoupling: { ...activeTab.rowCoupling!, statusField: e.target.value } })} className={inputCls} /></Field>
                <Field label={t('dashboardExt.propsExt.statusOrder', { defaultValue: '狀態順序' })}><input value={activeTab.rowCoupling.statusOrder.join(',')} onChange={e => updateTab(activeTab.id, { rowCoupling: { ...activeTab.rowCoupling!, statusOrder: e.target.value.split(',').map(v => v.trim()).filter(Boolean) } })} className={inputCls} /></Field>
              </div>
              <Field label={t('dashboardExt.propsExt.statusFieldMappingsJson', { defaultValue: '各狀態欄位映射（JSON）' })}>
                <textarea
                  key={JSON.stringify(activeTab.rowCoupling.fieldMappings ?? {})}
                  defaultValue={JSON.stringify(activeTab.rowCoupling.fieldMappings ?? {}, null, 2)}
                  onBlur={e => {
                    try {
                      const value = JSON.parse(e.target.value || '{}') as Record<string, Record<string, string>>;
                      updateTab(activeTab.id, { rowCoupling: { ...activeTab.rowCoupling!, fieldMappings: value } });
                    } catch { e.target.value = JSON.stringify(activeTab.rowCoupling?.fieldMappings ?? {}, null, 2); }
                  }}
                  className={`${inputCls} min-h-20 font-mono`}
                />
              </Field>
            </>}
          </div>

          {/* 欄位清單 */}
          <div className="pt-2 border-t border-border-quaternary space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-text-secondary text-body-xs-bold">{t('dashboard.properties.widgets.tabList.columns')}</label>
              <Button hierarchy="subordinate" variant="standard" leadingIcon={<Plus />} onPress={addColumn}>{t('dashboard.properties.widgets.tabList.addColumn')}</Button>
            </div>

            <div className="space-y-3.5 max-h-[460px] overflow-y-auto pr-1">
              {activeTab.columns.map((col, idx) => {
                const effectiveFieldKey = col.fieldKey || inferColumnFieldKey(col);
                return (
                <div
                  key={col.id}
                  className="p-3 rounded-lg bg-surface-primary border border-border-quaternary space-y-2.5"
                >
                  {/* 第 1 行：序號 + 欄位標題 + 刪除 */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-text-secondary text-caption-2">
                        {t('dashboard.properties.widgets.tabList.columnTitle', { n: idx + 1 })}
                      </label>
                      {activeTab.columns.length > 1 && (
                        <IconButton size="small" hierarchy="danger" variant="standard" onPress={() => deleteColumn(col.id)} title={t('dashboard.properties.widgets.tabList.deleteColumn')} label={t('dashboard.properties.widgets.tabList.deleteColumn')} icon={<Trash2 />} />
                      )}
                    </div>
                    <input
                      type="text"
                      value={col.name}
                      onChange={e => updateColumn(col.id, { name: e.target.value })}
                      className={`${inputCls} w-full text-body-xs`}
                      placeholder={t('dashboard.properties.widgets.tabList.columnNamePlaceholder')}
                    />
                  </div>

                  {/* 第 2 行：綁定 SQL 欄位別名 (下拉選單) */}
                  <div className="space-y-1">
                    <label className="text-text-tertiary text-caption-2">
                      {t('dashboard.properties.widgets.tabList.bindAlias')}
                    </label>
                    <input
                      list={`tab-list-fields-${activeTab.id}`}
                      value={effectiveFieldKey}
                      onChange={e => updateColumn(col.id, { fieldKey: e.target.value })}
                      className={`${inputCls} w-full text-body-xs py-1.5 font-mono`}
                      placeholder={t('dashboardExt.propsExt.fieldOrJsonPathPlaceholder', { defaultValue: '欄位或 JSON 路徑' })}
                    />
                    <datalist id={`tab-list-fields-${activeTab.id}`}>{detectedSqlFields.map(f => <option key={f} value={f} />)}</datalist>
                    <SiteSelect value={col.format ?? 'text'} onChange={e => updateColumn(col.id, { format: e.target.value as 'text' | 'countdown' })} className={`${selectCls} mt-1`}>
                      <option value="text">{t('dashboardExt.propsExt.formatText', { defaultValue: '文字' })}</option>
                      <option value="countdown">{t('dashboardExt.propsExt.formatCountdown', { defaultValue: '時間欄位轉倒數' })}</option>
                    </SiteSelect>
                  </div>

                  {/* 第 3 行：欄位寬度 */}
                  <div className="space-y-1">
                    <label className="text-text-tertiary text-caption-2">
                      {t('dashboard.properties.widgets.tabList.columnWidth')}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <NumberInput
                        value={col.width}
                        onChange={n => updateColumn(col.id, { width: Math.max(30, n) })}
                        className={`${inputCls} w-full text-body-xs font-mono`}
                        placeholder={t('dashboard.properties.widgets.tabList.widthPlaceholder')}
                      />
                      <span className="text-text-quaternary text-body-xs shrink-0">px</span>
                    </div>
                  </div>

                  {/* Column text color (content font size is table-wide below) */}
                  {(() => {
                    const firstText = (col.children ?? []).find(ch => ch.type === 'text') as TextWidget | undefined;
                    const colTextColor = col.textColor ?? firstText?.color ?? w.textColor ?? '#D1D5DC';
                    return (
                      <div className="space-y-1">
                        <label className="text-text-tertiary text-caption-2">{t('dashboard.properties.widgets.tabList.columnTextColor')}</label>
                        <div
                          className="w-full h-8 rounded border border-border-quaternary relative overflow-hidden cursor-pointer hover:border-border-primary transition-colors shadow-inner"
                          style={{ backgroundColor: colTextColor }}
                        >
                          <SiteColorInput
                            value={colTextColor.startsWith('#') ? colTextColor : '#D1D5DC'}
                            onChange={e => patchColumnTextStyle(col.id, { color: e.target.value })}
                            className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                            title={t('dashboard.properties.widgets.tabList.pickColumnColor')}
                           />
                        </div>
                      </div>
                    );
                  })()}

                  {/* 第 5 行：進入元件編輯按鈕 */}
                  <Button variant="outlined" className="w-full mt-1" leadingIcon={<Edit3 />} onPress={() => onEnterEditColumn?.(activeTab.id, col.id)}>{t('dashboard.properties.widgets.tabList.editCell')}</Button>
                </div>
              );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── 全域字體與外觀設定 ────────────────────────────────────── */}
      <div className="space-y-3 pt-3 border-t border-border-quaternary">
        <label className="text-text-secondary text-body-xs-bold flex items-center gap-1.5">
          <Palette size={13} className="text-text-theme" /> {t('dashboard.properties.widgets.tabList.globalStyle')}
        </label>

        {/* Tab 標籤樣式 */}
        <div className="p-2.5 rounded-lg bg-surface-primary border border-border-quaternary space-y-2">
          <span className="text-caption-2 text-text-tertiary block">{t('dashboard.properties.widgets.tabList.tabStyle')}</span>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-text-quaternary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.tabFontSize')}</label>
              <NumberInput
                value={w.tabFontSize ?? 14}
                onChange={n => onUpdate({ tabFontSize: n })}
                className={`${inputCls} text-body-xs`}
              />
            </div>
            <div>
              <label className="text-text-quaternary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.tabActiveColor')}</label>
              <div
                className="w-full h-8 rounded border border-border-quaternary relative overflow-hidden cursor-pointer hover:border-border-primary transition-colors shadow-inner flex items-center justify-center"
                style={{ backgroundColor: w.tabActiveColor ?? '#2B7FFF' }}
              >
                <SiteColorInput
                  value={w.tabActiveColor ?? '#2B7FFF'}
                  onChange={e => onUpdate({ tabActiveColor: e.target.value })}
                  className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  title={t('dashboard.properties.widgets.tabList.pickActive')}
                 />
              </div>
            </div>
            <div>
              <label className="text-text-quaternary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.tabInactiveColor')}</label>
              <div
                className="w-full h-8 rounded border border-border-quaternary relative overflow-hidden cursor-pointer hover:border-border-primary transition-colors shadow-inner flex items-center justify-center"
                style={{ backgroundColor: w.tabInactiveColor ?? '#6A7282' }}
              >
                <SiteColorInput
                  value={w.tabInactiveColor ?? '#6A7282'}
                  onChange={e => onUpdate({ tabInactiveColor: e.target.value })}
                  className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  title={t('dashboard.properties.widgets.tabList.pickInactive')}
                 />
              </div>
            </div>
          </div>
        </div>

        {/* 表頭與表身字體顏色 */}
        <div className="p-2.5 rounded-lg bg-surface-primary border border-border-quaternary space-y-2.5">
          <span className="text-caption-2 text-text-tertiary block">{t('dashboard.properties.widgets.tabList.tableStyle')}</span>

          {/* {t('dashboard.properties.widgets.tabList.tableAlign')} */}
          <div>
            <label className="text-text-quaternary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.tableAlign')}</label>
            <div className="flex items-center gap-1">
              <IconButton size="small" hierarchy="subordinate" variant="outlined" pressed={(w.align ?? 'left') === 'left'} onPress={() => setGlobalAlign('left')} title={t('dashboard.properties.widgets.tabList.alignLeftTitle')} label={t('dashboard.properties.widgets.tabList.alignLeftTitle')} icon={<AlignLeft />} />
              <IconButton size="small" hierarchy="subordinate" variant="outlined" pressed={w.align === 'center'} onPress={() => setGlobalAlign('center')} title={t('dashboard.properties.widgets.tabList.alignCenterTitle')} label={t('dashboard.properties.widgets.tabList.alignCenterTitle')} icon={<AlignCenter />} />
              <IconButton size="small" hierarchy="subordinate" variant="outlined" pressed={w.align === 'right'} onPress={() => setGlobalAlign('right')} title={t('dashboard.properties.widgets.tabList.alignRightTitle')} label={t('dashboard.properties.widgets.tabList.alignRightTitle')} icon={<AlignRight />} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-text-quaternary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.headerFontSize')}</label>
              <NumberInput
                value={w.headerFontSize ?? 12}
                onChange={n => onUpdate({ headerFontSize: n })}
                className={`${inputCls} text-body-xs`}
              />
            </div>
            <div>
              <label className="text-text-quaternary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.headerTextColor')}</label>
              <div
                className="w-full h-8 rounded border border-border-quaternary relative overflow-hidden cursor-pointer hover:border-border-primary transition-colors shadow-inner flex items-center justify-center"
                style={{ backgroundColor: w.headerTextColor ?? '#99A1AF' }}
              >
                <SiteColorInput
                  value={w.headerTextColor ?? '#99A1AF'}
                  onChange={e => onUpdate({ headerTextColor: e.target.value })}
                  className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  title={t('dashboard.properties.widgets.tabList.pickHeaderColor')}
                 />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-text-quaternary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.contentFontSize')}</label>
              <NumberInput
                value={w.fontSize ?? 13}
                onChange={n => onUpdate(applyTabListContentFontSize(w, Math.max(8, n || 13)))}
                className={`${inputCls} text-body-xs`}
              />
            </div>
            <div>
              <label className="text-text-quaternary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.contentTextColor')}</label>
              <div
                className="w-full h-8 rounded border border-border-quaternary relative overflow-hidden cursor-pointer hover:border-border-primary transition-colors shadow-inner flex items-center justify-center"
                style={{ backgroundColor: w.textColor ?? '#D1D5DC' }}
              >
                <SiteColorInput
                  value={w.textColor ?? '#D1D5DC'}
                  onChange={e => onUpdate({ textColor: e.target.value })}
                  className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                  title={t('dashboard.properties.widgets.tabList.pickContentColor')}
                 />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-text-quaternary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.rowHeight')}</label>
              <NumberInput
                value={w.rowHeight ?? 48}
                onChange={n => onUpdate({ rowHeight: n })}
                className={`${inputCls} text-body-xs`}
              />
            </div>
            <div>
              <label className="text-text-quaternary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.headerHeight')}</label>
              <NumberInput
                value={w.headerHeight ?? 38}
                onChange={n => onUpdate({ headerHeight: n })}
                className={`${inputCls} text-body-xs`}
              />
            </div>
          </div>
        </div>

        {/* 輔助標籤 */}
        <div>
          <label className="text-text-tertiary text-caption-2 block mb-1">{t('dashboard.properties.widgets.tabList.auxLabel')}</label>
          <input
            type="text"
            value={w.currentScheduleLabel ?? t('dashboard.properties.widgets.tabList.auxLabelDefault')}
            onChange={e => onUpdate({ currentScheduleLabel: e.target.value })}
            className={inputCls}
          />
        </div>
      </div>

      <PositionFields widget={w as ChildWidget} onUpdate={onUpdate as (p: Partial<ChildWidget>) => void} />
      <DeleteBtn onDelete={onDelete} />
    </div>
  );
}

function DeleteBtn({ onDelete }: { onDelete: () => void }) {
  const { t } = useTranslation();
  return (
    <Button hierarchy="danger" variant="outlined" className="w-full mt-2" leadingIcon={<Trash2 />} onPress={onDelete} type="submit">{t('dashboard.properties.removeWidget')}</Button>
  );
}

interface Props {
  isEditMode: boolean;
  activePlane: DashboardPlane | null;
  /** 正在編輯群組範本時顯示於面板標題 */
  editingGroupLabel?: string;
  /** 子畫布編輯中的群組（供繼承變數與資料綁定說明） */
  editingGroup?: CanvasElementProps | null;
  selectedElement: CanvasElementProps | null;
  selectedChild: ChildWidget | null;
  selectedChildCount?: number;
  /** 正在編輯 Tab 清單某一欄的單元格範本時顯示提示 */
  editingTabListColumn?: { tabLabel: string; columnName: string } | null;
  onUpdatePlane: (p: Partial<Pick<DashboardPlane, 'name' | 'width' | 'height' | 'viewportMode'>>) => void;
  onDeletePlane: () => void;
  onUpdateElement: (p: Partial<CanvasElementProps>) => void;
  onDeleteElement: () => void;
  onUpdateChild: (p: Partial<ChildWidget>) => void;
  onDeleteChild: () => void;
  onEnterEditGroupMode?: (groupId: string) => void;
  /** 泛用群組：進入編輯指定樣板的子畫布（只在群組被選取、還沒進入子畫布編輯時可用） */
  onEnterTemplateEditMode?: (templateId: string) => void;
  onEnterEditTabListCell?: (tabId: string, columnId: string) => void;
  /** 雙畫板子畫布：選取中間閘道設定區 */
  dualGateSettingsActive?: boolean;
  /** 選取元件所在的群組（子畫布或樣板編輯中）；原數據綁定區塊依它顯示繼承來源 */
  dataContextGroup?: CanvasElementProps | null;
  dataContextRow?: Record<string, unknown> | null;
  dataContextStatus?: { loading: boolean; error: string | null; stale: boolean };
}

export function PropertiesPanel({
  isEditMode,
  activePlane,
  editingGroupLabel,
  editingGroup,
  selectedElement,
  selectedChild,
  selectedChildCount = 0,
  editingTabListColumn = null,
  onUpdatePlane, onDeletePlane,
  onUpdateElement, onDeleteElement,
  onUpdateChild, onDeleteChild,
  onEnterEditGroupMode,
  onEnterTemplateEditMode,
  onEnterEditTabListCell,
  dualGateSettingsActive,
  dataContextGroup = null,
  dataContextRow = null,
  dataContextStatus = { loading: false, error: null, stale: false },
}: Props) {
  const { t } = useTranslation();
  const issueMap = useBindingIssueMap();
  const selectedIssue = selectedChild
    ? issueMap.get(selectedChild.id)
    : selectedElement
      ? issueMap.get(selectedElement.id)
      : undefined;

  if (!activePlane) {
    return (
      <aside className="w-64 bg-surface-primary border-l border-border-quaternary flex items-center justify-center">
        <p className="text-text-disabled text-body-xs text-center px-4">{t('dashboard.properties.selectPlane')}</p>
      </aside>
    );
  }

  if (!isEditMode) {
    return (
      <aside className="w-64 bg-surface-primary border-l border-border-quaternary flex flex-col items-center justify-center p-6 text-center gap-3">
        <Monitor size={28} className="text-text-disabled" />
        <p className="text-text-tertiary text-body-s-bold">{t('dashboard.properties.viewModeTitle')}</p>
        <p className="text-text-quaternary text-body-xs">
          {t('dashboard.properties.viewModeHintBefore')}{' '}
          <kbd className="px-1 py-0.5 rounded bg-surface-secondary text-text-tertiary">E</kbd>{' '}
          {t('dashboard.properties.viewModeHintAfter')}
        </p>
        <p className="text-text-disabled text-caption-2 font-mono">{activePlane.name}</p>
      </aside>
    );
  }

  return (
    <aside className="w-64 bg-surface-primary border-l border-border-quaternary overflow-y-auto">
      <div className="p-4">
        {dualGateSettingsActive && editingGroup ? (
          <div className="mb-3 p-2.5 rounded-lg bg-surface-theme border border-border-theme-light text-text-theme-light text-caption-2">
            <p className="font-semibold text-text-theme mb-1">{t('dashboard.properties.dualGateTitle', { label: editingGroupLabel })}</p>
            <p>{t('dashboard.properties.dualGateHint')}</p>
          </div>
        ) : editingGroupLabel && editingGroup && !selectedChild ? (
          <GroupInheritedVariablesSection group={editingGroup} />
        ) : editingGroupLabel ? (
          <div className="mb-3 p-2.5 rounded-lg bg-surface-theme border border-border-theme-light text-text-theme-light text-caption-2">
            <p className="font-semibold text-text-theme mb-1">{t('dashboard.properties.subcanvasTitle', { label: editingGroupLabel })}</p>
            <p>
              {editingGroup?.dualCanvasEnabled
                ? t('dashboard.properties.subcanvasDual')
                : t('dashboard.properties.subcanvasSingle')}
              {editingGroup && (editingGroup.groupVariableMode ?? 'row') === 'index' && (
                <>
                  {' '}
                  {t('dashboard.properties.previewIndex', {
                    token: `{${editingGroup.variableName || 'item'}}=0`,
                  })}
                </>
              )}
            </p>
          </div>
        ) : editingTabListColumn ? (
          <div className="mb-3 p-2.5 rounded-lg bg-surface-theme border border-border-theme-light text-text-theme-light text-caption-2">
            <p className="font-semibold text-text-theme mb-1">
              {t('dashboard.properties.cellTemplateTitle', {
                tab: editingTabListColumn.tabLabel,
                column: editingTabListColumn.columnName,
              })}
            </p>
            <p>{t('dashboard.properties.cellTemplateHint')}</p>
          </div>
        ) : selectedIssue ? (
          <div className="mb-3 flex gap-2 p-2.5 rounded-lg bg-status-warning-light border border-status-warning-light text-status-warning text-caption-2">
            <AlertTriangle size={14} className="shrink-0 mt-0.5 text-status-warning" />
            <span>{selectedIssue.detail}</span>
          </div>
        ) : null}
        {dualGateSettingsActive && editingGroup ? (
          <DualCanvasSettings el={editingGroup} onUpdate={onUpdateElement} />
        ) : selectedChildCount > 1 ? (
          <div className="space-y-3 text-center py-8">
            <p className="text-text-secondary text-body-s-bold">{t('dashboard.properties.multiSelectTitle', { count: selectedChildCount })}</p>
            <p className="text-text-quaternary text-body-xs px-2">
              {t('dashboard.properties.multiSelectHint')}
            </p>
          </div>
        ) : selectedChild ? (
          <React.Fragment key={selectedChild.id}>
          <WidgetDataBindingContext.Provider value={{
            widget: selectedChild,
            group: dataContextGroup ?? editingGroup ?? null,
            previewRow: dataContextRow,
            ...dataContextStatus,
          }}>
          {(() => {
            const props = { w: selectedChild, onUpdate: onUpdateChild, onDelete: onDeleteChild };
            switch (selectedChild.type) {
              case 'text':           return <TextSettings {...props as any} editingGroup={editingGroup} />;
              case 'alert-banner':   return <AlertBannerSettings {...props as any} />;
              case 'image':          return <ImageSettings {...props as any} />;
              case 'line-chart':     return <LineChartSettings {...props as any} />;
              case 'bar-chart':      return <BarChartSettings {...props as any} />;
              case 'database':       return <DatabaseSettings {...props as any} />;
              case 'gauge':          return <GaugeSettings {...props as any} />;
              case 'slot-grid':      return <SlotGridSettings {...props as any} />;
              case 'maintenance-distribution': return <MaintenanceDistributionSettings {...props as any} />;
              case 'route-progress': return <RouteProgressSettings {...props as any} />;
              case 'color-block':    return <ColorBlockSettings {...props as any} />;
              case 'status-badge':   return <StatusBadgeSettings {...props as any} />;
              case 'stat-card':      return <StatCardSettings {...props as any} />;
              case 'progress-bar':   return <ProgressBarSettings {...props as any} />;
              case 'segment-bar':    return <SegmentBarSettings {...props as any} />;
              case 'clock':          return <ClockSettings {...props as any} />;
              case 'station-eta':    return <StationEtaSettings {...props as any} />;
              case 'obstacle-ring':  return <ObstacleRingSettings {...props as any} />;
              case 'empty-state':    return <EmptyStateSettings {...props as any} />;
              case 'map-canvas':     return <MapCanvasSettings {...props as any} />;
              case 'unit-telemetry-card': return <UnitTelemetrySettings {...props as any} />;
              case 'tab-list':
              case 'shift-list':
                return (
                  <TabListSettings
                    w={selectedChild as TabListWidget}
                    onUpdate={onUpdateChild as (p: Partial<TabListWidget>) => void}
                    onDelete={onDeleteChild}
                    onEnterEditColumn={onEnterEditTabListCell}
                  />
                );
              case 'vehicle-container':
                return (
                  <VehicleContainerSettings
                    w={selectedChild as VehicleContainerWidget}
                    mapId={
                      selectedElement?.canvasKind === 'map-platform' ? (selectedElement.mapId ?? null) : null
                    }
                    onUpdate={onUpdateChild as (p: Partial<VehicleContainerWidget>) => void}
                    onDelete={onDeleteChild}
                  />
                );
              default:
                return (
                  <div className="space-y-3 p-2 text-body-xs text-text-quaternary">
                    <p>{t('dashboard.properties.unsupportedType')}</p>
                    <Button hierarchy="danger" variant="text" className="w-full" onPress={props.onDelete}>{t('dashboard.properties.deleteWidget')}</Button>
                  </div>
                );
            }
          })()}
          </WidgetDataBindingContext.Provider>
          </React.Fragment>
        ) : editingTabListColumn ? (
          <p className="text-text-quaternary text-body-xs px-1 py-6 text-center">
            {t('dashboard.properties.cellTemplateEmpty')}
          </p>
        ) : selectedElement ? (
          <CanvasSettings
            el={selectedElement}
            onUpdate={onUpdateElement}
            onDelete={onDeleteElement}
            onEnterEditGroupMode={
              !editingGroupLabel && selectedElement.isGroup && onEnterEditGroupMode
                ? () => onEnterEditGroupMode(selectedElement.id)
                : undefined
            }
            onEnterTemplateEditMode={
              !editingGroupLabel && selectedElement.isGroup && onEnterTemplateEditMode
                ? (templateId: string) => onEnterTemplateEditMode(templateId)
                : undefined
            }
          />
        ) : (
          <PlaneSettings plane={activePlane} onUpdate={onUpdatePlane} onDelete={onDeletePlane} />
        )}
      </div>
    </aside>
  );
}

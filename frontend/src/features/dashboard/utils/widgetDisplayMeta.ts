import type { ChildWidget, WidgetType } from '../types';

export type WidgetMetaTranslateFn = (key: string, opts?: Record<string, unknown>) => string;

const WIDGET_TYPE_LABELS: Record<WidgetType, string> = {
  text: '純文字',
  image: '圖片',
  'color-block': '色塊',
  clock: '時鐘',
  'empty-state': '空狀態',
  'alert-banner': '資料警示',
  'vehicle-alert-banner': '車輛警示',
  'line-chart': '折線圖',
  'segment-bar': '分段比例條',
  'bar-chart': '長條圖',
  database: '資料庫',
  gauge: '儀表板',
  'stat-card': 'KPI 卡',
  'progress-bar': '進度條',
  'status-badge': '狀態徽章',
  'route-progress': '路線進度',
  'slot-grid': '格位陣列',
  'maintenance-distribution': '整備分佈',
  'unit-telemetry-card': '遙測卡',
  'map-canvas': '圖台',
  'vehicle-container': '載具樣板',
  'tab-list': 'Tab 清單',
  'shift-list': '班表清單',
  'station-eta': '到站／出發',
  'obstacle-ring': '八方向障礙指示',
};

export function getWidgetTypeLabel(type: WidgetType, t?: WidgetMetaTranslateFn): string {
  const fallback = WIDGET_TYPE_LABELS[type] ?? type;
  return t ? t(`dashboardExt.widgetTypes.${type}`, { defaultValue: fallback }) : fallback;
}

export function getWidgetDisplayName(child: ChildWidget, t?: WidgetMetaTranslateFn): string {
  const tr = (key: string, fallback: string) =>
    t ? t(`dashboardExt.widgetTypes.${key}`, { defaultValue: fallback }) : fallback;

  switch (child.type) {
    case 'text':
      return child.content?.trim().slice(0, 40) || tr('textShort', '文字');
    case 'image':
      return child.src?.trim()
        ? child.src.replace(/^.*\//, '').slice(0, 32)
        : tr('image', '圖片');
    case 'line-chart':
    case 'bar-chart':
      return child.title?.trim() || getWidgetTypeLabel(child.type, t);
    case 'gauge':
      return child.title?.trim() || tr('gauge', '儀表板');
    case 'database':
      return child.title?.trim() || tr('databaseTable', '資料表');
    case 'stat-card':
      return child.label?.trim() || child.valueField?.trim() || 'KPI';
    case 'status-badge':
      return child.defaultLabel?.trim() || child.valueField?.trim() || tr('status-badge', '狀態徽章');
    case 'route-progress':
      return child.stations?.[0]?.name?.trim() || child.valueField?.trim() || tr('route-progress', '路線進度');
    case 'slot-grid':
      return child.title?.trim() || tr('slot-grid', '格位陣列');
    case 'maintenance-distribution':
      return child.title?.trim() || tr('maintenance-distribution', '整備分佈');
    case 'progress-bar':
      return child.label?.trim() || tr('progress-bar', '進度條');
    case 'segment-bar':
      return child.title?.trim() || tr('segment-bar', '分段比例條');
    case 'clock':
      return tr('clock', '時鐘');
    case 'empty-state':
      return child.label?.trim() || child.subLabel?.trim() || tr('empty-state', '空狀態');
    case 'alert-banner':
      return (
        child.content?.trim().slice(0, 40) ||
        getWidgetTypeLabel(child.type, t)
      );
    case 'vehicle-alert-banner':
      return getWidgetTypeLabel(child.type, t);
    case 'unit-telemetry-card':
      return child.unitLabel?.trim() || tr('unit-telemetry-card', '遙測卡');
    case 'map-canvas':
      return tr('map-canvas', '圖台');
    case 'vehicle-container':
      return child.label?.trim() || tr('vehicle-container', '載具樣板');
    case 'color-block':
      return tr('color-block', '色塊');
    default:
      return getWidgetTypeLabel((child as ChildWidget).type, t);
  }
}

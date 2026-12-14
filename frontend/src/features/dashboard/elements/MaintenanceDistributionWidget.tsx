import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import type { MaintenanceDistributionWidget as MaintenanceDistributionType } from '../types';
import { presetIconUrl } from '../constants/iconLibrary';
import { useWidgetData } from './useWidgetData';
import { WidgetEditPreviewOutline } from '../components/EditPreviewChrome';
import {
  useIsEditMode,
  resolveWidgetPreviewLabel,
  shouldShowEditPreview,
  widgetHasDataBinding,
} from '../utils/widgetEditPreview';
import { FONT_FAMILY_PRIMARY } from '../../../styles/tokens';
import { translateDashboardText } from '../utils/translateDashboardDisplay';

type SlotView = { code: string; occupied: boolean; vehicleCode: string | null };
type CategoryView = { key: string; label: string; occupiedCount: number; slots: SlotView[] };
type DistributionView = {
  activeCategories: number;
  totalCategories: number;
  categories: CategoryView[];
  message: string | null;
};

const FONT_UI = FONT_FAMILY_PRIMARY;

/** 各整備區塊預設圖示；可由元件設定 sectionIconImages 覆寫 */
const MAINTENANCE_SECTION_ICONS: Record<string, string> = {
  charging: presetIconUrl('facility/charging.png'),
  carWash: presetIconUrl('facility/wash.png'),
  maintenance: presetIconUrl('facility/maintainance.png'),
  preTrip: presetIconUrl('facility/repair.png'),
  mobile: presetIconUrl('facility/park.png'),
  maneuver: presetIconUrl('facility/park.png'),
};

const EMPTY_MAINTENANCE_DISTRIBUTION: DistributionView = {
  activeCategories: 0,
  totalCategories: 0,
  message: null,
  categories: [],
};

function parseDistribution(row: Record<string, unknown> | undefined): DistributionView | null {
  if (!row || !Array.isArray(row.categories)) return null;
  const categories = (row.categories as Array<Record<string, unknown>>).map((category) => ({
    key: String(category.key ?? ''),
    label: String(category.label ?? category.key ?? ''),
    occupiedCount: Number(category.occupiedCount) || 0,
    slots: (Array.isArray(category.slots) ? category.slots as Array<Record<string, unknown>> : []).map((slot) => ({
      code: String(slot.code ?? ''),
      occupied: slot.occupied === true,
      vehicleCode: typeof slot.vehicleCode === 'string' ? slot.vehicleCode : null,
    })),
  }));
  return {
    activeCategories: Number(row.activeCategories) || 0,
    totalCategories: Number(row.totalCategories) || categories.length,
    categories,
    message: typeof row.message === 'string' ? row.message : null,
  };
}

const SLOTS_PER_HALF_CARD = 6;

function layoutCategories(slotCounts: number[], columns: number): { spans: number[]; rows: number } {
  const spans = slotCounts.map((count) => (columns > 1 && count > SLOTS_PER_HALF_CARD ? columns : 1));
  let rows = 0;
  let used = columns;
  const rowStart: number[] = [];
  spans.forEach((span, index) => {
    if (used + span > columns) {
      rows += 1;
      used = 0;
      rowStart.push(index);
    }
    used += span;
  });
  rowStart.forEach((start, rowIndex) => {
    const end = rowIndex + 1 < rowStart.length ? rowStart[rowIndex + 1]! : spans.length;
    const usedInRow = spans.slice(start, end).reduce((sum, span) => sum + span, 0);
    if (usedInRow < columns) spans[end - 1]! += columns - usedInRow;
  });
  return { spans, rows: Math.max(1, rows) };
}

function Slot({ slot, fontSize }: { slot: SlotView; fontSize: number }) {
  return (
    <div
      title={slot.occupied && slot.vehicleCode ? `${slot.code}: ${slot.vehicleCode}` : slot.code}
      style={{
        flex: '1 1 0',
        minWidth: 0,
        height: '100%',
        borderRadius: 4,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize,
        fontWeight: slot.occupied ? 600 : 500,
        letterSpacing: 0.2,
        userSelect: 'none',
        boxSizing: 'border-box',
        transition: 'background 0.25s ease, color 0.25s ease, box-shadow 0.25s ease',
        ...(slot.occupied
          ? {
              background: 'linear-gradient(180deg, #52525C 0%, #52525C 100%)',
              color: '#FFFFFF',
              border: '1px solid rgba(255,255,255,0.14)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 2px 4px rgba(0,0,0,0.45)',
            }
          : {
              background: 'rgba(24,24,27,0.55)',
              color: '#9F9FA9',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.35)',
            }),
      }}
    >
      {slot.code}
    </div>
  );
}

export function MaintenanceDistributionWidgetView({ widget }: { widget: MaintenanceDistributionType }) {
  const { t, i18n } = useTranslation();
  const isEditMode = useIsEditMode();
  const tr = (s: string) => (!isEditMode ? translateDashboardText(s, i18n.language) : s);
  const hasBinding = widgetHasDataBinding(widget);
  const { data, loading, error } = useWidgetData({
    dataUrl: widget.dataUrl,
    dataSourceId: widget.dataSourceId,
    sqlQuery: widget.sqlQuery,
    refreshInterval: widget.refreshInterval,
    refreshMode: widget.refreshMode ?? 'event',
    invalidateTags: widget.invalidateTags ?? ['domain:maintenance_slots', 'table:operation_orders'],
    freshnessPolicy: widget.freshnessPolicy,
  });

  const live = useMemo(() => parseDistribution(data[0]), [data]);
  const isEditPreview = shouldShowEditPreview(isEditMode, hasBinding, Boolean(live?.categories.length));
  const view = isEditPreview ? EMPTY_MAINTENANCE_DISTRIBUTION : live;

  const columns = Math.max(1, widget.columns ?? 2);
  const titleFs = widget.titleFontSize ?? 16;
  const headerFs = widget.headerFontSize ?? 20;
  const cardTitleFs = widget.cardTitleFontSize ?? 16;
  const slotFs = widget.slotFontSize ?? 14;
  const icons = { ...MAINTENANCE_SECTION_ICONS, ...widget.sectionIconImages };
  const categories = view?.categories ?? [];
  const { spans, rows } = layoutCategories(categories.map((category) => category.slots.length), columns);
  const defaultTitle = t('dashboard.palette.widgets.maintenanceDistribution.label');
  const displayTitle = widget.title ? tr(widget.title) : defaultTitle;

  const emptyMessage = error
    ? t('dashboardExt.widgetChrome.loadFailed', { defaultValue: '資料載入失敗' })
    : loading
      ? t('dashboardExt.widgetChrome.loading', { defaultValue: '載入中…' })
      : isEditPreview
        ? t('dashboardExt.widgetChrome.noData', { defaultValue: '無資料' })
        : view?.message
          ? translateDashboardText(view.message, i18n.language)
          : t('dashboardExt.widgetChrome.waitingMaintData', { defaultValue: '等待整備資料…' });

  return (
    <WidgetEditPreviewOutline
      active={isEditPreview}
      label={resolveWidgetPreviewLabel({ ...widget, type: 'maintenance-distribution', title: widget.title })}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
          boxSizing: 'border-box',
          fontFamily: FONT_UI,
          ...(isEditPreview ? { opacity: 0.88 } : {}),
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, height: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: titleFs, fontWeight: 700, color: '#F3F4F6' }}>
            {widget.titleIconImage ? (
              <img src={widget.titleIconImage} alt="" style={{ width: titleFs + 4, height: titleFs + 4, objectFit: 'contain' }} />
            ) : null}
            <span>{displayTitle}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 4, color: '#D1D5DC' }}>
            <span style={{ fontSize: headerFs, fontWeight: 700, color: '#FFFFFF' }}>{view?.activeCategories ?? 0}</span>
            <span style={{ fontSize: Math.round(headerFs * 0.8) }}>/ {view?.totalCategories ?? 0}</span>
          </div>
        </div>

        {categories.length === 0 ? (
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, color: 'rgba(255,255,255,0.35)' }}>
            {emptyMessage}
          </div>
        ) : (
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: 'grid',
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
              gap: 4,
            }}
          >
            {categories.map((category, index) => (
              <div
                key={category.key}
                style={{
                  gridColumn: `span ${spans[index]}`,
                  minWidth: 0,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  padding: '4px 8px 6px',
                  borderRadius: 8,
                  background: 'rgba(212, 212, 216, 0.1)',
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: cardTitleFs, fontWeight: 700, color: '#F3F4F6', minWidth: 0 }}>
                    {icons[category.key] ? (
                      <img src={icons[category.key]} alt="" style={{ width: cardTitleFs + 2, height: cardTitleFs + 2, objectFit: 'contain', flexShrink: 0 }} />
                    ) : null}
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tr(category.label)}</span>
                  </div>
                  <span style={{ fontSize: cardTitleFs, fontWeight: 700, color: '#D1D5DC' }}>{category.occupiedCount}</span>
                </div>
                <div style={{ flex: 1, minHeight: 20, display: 'flex', gap: 4 }}>
                  {category.slots.length > 0
                    ? category.slots.map((slot) => <Slot key={slot.code} slot={slot} fontSize={slotFs} />)
                    : (
                      <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.3)', alignSelf: 'center' }}>
                        {t('dashboardExt.widgetChrome.noSlotsOnMap', { defaultValue: '地圖上沒有這一類的格位' })}
                      </div>
                    )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </WidgetEditPreviewOutline>
  );
}

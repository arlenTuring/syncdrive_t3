import { useTranslation } from 'react-i18next';
import type { SlotGridWidget as SlotGridType, SlotStatusColorRule } from '../types';
import { useWidgetData } from './useWidgetData';
import { WidgetEditPreviewOutline } from '../components/EditPreviewChrome';
import {
  MOCK_SLOT_PREVIEW,
  useIsEditMode,
  resolveWidgetPreviewLabel,
  shouldShowEditPreview,
  widgetHasDataBinding,
} from '../utils/widgetEditPreview';
import { FONT_FAMILY_PRIMARY } from '../../../styles/tokens';
import { translateDashboardText } from '../utils/translateDashboardDisplay';

interface Props {
  widget: SlotGridType;
}

function resolveSlotColors(
  status: string,
  widget: SlotGridType,
): { bg: string; text: string } {
  const rules = widget.statusColorRules;
  if (rules?.length) {
    const hit = rules.find(r => r.status === status);
    if (hit) {
      return {
        bg: hit.bgColor,
        text: hit.textColor ?? widget.defaultSlotTextColor ?? '#0F172B',
      };
    }
    return {
      bg: widget.inactiveColor,
      text: widget.defaultSlotTextColor ?? '#6A7282',
    };
  }
  const isActive = widget.activeValues.includes(status);
  return {
    bg: isActive ? widget.activeColor : widget.inactiveColor,
    text: isActive ? '#0F172B' : 'rgba(255,255,255,0.3)',
  };
}

export const MAINTENANCE_SLOT_STATUS_RULES: SlotStatusColorRule[] = [
  { status: 'AVAILABLE', bgColor: '#364153', textColor: '#6A7282' },
  { status: 'OCCUPIED', bgColor: '#99A1AF', textColor: '#0F172B' },
  { status: 'CHARGING', bgColor: '#99A1AF', textColor: '#0F172B' },
  { status: 'ERROR', bgColor: '#FB2C36', textColor: '#ffffff' },
  { status: 'OFFLINE', bgColor: '#364153', textColor: '#6A7282' },
];

export function SlotGridWidget({ widget }: Props) {
  const { t, i18n } = useTranslation();
  const isEditMode = useIsEditMode();
  const tr = (s: string) => (!isEditMode ? translateDashboardText(s, i18n.language) : s);
  const hasBinding = widgetHasDataBinding(widget);
  const sqlData = useWidgetData({
    dataSourceId: widget.dataSourceId,
    sqlQuery: widget.sqlQuery,
    refreshInterval: widget.refreshInterval,
  });

  const isEditPreview = shouldShowEditPreview(isEditMode, hasBinding, sqlData.data.length > 0);
  const items = isEditPreview
    ? MOCK_SLOT_PREVIEW.map((m, idx) => ({
        [widget.nameField]: m.label,
        [widget.statusField]: m.status,
        __idx: idx,
      }))
    : sqlData.data;
  const isCompactRow = widget.variant === 'compact-row';
  const hideTitle = widget.hideTitle ?? isCompactRow;
  const gap = widget.slotGap ?? (isCompactRow ? 4 : 6);
  const titleFs = widget.titleFontSize ?? 11;
  const slotFs = widget.slotFontSize ?? (isCompactRow ? 10 : 13);
  const emptyFs = widget.emptyHintFontSize ?? 10;

  return (
    <WidgetEditPreviewOutline
      active={isEditPreview}
      label={resolveWidgetPreviewLabel({ ...widget, type: 'slot-grid', title: widget.title })}
    >
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'transparent',
        borderRadius: isCompactRow ? 0 : 4,
        padding: isCompactRow ? 0 : 8,
        boxSizing: 'border-box',
        ...(isEditPreview ? { opacity: 0.88 } : {}),
      }}
    >
      {!hideTitle && (
        <div
          style={{
            fontSize: titleFs,
            fontWeight: 600,
            color: 'rgba(255,255,255,0.4)',
            marginBottom: 8,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexShrink: 0,
          }}
        >
          <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#00B8DB' }} />
          {tr(widget.title)}
        </div>
      )}

      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: 'flex',
          flexWrap: widget.layout === 'grid' ? 'wrap' : 'nowrap',
          alignItems: 'stretch',
          overflowX: widget.layout === 'horizontal' && !isCompactRow ? 'auto' : 'hidden',
          gap,
        }}
      >
        {items.map((item, idx) => {
          const fallbackSlot = isCompactRow
            ? '0'
            : t('dashboardExt.widgetChrome.slotFallback', { n: idx + 1, defaultValue: `格位 ${idx + 1}` });
          const rawLabel = String(item[widget.nameField] ?? fallbackSlot);
          const label = tr(rawLabel);
          const status = String(item[widget.statusField] ?? 'AVAILABLE');
          const { bg, text } = resolveSlotColors(status, widget);

          return (
            <div
              key={`${status}-${idx}-${rawLabel}`}
              style={{
                flex: isCompactRow ? '1 1 0' : undefined,
                minWidth: isCompactRow ? 12 : widget.slotWidth,
                width: isCompactRow ? undefined : widget.slotWidth,
                height: isCompactRow ? '100%' : widget.slotHeight,
                flexShrink: isCompactRow ? 1 : 0,
                borderRadius: 4,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: slotFs,
                fontWeight: isCompactRow ? 500 : 700,
                fontFamily: FONT_FAMILY_PRIMARY,
                background: bg,
                color: text,
                border: status === 'AVAILABLE' && !widget.statusColorRules?.length
                  ? '1px solid rgba(255,255,255,0.05)'
                  : 'none',
                transition: 'background 0.25s ease, color 0.25s ease',
                userSelect: 'none',
              }}
            >
              {label}
            </div>
          );
        })}

        {items.length === 0 && !sqlData.loading && !isEditPreview && (
          <div style={{ fontSize: emptyFs, color: 'rgba(255,255,255,0.2)', fontStyle: 'italic', alignSelf: 'center' }}>
            {sqlData.error
              ? t('dashboardExt.widgetChrome.loadFailed', { defaultValue: '資料載入失敗' })
              : t('dashboardExt.widgetChrome.waitingSlotData', { defaultValue: '等待格位資料…' })}
          </div>
        )}
      </div>
    </div>
    </WidgetEditPreviewOutline>
  );
}

import { useState, useMemo } from 'react';
import { Bus, ExternalLink } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ShiftListWidget } from '../types';
import { useWidgetData } from './useWidgetData';
import { useIsEditMode } from '../utils/widgetEditPreview';
import { FONT_FAMILY_PRIMARY, tokenVar } from '../../../styles/tokens';
import { translateDashboardText } from '../utils/translateDashboardDisplay';

interface ShiftRow {
  shift_key?: string;
  trip_code?: string;
  vehicle_code?: string;
  direction_label?: string;
  direction_pill_bg?: string;
  direction_pill_color?: string;
  status_label?: string;
  status_bg?: string;
  status_color?: string;
  depart_time?: string;
  end_time?: string;
  st_a?: string;
  st_b?: string;
  st_c?: string;
  segment_index?: number | string;
  segment_remain_pct?: number | string;
  route_progress?: number | string;
  maint_type_label?: string;
  maint_type_bg?: string;
  maint_type_color?: string;
  line_kind?: string;
}

function InlineRouteTrack({ row, isMainline, tr }: { row: ShiftRow; isMainline: boolean; tr: (s: string) => string }) {
  const ACTIVE_COLOR = '#2B7FFF';
  const INACTIVE_COLOR = '#3f3f46';
  const DOT_ACTIVE = '#99A1AF';

  const segIdx = Number(row.segment_index ?? 0);
  const segRemain = Number(row.segment_remain_pct ?? 100);
  const segCount = isMainline ? 2 : 1;
  const completedSegs = segIdx;
  const currentSegProgress = 1 - segRemain / 100;
  const rawPct =
    segCount > 0 ? ((completedSegs + currentSegProgress) / segCount) * 100 : Number(row.route_progress ?? 0);
  const pct = Math.min(100, Math.max(0, rawPct));

  const stations = isMainline
    ? [tr(row.st_a ?? '—'), tr(row.st_b ?? '—'), tr(row.st_c ?? '—')]
    : [tr(row.st_a ?? '—'), tr(row.st_c ?? '—')];

  const stationPcts = isMainline ? [0, 50, 100] : [0, 100];

  return (
    <div style={{ position: 'relative', width: '100%', height: 40 }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 12,
          height: 3,
          borderRadius: 2,
          backgroundColor: INACTIVE_COLOR,
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            height: '100%',
            width: `${pct}%`,
            backgroundColor: ACTIVE_COLOR,
            borderRadius: 2,
            transition: 'width 0.4s ease',
          }}
        />
      </div>

      {stations.map((name, i) => {
        const sp = stationPcts[i];
        const passed = pct >= sp;
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              top: 7,
              left: `${sp}%`,
              transform: 'translateX(-50%)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 3,
            }}
          >
            <div
              style={{
                width: 10,
                height: 10,
                borderRadius: '50%',
                backgroundColor: passed ? DOT_ACTIVE : INACTIVE_COLOR,
                border: `2px solid ${passed ? ACTIVE_COLOR : INACTIVE_COLOR}`,
                zIndex: 2,
              }}
            />
            <span
              style={{
                fontSize: 9,
                color: passed ? '#99A1AF' : '#52525C',
                fontWeight: 600,
                whiteSpace: 'nowrap',
              }}
            >
              {name}
            </span>
          </div>
        );
      })}

      <div
        style={{
          position: 'absolute',
          top: 4,
          left: `${pct}%`,
          transform: 'translateX(-50%)',
          width: 18,
          height: 18,
          borderRadius: 3,
          backgroundColor: ACTIVE_COLOR,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 3,
          color: tokenVar('text-primary'),
        }}
      >
        <Bus size={11} />
      </div>
    </div>
  );
}

function ShiftTableRow({
  row,
  isMainline,
  fontSize,
  isEven,
  tr,
  detailsText,
}: {
  row: ShiftRow;
  isMainline: boolean;
  fontSize: number;
  isEven: boolean;
  tr: (s: string) => string;
  detailsText: string;
}) {
  const fs = fontSize;
  const pillFs = Math.max(10, fs - 1);

  return (
    <tr
      style={{
        backgroundColor: isEven ? 'rgba(255,255,255,0.02)' : 'transparent',
        borderBottom: '1px solid rgba(255,255,255,0.05)',
      }}
    >
      <td style={{ padding: '6px 8px', fontSize: fs, color: '#D1D5DC', fontWeight: 600, whiteSpace: 'nowrap' }}>
        {row.trip_code ?? '—'}
      </td>

      <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>
        {isMainline ? (
          <span
            style={{
              display: 'inline-block',
              fontSize: pillFs,
              fontWeight: 600,
              borderRadius: 20,
              padding: '1px 8px',
              backgroundColor: row.direction_pill_bg ?? '#1C398E',
              color: row.direction_pill_color ?? '#8EC5FF',
            }}
          >
            {row.direction_label ? tr(row.direction_label) : '—'}
          </span>
        ) : (
          <span style={{ fontSize: fs, color: '#71717B' }}>—</span>
        )}
      </td>

      <td style={{ padding: '6px 8px', fontSize: fs, color: '#99A1AF', whiteSpace: 'nowrap' }}>
        {row.vehicle_code ?? '—'}
      </td>

      <td style={{ padding: '6px 8px', minWidth: 260 }}>
        <InlineRouteTrack row={row} isMainline={isMainline} tr={tr} />
      </td>

      <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>
        {isMainline ? (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: pillFs,
              fontWeight: 600,
              borderRadius: 6,
              padding: '2px 8px',
              backgroundColor: row.status_bg ?? '#27272a',
              color: row.status_color ?? '#99A1AF',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                backgroundColor: row.status_color ?? '#99A1AF',
                flexShrink: 0,
              }}
            />
            {row.status_label ? tr(row.status_label) : '—'}
          </span>
        ) : (
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              fontSize: pillFs,
              fontWeight: 600,
              borderRadius: 6,
              padding: '2px 8px',
              backgroundColor: row.maint_type_bg ?? '#432004',
              color: row.maint_type_color ?? '#FFB86A',
            }}
          >
            {row.maint_type_label ? tr(row.maint_type_label) : row.status_label ? tr(row.status_label) : '—'}
          </span>
        )}
      </td>

      <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>
        <span style={{ fontSize: fs, color: '#99A1AF' }}>
          {row.depart_time ?? '—'}
          {row.end_time ? (
            <span style={{ color: '#52525C', margin: '0 3px' }}>~</span>
          ) : null}
          {row.end_time ? (
            <span style={{ color: '#52525C' }}>{row.end_time}</span>
          ) : null}
        </span>
      </td>

      <td style={{ padding: '6px 8px', whiteSpace: 'nowrap' }}>
        <button
          type="button"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            fontSize: pillFs,
            color: '#2B7FFF',
            fontWeight: 600,
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: 0,
          }}
        >
          {detailsText}
          <ExternalLink size={10} />
        </button>
      </td>
    </tr>
  );
}

export function ShiftListWidgetView({ widget }: { widget: ShiftListWidget }) {
  const { t, i18n } = useTranslation();
  const isEditMode = useIsEditMode();
  const tr = (s: string) => (!isEditMode ? translateDashboardText(s, i18n.language) : s);

  const [activeTab, setActiveTab] = useState<'mainline' | 'maintenance'>(
    widget.defaultTab === 'maintenance' ? 'maintenance' : 'mainline',
  );

  const DS = widget.dataSourceId ?? 'default-internal';
  const fs = widget.fontSize ?? 12;
  const REFRESH_MODE = 'event' as const;

  const mainlineState = useWidgetData({
    dataSourceId: DS,
    sqlQuery: widget.mainlineSqlQuery,
    refreshMode: REFRESH_MODE,
  });

  const maintenanceState = useWidgetData({
    dataSourceId: DS,
    sqlQuery: widget.maintenanceSqlQuery,
    refreshMode: REFRESH_MODE,
  });

  const scheduleState = useWidgetData({
    dataSourceId: DS,
    sqlQuery: widget.currentScheduleSqlQuery,
    refreshMode: REFRESH_MODE,
  });

  const currentScheduleName = useMemo(() => {
    const row = scheduleState.data[0];
    if (!row) return '';
    return String(row.schedule_name ?? row.name ?? '');
  }, [scheduleState.data]);

  const isMainline = activeTab === 'mainline';
  const currentState = isMainline ? mainlineState : maintenanceState;
  const rows = currentState.data as ShiftRow[];

  const HEADER_COLS = (
    isMainline
      ? ['班次代號', '運行方向', '執行載具', '路線進度', '班次狀態', '發車時間（預計/實際）', '']
      : ['班次代號', '整備類型', '執行載具', '路線進度', '班次狀態', '發車時間（預計/實際）', '']
  ).map((col) => (col ? translateDashboardText(col, i18n.language) : ''));

  const TAB_UNDERLINE = '2px solid #2B7FFF';
  const detailsText = t('dashboardExt.widgetChrome.viewDetails', { defaultValue: '查看詳情' });

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        backgroundColor: widget.backgroundColor ?? 'transparent',
        borderRadius: widget.borderRadius ?? 8,
        overflow: 'hidden',
        fontFamily: FONT_FAMILY_PRIMARY,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          flexShrink: 0,
          padding: '0 8px',
          backgroundColor: 'rgba(255,255,255,0.02)',
        }}
      >
        <div style={{ display: 'flex', gap: 0 }}>
          {(['mainline', 'maintenance'] as const).map((tab) => {
            const rawTabLabel = tab === 'mainline' ? '正線班次' : '整備班次';
            const label = translateDashboardText(rawTabLabel, i18n.language);
            const isActive = activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                style={{
                  padding: '10px 16px',
                  fontSize: fs + 1,
                  fontWeight: isActive ? 600 : 400,
                  color: isActive ? '#2B7FFF' : '#71717B',
                  background: 'none',
                  border: 'none',
                  borderBottom: isActive ? TAB_UNDERLINE : '2px solid transparent',
                  cursor: 'pointer',
                  transition: 'color 0.15s, border-color 0.15s',
                  marginBottom: -1,
                  whiteSpace: 'nowrap',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingRight: 4 }}>
          <span style={{ fontSize: fs - 1, color: '#52525C', whiteSpace: 'nowrap' }}>
            {t('dashboardExt.widgetChrome.currentSchedule', { defaultValue: '目前班表' })}
          </span>
          {currentScheduleName ? (
            <span
              style={{
                fontSize: fs - 1,
                color: '#99A1AF',
                backgroundColor: 'rgba(255,255,255,0.06)',
                borderRadius: 4,
                padding: '2px 8px',
                border: '1px solid rgba(255,255,255,0.1)',
                whiteSpace: 'nowrap',
              }}
            >
              {tr(currentScheduleName)}
            </span>
          ) : (
            <span
              style={{
                display: 'inline-block',
                width: 120,
                height: 20,
                borderRadius: 4,
                backgroundColor: 'rgba(255,255,255,0.06)',
              }}
            />
          )}
        </div>
      </div>

      <div style={{ flex: 1, overflow: 'auto' }}>
        {currentState.loading && rows.length === 0 ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: '100%',
              color: '#52525C',
              fontSize: fs,
            }}
          >
            {t('dashboardExt.widgetChrome.loading', { defaultValue: '載入中…' })}
          </div>
        ) : rows.length === 0 && !isEditMode ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: '100%',
              color: '#52525C',
              fontSize: fs,
            }}
          >
            {isMainline
              ? t('dashboardExt.widgetChrome.noMainlineTrips', { defaultValue: '暫無正線班次' })
              : t('dashboardExt.widgetChrome.noMaintTrips', { defaultValue: '暫無整備班次' })}
          </div>
        ) : (
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              tableLayout: 'auto',
            }}
          >
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                {HEADER_COLS.map((col, i) => (
                  <th
                    key={i}
                    style={{
                      padding: '6px 8px',
                      textAlign: 'left',
                      fontSize: fs - 1,
                      color: '#52525C',
                      fontWeight: 500,
                      whiteSpace: 'nowrap',
                      userSelect: 'none',
                    }}
                  >
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && isEditMode
                ? Array.from({ length: 3 }).map((_, i) => (
                    <tr
                      key={`placeholder-${i}`}
                      style={{
                        borderBottom: '1px solid rgba(255,255,255,0.05)',
                        opacity: 0.3,
                      }}
                    >
                      {HEADER_COLS.map((_, j) => (
                        <td key={j} style={{ padding: '8px 8px' }}>
                          <div
                            style={{
                              height: 14,
                              borderRadius: 4,
                              backgroundColor: 'rgba(255,255,255,0.08)',
                              width: j === 3 ? 260 : j === 0 ? 60 : 80,
                            }}
                          />
                        </td>
                      ))}
                    </tr>
                  ))
                : rows.map((row, i) => (
                    <ShiftTableRow
                      key={row.shift_key ?? `row-${i}`}
                      row={row}
                      isMainline={isMainline}
                      fontSize={fs}
                      isEven={i % 2 === 0}
                      tr={tr}
                      detailsText={detailsText}
                    />
                  ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

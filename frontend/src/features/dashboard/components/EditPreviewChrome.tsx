import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FONT_FAMILY_PRIMARY } from '../../../styles/tokens';
import { translateDashboardText } from '../utils/translateDashboardDisplay';

export const editPreviewTextStyle: CSSProperties = {
  opacity: 0.82,
  fontStyle: 'italic',
};

const outlineStyle: CSSProperties = {
  position: 'absolute',
  inset: 0,
  border: '1px dashed rgba(173, 70, 255, 0.45)',
  borderRadius: 4,
  background: 'rgba(142, 81, 255, 0.04)',
  pointerEvents: 'none',
  zIndex: 8,
  boxSizing: 'border-box',
};

const PREVIEW_BADGE_EN: Record<string, string> = {
  'KPI 預覽': 'KPI Preview',
  '儀表預覽': 'Gauge Preview',
  '進度預覽': 'Progress Preview',
  '狀態預覽': 'Status Preview',
  '折線圖預覽': 'Line Chart Preview',
  '長條圖預覽': 'Bar Chart Preview',
  '資料表預覽': 'Table Preview',
  '分布預覽': 'Distribution Preview',
  '格位預覽': 'Slot Grid Preview',
  '整備分佈預覽': 'Maintenance Dist. Preview',
  '空狀態預覽': 'Empty State Preview',
  '路線進度預覽': 'Route Progress Preview',
  '遙測卡預覽': 'Telemetry Card Preview',
  '圖台預覽': 'Map Preview',
  '圖片占位': 'Image Placeholder',
  '預覽': 'Preview',
};

function localizePreviewLabel(label: string | undefined, lang: string): string | undefined {
  if (!label || !lang.toLowerCase().startsWith('en')) return label;
  const trimmed = label.trim();
  if (PREVIEW_BADGE_EN[trimmed]) return PREVIEW_BADGE_EN[trimmed];
  const m = /^無資料\s*·\s*(.+)$/.exec(trimmed);
  if (m) return `No Data · ${translateDashboardText(m[1], lang)}`;
  return translateDashboardText(label, lang);
}

/** 編輯模式：無資料時的虛線外框 + 角標 */
export function WidgetEditPreviewOutline({
  active,
  label,
  children,
}: {
  active?: boolean;
  label?: string;
  children: ReactNode;
}) {
  const { i18n } = useTranslation();
  if (!active) return <>{children}</>;
  const displayLabel = localizePreviewLabel(label, i18n.language);
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {children}
      <div style={outlineStyle}>
        {displayLabel && (
          <span
            style={{
              position: 'absolute',
              top: 3,
              left: 5,
              fontSize: 9,
              fontFamily: FONT_FAMILY_PRIMARY,
              fontWeight: 700,
              color: 'rgba(196, 180, 255, 0.95)',
              letterSpacing: '0.03em',
            }}
          >
            {displayLabel}
          </span>
        )}
      </div>
    </div>
  );
}

/** 折線／長條圖編輯預覽骨架 */
export function ChartEditSkeleton({ label, variant = 'line' }: { label: string; variant?: 'line' | 'bar' }) {
  const { i18n } = useTranslation();
  const displayLabel = localizePreviewLabel(label, i18n.language);
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        padding: 12,
        boxSizing: 'border-box',
      }}
    >
      <svg width="100%" height="60%" viewBox="0 0 200 80" preserveAspectRatio="none" style={{ opacity: 0.35 }}>
        {variant === 'bar' ? (
          <>
            <rect x="20" y="40" width="24" height="35" fill="#FD9A00" rx="2" />
            <rect x="56" y="25" width="24" height="50" fill="#FFBA00" rx="2" />
            <rect x="92" y="15" width="24" height="60" fill="#FD9A00" rx="2" />
            <rect x="128" y="30" width="24" height="45" fill="#E17100" rx="2" />
            <rect x="164" y="20" width="24" height="55" fill="#FFBA00" rx="2" />
          </>
        ) : (
          <polyline
            points="0,60 40,45 80,50 120,20 160,35 200,10"
            fill="none"
            stroke="#00B8DB"
            strokeWidth="2.5"
          />
        )}
        <line x1="0" y1="75" x2="200" y2="75" stroke="rgba(144, 161, 185, 0.3)" strokeWidth="1" />
      </svg>
      <span style={{ fontSize: 10, color: 'rgba(196, 180, 255, 0.85)', fontFamily: FONT_FAMILY_PRIMARY, fontStyle: 'italic' }}>
        {displayLabel}
      </span>
    </div>
  );
}

import { useState, useEffect } from 'react';
import type { ClockWidget } from '../types';
import { clockStatusLabel, useOperatingClock } from '../utils/operatingClock';
import { useTranslation } from 'react-i18next';
import { FONT_FAMILY_PRIMARY } from '../../../styles/tokens';
import { wallClock } from '../../../lib/systemTime';
import { translateDashboardText } from '../utils/translateDashboardDisplay';
import { useIsEditMode } from '../utils/widgetEditPreview';

function formatDate(date: Date, fmt: string): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  if (fmt === 'MM/DD/YYYY') return `${m}/${d}/${y}`;
  if (fmt === 'DD/MM/YYYY') return `${d}/${m}/${y}`;
  return `${y}-${m}-${d}`;
}

/**
 * 時鐘顯示營運時間：正式營運就是實際時間；執行端加速重播時顯示重播到的營運時刻，
 * 日期與時間仍使用同一個營運時鐘。日期旁一個短狀態（即時／重播暫停／重播失聯…），
 * 停在過去的時刻時看得出原因。
 */
export function ClockWidgetView({ widget }: { widget: ClockWidget }) {
  const clock = useOperatingClock();
  const isEditMode = useIsEditMode();
  const { t, i18n } = useTranslation();
  const [now, setNow] = useState(() => wallClock(clock.operatingNow()));

  useEffect(() => {
    setNow(wallClock(clock.operatingNow()));
    const step = clock.advancing ? 200 : 1000;
    const timer = setInterval(() => setNow(wallClock(clock.operatingNow())), step);
    return () => clearInterval(timer);
  }, [clock]);

  const h = now.getHours();
  const m = now.getMinutes();
  const s = now.getSeconds();

  let timeStr: string;
  if (widget.format === '12h') {
    const h12 = h % 12 || 12;
    const clockText = widget.showSeconds
      ? `${String(h12).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`
      : `${String(h12).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
    const period = h >= 12 ? t('common.pm') : t('common.am');
    // 中文介面寫「上午／下午」放在前面，英文才用 AM／PM（BUG-032）
    timeStr = i18n.language.startsWith('en')
      ? `${clockText} ${period}`
      : `${period} ${clockText}`;
  } else {
    timeStr = widget.showSeconds
      ? `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`
      : `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
  }

  const dateStr = formatDate(now, widget.dateFormat);
  const status = clockStatusLabel(clock);
  const statusText = status
    ? (!isEditMode ? translateDashboardText(status.text, i18n.language) : status.text)
    : '';

  return (
    <div style={{
      width: '100%', height: '100%',
      display: 'flex', flexDirection: 'column',
      alignItems: 'center', justifyContent: 'center',
      gap: 2, padding: 4, boxSizing: 'border-box',
      overflow: 'hidden',
    }}>
      <div style={{
        fontSize: widget.fontSize,
        color: widget.color,
        fontFamily: widget.fontFamily || FONT_FAMILY_PRIMARY,
        fontWeight: 700,
        letterSpacing: '0.02em',
        lineHeight: 1.1,
        whiteSpace: 'nowrap',
      }}>
        {timeStr}
      </div>
      {widget.showDate && (
        <div style={{
          fontSize: widget.dateFontSize,
          color: widget.dateColor,
          fontFamily: widget.fontFamily || FONT_FAMILY_PRIMARY,
          letterSpacing: '0.05em',
        }}>
          {dateStr}
          {status ? (
            <span style={{ marginLeft: '0.6em', color: '#FF8904' }} data-clock-status={status.tone}>{statusText}</span>
          ) : null}
        </div>
      )}
    </div>
  );
}

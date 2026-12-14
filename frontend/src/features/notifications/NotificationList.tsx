import { AlertTriangle, CircleAlert, Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { wallClock } from '../../lib/systemTime';
import type { NotificationItem, NotificationLevel } from './useNotifications';

const LEVEL_STYLE: Record<NotificationLevel, { icon: typeof Info; className: string }> = {
  ERROR: { icon: CircleAlert, className: 'text-status-error' },
  WARNING: { icon: AlertTriangle, className: 'text-status-warning' },
  INFO: { icon: Info, className: 'text-status-info' },
};

const pad2 = (n: number) => String(n).padStart(2, '0');

function timeLabel(ms: number): string {
  const date = wallClock(ms);
  const now = wallClock(Date.now());
  const sameDay =
    now.getFullYear() === date.getFullYear() &&
    now.getMonth() === date.getMonth() &&
    now.getDate() === date.getDate();
  const hhmm = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  return sameDay ? hhmm : `${pad2(date.getMonth() + 1)}/${pad2(date.getDate())} ${hhmm}`;
}

const NOTIFICATION_TITLE_EN: Record<string, string> = {
  班次故障: 'Trip faulted',
  逾時結案: 'Expired unstarted',
  逾時未執行: 'Expired unstarted',
  班次未開始: 'Trip not started',
  過時未開始: 'Overdue to start',
  班次晚開始: 'Trip started late',
  晚開始: 'Started late',
  班次超時: 'Trip overrun',
  超時: 'Overrun',
  執行車輛不符: 'Vehicle mismatch',
  車輛不符: 'Vehicle mismatch',
  計畫外訂單: 'Unplanned order',
  班次已取消: 'Trip cancelled',
  車輛通訊中斷: 'Vehicle communication lost',
};

function localizeNotificationTitle(title: string, isEn: boolean): string {
  if (!isEn) return title;
  if (NOTIFICATION_TITLE_EN[title]) return NOTIFICATION_TITLE_EN[title];
  let out = title;
  for (const [zh, en] of Object.entries(NOTIFICATION_TITLE_EN)) {
    if (out.includes(zh)) out = out.replace(zh, en);
  }
  return out;
}

function localizeNotificationMessage(msg: string, isEn: boolean): string {
  if (!isEn) return msg;
  const m = msg.match(/^車輛\s+([^，]+)，班次\s+([^，。]+)(?:，計畫\s+([0-9:]+)\s+開始)?。詳見車輛運行班表。$/);
  if (m) {
    const [, veh, trip, start] = m;
    return `Vehicle ${veh}, trip ${trip}${start ? `, planned start ${start}` : ''}. See Vehicle Run Schedule.`;
  }
  const comm = msg.match(/^車輛通訊中斷：(\d+)\s*秒沒有收到心跳$/);
  if (comm) return `Vehicle communication lost: no heartbeat for ${comm[1]}s`;
  return msg;
}

/** 頁首通知面板的清單：未讀在左側有色點，點一則標示已讀 */
export function NotificationList({
  items,
  error,
  emptyText,
  onRead,
}: {
  items: NotificationItem[];
  error: string;
  emptyText: string;
  onRead: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const isEn = i18n.language.startsWith('en');
  if (error && items.length === 0) {
    return <p className="px-6 py-8 text-center text-body-s text-status-error">{error}</p>;
  }
  if (items.length === 0) {
    return <p className="px-6 pt-8 pb-8 text-center text-body-s text-text-tertiary">{emptyText}</p>;
  }
  return (
    <ul className="max-h-120 overflow-y-auto border-t border-border-quaternary">
      {items.map((item) => {
        const { icon: Icon, className } = LEVEL_STYLE[item.level] ?? LEVEL_STYLE.INFO;
        return (
          <li key={item.id} className="border-b border-border-quaternary last:border-b-0">
            <button
              type="button"
              onClick={() => (item.read ? undefined : onRead(item.id))}
              className="flex w-full items-start gap-3 px-6 py-3 text-left hover:bg-surface-secondary"
            >
              <Icon className={`mt-0.5 size-4 shrink-0 ${className}`} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${item.read ? 'text-body-s text-text-secondary' : 'text-body-s-bold text-text-primary'}`}>
                  {localizeNotificationTitle(item.title, isEn)}
                </span>
                <span className="mt-0.5 block text-body-xs text-text-tertiary">
                  {localizeNotificationMessage(item.message, isEn)}
                </span>
                <span className="mt-1 block text-caption-2 text-text-quaternary">{timeLabel(item.created_at)}</span>
              </span>
              {item.read ? null : <span className="mt-1.5 size-2 shrink-0 rounded-full bg-status-error" aria-label={t('appShell.notifications.unread')} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

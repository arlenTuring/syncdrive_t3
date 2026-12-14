import { useCallback, useEffect, useState } from 'react';
import i18n from '../../i18n';

export type NotificationLevel = 'INFO' | 'WARNING' | 'ERROR';

export type NotificationItem = {
  id: string;
  level: NotificationLevel;
  title: string;
  message: string;
  source_module: string | null;
  created_at: number;
  read: boolean;
};

type NotificationList = { items: NotificationItem[]; unread: number };

const BASE = '/syncdrive-api/notifications';
const POLL_MS = 15_000;

async function readList(response: Response): Promise<NotificationList> {
  if (!response.ok) throw new Error(i18n.t('appShell.notifications.loadFailedStatus', { status: response.status }));
  return (await response.json()) as NotificationList;
}

/** 頁首通知（BUG-062）：登入後每 15 秒更新一次 */
export function useNotifications(enabled: boolean) {
  const [state, setState] = useState<NotificationList>({ items: [], unread: 0 });
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!enabled) return;
    try {
      setState(await readList(await fetch(`${BASE}?limit=50`, { credentials: 'include' })));
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : i18n.t('appShell.notifications.loadFailed'));
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setState({ items: [], unread: 0 });
      return;
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [enabled, refresh]);

  const markRead = useCallback(async (ids?: string[]) => {
    try {
      const response = await fetch(`${BASE}/read`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(ids ? { ids } : {}),
      });
      setState(await readList(response));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : i18n.t('appShell.notifications.markReadFailed'));
    }
  }, []);

  return { ...state, error, refresh, markRead };
}

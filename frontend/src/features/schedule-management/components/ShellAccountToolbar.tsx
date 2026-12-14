import {
  Bell,
  ChevronDown,
  LogOut,
  Settings,
  User,
  X,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../../components/ensureAuthLogsI18n';
import {
  isAppLocale,
  localeToolbarCode,
  nextAppLocale,
  writeUserLocaleOverride,
  type AppLocale,
} from '../../../i18n/localePreference';
import { useAuth } from '../../access-control/AuthContext';
import { translateAccountDisplayName, translateRoleName } from '../../access-control/translateAccessDisplay';
import { NotificationList } from '../../notifications/NotificationList';
import { useNotifications } from '../../notifications/useNotifications';
import { Button, HeaderAvatar, HeaderDivider, HeaderIconButton, IconButton } from '../../../components/ui';

type ShellAccountToolbarProps = {
  onOpenSystemFoundation: () => void;
};

export function ShellAccountToolbar({
  onOpenSystemFoundation,
}: ShellAccountToolbarProps) {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const notifications = useNotifications(Boolean(auth.user));
  const notificationCount = notifications.unread;
  const [openPanel, setOpenPanel] = useState<'account' | 'notifications' | null>(null);
  const settingsOpen = openPanel === 'account';
  const notificationsOpen = openPanel === 'notifications';
  const setSettingsOpen = (open: boolean | ((prev: boolean) => boolean)) => {
    setOpenPanel((prev) => {
      const next = typeof open === 'function' ? open(prev === 'account') : open;
      return next ? 'account' : prev === 'account' ? null : prev;
    });
  };
  const panelId = useId();
  const notificationsPanelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const currentLocale: AppLocale = isAppLocale(i18n.language)
    ? i18n.language
    : 'zh-TW';

  useEffect(() => {
    if (!openPanel) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenPanel(null);
    };
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpenPanel(null);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointer);
    };
  }, [openPanel]);

  const cycleLocale = () => {
    const next = nextAppLocale(currentLocale);
    writeUserLocaleOverride(next);
    void i18n.changeLanguage(next);
  };

  const displayUserName = auth.user
    ? translateAccountDisplayName(auth.user.display_name, i18n.language)
    : null;

  return (
    <>
      {/* Header 規格 Web-Header 右側：語言、通知、使用者、設定，間距 16、分隔線 1×20 */}
      <div ref={rootRef} className="t3-header__actions relative gap-4">
        <button type="button" className="t3-header__button t3-header__button--standard" onClick={cycleLocale} title={t('shell.language')} aria-label={t('shell.language')}>{localeToolbarCode(currentLocale)}</button>
        <HeaderDivider />
        <HeaderAvatar
          label={t('shell.notificationsCount', { count: notificationCount })}
          icon={<Bell />}
          badge={notificationCount > 0 ? (notificationCount > 99 ? '99+' : notificationCount) : undefined}
          // deploy.html：點鈴鐺一定開通知面板；0 則也要開，顯示空狀態（雙環境比對 D11-1）
          onPress={() => setOpenPanel((prev) => (prev === 'notifications' ? null : 'notifications'))}
          expanded={notificationsOpen}
          controls={notificationsPanelId}
        />
        <HeaderDivider />
        <button
          type="button"
          onClick={() => setSettingsOpen((open) => !open)}
          aria-expanded={settingsOpen}
          aria-controls={panelId}
          className="t3-header__user"
          aria-label={displayUserName ? t('authAccess.shell.loginAccountAria', { name: displayUserName }) : t('authAccess.shell.login')}
        >
          <span className="t3-header__user-info">
            <span className="t3-header__avatar" aria-hidden><User /></span>
            <span className="max-w-[7rem] truncate">
              {auth.loading ? t('authAccess.shell.loadingUser') : displayUserName ?? t('authAccess.shell.login')}
            </span>
          </span>
          <span className="t3-header__user-arrow" aria-hidden><ChevronDown /></span>
        </button>
        {/* 沒有系統基礎模組權限的帳號（例如廠商）看不到齒輪，不是點了才說權限不足 */}
        {auth.can('system.health.view') ? (
        <>
        <HeaderDivider />
        <HeaderIconButton settings label={t('shell.settings')} icon={<Settings />} onPress={() => {
          setSettingsOpen(false);
          onOpenSystemFoundation();
        }} />
        </>
        ) : null}

        {notificationsOpen ? (
          // 照 deploy.html 通知面板（.ntp）：寬 432、圓角 20、標題列「鈴鐺＋通知｜全部標示已讀」、空的時候「目前沒有通知」。
          // 來源：車輛運行班表的執行偏差、車端嚴重事件（後端 NotificationService）。原型底部的「查看所有通知」還沒有對應頁面，先不放。
          <div id={notificationsPanelId} role="dialog" aria-label={t('shell.notifications')} className="absolute right-0 top-[calc(100%+14px)] z-50 flex w-108 max-w-[calc(100vw-16px)] flex-col overflow-hidden rounded-[20px] bg-surface-popup shadow-2xl shadow-black-50">
            <div className="flex min-h-14.5 items-center gap-2 px-6 py-3">
              <h2 className="flex flex-1 items-center gap-2 text-body-m text-text-primary">
                <Bell className="size-4.5 text-text-secondary" aria-hidden />
                {t('shell.notifications')}
              </h2>
              <Button variant="text" disabled={notificationCount === 0} onPress={() => void notifications.markRead()}>{t('shell.markAllRead')}</Button>
            </div>
            <NotificationList
              items={notifications.items}
              error={notifications.error}
              emptyText={t('shell.notificationsEmpty')}
              onRead={(id) => void notifications.markRead([id])}
            />
          </div>
        ) : null}

        {settingsOpen && auth.user ? (
          <div id={panelId} role="dialog" aria-label={t('authAccess.shell.accountInfo')} className="absolute right-0 top-[calc(100%+10px)] z-50 w-80 overflow-hidden rounded-xl border border-border-quaternary bg-surface-popup shadow-2xl shadow-black-50">
            <div className="flex items-center justify-between border-b border-border-quaternary px-4 py-3">
              <h2 className="text-body-m-bold text-text-primary">{t('authAccess.shell.accountInfo')}</h2>
              <IconButton size="small" hierarchy="subordinate" variant="standard" label={t('authAccess.shell.close')} icon={<X />} onPress={() => setSettingsOpen(false)} />
            </div>
            <div className="space-y-4 px-4 py-4">
              <div className="rounded-xl bg-surface-primary p-3">
                <div className="font-medium text-text-primary">{displayUserName}</div>
                <div className="text-body-s text-text-quaternary">{auth.user.account_name}</div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {auth.user.roles.map((role) => <span key={role.id} className="rounded bg-link-standard-hover px-2 py-0.5 text-body-xs">{translateRoleName(role.name, role.code, i18n.language)}</span>)}
                </div>
              </div>
              <Button hierarchy="subordinate" variant="outlined" block leadingIcon={<LogOut />} onPress={() => { setSettingsOpen(false); void auth.logout(); }}>
                {t('authAccess.shell.logout')}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}

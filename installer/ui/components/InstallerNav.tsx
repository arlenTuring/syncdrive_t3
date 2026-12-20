import { Badge, SegmentedControl } from '@ui';
import {
  BookOpen,
  Bot,
  ChevronDown,
  ChevronUp,
  Cpu,
  Database,
  PackageOpen,
  PanelLeftClose,
  PanelLeftOpen,
  ServerCrash,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { DangerKind } from '../pages/DangerPage';

export type InstallerPage = 'host' | 'install' | 'simulator' | 'check' | 'guide' | `delete-${DangerKind}`;

interface Item {
  id: InstallerPage;
  icon: ReactNode;
  label: string;
  badge?: ReactNode;
}

/**
 * 左側抽屜：沿用主系統側欄（design-specs/t3-navigation-style-spec.md，.t3-nav）。
 * 「系統刪除」是可展開的群組，其餘是單頁。
 */
export function InstallerNav({
  page,
  onSelect,
  showSimulator,
  locale,
  onLocale,
  version,
  badges,
  bootStatus,
}: {
  page: InstallerPage;
  onSelect: (p: InstallerPage) => void;
  showSimulator: boolean;
  locale: string;
  onLocale: (l: string) => void;
  version?: string;
  badges?: Partial<Record<InstallerPage, ReactNode>>;
  /** 登入後那一次開機檢查的結果，放在側欄底部 */
  bootStatus?: { tone: 'success' | 'warning' | 'neutral'; label: string; detail?: string[] };
}) {
  const { t } = useTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const inDelete = page.startsWith('delete-');
  const [deleteOpen, setDeleteOpen] = useState(inDelete);
  const open = deleteOpen || inDelete;

  const main: Item[] = [
    { id: 'install', icon: <PackageOpen />, label: t('nav.install') },
    ...(showSimulator ? [{ id: 'simulator' as const, icon: <Bot />, label: t('nav.simulator') }] : []),
    { id: 'check', icon: <Stethoscope />, label: t('nav.check') },
    { id: 'guide', icon: <BookOpen />, label: t('nav.guide') },
  ];
  const deletes: Item[] = [
    { id: 'delete-system', icon: <ServerCrash />, label: t('nav.delete.system') },
    { id: 'delete-simulator', icon: <Bot />, label: t('nav.delete.simulator') },
    { id: 'delete-database', icon: <Database />, label: t('nav.delete.database') },
  ];

  const item = (it: Item, sub = false) => (
    <button
      key={it.id}
      type="button"
      className={`t3-nav__item${sub && !collapsed ? ' t3-nav__item--sub' : ''}`}
      data-state={page === it.id ? 'on' : 'off'}
      aria-current={page === it.id ? 'page' : undefined}
      title={collapsed ? it.label : undefined}
      onClick={() => onSelect(it.id)}
    >
      {!sub || collapsed ? <span className="t3-nav__icon">{it.icon}</span> : null}
      {collapsed ? null : <span className="t3-nav__label">{it.label}</span>}
      {collapsed ? null : (badges?.[it.id] ?? null)}
    </button>
  );

  return (
    <nav className="t3-nav installer-nav" data-collapsed={collapsed} aria-label={t('app.title')}>
      <div className="t3-nav__top">
        <div className="t3-nav__logo-row">
          {collapsed ? null : (
            <span className="t3-nav__brand">
              <img src="/logo.svg" alt="" width={32} height={32} className="installer-logo" />
              <span className="flex flex-col">
                <span className="text-body-m-bold text-text-primary">{t('app.navTitle')}</span>
                {version ? <span className="installer-data text-body-xs text-text-tertiary">v{version}</span> : null}
              </span>
            </span>
          )}
          <button
            type="button"
            className="t3-nav__toggle"
            aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </button>
        </div>
      </div>
      <div className="t3-nav__menu">
        <div className="t3-nav__scroll">
          {main.map((it) => item(it))}
          <div className="installer-nav-gap" />
          <button
            type="button"
            className="t3-nav__item"
            data-state={inDelete ? (open ? 'on-open' : 'on-close') : open ? 'off-open' : 'off-close'}
            aria-expanded={open}
            title={collapsed ? t('nav.delete.group') : undefined}
            onClick={() => (collapsed ? onSelect('delete-system') : setDeleteOpen(!open))}
          >
            <span className="t3-nav__icon"><Trash2 /></span>
            {collapsed ? null : (
              <>
                <span className="t3-nav__label">{t('nav.delete.group')}</span>
                <span className="t3-nav__arrow">{open ? <ChevronUp /> : <ChevronDown />}</span>
              </>
            )}
          </button>
          {open && !collapsed ? deletes.map((it) => item(it, true)) : null}
          {item({ id: 'host', icon: <Cpu />, label: t('nav.host') })}
        </div>
      </div>
      {collapsed ? null : (
        <div className="installer-nav-foot">
          {bootStatus ? (
            <div className="installer-nav-boot">
              <Badge tone={bootStatus.tone} size="md" dot>
                {bootStatus.label}
              </Badge>
              {bootStatus.detail?.map((line) => (
                <span key={line} className="installer-data text-body-xs text-text-tertiary">
                  {line}
                </span>
              ))}
            </div>
          ) : null}
          <SegmentedControl
            label="Language"
            value={locale}
            onChange={onLocale}
            options={[
              { id: 'zh-TW', label: t('app.langZh') },
              { id: 'en-US', label: t('app.langEn') },
            ]}
          />
        </div>
      )}
    </nav>
  );
}

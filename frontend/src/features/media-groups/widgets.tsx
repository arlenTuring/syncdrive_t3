import { FileAudio, FileImage, FileText, FileVideo } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Checkbox as UiCheckbox, Pagination as UiPagination } from '../../components/ui';
import { ensureMediaVideoLocales, type MediaType } from '../media-content/api';

ensureMediaVideoLocales();

export function TypeBadge({ type }: { type: MediaType | null }) {
  const { t } = useTranslation();
  const Icon = type === 'audio' ? FileAudio : type === 'image' ? FileImage : type === 'video' ? FileVideo : FileText;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg bg-link-standard-hover px-3 py-1 text-body-s text-text-primary">
      <Icon className="size-4" aria-hidden />
      {type ? t(`mediaContent.types.${type}`) : t('mediaContent.types.unset')}
    </span>
  );
}

/**
 * 媒體頁的勾選框＝系統 Checkbox（保留舊的參數：onChange 不帶值、indeterminate 表示部分勾選）。
 * 新程式直接用 components/ui 的 Checkbox。
 */
export function Checkbox({ checked, disabled, onChange, label, indeterminate = false }: { checked: boolean; disabled?: boolean; onChange: () => void; label: string; indeterminate?: boolean }) {
  return <UiCheckbox checked={indeterminate && !checked ? 'mixed' : checked} disabled={disabled} aria-label={label} onCheckedChange={() => onChange()} />;
}

/** 數字頁碼＝系統 Pagination（保留舊名稱，新程式直接用 components/ui 的 Pagination） */
export function Pagination(props: { page: number; total: number; pageSize: number; onChange: (page: number) => void }) {
  return <UiPagination className="pt-5" {...props} />;
}

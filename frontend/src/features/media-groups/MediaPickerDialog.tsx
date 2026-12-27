import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, formatMemberUnavailable, type Candidate } from './api';
import { Dialog, ErrorLine, GhostButton, PrimaryButton } from './dialogs';
import { EMPTY_SELECTION, pageState, toggle, togglePage, type PageItem } from './selection';
import { Checkbox, Pagination, TypeBadge } from './widgets';
import { useAutoApply } from '../../lib/useAutoApply';
import { Button, fieldClass, cn } from '../../components/ui';

export type PickerItem = Omit<Candidate, 'in_group'> & { included: boolean };
export type PickerPage = { items: PickerItem[]; total: number; pageSize: number };

/**
 * 單一媒體多選（媒體分組與媒體排程共用）：只列 kind=media 的媒體，已在清單內的標「已加入」、
 * 無法播放的標原因，兩者都不能勾。暫選以媒體 ID 記，翻頁、搜尋都保留；送出順序＝第一次勾選的順序。
 */
export function MediaPickerDialog({
  load,
  onConfirm,
  onClose,
  maxSelect,
  limitHint,
  targetLabel,
  reloadKey,
}: {
  load: (query: { keyword: string; page: number }, signal: AbortSignal) => Promise<PickerPage>;
  /** 丟出錯誤＝失敗（保留選取並顯示原因）；409 會提示重新取得清單 */
  onConfirm: (ids: string[], names: string[]) => Promise<void>;
  onClose: () => void;
  maxSelect: number;
  limitHint: string;
  /** 加到哪裡（提示文字用，例如「分組」「播放清單」） */
  targetLabel: string;
  reloadKey?: unknown;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<PickerPage | null>(null);
  const [loadError, setLoadError] = useState('');
  const [selection, setSelection] = useState(EMPTY_SELECTION);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void load({ keyword, page }, controller.signal)
      .then((next) => {
        if (page > 1 && next.total <= (page - 1) * next.pageSize) setPage(Math.max(1, Math.ceil(next.total / next.pageSize)));
        else {
          setLoadError('');
          setData(next);
          // 重新取得後已加入或已無法加入的項目，從暫選中拿掉（不會被送出）
          const blocked = new Set(next.items.filter((item) => item.included || !item.available).map((item) => item.id));
          setSelection((current) => (current.order.some((id) => blocked.has(id)) ? { order: current.order.filter((id) => !blocked.has(id)), names: current.names } : current));
        }
      })
      .catch((reason: Error) => {
        if (!controller.signal.aborted) setLoadError(reason.message);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load 由呼叫端提供，依查詢條件與 reloadKey 重新取得
  }, [keyword, page, reload, reloadKey]);

  const items: PageItem[] = useMemo(
    () => (data?.items ?? []).map((item) => ({ id: item.id, name: item.name ?? item.id, selectable: !item.included && item.available })),
    [data],
  );
  const header = pageState(selection, items);
  const count = selection.order.length;
  const overLimit = count > maxSelect;

  const submit = async () => {
    if (!count || overLimit || saving) return;
    setSaving(true);
    setError('');
    try {
      await onConfirm(selection.order, selection.order.map((id) => selection.names[id]));
    } catch (reason) {
      setError((reason as Error).message);
      if (reason instanceof ApiError && reason.status === 409) setNeedsRefresh(true);
      setSaving(false);
    }
  };
  useAutoApply(() => {
    setPage(1);
    setKeyword(draft.trim());
  }, draft.trim());

  const selectedNames = selection.order.map((id) => selection.names[id]).join(t('common.listSeparator'));

  return (
    <Dialog
      title={t('mediaGroups.pickerTitle')}
      width="max-w-3xl"
      onClose={saving ? undefined : onClose}
      footer={
        <>
          <span className="mr-auto self-center text-body-s text-text-tertiary" aria-live="polite">
            {count ? t('mediaGroups.selectedCountWithNames', { count, names: selectedNames }) : t('mediaGroups.selectedCount', { count })}
          </span>
          <GhostButton onClick={onClose} disabled={saving}>{t('mediaGroups.cancel')}</GhostButton>
          <PrimaryButton disabled={!count || overLimit || saving} onClick={() => void submit()}>{saving ? t('mediaGroups.adding') : t('mediaGroups.confirm')}</PrimaryButton>
        </>
      }
    >
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-text-tertiary" />
        <input
          value={draft}
          maxLength={120}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t('mediaGroups.keywordPlaceholder')}
          aria-label={t('mediaGroups.searchMediaAria')}
          className={cn(fieldClass({ size: 'md', fullWidth: true }), 'pr-4 pl-12')}
        />
      </div>
      <table className="t3-table mt-4 w-full table-fixed text-left">
        <thead className="text-text-tertiary">
          <tr className="border-b border-border-quaternary">
            <th className="w-14 py-4 pl-3">
              <Checkbox
                indeterminate={header === 'some'}
                checked={header === 'all'}
                disabled={header === 'disabled'}
                onChange={() => setSelection((current) => togglePage(current, items))}
                label={t('mediaGroups.selectAllPageAria')}
              />
            </th>
            <th className="py-4">{t('mediaGroups.mediaNameCol')}</th>
            <th className="w-32 py-4">{t('mediaGroups.fileTypeCol')}</th>
            <th className="py-4">{t('mediaGroups.fileContentCol')}</th>
          </tr>
        </thead>
        <tbody>
          {(data?.items ?? []).map((item) => {
            const selectable = !item.included && item.available;
            const checked = selection.order.includes(item.id);
            return (
              <tr key={item.id} data-selected={checked || item.included ? 'true' : undefined} className="border-b border-border-quaternary">
                <td className="py-4 pl-3">
                  <Checkbox
                    checked={checked || item.included}
                    disabled={!selectable}
                    onChange={() => setSelection((current) => toggle(current, { id: item.id, name: item.name ?? item.id }))}
                    label={t('mediaGroups.selectItemAria', { name: item.name ?? item.id })}
                  />
                </td>
                <td className="py-4 pr-3">
                  <div className="truncate text-text-primary">{item.name}</div>
                  {item.included ? <span className="text-body-xs text-text-theme">{t('mediaGroups.alreadyAdded')}</span> : !item.available ? <span className="text-body-xs text-status-warning">{t('mediaGroups.cannotAddReason', { reason: formatMemberUnavailable(item) })}</span> : null}
                </td>
                <td className="py-4">
                  <TypeBadge type={item.media_type} />
                </td>
                <td className="py-4 pr-2 text-text-primary">
                  <div className="truncate">{item.description || '—'}</div>
                  <div className="truncate text-body-xs text-text-quaternary">{item.media_type === 'text' ? item.text_excerpt : item.original_name}</div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {loadError ? <ErrorLine text={t('mediaGroups.mediaListLoadFailed', { error: loadError })} /> : !data ? <p className="py-10 text-center text-text-quaternary">{t('mediaGroups.loading')}</p> : !data.items.length ? <p className="py-10 text-center text-text-quaternary">{keyword ? t('mediaGroups.noMatchingMedia') : t('mediaGroups.noMediaContent')}</p> : null}
      {data && data.total > data.pageSize ? <Pagination page={page} total={data.total} pageSize={data.pageSize} onChange={setPage} /> : null}
      <p className="mt-3 text-body-xs text-text-quaternary">
        {t('mediaGroups.pickerFooterHint', { target: targetLabel, limitHint })}
      </p>
      {overLimit ? <ErrorLine text={t('mediaGroups.overLimit', { limitHint })} /> : null}
      {error ? <ErrorLine text={error} /> : null}
      {needsRefresh ? (
        <Button
          variant="text"
          className="mt-2"
          onPress={() => {
            setNeedsRefresh(false);
            setError('');
            setReload((value) => value + 1);
          }}
        >
          {t('mediaGroups.reloadKeepSelection')}
        </Button>
      ) : null}
    </Dialog>
  );
}

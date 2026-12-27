import { ChevronDown, ChevronUp, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, formatGroupUnavailable, formatMemberUnavailable, type GroupList, type MediaGroup } from '../media-groups/api';
import { Dialog, ErrorLine, GhostButton, PrimaryButton } from '../media-groups/dialogs';
import { Pagination, TypeBadge } from '../media-groups/widgets';
import { listGroupOptions } from './api';
import { useAutoApply } from '../../lib/useAutoApply';
import { IconButton, Radio, fieldClass, cn } from '../../components/ui';

/**
 * 「套用媒體分組」：搜尋、分頁、單選；展開只是查看成員，跟選取無關。
 * 空分組、成員缺失或無法播放的分組標示原因且不能套用。
 * 套用前再取一次最新資料比對版本，分組在開著對話框時被改過就提示重新確認。
 */
export function GroupPickerDialog({ onClose, onApply }: { onClose: () => void; onApply: (group: MediaGroup) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<GroupList | null>(null);
  const [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState<MediaGroup | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void listGroupOptions({ keyword, page }, controller.signal)
      .then((next) => {
        setLoadError('');
        setData(next);
      })
      .catch((reason: Error) => {
        if (!controller.signal.aborted) setLoadError(reason.message);
      });
    return () => controller.abort();
  }, [keyword, page, reload]);

  useAutoApply(() => {
    setPage(1);
    setKeyword(draft.trim());
  }, draft.trim());
  const apply = async () => {
    if (!selected || checking) return;
    setChecking(true);
    setError('');
    try {
      // 以名稱搜尋取最新的同一個分組（選項端點只給摘要，不需要分組編輯權限）
      const fresh = await listGroupOptions({ keyword: selected.name, page: 1 });
      const latest = fresh.items.find((item) => item.id === selected.id);
      if (!latest) {
        setSelected(null);
        setReload((value) => value + 1);
        throw new ApiError(t('mediaSchedules.groupDeletedOrRenamed'), 409);
      }
      if (latest.version !== selected.version) {
        setSelected(latest);
        setReload((value) => value + 1);
        throw new ApiError(t('mediaSchedules.groupModifiedReloaded'), 409);
      }
      if (!latest.playable) throw new ApiError(t('mediaSchedules.groupCannotApply', { reason: formatGroupUnavailable(latest) }), 409);
      onApply(latest);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setChecking(false);
    }
  };

  return (
    <Dialog
      title={t('mediaSchedules.applyGroupBtn')}
      width="max-w-3xl"
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto self-center text-body-s text-text-tertiary">
            {selected ? t('mediaSchedules.selectedGroupSummary', { name: selected.name, count: selected.member_count }) : t('mediaSchedules.noGroupSelected')}
          </span>
          <GhostButton onClick={onClose}>{t('mediaGroups.cancel')}</GhostButton>
          <PrimaryButton disabled={!selected || !selected.playable || checking} onClick={() => void apply()}>{checking ? t('mediaSchedules.checking') : t('mediaSchedules.applyBtn')}</PrimaryButton>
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
          aria-label={t('mediaGroups.searchGroupAria')}
          className={cn(fieldClass({ size: 'md', fullWidth: true }), 'pr-4 pl-12')}
        />
      </div>
      <div role="radiogroup" aria-label={t('mediaSchedules.mediaGroupRadioAria')} className="mt-4">
        {(data?.items ?? []).map((group) => {
          const open = expanded.has(group.id);
          return (
            <div key={group.id} className="border-b border-border-quaternary">
              <div className="flex items-center gap-3 py-3">
                <label className={`flex min-w-0 flex-1 items-center gap-3 ${group.playable ? 'cursor-pointer' : 'cursor-not-allowed opacity-60'}`}>
                  <Radio
                    name="media-group"
                    checked={selected?.id === group.id}
                    disabled={!group.playable}
                    onChange={() => setSelected(group)}
                    aria-label={t('mediaSchedules.selectGroupAria', { name: group.name })}
                  />
                  <span className="truncate text-text-primary">{group.name}</span>
                  <span className="shrink-0 text-body-s text-text-quaternary">{t('mediaSchedules.mediaCount', { count: group.member_count })}</span>
                  {!group.playable ? <span className="shrink-0 rounded bg-status-warning-light px-2 py-0.5 text-body-xs text-status-warning">{t('mediaSchedules.cannotApplyBadge', { reason: formatGroupUnavailable(group) })}</span> : null}
                </label>
                <IconButton
                  size="small"
                  hierarchy="subordinate"
                  variant="tonal"
                  onPress={() =>
                    setExpanded((current) => {
                      const next = new Set(current);
                      if (next.has(group.id)) next.delete(group.id);
                      else next.add(group.id);
                      return next;
                    })
                  }
                  aria-expanded={open}
                  label={open ? t('mediaSchedules.collapseGroupMembersAria', { name: group.name }) : t('mediaSchedules.expandGroupMembersAria', { name: group.name })}
                  icon={open ? <ChevronUp /> : <ChevronDown />}
                />
              </div>
              {open ? (
                <ol className="mb-3 space-y-1 rounded-xl bg-surface-primary px-4 py-3 text-body-s">
                  {group.members.length ? (
                    group.members.map((member, index) => (
                      <li key={member.id} className="flex items-center gap-3">
                        <span className="w-6 text-right text-text-quaternary">{index + 1}</span>
                        <span className={`min-w-0 flex-1 truncate ${member.available ? 'text-text-primary' : 'text-text-quaternary line-through'}`}>{member.name ?? t('mediaSchedules.deletedMediaPlaceholder')}</span>
                        <TypeBadge type={member.media_type} />
                        {!member.available ? <span className="text-body-xs text-status-warning">{formatMemberUnavailable(member)}</span> : null}
                      </li>
                    ))
                  ) : (
                    <li className="text-text-quaternary">{t('mediaSchedules.groupHasNoMedia')}</li>
                  )}
                </ol>
              ) : null}
            </div>
          );
        })}
      </div>
      {loadError ? <ErrorLine text={t('mediaSchedules.groupListLoadFailed', { error: loadError })} /> : !data ? <p className="py-10 text-center text-text-quaternary">{t('mediaGroups.loading')}</p> : !data.items.length ? <p className="py-10 text-center text-text-quaternary">{keyword ? t('mediaGroups.noMatch') : t('mediaGroups.empty')}</p> : null}
      {data && data.total > data.page_size ? <Pagination page={page} total={data.total} pageSize={data.page_size} onChange={setPage} /> : null}
      <p className="mt-3 text-body-xs text-text-quaternary">{t('mediaSchedules.applyCopyNote')}</p>
      {error ? <ErrorLine text={error} /> : null}
    </Dialog>
  );
}

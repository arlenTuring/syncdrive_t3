import { ArrowDownUp, ChevronDown, ChevronUp, GripVertical, Pencil, Plus, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../access-control/AuthContext';
import { subscribeDatasourceInvalidation } from '../dashboard/utils/datasourceInvalidationBus';
import { AddMediaDialog } from './AddMediaDialog';
import { ApiError, formatGroupUnavailable, formatMemberUnavailable, GROUPS_PAGE_SIZE, listGroups, removeMember, reorderMembers, type GroupList, type GroupMember, type MediaGroup } from './api';
import { DeleteGroupDialog, GroupNameDialog, Toast } from './dialogs';
import { clampPage, moveItem } from './selection';
import { Pagination, TypeBadge } from './widgets';
import { useCoalescedQuery } from '../../lib/useCoalescedQuery';
import { Button, IconButton, cn, fieldClass } from '../../components/ui';

type Notice = { text: string; tone: 'success' | 'error'; id: number };

/**
 * 媒體管理模組 → 媒體分組清單。
 *
 * 搜尋只比對分組名稱、分頁以分組為單位（同一分組的成員不會被拆到不同頁）。
 * 每個分組的展開狀態各自保留，資料刷新（自己的操作、其他人的修改通知）不會全部收合。
 */
export function MediaGroupsPage() {
  const { t } = useTranslation();
  const auth = useAuth();
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [nameDialog, setNameDialog] = useState<{ groupId?: string } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [adding, setAdding] = useState<MediaGroup | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const notify = useCallback((text: string, tone: Notice['tone'] = 'success') => setNotice({ text, tone, id: Date.now() }), []);
  const queryKey = `${keyword}|${page}|${direction}|${auth.user?.id ?? ''}`;
  const loadGroups = useCallback((signal: AbortSignal) => listGroups({ keyword, page, direction }, signal), [keyword, page, direction]);
  const query = useCoalescedQuery<GroupList>({ enabled: true, queryKey, load: loadGroups });
  const data = query.data;
  const reload = query.refresh;
  const backgroundReload = query.backgroundRefresh;
  const setQueryData = query.setData;
  useEffect(() => {
    if (!data) return;
    const fixed = clampPage(page, data.total, GROUPS_PAGE_SIZE);
    // 刪除最後一頁資料後，以後端回傳的總數修正頁碼。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (fixed !== page) setPage(fixed);
  }, [data, page]);
  // 其他頁面或其他使用者改了媒體／分組：重新取得（沿用既有失效通知，不另外輪詢）
  useEffect(() => {
    const onLocal = () => reload();
    window.addEventListener('media-library:changed', onLocal);
    const unsubscribe = subscribeDatasourceInvalidation((payload) => {
      if (payload.tags.includes('table:media_library_items')) backgroundReload();
    });
    return () => {
      window.removeEventListener('media-library:changed', onLocal);
      unsubscribe();
    };
  }, [reload, backgroundReload]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const replaceGroup = useCallback((group: MediaGroup) => {
    setQueryData((current) => ({ ...current, items: current.items.map((item) => (item.id === group.id ? group : item)) }));
  }, [setQueryData]);
  const toggleExpanded = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const search = () => {
    setPage(1);
    setKeyword(draft.trim());
  };

  return (
    <div className="flex h-full min-h-0 flex-col text-text-primary">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-quaternary" />
          <input
            value={draft}
            maxLength={120}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && search()}
            placeholder={t('mediaGroups.keywordPlaceholder')}
            aria-label={t('mediaGroups.searchGroupAria')}
            className={cn(fieldClass({ fullWidth: false }), 'w-64 pl-10')}
          />
        </div>
        <IconButton label={t('mediaGroups.searchLabel')} hierarchy="subordinate" variant="tonal" icon={<Search />} onPress={search} />
        <Button
          hierarchy="subordinate"
          variant="outlined"
          leadingIcon={<RefreshCw />}
          onPress={() => {
            setDraft('');
            setKeyword('');
            setPage(1);
            setDirection('asc');
          }}
        >
          {t('mediaGroups.reset')}
        </Button>
        {auth.can('media.groups.create') ? (
          <Button className="ml-auto" leadingIcon={<Plus />} onPress={() => setNameDialog({})}>
            {t('mediaGroups.createGroup')}
          </Button>
        ) : null}
      </div>

      <div className="mt-6 min-h-0 flex-1 overflow-auto">
        <div className="flex items-center border-b border-border-quaternary px-4 py-4 text-text-tertiary">
          <button
            type="button"
            onClick={() => {
              setPage(1);
              setDirection((value) => (value === 'asc' ? 'desc' : 'asc'));
            }}
            className="inline-flex flex-1 items-center justify-between pr-36"
            aria-label={t('mediaGroups.sortByGroupName', { direction: direction === 'asc' ? t('mediaGroups.sortAsc') : t('mediaGroups.sortDesc') })}
          >
            {t('mediaGroups.groupNameColumn')}
            <ArrowDownUp className="size-4 text-text-theme" />
          </button>
        </div>
        {data?.items.map((group) => (
          <GroupRow
            key={group.id}
            group={group}
            expanded={expanded.has(group.id)}
            onToggle={() => toggleExpanded(group.id)}
            onEdit={auth.can('media.groups.edit') ? () => setNameDialog({ groupId: group.id }) : undefined}
            onDelete={auth.can('media.groups.delete') ? () => setDeleting(group.id) : undefined}
            onAdd={() => auth.require('media.groups.edit') && setAdding(group)}
            canEdit={auth.can('media.groups.edit')}
            requireEdit={() => auth.require('media.groups.edit')}
            onGroupChanged={replaceGroup}
            onStale={reload}
            notify={notify}
          />
        ))}
        {query.backgroundError ? <State text={t('mediaGroups.backgroundError', { error: query.backgroundError })} retry={reload} compact /> : null}
        {query.initialLoading ? <State text={t('mediaGroups.loading')} /> : query.initialError ? <State text={t('mediaGroups.loadFailed', { error: query.initialError })} retry={reload} /> : data && !data.items.length ? <State text={keyword ? t('mediaGroups.noMatch') : t('mediaGroups.empty')} /> : null}
      </div>
      {data && data.total > GROUPS_PAGE_SIZE ? <Pagination page={page} total={data.total} pageSize={GROUPS_PAGE_SIZE} onChange={setPage} /> : null}

      {nameDialog ? (
        <GroupNameDialog
          groupId={nameDialog.groupId}
          onClose={() => setNameDialog(null)}
          onSaved={(group, created) => {
            setNameDialog(null);
            if (created) {
              // 新分組直接展開，讓使用者馬上加入媒體
              setExpanded((current) => new Set(current).add(group.id));
              notify(t('mediaGroups.createdNotice'));
            } else {
              replaceGroup(group);
              notify(t('mediaGroups.renamedNotice'));
            }
            reload();
          }}
        />
      ) : null}
      {deleting ? (
        <DeleteGroupDialog
          groupId={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            notify(t('mediaGroups.deletedNotice'));
            reload();
          }}
        />
      ) : null}
      {adding ? (
        <AddMediaDialog
          group={adding}
          onClose={() => setAdding(null)}
          onAdded={(group, count) => {
            setAdding(null);
            replaceGroup(group);
            setExpanded((current) => new Set(current).add(group.id));
            notify(t('mediaGroups.addedMembersNotice', { count }));
          }}
        />
      ) : null}
      {notice ? <Toast key={notice.id} text={notice.text} tone={notice.tone} /> : null}
    </div>
  );
}

function State({ text, retry, compact = false }: { text: string; retry?: () => void; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={`${compact ? 'py-2 text-status-warning' : 'py-16 text-text-quaternary'} text-center`}>
      {text}
      {retry ? (
        <Button variant="text" className="ml-3" onPress={retry}>
          {t('mediaGroups.retry')}
        </Button>
      ) : null}
    </div>
  );
}

function GroupRow({
  group,
  expanded,
  onToggle,
  onEdit,
  onDelete,
  onAdd,
  canEdit,
  requireEdit,
  onGroupChanged,
  onStale,
  notify,
}: {
  group: MediaGroup;
  expanded: boolean;
  onToggle: () => void;
  /** 沒有權限時不傳、不顯示（BUG-083） */
  onEdit?: () => void;
  onDelete?: () => void;
  onAdd: () => void;
  canEdit: boolean;
  requireEdit: () => boolean;
  onGroupChanged: (group: MediaGroup) => void;
  onStale: () => void;
  notify: (text: string, tone?: 'success' | 'error') => void;
}) {
  const { t } = useTranslation();
  const panelId = `media-group-${group.id}`;
  return (
    <div className="border-b border-border-quaternary">
      <div className="flex items-center gap-4 px-4 py-4">
        <IconButton
          size="small"
          hierarchy="subordinate"
          variant="tonal"
          onPress={onToggle}
          aria-expanded={expanded}
          aria-controls={panelId}
          label={expanded ? t('mediaGroups.collapseGroup', { name: group.name }) : t('mediaGroups.expandGroup', { name: group.name })}
          icon={expanded ? <ChevronUp /> : <ChevronDown />}
        />
        <div className="min-w-0 flex-1">
          <span className="truncate text-headline-5">{group.name}</span>
          <span className="ml-3 text-body-s text-text-quaternary">{t('mediaGroups.memberCount', { count: group.member_count })}</span>
          {!group.playable ? <span className="ml-3 rounded bg-status-warning-light px-2 py-0.5 text-body-xs text-status-warning">{t('mediaGroups.unplayableBadge', { reason: formatGroupUnavailable(group) })}</span> : null}
        </div>
        {onEdit ? <IconButton label={t('mediaGroups.editGroupAria', { name: group.name })} hierarchy="subordinate" variant="standard" icon={<Pencil />} onPress={onEdit} /> : null}
        {onDelete ? <IconButton label={t('mediaGroups.deleteGroupAria', { name: group.name })} hierarchy="danger" variant="standard" icon={<Trash2 />} onPress={onDelete} /> : null}
      </div>
      {expanded ? (
        <div id={panelId} className="bg-surface-primary">
          <MemberList key={`${group.id}:${group.version}`} group={group} canEdit={canEdit} requireEdit={requireEdit} onGroupChanged={onGroupChanged} onStale={onStale} notify={notify} />
          <div className="px-4 py-4 pl-[4.5rem]">
            {canEdit ? <Button variant="text" leadingIcon={<Plus />} onPress={onAdd}>
              {t('mediaGroups.addMedia')}
            </Button> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 成員清單：拖曳把手或鍵盤調整順序，放開後才保存一次；保存中鎖住這個分組的操作；
 * 失敗還原到伺服器確認過的順序。
 */
function MemberList({
  group,
  canEdit,
  requireEdit,
  onGroupChanged,
  onStale,
  notify,
}: {
  group: MediaGroup;
  canEdit: boolean;
  requireEdit: () => boolean;
  onGroupChanged: (group: MediaGroup) => void;
  onStale: () => void;
  notify: (text: string, tone?: 'success' | 'error') => void;
}) {
  const { t } = useTranslation();
  const confirmed = group.members;
  const [order, setOrder] = useState<GroupMember[]>(confirmed);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [grabbed, setGrabbed] = useState<string | null>(null);
  const [announce, setAnnounce] = useState('');
  const dragStartOrder = useRef<GroupMember[]>(confirmed);
  const handleArmed = useRef<string | null>(null);

  const save = async (next: GroupMember[]) => {
    if (next.map((item) => item.id).join() === confirmed.map((item) => item.id).join()) return;
    if (!requireEdit()) {
      setOrder(confirmed);
      return;
    }
    setBusy(true);
    try {
      const saved = await reorderMembers(group.id, next.map((item) => item.id), group.version);
      notify(t('mediaGroups.orderSavedNotice'));
      onGroupChanged(saved);
    } catch (reason) {
      setOrder(confirmed);
      notify(t('mediaGroups.orderSaveFailedNotice', { error: (reason as Error).message }), 'error');
      if (reason instanceof ApiError && reason.status === 409) onStale();
    } finally {
      setBusy(false);
    }
  };

  const remove = async (member: GroupMember) => {
    if (busy || !requireEdit()) return;
    setBusy(true);
    try {
      const saved = await removeMember(group.id, member.id, group.version);
      notify(t('mediaGroups.removedFromGroupNotice'));
      onGroupChanged(saved);
    } catch (reason) {
      notify(t('mediaGroups.removeFailedNotice', { error: (reason as Error).message }), 'error');
      if (reason instanceof ApiError && reason.status === 409) onStale();
    } finally {
      setBusy(false);
    }
  };

  const onDragStart = (event: DragEvent, id: string) => {
    // 只能從把手開始拖；沒有編輯權限不能拖
    if (busy || handleArmed.current !== id || !canEdit) {
      event.preventDefault();
      if (!canEdit) requireEdit();
      return;
    }
    dragStartOrder.current = order;
    setDragging(id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', id);
  };
  const onDragOver = (event: DragEvent, overId: string) => {
    if (!dragging) return;
    event.preventDefault();
    if (overId === dragging) return;
    setOrder((current) => moveItem(current, current.findIndex((item) => item.id === dragging), current.findIndex((item) => item.id === overId)));
  };
  const onDragEnd = () => {
    if (!dragging) return;
    setDragging(null);
    handleArmed.current = null;
    void save(order);
  };

  const onHandleKey = (event: KeyboardEvent, member: GroupMember, index: number) => {
    if (busy) return;
    const memberName = member.name ?? member.id;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (grabbed === member.id) {
        setGrabbed(null);
        setAnnounce(t('mediaGroups.announceDroppedSaving', { name: memberName, index: index + 1 }));
        void save(order);
      } else {
        if (!requireEdit()) return;
        dragStartOrder.current = order;
        setGrabbed(member.id);
        setAnnounce(t('mediaGroups.announceGrabbed', { name: memberName, index: index + 1 }));
      }
    } else if (grabbed === member.id && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      const to = index + (event.key === 'ArrowUp' ? -1 : 1);
      if (to < 0 || to >= order.length) return;
      setOrder((current) => moveItem(current, index, to));
      setAnnounce(t('mediaGroups.announceMoved', { name: memberName, index: to + 1 }));
    } else if (grabbed === member.id && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setGrabbed(null);
      setOrder(dragStartOrder.current);
      setAnnounce(t('mediaGroups.announceCancelled'));
    }
  };

  if (!order.length) {
    return <p className="px-4 pt-5 pb-1 pl-[4.5rem] text-text-tertiary">{t('mediaGroups.emptyMembers')}</p>;
  }
  return (
    <>
      <div className="grid grid-cols-[4.5rem_1fr_10rem_4rem] border-b border-border-quaternary px-4 py-4 text-text-tertiary">
        <span className="pl-6">{t('mediaGroups.orderCol')}</span>
        <span>{t('mediaGroups.fileNameCol')}</span>
        <span>{t('mediaGroups.fileTypeCol')}</span>
        <span className="sr-only">{t('mediaGroups.removeCol')}</span>
      </div>
      <ul aria-label={t('mediaGroups.memberListAria')} aria-busy={busy}>
        {order.map((member, index) => (
          <li
            key={member.id}
            draggable
            onDragStart={(event) => onDragStart(event, member.id)}
            onDragOver={(event) => onDragOver(event, member.id)}
            onDrop={(event) => event.preventDefault()}
            onDragEnd={onDragEnd}
            className={`grid grid-cols-[4.5rem_1fr_10rem_4rem] items-center border-b border-border-quaternary px-4 py-4 last:border-b-0 ${dragging === member.id || grabbed === member.id ? 'bg-surface-theme ring-1 ring-border-theme-light ring-inset' : ''} ${busy ? 'opacity-70' : ''}`}
          >
            <button
              type="button"
              aria-label={t('mediaGroups.reorderHandleAria', { name: member.name ?? member.id, index: index + 1 })}
              aria-pressed={grabbed === member.id}
              disabled={busy}
              onPointerDown={() => {
                handleArmed.current = member.id;
              }}
              onKeyDown={(event) => onHandleKey(event, member, index)}
              onBlur={() => {
                if (grabbed === member.id) {
                  setGrabbed(null);
                  setOrder(dragStartOrder.current);
                }
              }}
              className="ml-4 w-fit cursor-grab rounded p-1 text-text-tertiary hover:bg-link-standard focus-visible:ring-2 focus-visible:ring-border-theme focus-visible:outline-none disabled:cursor-wait"
            >
              <GripVertical className="size-5" />
            </button>
            <span className="min-w-0 truncate pr-3">
              {member.missing ? <span className="text-status-error-emphasis">{t('mediaGroups.missingMedia', { id: member.id })}</span> : member.name}
              {!member.missing && !member.available ? <span className="ml-2 text-body-xs text-status-warning">{t('mediaGroups.cannotPlayReason', { reason: formatMemberUnavailable(member) })}</span> : null}
            </span>
            <span>{member.missing ? '—' : <TypeBadge type={member.media_type} />}</span>
            {canEdit ? (
              <IconButton
                size="small"
                hierarchy="subordinate"
                variant="standard"
                className="justify-self-end"
                onPress={() => void remove(member)}
                disabled={busy}
                label={t('mediaGroups.removeMemberAria', { name: member.name ?? member.id })}
                title={t('mediaGroups.removeMemberTitle')}
                icon={<X />}
              />
            ) : <span />}
          </li>
        ))}
      </ul>
      <p className="sr-only" aria-live="assertive">{announce}</p>
    </>
  );
}

export default MediaGroupsPage;

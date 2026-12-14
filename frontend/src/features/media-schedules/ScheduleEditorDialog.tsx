import { CalendarClock, GripVertical, Layers, Plus, Search, X } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { SiteDateTimeInput } from '../../components/SiteDateTimeInput';
import { ApiError, formatMemberUnavailable, type MediaGroup } from '../media-groups/api';
import { Dialog, ErrorLine, GhostButton, PrimaryButton } from '../media-groups/dialogs';
import { MediaPickerDialog, type PickerPage } from '../media-groups/MediaPickerDialog';
import { moveItem } from '../media-groups/selection';
import { Checkbox, TypeBadge } from '../media-groups/widgets';
import {
  createSchedule,
  getSchedule,
  getScheduleSettings,
  listMediaOptions,
  listVehicleOptions,
  MEDIA_OPTIONS_PAGE_SIZE,
  SCHEDULE_NAME_MAX,
  updateSchedule,
  type PlaylistItem,
  type ScheduleDetail,
  type ScheduleVehicle,
} from './api';
import { draftFromDetail, emptyDraft, modeLabel, PLAYLIST_MAX, timeZoneLabel, toInput, validateDraft, WEEKDAYS, weekdayLabel, type Draft } from './draft';
import { GroupPickerDialog } from './GroupPickerDialog';
import { WeeklyTimesDialog } from './WeeklyTimesDialog';
import { Button, IconButton, Radio, fieldClass, cn } from '../../components/ui';

type Sub = 'weekly' | 'group' | 'media' | { replaceWith: MediaGroup } | null;

/**
 * 建立／編輯媒體排程。左：名稱、模式、時間、指派載具；右：播放清單。
 *
 * 所有修改都只在草稿，按「建立／儲存」才送出；子對話框（設定時間、套用分組、加入媒體）取消不影響草稿。
 * 編輯會完整還原（含版本），儲存時帶版本給後端做並行檢查。
 */
export function ScheduleEditorDialog({ scheduleId, onClose, onSaved, now = Date.now }: { scheduleId?: string; onClose: () => void; onSaved: (schedule: ScheduleDetail, created: boolean) => void; now?: () => number }) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [original, setOriginal] = useState<ScheduleDetail | null>(null);
  const [vehicles, setVehicles] = useState<ScheduleVehicle[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [sub, setSub] = useState<Sub>(null);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [stale, setStale] = useState(false);
  const nameId = useId();

  useEffect(() => {
    let cancelled = false;
    const load = scheduleId ? getSchedule(scheduleId).then((detail) => ({ detail, tz: detail.time_zone })) : getScheduleSettings().then((settings) => ({ detail: null, tz: settings.time_zone }));
    void Promise.all([load, listVehicleOptions()])
      .then(([{ detail, tz }, vehicleList]) => {
        if (cancelled) return;
        setOriginal(detail);
        setDraft(detail ? draftFromDetail(detail) : emptyDraft(tz));
        setVehicles(vehicleList.items);
      })
      .catch((reason: Error) => !cancelled && setLoadError(reason.message));
    return () => {
      cancelled = true;
    };
  }, [scheduleId]);

  const update = useCallback(<K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => (current ? { ...current, [key]: value } : current)), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- 語言切換時立即更新已顯示的驗證訊息
  const errors = useMemo(() => (draft ? validateDraft(draft, { now: now(), originalRunLocal: original?.mode === 'reserved' ? original.run_local : null }) : {}), [draft, original, now, i18n.language]);
  const shown = submitted ? errors : {};

  const save = async () => {
    if (!draft || saving) return;
    setSubmitted(true);
    if (Object.keys(errors).length) return;
    setSaving(true);
    setError('');
    try {
      const saved = original ? await updateSchedule(original.id, toInput(draft, original.version)) : await createSchedule(toInput(draft));
      onSaved(saved, !original);
    } catch (reason) {
      setError((reason as Error).message);
      if (reason instanceof ApiError && reason.status === 409 && /排程已被其他使用者修改|modified by another user/i.test(reason.message)) setStale(true);
      setSaving(false);
    }
  };

  const applyGroup = (group: MediaGroup) => {
    setDraft((current) =>
      current
        ? {
            ...current,
            items: group.members.map((member) => ({ ...member, missing: member.missing })),
            sourceGroup: { id: group.id, name: group.name, version: group.version },
          }
        : current,
    );
    setSub(null);
  };

  const mediaLoad = useCallback(
    async (query: { keyword: string; page: number }, signal: AbortSignal): Promise<PickerPage> => {
      const page = await listMediaOptions(query, signal);
      const inList = new Set(draft?.items.map((item) => item.id));
      return { items: page.items.map((item) => ({ ...item, included: inList.has(item.id) })), total: page.total, pageSize: MEDIA_OPTIONS_PAGE_SIZE };
    },
    [draft?.items],
  );
  const pickerItems = useRef(new Map<string, PlaylistItem>());

  const title = scheduleId ? t('mediaSchedules.editScheduleTitle') : t('mediaSchedules.createSchedule');
  return (
    <Dialog
      title={title}
      width="max-w-6xl"
      onClose={saving ? undefined : onClose}
      footer={
        <>
          {submitted && Object.keys(errors).length ? <span className="mr-auto self-center text-body-s text-status-error-emphasis">{t('mediaSchedules.validation.fieldsNeedFix', { count: Object.keys(errors).length })}</span> : null}
          <GhostButton onClick={onClose} disabled={saving}>{t('mediaGroups.cancel')}</GhostButton>
          <PrimaryButton disabled={!draft || saving || stale} onClick={() => void save()}>{saving ? t('mediaSchedules.saving') : scheduleId ? t('mediaGroups.save') : t('mediaGroups.create')}</PrimaryButton>
        </>
      }
    >
      {loadError ? (
        <ErrorLine text={t('mediaGroups.loadFailed', { error: loadError })} />
      ) : !draft || !vehicles ? (
        <p className="py-16 text-center text-text-quaternary">{t('mediaGroups.loading')}</p>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <div className="space-y-6">
            <Field label={t('mediaSchedules.columns.name')} required error={shown.name} htmlFor={nameId}>
              <input
                id={nameId}
                value={draft.name}
                maxLength={SCHEDULE_NAME_MAX}
                onChange={(event) => update('name', event.target.value)}
                placeholder={t('mediaSchedules.namePlaceholder')}
                className={fieldClass({ size: 'md', fullWidth: true })}
              />
            </Field>
            <Field label={t('mediaSchedules.columns.mode')} required>
              <div role="radiogroup" aria-label={t('mediaSchedules.columns.mode')} className="flex gap-3">
                {(['reserved', 'timed'] as const).map((mode) => (
                  <label key={mode} className={`flex flex-1 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 ${draft.mode === mode ? 'border-border-theme bg-surface-theme' : 'border-border-quaternary'}`}>
                    <Radio name="media-schedule-mode" checked={draft.mode === mode} onChange={() => update('mode', mode)} />
                    {modeLabel(mode)}
                  </label>
                ))}
              </div>
            </Field>
            {draft.mode === 'reserved' ? (
              <Field label={t('mediaSchedules.startTimeLabel')} required error={shown.runLocal} hint={t('mediaSchedules.timeZoneHint', { tz: timeZoneLabel(draft.timeZone, now()) })}>
                <SiteDateTimeInput
                  type="datetime-local"
                  value={draft.runLocal}
                  aria-label={t('mediaSchedules.reservedStartTimeAria')}
                  onChange={(event) => update('runLocal', event.target.value.slice(0, 16))}
                  size="md" className="w-full"
                />
              </Field>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={t('mediaSchedules.startDateLabel')} required error={shown.startDate}>
                    <SiteDateTimeInput type="date" value={draft.startDate} aria-label={t('mediaSchedules.timedStartDateAria')} onChange={(event) => update('startDate', event.target.value)} size="md" className="w-full" />
                  </Field>
                  <Field label={t('mediaSchedules.endDateLabel')} error={shown.endDate} hint={t('mediaSchedules.endDateHint')}>
                    <div className="flex items-center gap-2">
                      <SiteDateTimeInput type="date" value={draft.endDate} min={draft.startDate || undefined} aria-label={t('mediaSchedules.timedEndDateAria')} onChange={(event) => update('endDate', event.target.value)} size="md" className="w-full" />
                      {draft.endDate ? (
                        <IconButton size="small" hierarchy="subordinate" variant="standard" label={t('mediaSchedules.clearEndDateAria')} icon={<X />} onPress={() => update('endDate', '')} />
                      ) : null}
                    </div>
                  </Field>
                </div>
                <Field label={t('mediaSchedules.columns.playTime')} required error={shown.weekly} hint={t('mediaSchedules.timeZoneHint', { tz: timeZoneLabel(draft.timeZone, now()) })}>
                  <div className="rounded-xl bg-surface-secondary p-4">
                    {WEEKDAYS.some((day) => draft.weekly[day]?.length) ? (
                      <ul className="mb-3 space-y-2" aria-label={t('mediaSchedules.configuredTimesAria')}>
                        {WEEKDAYS.filter((day) => draft.weekly[day]?.length).map((day) => (
                          <li key={day} className="flex flex-wrap items-center gap-2">
                            <span className="w-10 text-text-secondary">{weekdayLabel(day)}</span>
                            {draft.weekly[day].map((time) => (
                              <span key={time} className="rounded-md bg-surface-theme px-2 py-0.5 text-body-s text-text-theme">{time}</span>
                            ))}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mb-3 text-body-s text-text-quaternary">{t('mediaSchedules.noWeekdayTimeYet')}</p>
                    )}
                    <Button variant="text" leadingIcon={<CalendarClock />} onPress={() => setSub('weekly')}>
                      {t('mediaSchedules.setTimesBtn')}
                    </Button>
                  </div>
                </Field>
              </>
            )}
            <VehicleField draft={draft} vehicles={vehicles} error={shown.vehicles} onScope={(scope) => update('targetScope', scope)} onIds={(ids) => update('vehicleIds', ids)} />
          </div>

          <div className="flex min-h-0 flex-col">
            <div className="mb-3 flex items-center gap-3">
              <h3 className="text-headline-5 text-text-primary">{t('mediaSchedules.playlistHeading')}</h3>
              <span className="text-body-s text-text-quaternary">{draft.items.length} / {PLAYLIST_MAX}</span>
              <Button hierarchy="subordinate" variant="outlined" className="ml-auto" leadingIcon={<Layers />} onPress={() => setSub('group')}>
                {t('mediaSchedules.applyGroupBtn')}
              </Button>
            </div>
            {draft.sourceGroup ? <p className="mb-2 text-body-xs text-text-quaternary">{t('mediaSchedules.appliedGroupTrace', { name: draft.sourceGroup.name, version: draft.sourceGroup.version })}</p> : null}
            <Playlist items={draft.items} onChange={(items) => update('items', items)} />
            <Button variant="text" className="mt-3 self-start" disabled={draft.items.length >= PLAYLIST_MAX} leadingIcon={<Plus />} onPress={() => setSub('media')}>
              {t('mediaGroups.addMedia')}
            </Button>
            {shown.items ? <ErrorLine text={shown.items} /> : null}
          </div>
        </div>
      )}
      {error ? <ErrorLine text={error} /> : null}
      {stale ? <p className="mt-2 text-body-s text-status-warning">{t('mediaSchedules.staleWarning')}</p> : null}

      {sub === 'weekly' && draft ? (
        <WeeklyTimesDialog
          value={draft.weekly}
          onClose={() => setSub(null)}
          onConfirm={(weekly) => {
            update('weekly', weekly);
            setSub(null);
          }}
        />
      ) : null}
      {sub === 'group' ? (
        <GroupPickerDialog onClose={() => setSub(null)} onApply={(group) => (draft?.items.length ? setSub({ replaceWith: group }) : applyGroup(group))} />
      ) : null}
      {sub && typeof sub === 'object' ? (
        <Dialog
          title={t('mediaSchedules.replacePlaylistTitle')}
          onClose={() => setSub('group')}
          footer={
            <>
              <GhostButton onClick={() => setSub('group')}>{t('mediaGroups.cancel')}</GhostButton>
              <PrimaryButton onClick={() => applyGroup(sub.replaceWith)}>{t('mediaSchedules.replaceBtn')}</PrimaryButton>
            </>
          }
        >
          <p className="text-text-secondary">
            {t('mediaSchedules.replacePlaylistDesc', { current: draft?.items.length ?? 0, name: sub.replaceWith.name, incoming: sub.replaceWith.member_count })}
          </p>
        </Dialog>
      ) : null}
      {sub === 'media' && draft ? (
        <MediaPickerDialog
          load={async (query, signal) => {
            const page = await mediaLoad(query, signal);
            page.items.forEach((item) => pickerItems.current.set(item.id, item));
            return page;
          }}
          onClose={() => setSub(null)}
          targetLabel={t('mediaSchedules.targetPlaylist')}
          maxSelect={PLAYLIST_MAX - draft.items.length}
          limitHint={t('mediaSchedules.playlistLimitHint', { max: PLAYLIST_MAX, remaining: PLAYLIST_MAX - draft.items.length })}
          onConfirm={async (ids) => {
            const added = ids.map((id) => pickerItems.current.get(id)).filter((item): item is PlaylistItem => Boolean(item));
            setDraft((current) => (current ? { ...current, items: [...current.items, ...added.filter((item) => !current.items.some((existing) => existing.id === item.id))] } : current));
            setSub(null);
          }}
        />
      ) : null}
    </Dialog>
  );
}

function Field({ label, required, error, hint, htmlFor, children }: { label: string; required?: boolean; error?: string; hint?: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-2 block text-text-secondary">
        {required ? <span className="mr-1 text-status-error-emphasis">*</span> : null}
        {label}
      </label>
      {children}
      {hint ? <p className="mt-1 text-body-xs text-text-quaternary">{hint}</p> : null}
      {error ? (
        <p role="alert" className="mt-1 text-body-s text-status-error-emphasis">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** 指派載具：全部載具（到期當下解析）或指定一台以上；已移除的載具保留顯示，需要手動移除才能儲存 */
function VehicleField({ draft, vehicles, error, onScope, onIds }: { draft: Draft; vehicles: ScheduleVehicle[]; error?: string; onScope: (scope: 'all' | 'vehicles') => void; onIds: (ids: string[]) => void }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState('');
  const known = new Set(vehicles.map((v) => v.id));
  const removed = draft.vehicleIds.filter((id) => !known.has(id));
  const keyword = filter.trim().toLowerCase();
  const visible = vehicles.filter((v) => !keyword || v.display_name.toLowerCase().includes(keyword) || v.vehicle_code.toLowerCase().includes(keyword));
  const toggle = (id: string) => onIds(draft.vehicleIds.includes(id) ? draft.vehicleIds.filter((item) => item !== id) : [...draft.vehicleIds, id]);
  return (
    <Field label={t('mediaSchedules.columns.target')} required error={error ?? (removed.length && draft.targetScope === 'vehicles' ? t('mediaSchedules.validation.removedVehiclesBlocking', { count: removed.length }) : undefined)}>
      <div role="radiogroup" aria-label={t('mediaSchedules.targetScopeAria')} className="flex gap-3">
        {(['all', 'vehicles'] as const).map((scope) => (
          <label key={scope} className={`flex flex-1 cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 ${draft.targetScope === scope ? 'border-border-theme bg-surface-theme' : 'border-border-quaternary'}`}>
            <Radio name="media-schedule-target" checked={draft.targetScope === scope} onChange={() => onScope(scope)} />
            {scope === 'all' ? t('mediaSchedules.allVehicles') : t('mediaSchedules.specifiedVehicles')}
          </label>
        ))}
      </div>
      {draft.targetScope === 'all' ? (
        <p className="mt-2 text-body-xs text-text-quaternary">{t('mediaSchedules.allVehiclesHint')}</p>
      ) : (
        <div className="mt-3 rounded-xl bg-surface-secondary p-3">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-text-quaternary" />
            <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t('mediaSchedules.searchVehiclePlaceholder')} aria-label={t('mediaSchedules.searchVehicleAria')} className={cn(fieldClass({ size: 'md', fullWidth: true }), 'pr-3 pl-9')} />
          </div>
          <div className="max-h-48 space-y-1 overflow-y-auto">
            {removed.map((id) => (
              <div key={id} className="flex items-center gap-3 px-1 py-1">
                <Checkbox checked onChange={() => toggle(id)} label={t('mediaSchedules.uncheckRemovedVehicleAria', { id })} />
                <span className="text-text-quaternary line-through">{id}</span>
                <span className="text-body-xs text-status-warning">{t('mediaSchedules.removedBadge')}</span>
              </div>
            ))}
            {visible.map((vehicle) => (
              <div key={vehicle.id} className="flex items-center gap-3 px-1 py-1">
                <Checkbox checked={draft.vehicleIds.includes(vehicle.id)} onChange={() => toggle(vehicle.id)} label={t('mediaSchedules.selectVehicleAria', { name: vehicle.display_name })} />
                <span className="text-text-primary">{vehicle.display_name}</span>
                {vehicle.display_name !== vehicle.vehicle_code ? <span className="text-body-xs text-text-quaternary">{vehicle.vehicle_code}</span> : null}
              </div>
            ))}
            {!vehicles.length ? <p className="py-4 text-center text-body-s text-text-quaternary">{t('mediaSchedules.noRegisteredVehicles')}</p> : !visible.length && !removed.length ? <p className="py-4 text-center text-body-s text-text-quaternary">{t('mediaSchedules.noMatchingVehicles')}</p> : null}
          </div>
          <p className="mt-2 text-body-xs text-text-quaternary">{t('mediaSchedules.selectedVehicleCount', { count: draft.vehicleIds.length })}</p>
        </div>
      )}
    </Field>
  );
}

/** 播放清單：拖曳把手或鍵盤（空白鍵拿起、上下鍵移動、空白鍵放下、Esc 取消）調整順序；× 只從這個排程移除 */
function Playlist({ items, onChange }: { items: PlaylistItem[]; onChange: (items: PlaylistItem[]) => void }) {
  const { t } = useTranslation();
  const [dragging, setDragging] = useState<string | null>(null);
  const [grabbed, setGrabbed] = useState<{ id: string; before: PlaylistItem[] } | null>(null);
  const [announce, setAnnounce] = useState('');
  const armed = useRef<string | null>(null);

  const onDragStart = (event: DragEvent, id: string) => {
    if (armed.current !== id) {
      event.preventDefault();
      return;
    }
    setDragging(id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', id);
  };
  const onDragOver = (event: DragEvent, overId: string) => {
    if (!dragging) return;
    event.preventDefault();
    if (overId !== dragging) onChange(moveItem(items, items.findIndex((item) => item.id === dragging), items.findIndex((item) => item.id === overId)));
  };
  const onKey = (event: KeyboardEvent, item: PlaylistItem, index: number) => {
    const label = item.name ?? item.id;
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (grabbed?.id === item.id) {
        setGrabbed(null);
        setAnnounce(t('mediaSchedules.announceDropped', { name: label, index: index + 1 }));
      } else {
        setGrabbed({ id: item.id, before: items });
        setAnnounce(t('mediaSchedules.announceGrabbed', { name: label, index: index + 1 }));
      }
    } else if (grabbed?.id === item.id && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      const to = index + (event.key === 'ArrowUp' ? -1 : 1);
      if (to < 0 || to >= items.length) return;
      onChange(moveItem(items, index, to));
      setAnnounce(t('mediaSchedules.announceMoved', { name: label, index: to + 1 }));
    } else if (grabbed?.id === item.id && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onChange(grabbed.before);
      setGrabbed(null);
      setAnnounce(t('mediaSchedules.announceCancelled', { name: label }));
    }
  };

  return (
    <div className="min-h-[16rem] rounded-xl border border-border-quaternary">
      <div className="grid grid-cols-[2.5rem_2rem_minmax(0,1.2fr)_6.5rem_minmax(0,1fr)_2.5rem] items-center border-b border-border-quaternary px-2 py-3 text-body-s text-text-tertiary">
        <span />
        <span>#</span>
        <span>{t('mediaGroups.mediaNameCol')}</span>
        <span>{t('mediaGroups.fileTypeCol')}</span>
        <span>{t('mediaContent.columns.description')}</span>
        <span />
      </div>
      {items.length ? (
        <ol aria-label={t('mediaSchedules.playlistAria')}>
          {items.map((item, index) => (
            <li
              key={item.id}
              draggable
              onDragStart={(event) => onDragStart(event, item.id)}
              onDragOver={(event) => onDragOver(event, item.id)}
              onDragEnd={() => {
                setDragging(null);
                armed.current = null;
              }}
              className={`grid grid-cols-[2.5rem_2rem_minmax(0,1.2fr)_6.5rem_minmax(0,1fr)_2.5rem] items-center border-b border-border-quaternary px-2 py-2.5 ${dragging === item.id || grabbed?.id === item.id ? 'bg-surface-theme' : ''}`}
            >
              <button
                type="button"
                onMouseDown={() => (armed.current = item.id)}
                onMouseUp={() => (armed.current = null)}
                onKeyDown={(event) => onKey(event, item, index)}
                aria-label={t('mediaSchedules.reorderItemAria', { name: item.name ?? item.id })}
                aria-pressed={grabbed?.id === item.id}
                data-captures-escape={grabbed?.id === item.id}
                className="cursor-grab rounded p-1 text-text-quaternary hover:text-text-primary"
              >
                <GripVertical className="size-4" />
              </button>
              <span className="text-text-quaternary">{index + 1}</span>
              <span className="min-w-0">
                <span className={`block truncate ${item.missing ? 'text-text-quaternary line-through' : 'text-text-primary'}`}>{item.name ?? t('mediaSchedules.deletedMediaPlaceholder')}</span>
                {!item.available ? <span className="text-body-xs text-status-warning">{formatMemberUnavailable(item) || t('mediaSchedules.unplayableFallback')}</span> : null}
              </span>
              <span>
                <TypeBadge type={item.media_type} />
              </span>
              <span className="truncate text-body-s text-text-secondary" title={item.description}>{item.description || '—'}</span>
              <IconButton size="small" hierarchy="subordinate" variant="standard" label={t('mediaSchedules.removeFromPlaylistAria', { name: item.name ?? item.id })} icon={<X />} onPress={() => onChange(items.filter((other) => other.id !== item.id))} />
            </li>
          ))}
        </ol>
      ) : (
        <p className="py-14 text-center text-text-quaternary">{t('mediaSchedules.emptyPlaylistHint')}</p>
      )}
      <p className="sr-only" aria-live="assertive">{announce}</p>
    </div>
  );
}

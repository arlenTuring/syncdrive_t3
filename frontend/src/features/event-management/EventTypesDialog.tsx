import { Pencil, Plus, RefreshCw, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import '../../components/ensureAuthLogsI18n';
import { SiteSelect } from '../../components/SiteSelect';
import { useAuth } from '../access-control/AuthContext';
import { Dialog, ErrorLine, GhostButton, PrimaryButton } from '../media-groups/dialogs';
import { Pagination } from '../media-groups/widgets';
import { fetchEventTypes, saveEventTypes, type EventType } from './api';
import { SeverityBadge } from './eventBadges';
import { isHttpUrl, SEVERITY_VALUES } from './eventSeverity';
import { Button, IconButton, fieldClass } from '../../components/ui';
import { translateEventError, translateEventTypeName } from './translateEventDisplay';

export const TYPE_PAGE_SIZE = 7;
export const SOP_TEXT_MAX = 100;
const NAME_MAX = 64;
const CODE_MAX = 64;
const URL_MAX = 500;
const CODE_PATTERN = /^[A-Za-z0-9_]+$/;

const field = fieldClass({ size: 'md' });
const chars = (text: string) => [...text].length;
const clip = (text: string, max: number) => [...text].slice(0, max).join('');

/**
 * 事件類型管理（依設計稿）：查詢、新增、編輯、刪除都先在對話框裡改，按「儲存」才整份送出。
 * 沒按儲存就關閉會先問一次，避免改到一半的內容默默消失。
 */
export function EventTypesDialog({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t, i18n } = useTranslation();
  const auth = useAuth();
  const canManage = auth.can('events.events.manage');
  const [items, setItems] = useState<EventType[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [dirty, setDirty] = useState(false);
  const [draft, setDraft] = useState('');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<{ index: number | null } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void fetchEventTypes(controller.signal)
      .then((result) => setItems(result.items))
      .catch((reason: Error) => !controller.signal.aborted && setLoadError(reason.message));
    return () => controller.abort();
  }, []);

  const visible = useMemo(() => {
    const list = (items ?? []).map((item, index) => ({ item, index }));
    const word = keyword.trim().toLowerCase();
    if (!word) return list;
    return list.filter(({ item }) => [
      item.name,
      translateEventTypeName(item.name, item.code, i18n.language),
      item.code,
      item.sopText ?? '',
      item.sopUrl ?? '',
    ].some((value) => value.toLowerCase().includes(word)));
  }, [items, keyword, i18n.language]);
  const pages = Math.max(1, Math.ceil(visible.length / TYPE_PAGE_SIZE));
  const current = Math.min(page, pages);
  const shown = visible.slice((current - 1) * TYPE_PAGE_SIZE, current * TYPE_PAGE_SIZE);

  const close = () => (dirty ? setLeaving(true) : onClose());
  const search = () => { setKeyword(draft); setPage(1); };
  const reset = () => { setDraft(''); setKeyword(''); setPage(1); };
  const change = (next: EventType[]) => { setItems(next); setDirty(true); setSaveError(''); };

  const save = async () => {
    if (!items || saving || !auth.require('events.events.manage')) return;
    setSaving(true);
    setSaveError('');
    try {
      await saveEventTypes(items);
      onSaved();
    } catch (reason) {
      setSaveError((reason as Error).message);
      setSaving(false);
    }
  };

  return (
    <>
      <Dialog
        title={t('eventLog.types.title')}
        width="max-w-6xl"
        onClose={saving ? undefined : close}
        footer={<PrimaryButton disabled={!dirty || saving || !canManage} onClick={() => void save()}>{saving ? t('eventLog.shared.saving') : t('eventLog.shared.save')}</PrimaryButton>}
      >
        <div className="flex flex-wrap items-center gap-3">
          <label className="relative block w-full max-w-[22rem]">
            <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-text-tertiary" />
            <input value={draft} maxLength={64} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && search()} placeholder={t('eventLog.types.keywordPlaceholder')} aria-label={t('eventLog.types.keywordAria')} className={`${field} pl-12`} />
          </label>
          <IconButton label={t('eventLog.types.searchAria')} hierarchy="subordinate" variant="tonal" icon={<Search />} onPress={search} />
          <Button hierarchy="subordinate" variant="outlined" onPress={reset} leadingIcon={<RefreshCw />}>{t('eventLog.shared.reset')}</Button>
          {canManage ? (
            <Button className="ml-auto" onPress={() => setEditing({ index: null })} disabled={!items} leadingIcon={<Plus />}>{t('eventLog.types.addType')}</Button>
          ) : null}
        </div>

        {loadError ? <ErrorLine text={t('eventLog.types.loadFailed', { error: translateEventError(loadError, i18n.language) })} /> : null}
        <div className="mt-6 overflow-x-auto">
          <table className="t3-table w-full min-w-[56rem] table-fixed text-left text-body-s">
            <thead className="text-text-tertiary">
              <tr className="border-b border-border-quaternary">
                <th className="w-36 px-4 py-3 font-normal">{t('eventLog.types.colSeverity')}</th>
                <th className="w-64 px-4 py-3 font-normal">{t('eventLog.types.colName')}</th>
                <th className="w-80 px-4 py-3 font-normal">{t('eventLog.types.colCode')}</th>
                <th className="px-4 py-3 font-normal">{t('eventLog.types.colSop')}</th>
                <th className="w-32 px-4 py-3"><span className="sr-only">{t('eventLog.shared.actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {shown.map(({ item, index }) => {
                const displayName = translateEventTypeName(item.name, item.code, i18n.language);
                return (
                  <tr key={`${item.code}-${index}`} className="border-b border-border-quaternary">
                    <td className="px-4 py-3"><SeverityBadge severity={item.severity} /></td>
                    <td className="truncate px-4 py-3" title={displayName}>{displayName}</td>
                    <td className="px-4 py-3"><span className="inline-block max-w-full truncate rounded-md bg-link-standard px-2.5 py-0.5 font-mono text-status-warning" title={item.code}>{item.code}</span></td>
                    <td className="truncate px-4 py-3" title={[item.sopText, item.sopUrl].filter(Boolean).join('\n')}>
                      {item.sopUrl ? <a href={item.sopUrl} target="_blank" rel="noreferrer noopener" className="text-text-theme hover:underline">{item.sopText || item.sopUrl}</a> : item.sopText || <span className="text-text-quaternary">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      {canManage ? (
                        <span className="flex items-center justify-end gap-1">
                          <IconButton label={t('eventLog.types.editAria', { name: displayName })} size="small" hierarchy="subordinate" variant="standard" icon={<Pencil />} onPress={() => setEditing({ index })} />
                          <IconButton label={t('eventLog.types.deleteAria', { name: displayName })} size="small" hierarchy="danger" variant="standard" icon={<Trash2 />} onPress={() => change(items!.filter((_, at) => at !== index))} />
                        </span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!items && !loadError ? <p className="py-12 text-center text-text-quaternary">{t('eventLog.shared.loading')}</p> : null}
          {items && !shown.length ? <p className="py-12 text-center text-text-quaternary">{keyword ? t('eventLog.types.emptyFiltered') : t('eventLog.types.emptyAll')}</p> : null}
        </div>
        <Pagination page={current} total={visible.length} pageSize={TYPE_PAGE_SIZE} onChange={setPage} />
        {saveError ? <ErrorLine text={t('eventLog.types.saveFailed', { error: translateEventError(saveError, i18n.language) })} /> : null}
      </Dialog>

      {editing && items ? (
        <EventTypeForm
          initial={editing.index === null ? null : items[editing.index]}
          taken={items.filter((_, at) => at !== editing.index).map((item) => item.code.toUpperCase())}
          onClose={() => setEditing(null)}
          onSubmit={(value) => {
            if (editing.index === null) {
              change([...items, value]);
              setKeyword('');
              setDraft('');
              setPage(Math.ceil((items.length + 1) / TYPE_PAGE_SIZE));
            } else {
              change(items.map((item, at) => (at === editing.index ? value : item)));
            }
            setEditing(null);
          }}
        />
      ) : null}

      {leaving ? (
        <Dialog
          title={t('eventLog.types.unsavedTitle')}
          width="max-w-md"
          onClose={() => setLeaving(false)}
          footer={<><GhostButton onClick={() => setLeaving(false)}>{t('eventLog.types.continueEditing')}</GhostButton><PrimaryButton danger onClick={onClose}>{t('eventLog.types.discardChanges')}</PrimaryButton></>}
        >
          <p className="text-body-s text-text-secondary">{t('eventLog.types.unsavedBody')}</p>
        </Dialog>
      ) : null}
    </>
  );
}

/** 新增／編輯事件類型（依設計稿）：必填欄位都填好才可按下 */
export function EventTypeForm({ initial, taken, onClose, onSubmit }: { initial: EventType | null; taken: string[]; onClose: () => void; onSubmit: (value: EventType) => void }) {
  const { t } = useTranslation();
  const [severity, setSeverity] = useState<string>(initial?.severity ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [code, setCode] = useState(initial?.code ?? '');
  const [sopText, setSopText] = useState(initial?.sopText ?? '');
  const [sopUrl, setSopUrl] = useState(initial?.sopUrl ?? '');
  const [errorKey, setErrorKey] = useState<{ kind: 'pattern' | 'dup' | 'url'; code?: string } | null>(null);
  const ready = Boolean(severity && name.trim() && code.trim());

  const submit = () => {
    const trimmedCode = code.trim();
    const url = sopUrl.trim();
    if (!CODE_PATTERN.test(trimmedCode)) return setErrorKey({ kind: 'pattern' });
    if (taken.includes(trimmedCode.toUpperCase())) return setErrorKey({ kind: 'dup', code: trimmedCode });
    if (url && !isHttpUrl(url)) return setErrorKey({ kind: 'url' });
    onSubmit({ severity: severity as EventType['severity'], name: name.trim(), code: trimmedCode, sopText: sopText.trim() || null, sopUrl: url || null });
  };

  const severityOptions = SEVERITY_VALUES.map((val) => ({
    value: val,
    label: t(`eventLog.severity.${val}`),
  }));

  const errorText =
    errorKey?.kind === 'pattern'
      ? t('eventLog.types.invalidCodePattern')
      : errorKey?.kind === 'dup'
        ? t('eventLog.types.duplicateCode', { code: errorKey.code })
        : errorKey?.kind === 'url'
          ? t('eventLog.types.invalidSopUrl')
          : '';

  const label = (text: string, required = false) => <span className="mb-2 block px-1 text-body-s text-text-tertiary">{required ? <span className="text-status-error-emphasis">*</span> : null}{text}</span>;

  return (
    <Dialog
      title={initial ? t('eventLog.types.editType') : t('eventLog.types.addType')}
      width="max-w-lg"
      onClose={onClose}
      footer={<><GhostButton onClick={onClose}>{t('eventLog.shared.cancel')}</GhostButton><PrimaryButton disabled={!ready} onClick={submit}>{initial ? t('eventLog.shared.confirm') : t('eventLog.types.addSubmit')}</PrimaryButton></>}
    >
      <div className="space-y-5">
        <label className="block">
          {label(t('eventLog.types.colSeverity'), true)}
          <SiteSelect aria-label={t('eventLog.types.colSeverity')} value={severity} placeholder={t('eventLog.types.selectPlaceholder')} options={severityOptions} onChange={(event) => { setSeverity(event.target.value); setErrorKey(null); }} size="md" className="w-full" />
        </label>
        <label className="block">
          {label(t('eventLog.types.colName'), true)}
          <input data-autofocus value={name} maxLength={NAME_MAX} onChange={(event) => { setName(event.target.value); setErrorKey(null); }} placeholder={t('eventLog.types.inputPlaceholder')} aria-label={t('eventLog.types.colName')} className={field} />
        </label>
        <label className="block">
          {label(t('eventLog.types.colCode'), true)}
          <input value={code} maxLength={CODE_MAX} onChange={(event) => { setCode(event.target.value); setErrorKey(null); }} placeholder={t('eventLog.types.inputPlaceholder')} aria-label={t('eventLog.types.colCode')} className={`${field} font-mono`} />
        </label>
        <label className="block">
          {label(t('eventLog.types.fieldSopText'))}
          <textarea rows={3} value={sopText} onChange={(event) => setSopText(clip(event.target.value, SOP_TEXT_MAX))} placeholder={t('eventLog.types.inputPlaceholder')} aria-label={t('eventLog.types.fieldSopText')} className={`${field} h-auto resize-y py-3`} />
          <span className="mt-1 block px-1 text-body-xs text-text-tertiary">{chars(sopText)}/{SOP_TEXT_MAX}</span>
        </label>
        <label className="block">
          {label(t('eventLog.types.fieldSopUrl'))}
          <input value={sopUrl} maxLength={URL_MAX} onChange={(event) => { setSopUrl(event.target.value); setErrorKey(null); }} placeholder={t('eventLog.types.inputPlaceholder')} aria-label={t('eventLog.types.fieldSopUrl')} className={field} />
        </label>
        {errorText ? <ErrorLine text={errorText} /> : null}
      </div>
    </Dialog>
  );
}

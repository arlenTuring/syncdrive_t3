import { AlertTriangle, Trash2 } from 'lucide-react';
import { useEffect, useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Dialog as UiDialog, fieldClass } from '../../components/ui';
import { ApiError, createGroup, deleteGroup, formatReferenceKind, getGroup, getGroupDeleteImpact, GROUP_NAME_MAX, renameGroup, type GroupDeleteImpact, type MediaGroup } from './api';

/**
 * 媒體、影像、事件、日誌、訂單紀錄共用的對話框與按鈕：全部改由系統元件（components/ui）實作，
 * 保留這些名稱與參數讓既有畫面不用改呼叫方式。新程式請直接用 components/ui 的 Dialog、Button。
 */
export function Dialog({
  title,
  icon,
  width = 'max-w-md',
  onClose,
  children,
  footer,
}: {
  title: string;
  icon?: ReactNode;
  width?: string;
  /** 不給就不能關（送出中） */
  onClose?: () => void;
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <UiDialog
      title={title}
      icon={icon}
      widthClassName={width}
      onClose={onClose ?? (() => {})}
      busy={!onClose}
      hideClose={!onClose}
      footer={footer}
    >
      {children}
    </UiDialog>
  );
}

/** 對話框的主要按鈕（superior／filled；danger＝danger／filled） */
export function PrimaryButton({ children, disabled, onClick, danger }: { children: ReactNode; disabled?: boolean; onClick: () => void; danger?: boolean }) {
  return (
    <Button hierarchy={danger ? 'danger' : 'superior'} variant="filled" disabled={disabled} onPress={onClick}>
      {children}
    </Button>
  );
}

/** 對話框的取消／關閉按鈕（subordinate／tonal） */
export function GhostButton({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <Button hierarchy="subordinate" variant="tonal" disabled={disabled} onPress={onClick}>
      {children}
    </Button>
  );
}

export function ErrorLine({ text }: { text: string }) {
  return (
    <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-status-error-light px-4 py-3 text-body-s text-status-error-emphasis">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      {text}
    </p>
  );
}

/**
 * 建立／編輯分組（只改名稱）。編輯時開啟先取最新資料（名稱與版本），成員不經過這個表單，
 * 後端也只改名稱，所以不會把別人剛加入的成員覆蓋掉。
 */
export function GroupNameDialog({ groupId, onClose, onSaved }: { groupId?: string; onClose: () => void; onSaved: (group: MediaGroup, created: boolean) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [original, setOriginal] = useState<MediaGroup | null>(null);
  const [loading, setLoading] = useState(Boolean(groupId));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const fieldId = useId();
  useEffect(() => {
    if (!groupId) return;
    void getGroup(groupId)
      .then((group) => {
        setOriginal(group);
        setName(group.name);
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  }, [groupId]);
  const trimmed = name.trim();
  const invalid = !trimmed ? t('mediaGroups.nameRequired') : trimmed.length > GROUP_NAME_MAX ? t('mediaGroups.nameTooLong', { max: GROUP_NAME_MAX }) : null;
  const unchanged = Boolean(original) && trimmed === original!.name;
  const canSubmit = !invalid && !unchanged && !saving && !loading && (!groupId || Boolean(original));
  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setError('');
    try {
      const saved = groupId ? await renameGroup(groupId, trimmed, original!.version) : await createGroup(trimmed);
      onSaved(saved, !groupId);
    } catch (reason) {
      // 失敗保留輸入
      setError(reason instanceof ApiError && reason.status === 409 && groupId ? t('mediaGroups.conflictReopenHint', { message: reason.message }) : (reason as Error).message);
      setSaving(false);
    }
  };
  return (
    <Dialog
      title={groupId ? t('mediaGroups.editGroupTitle') : t('mediaGroups.createGroup')}
      onClose={saving ? undefined : onClose}
      footer={
        <>
          <GhostButton onClick={onClose} disabled={saving}>{t('mediaGroups.cancel')}</GhostButton>
          <PrimaryButton disabled={!canSubmit} onClick={() => void submit()}>{saving ? t('mediaGroups.processing') : groupId ? t('mediaGroups.save') : t('mediaGroups.create')}</PrimaryButton>
        </>
      }
    >
      <label htmlFor={fieldId} className="mb-2 block text-headline-5 text-text-secondary">
        <span className="text-status-error-emphasis">*</span>{t('mediaGroups.groupNameColumn')}
      </label>
      <input
        id={fieldId}
        value={name}
        disabled={loading}
        maxLength={GROUP_NAME_MAX + 20}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && void submit()}
        placeholder={loading ? t('mediaGroups.loading') : t('mediaGroups.inputPlaceholder')}
        aria-invalid={Boolean(name) && Boolean(invalid)}
        className={fieldClass({ size: 'md', fullWidth: true })}
      />
      <div className="mt-1 flex justify-between text-body-xs text-text-quaternary">
        <span className="text-status-warning">{name && invalid ? invalid : ''}</span>
        <span>{trimmed.length}/{GROUP_NAME_MAX}</span>
      </div>
      {error ? <ErrorLine text={error} /> : null}
    </Dialog>
  );
}

/** 刪除分組：先查引用，有引用就列出位置並阻擋；確認時後端再檢查一次 */
export function DeleteGroupDialog({ groupId, onClose, onDeleted }: { groupId: string; onClose: () => void; onDeleted: () => void }) {
  const { t } = useTranslation();
  const [impact, setImpact] = useState<GroupDeleteImpact | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void getGroupDeleteImpact(groupId).then(setImpact).catch((reason: Error) => setError(reason.message));
  }, [groupId]);
  const remove = async () => {
    if (!impact?.allowed || busy) return;
    setBusy(true);
    setError('');
    try {
      await deleteGroup(groupId, impact.version);
      onDeleted();
    } catch (reason) {
      setError((reason as Error).message);
      setBusy(false);
      // 可能是剛被加上引用：重新取得預覽
      void getGroupDeleteImpact(groupId).then(setImpact).catch(() => undefined);
    }
  };
  return (
    <Dialog
      title={t('mediaGroups.deleteConfirmTitle')}
      icon={<Trash2 className="mb-4 size-10 text-status-error" aria-hidden />}
      onClose={busy ? undefined : onClose}
      footer={
        <>
          <GhostButton onClick={onClose} disabled={busy}>{t('mediaGroups.cancel')}</GhostButton>
          <PrimaryButton danger disabled={!impact?.allowed || busy} onClick={() => void remove()}>{busy ? t('mediaGroups.deleting') : t('mediaGroups.delete')}</PrimaryButton>
        </>
      }
    >
      {impact ? (
        <p className="mb-2 text-headline-5 text-text-primary">
          {impact.member_count ? t('mediaGroups.deleteTargetWithCount', { name: impact.name, count: impact.member_count }) : t('mediaGroups.deleteTargetEmpty', { name: impact.name })}
        </p>
      ) : (
        <p className="text-text-tertiary">{t('mediaGroups.checkingReferences')}</p>
      )}
      <p className="text-headline-5 text-text-tertiary">{t('mediaGroups.deleteWarning')}</p>
      {impact && impact.references.length ? (
        <div className="mt-4 rounded-xl bg-status-error-light px-4 py-3 text-body-s text-status-error-emphasis" role="alert">
          <p className="mb-1">{t('mediaGroups.referencedBlockingIntro')}</p>
          <ul className="list-disc space-y-0.5 pl-5">
            {impact.references.map((ref) => (
              <li key={`${ref.kind}:${ref.id}`}>{t('mediaGroups.referenceItem', { kind: formatReferenceKind(ref), name: ref.name })}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {error ? <ErrorLine text={error} /> : null}
    </Dialog>
  );
}

export function Toast({ text, tone = 'success' }: { text: string; tone?: 'success' | 'error' }) {
  return (
    <div role="status" aria-live="polite" className={`fixed bottom-8 left-1/2 z-[260] -translate-x-1/2 rounded-xl px-5 py-3 text-body-s text-text-primary shadow-2xl ${tone === 'success' ? 'bg-status-success-emphasis' : 'bg-link-danger-filled'}`}>
      {text}
    </div>
  );
}

import { SiteDateTimeInput } from '../../../components/SiteDateTimeInput';
import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ExecutionTimeField,
  formatLocalHm,
  formatLocalYmd,
} from './ExecutionTimeField';
import { useDemoAccount } from '../../schedule-management/utils/demoAccountPreference';
import { useSupervisorApprovalPreference } from '../../schedule-management/utils/supervisorApprovalPreference';
import {
  deployOperationShift,
  stopOperationShift,
  fetchOperationShiftDetail,
  fetchOperationShiftList,
} from '../../shift-list/api/operationShiftApi';
import { StepShiftSchedulePreview } from '../../shift-list/components/StepShiftSchedulePreview';
import { ShiftMenuSelect } from '../../shift-list/components/ShiftMenuSelect';
import { PanelNoData } from '../../time-templates/components/PanelNoData';
import {
  buildShiftScheduleDraftFromStored,
  type ShiftScheduleCreateDraft,
} from '../../shift-list/types/create';
import type { OperationShiftListItem } from '../../shift-list/types';
import { ADJUST_SECTION_CARD } from '../types';
import { ScheduleAdjustDiffStep } from './ScheduleAdjustDiffStep';
import {
  readPendingScheduleAdjust,
  writePendingScheduleAdjust,
  resolvePendingScheduleAdjust,
} from '../pendingScheduleAdjust';
import { systemConfirm } from '../../../lib/systemDialog';
import { Button, Dialog, fieldClass } from '../../../components/ui';

type ScheduleAdjustApplyDialogProps = {
  onClose: () => void;
  /** 執行班表卡上的名稱；找不到「使用中」班表時用來對清單名稱兜底 */
  currentScheduleName?: string;
  onApplied?: () => void;
};

const FIELD_LABEL = 'mb-1.5 block text-body-xs text-text-tertiary';
const INPUT =
  'h-10 w-full rounded-lg border border-border-quaternary bg-surface-primary px-3 pr-9 text-body-s text-text-primary outline-none focus:border-border-theme focus:ring-1 focus:ring-border-theme-light-trn [color-scheme:dark]';
const EMPTY_PICKER =
  '[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-full [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0';

export function ScheduleAdjustApplyDialog({
  onClose,
  currentScheduleName = '',
  onApplied,
}: ScheduleAdjustApplyDialogProps) {
  const { t } = useTranslation();
  const approvalPhrase = t('shiftDeployment.adjust.approvalPhrase');
  const [account] = useDemoAccount();
  const [supervisorApproval] = useSupervisorApprovalPreference();
  const showSupervisorApproval = supervisorApproval && account.id === 'supervisor';
  const [step, setStep] = useState<1 | 2>(1);
  const [approvalText, setApprovalText] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [execDate, setExecDate] = useState('');
  const [execTime, setExecTime] = useState('');
  const [shiftId, setShiftId] = useState('');
  const [shifts, setShifts] = useState<OperationShiftListItem[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ShiftScheduleCreateDraft | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [currentDraft, setCurrentDraft] = useState<ShiftScheduleCreateDraft | null>(null);
  const [currentLoading, setCurrentLoading] = useState(false);
  const [currentError, setCurrentError] = useState<string | null>(null);
  const [missingCurrent, setMissingCurrent] = useState(false);
  /** 目前使用中的班表已在這個對話框裡停用（部署前的緩衝步驟） */
  const [stoppedCurrent, setStoppedCurrent] = useState(false);

  useEffect(() => {
    const pending = readPendingScheduleAdjust();
    if (!pending) return;
    setExecDate(pending.execDate);
    setExecTime(pending.execTime);
    setShiftId(pending.shiftId);
    setStep(2);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetchOperationShiftList({
      usage_status: 'all',
      page: 1,
      page_size: 200,
    })
      .then((res) => {
        if (!cancelled) {
          setShifts(res.items);
          setListError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setShifts([]);
          setListError(err instanceof Error ? err.message : String(err));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!shiftId) {
      setDraft(null);
      setPreviewError(null);
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);
    void fetchOperationShiftDetail(shiftId)
      .then((detail) => {
        if (cancelled) return;
        setDraft(buildShiftScheduleDraftFromStored(detail.name, detail.body ?? {}));
      })
      .catch((err) => {
        if (cancelled) return;
        setDraft(null);
        setPreviewError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shiftId]);

  const inUseShiftId = useMemo(() => {
    const deployed =
      shifts.find((item) => item.usage_status === 'in_use')
      ?? (currentScheduleName
        ? shifts.find((item) => item.name === currentScheduleName)
        : undefined);
    return deployed?.shift_id ?? '';
  }, [currentScheduleName, shifts]);

  const options = useMemo(
    () =>
      shifts.map((item) => {
        const inUse =
          item.usage_status === 'in_use'
          || (inUseShiftId !== '' && item.shift_id === inUseShiftId);
        return {
          value: item.shift_id,
          label: item.name,
          disabled: inUse,
          badge: inUse ? t('shiftDeployment.adjust.inUse') : undefined,
        };
      }),
    [inUseShiftId, shifts, t],
  );

  useEffect(() => {
    if (!shiftId || !inUseShiftId) return;
    if (shiftId === inUseShiftId) setShiftId('');
  }, [inUseShiftId, shiftId]);

  const selectedName =
    draft?.basic.name.trim()
    || options.find((item) => item.value === shiftId)?.label
    || '';

  const canNext = Boolean(execDate && execTime && shiftId && draft?.scheduleOutput);

  useEffect(() => {
    if (step !== 2) return;
    const deployed =
      shifts.find((item) => item.usage_status === 'in_use')
      ?? (currentScheduleName
        ? shifts.find((item) => item.name === currentScheduleName)
        : undefined);
    if (!deployed) {
      setCurrentDraft(null);
      setMissingCurrent(true);
      setCurrentError(null);
      setCurrentLoading(false);
      return;
    }
    setMissingCurrent(false);
    if (deployed.shift_id === shiftId && draft) {
      setCurrentDraft(draft);
      setCurrentError(null);
      setCurrentLoading(false);
      return;
    }
    let cancelled = false;
    setCurrentLoading(true);
    setCurrentError(null);
    void fetchOperationShiftDetail(deployed.shift_id)
      .then((detail) => {
        if (cancelled) return;
        setCurrentDraft(buildShiftScheduleDraftFromStored(detail.name, detail.body ?? {}));
      })
      .catch((err) => {
        if (cancelled) return;
        setCurrentDraft(null);
        setCurrentError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setCurrentLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentScheduleName, draft, shiftId, shifts, step]);

  /** 真正使用中的那一份（不是用名稱猜的）：部署前要先停用它 */
  const inUseShift = shifts.find((item) => item.usage_status === 'in_use' && item.shift_id !== shiftId) ?? null;
  const mustStopFirst = Boolean(inUseShift) && !stoppedCurrent;

  const handleStopCurrent = async () => {
    if (!inUseShift) return;
    setBusy(true);
    setActionError(null);
    try {
      await stopOperationShift(inUseShift.shift_id, { reviewer_name: account.name });
      setShifts((list) => list.map((item) => (item.shift_id === inUseShift.shift_id ? { ...item, usage_status: 'idle' } : item)));
      setStoppedCurrent(true);
      // 執行班表卡片要立刻看到「已停用、調度暫停」
      onApplied?.();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const deploySelected = async () => {
    if (!shiftId) throw new Error(t('shiftDeployment.adjust.noScheduleSelected'));
    await deployOperationShift(shiftId, { reviewer_name: account.name });
    // 部署成功＝這筆申請已套用至營運，稽核紀錄要記 APPLIED 而不是籠統的「取消」
    await resolvePendingScheduleAdjust('APPLIED', account.name);
  };

  const finishApplied = () => {
    onApplied?.();
    onClose();
  };

  const handleDeployNow = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await deploySelected();
      finishApplied();
    } catch (e) {
      setActionError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitApplication = () => {
    if (!shiftId || !execDate || !execTime) return;
    if (supervisorApproval) {
      writePendingScheduleAdjust({
        shiftId,
        shiftName: selectedName,
        execDate,
        execTime,
        submittedBy: account.name,
        submittedAt: Date.now(),
      });
      finishApplied();
      return;
    }
    void handleDeployNow();
  };

  const handleReject = async () => {
    if (!(await systemConfirm(t('shiftDeployment.adjust.confirmReject'), { tone: 'danger' }))) return;
    // 駁回要留下是誰駁回的；記成「取消」會讓稽核看不出這筆是被否決的
    void resolvePendingScheduleAdjust('REJECTED', account.name, '主管駁回');
    finishApplied();
  };

  return (
    // 尺寸照設計稿（Figma 班表部署管理「班表調整申請」Dialog_Container 1200×900）；視窗太小時保留四邊 24（Dialog 規格）
    <Dialog padded={false} title={t('shiftDeployment.adjust.title')} onClose={onClose} widthClassName="w-full max-w-300" heightClassName="h-225 max-h-[calc(100dvh-48px)]">
        {step === 1 ? (
          <>
            {/* 設計稿欄位列：日期、時間各 1/4，選擇班表 1/2，間距 12 */}
            <div className="relative z-20 grid shrink-0 grid-cols-4 gap-3 px-5 pt-3">
              <label className="min-w-0">
                <span className={FIELD_LABEL}>
                  <span className="mr-0.5 text-status-error">*</span>
                  {t('shiftDeployment.adjust.execDate')}
                </span>
                <div className="relative">
                  <SiteDateTimeInput
                    type="date"
                    value={execDate}
                    onChange={(e) => setExecDate(e.target.value)}
                    className={`${INPUT} ${EMPTY_PICKER}`}
                  />
                </div>
              </label>
              <div className="min-w-0">
                <span className={FIELD_LABEL}>
                  <span className="mr-0.5 text-status-error">*</span>
                  {t('shiftDeployment.adjust.execTime')}
                </span>
                <ExecutionTimeField
                  value={execTime}
                  onChange={setExecTime}
                  onNow={() => {
                    const now = new Date();
                    setExecDate(formatLocalYmd(now));
                    setExecTime(formatLocalHm(now));
                  }}
                />
              </div>
              <div className="col-span-2 min-w-0">
                <span className={FIELD_LABEL}>
                  <span className="mr-0.5 text-status-error">*</span>
                  {t('shiftDeployment.adjust.selectSchedule')}
                </span>
                <ShiftMenuSelect
                  label={t('shiftDeployment.adjust.selectSchedule')}
                  hideLabel
                  value={shiftId}
                  placeholder={t('shiftDeployment.adjust.selectSchedulePlaceholder')}
                  options={options}
                  onChange={setShiftId}
                  widthClass="w-full"
                  panelWidth={360}
                />
                {listError ? (
                  <p className="mt-1 text-body-xs text-status-error-emphasis">{listError}</p>
                ) : null}
              </div>
            </div>

            {/* 設計稿：欄位列下方直接是預覽板（主題色淡底、左右 24），沒有另外的標題 */}
            <div className="flex min-h-0 flex-1 flex-col px-5 pt-3 pb-3">
              <div className="flex min-h-0 flex-1 flex-col overflow-auto rounded-xl bg-surface-theme-light px-6 py-3">
                {previewLoading ? (
                  <div className="flex min-h-[280px] items-center justify-center gap-2 text-text-quaternary">
                    <Loader2 className="size-5 animate-spin" />
                    {t('shiftDeployment.adjust.loadingPreview')}
                  </div>
                ) : previewError ? (
                  <div className="rounded-lg border border-border-danger-light bg-status-error-light px-4 py-3 text-body-s text-status-error-emphasis">
                    {previewError}
                  </div>
                ) : draft ? (
                  <StepShiftSchedulePreview draft={draft} resultView previewBoardOnly boardAppearance="dialog" />
                ) : (
                  // 設計稿：還沒選班表時，左上「班表瀏覽」標題，No Data 置中
                  <>
                    <h3 className="shrink-0 text-body-m-bold text-text-primary">{t('shiftDeployment.adjust.browseTitle')}</h3>
                    <PanelNoData className="min-h-[280px] flex-1" />
                  </>
                )}
              </div>
            </div>
          </>
        ) : (
          <ScheduleAdjustDiffStep
            execDate={execDate}
            execTime={execTime}
            scheduleName={selectedName}
            currentPlan={currentDraft?.scheduleOutput?.plan ?? null}
            nextPlan={draft?.scheduleOutput?.plan ?? null}
            loading={currentLoading}
            error={currentError}
            missingCurrent={missingCurrent}
            confirmSection={showSupervisorApproval ? (
              <section className={`shrink-0 ${ADJUST_SECTION_CARD}`}>
                <h3 className="mb-4 text-body-m-bold text-text-primary">
                  {t('shiftDeployment.adjust.approvalSection')}
                </h3>
                <input
                  value={approvalText}
                  onChange={(e) => setApprovalText(e.target.value)}
                  placeholder={t('shiftDeployment.adjust.approvalPlaceholder', {
                    phrase: approvalPhrase,
                  })}
                  className={fieldClass({ size: 'md', fullWidth: true })}
                />
              </section>
            ) : null}
          />
        )}

        {/* 操作列照 Dialog 規格（上 12、下 20、左右 20，頂部分隔線） */}
        <footer className="t3-dialog-actions">
          <div className="flex w-full flex-col gap-2">
          {actionError ? (
            <p className="text-body-s text-status-error-emphasis">{actionError}</p>
          ) : null}
          {step === 2 && inUseShift && !stoppedCurrent ? (
            <p className="text-body-s text-status-warning-emphasis">{t('shiftDeployment.adjust.stopFirstHint', { name: inUseShift.name })}</p>
          ) : null}
          {step === 2 && stoppedCurrent ? (
            <p className="text-body-s text-text-secondary">{t('shiftDeployment.adjust.stoppedHint')}</p>
          ) : null}
          <div className="flex items-center justify-between">
          {step === 1 ? (
            <>
              {/* 設計稿：取消是無底色的 standard 按鈕 */}
              <Button hierarchy="subordinate" variant="standard" onPress={onClose}>{t('common.cancel')}</Button>
              <Button disabled={!canNext || busy} onPress={() => setStep(2)}>{t('shiftDeployment.adjust.nextWithTemplate')}</Button>
            </>
          ) : showSupervisorApproval ? (
            <>
              <Button hierarchy="danger" variant="outlined" disabled={busy} onPress={handleReject}>{t('shiftDeployment.adjust.reject')}</Button>
              <div className="flex items-center gap-4">
                <Button hierarchy="subordinate" variant="text" disabled={busy} onPress={() => setStep(1)}>{t('shiftDeployment.adjust.previous')}</Button>
                {mustStopFirst ? (
                  <Button hierarchy="danger" variant="outlined" disabled={busy || approvalText.trim() !== approvalPhrase} onPress={() => void handleStopCurrent()}>{busy ? <Loader2 className="size-4 animate-spin" /> : null}
                    {t('shiftDeployment.adjust.stopCurrent')}</Button>
                ) : (
                  <Button disabled={busy || approvalText.trim() !== approvalPhrase} onPress={() => void handleDeployNow()}>{busy ? <Loader2 className="size-4 animate-spin" /> : null}
                    {t('shiftDeployment.adjust.approveAndApply')}</Button>
                )}
              </div>
            </>
          ) : (
            <>
              <Button hierarchy="subordinate" variant="tonal" onPress={onClose}>{t('common.cancel')}</Button>
              <div className="flex items-center gap-4">
                <Button hierarchy="subordinate" variant="text" disabled={busy} onPress={() => setStep(1)}>{t('shiftDeployment.adjust.previous')}</Button>
                {mustStopFirst && !supervisorApproval ? (
                  <Button hierarchy="danger" variant="outlined" disabled={busy || !shiftId} onPress={() => void handleStopCurrent()}>{busy ? <Loader2 className="size-4 animate-spin" /> : null}
                    {t('shiftDeployment.adjust.stopCurrent')}</Button>
                ) : (
                  <Button disabled={busy || !shiftId} onPress={handleSubmitApplication}>{busy ? <Loader2 className="size-4 animate-spin" /> : null}
                    {supervisorApproval
                      ? t('shiftDeployment.adjust.submitApplication')
                      : t('shiftDeployment.adjust.deploySchedule')}</Button>
                )}
              </div>
            </>
          )}
          </div>
          </div>
        </footer>
      </Dialog>
  );
}

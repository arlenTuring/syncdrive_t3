import { CheckCircle2, ClipboardCheck, XCircle } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchMaintenanceTaskDetail } from '../../maintenance-tasks/api/maintenanceTasksApi';
import { fetchTimeTemplateDetail } from '../../time-templates/api/timeTemplatesApi';
import { parseStoredTemplateBody } from '../../time-templates/types/editor';
import type { ShiftScheduleMaintenanceTaskDraft } from '../types/create';
import {
  normalizeMaintenanceEntrySlackBySectionInput,
  parseMaintenanceEntrySlackSeconds,
  type MaintenanceEntrySlackSectionKey,
} from '../utils/resolveMaintenanceEntrySlackSeconds';
import { checkYardEntryAllowance, type YardAllowanceRow } from '../utils/yardEntryAllowanceCheck';

type Props = {
  templateId: string;
  maintenance: ShiftScheduleMaintenanceTaskDraft;
  /** 路線組合的一輪時間（秒）；第 3 步還沒選路線組合時是 null，只能初估 */
  lockedRotationSeconds: number | null;
  /** 有幾段「手填額度 ≥ 整備長度」（不合法、要擋下一步） */
  onBlockingCountChange?: (count: number) => void;
  /** report：第 3 步底部的「檢查報告」（設計稿外觀）；sections 為各整備任務是否填好 */
  appearance?: 'default' | 'report';
  sections?: Array<{ label: string; filled: boolean }>;
  /** report：報告開頭另外列出的檢查（第 4 步的地圖與必要資料檢查）；extraOk=false 時橫幅不顯示通過 */
  extra?: ReactNode;
  extraOk?: boolean;
  /** report：沒有選整備任務時只列 extra */
  skipAllowance?: boolean;
};

function clockText(minute: number): string {
  const m = ((Math.round(minute) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** 第 3 步底部的檢查報告（依設計稿）：通過與否、各任務是否填好、需要注意的整備段 */
function AllowanceReport({
  rows,
  sections,
  lockedRotationSeconds,
  message,
  extra,
  extraOk = true,
}: {
  rows: YardAllowanceRow[];
  sections: Array<{ label: string; filled: boolean }>;
  lockedRotationSeconds: number | null;
  message?: string;
  extra?: ReactNode;
  extraOk?: boolean;
}) {
  const { t } = useTranslation();
  const minutesText = (seconds: number) =>
    t('wizardsExt.shiftWizard.allowance.minutesVal', { min: Math.round((seconds / 60) * 10) / 10 });
  const statusNote = (status: YardAllowanceRow['status']): string => {
    if (status === 'invalid') return t('wizardsExt.shiftWizard.allowance.statusInvalid');
    if (status === 'clamped') return t('wizardsExt.shiftWizard.allowance.statusClamped');
    if (status === 'short') return t('wizardsExt.shiftWizard.allowance.statusShort');
    return '';
  };

  const invalid = rows.filter((row) => row.status === 'invalid');
  const flagged = rows.filter((row) => row.status !== 'ok');
  const passed = invalid.length === 0 && !message && extraOk;
  return (
    <section
      className="rounded-xl border-t-2 border-status-success bg-surface-secondary px-5 py-5"
      aria-label={t('wizardsExt.shiftWizard.allowance.reportTitle')}
    >
      <h3 className="flex items-center gap-2 text-body-m-bold text-text-primary">
        <ClipboardCheck className="size-5 text-text-secondary" aria-hidden />
        {t('wizardsExt.shiftWizard.allowance.reportTitle')}
      </h3>
      {message ? (
        <p className="mt-4 rounded-lg bg-status-warning-light px-4 py-2.5 text-body-s text-status-warning">{message}</p>
      ) : passed ? (
        <p className="mt-4 flex items-center gap-2 rounded-lg bg-status-success-light px-4 py-2.5 text-body-s text-status-success">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden />
          {t('wizardsExt.shiftWizard.allowance.passedBanner')}
        </p>
      ) : invalid.length === 0 ? (
        <p className="mt-4 flex items-center gap-2 rounded-lg bg-status-error-light px-4 py-2.5 text-body-s text-status-error-emphasis">
          <XCircle className="size-4 shrink-0" aria-hidden />
          {t('wizardsExt.shiftWizard.allowance.incompleteBanner')}
        </p>
      ) : (
        <p className="mt-4 flex items-center gap-2 rounded-lg bg-status-error-light px-4 py-2.5 text-body-s text-status-error-emphasis">
          <XCircle className="size-4 shrink-0" aria-hidden />
          {t('wizardsExt.shiftWizard.allowance.invalidCountBanner', { count: invalid.length })}
        </p>
      )}
      {extra ? <div className="mt-4">{extra}</div> : null}
      {sections.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {sections.map((section) => (
            <li key={section.label} className={`border-l-2 pl-3 text-body-s ${section.filled ? 'border-status-success' : 'border-status-warning'}`}>
              <span className="text-text-primary">{section.label}</span>
              <span className={`ml-2 ${section.filled ? 'text-text-secondary' : 'text-status-warning'}`}>
                {section.filled
                  ? t('wizardsExt.shiftWizard.allowance.filled')
                  : t('wizardsExt.shiftWizard.allowance.unfilled')}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {flagged.length > 0 ? (
        <div className="mt-5 overflow-x-auto">
          <table className="t3-table w-full min-w-[48rem] text-left text-body-s">
            <thead className="text-text-tertiary">
              <tr className="border-b border-border-quaternary">
                <th className="px-3 py-2.5 font-normal">{t('wizardsExt.shiftWizard.allowance.colRow')}</th>
                <th className="px-3 py-2.5 font-normal">{t('wizardsExt.shiftWizard.allowance.colItem')}</th>
                <th className="px-3 py-2.5 font-normal">{t('wizardsExt.shiftWizard.allowance.colStart')}</th>
                <th className="px-3 py-2.5 font-normal">{t('wizardsExt.shiftWizard.allowance.colCurrentDur')}</th>
                <th className="px-3 py-2.5 font-normal">{t('wizardsExt.shiftWizard.allowance.colSuggestedDur')}</th>
                <th className="px-3 py-2.5 font-normal">{t('wizardsExt.shiftWizard.allowance.colNote')}</th>
              </tr>
            </thead>
            <tbody>
              {flagged.map((row) => (
                <tr key={`${row.section}-${row.taskId}`} className="border-b border-border-quaternary" title={row.message}>
                  <td className="whitespace-nowrap px-3 py-3 text-text-primary">
                    {t('wizardsExt.shiftWizard.allowance.rowValue', { row: row.rowIndex })}
                  </td>
                  <td className="px-3 py-3"><span className="rounded-md bg-zinc-700/70 px-2 py-0.5 text-text-primary">{row.label || row.sectionLabel}</span></td>
                  <td className="px-3 py-3 tabular-nums text-text-primary">{clockText(row.startMinute)}</td>
                  <td className="px-3 py-3 tabular-nums text-text-primary">{minutesText(row.durationSeconds)}</td>
                  <td className="px-3 py-3 tabular-nums text-status-warning">{row.suggestedSeconds != null ? minutesText(row.suggestedSeconds) : '—'}</td>
                  <td className={`px-3 py-3 ${row.status === 'invalid' ? 'text-status-error-emphasis' : 'text-text-primary'}`}>{statusNote(row.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <p className="mt-4 text-body-xs text-text-quaternary">
        {t('wizardsExt.shiftWizard.allowance.referenceFootnote')}
        {lockedRotationSeconds == null ? t('wizardsExt.shiftWizard.allowance.over1hFootnoteSuffix') : ''}
      </p>
    </section>
  );
}

/**
 * 「正線可壓縮整備開頭」對照時間模板的即時檢查（白皮書 YARD-02、YARD-04、YARD-06）。
 *
 * 第 3 步：手填額度一改就對照模板上的每一段整備，≥ 整備長度就列為不合法並擋下一步。
 * 第 4 步：路線組合選好後，超過 1 小時的整備改用一輪額度重算，並更新模板建議長度。
 * 只顯示、不改模板。
 */
export function YardEntryAllowancePanel({ templateId, maintenance, lockedRotationSeconds, onBlockingCountChange, appearance = 'default', sections = [], extra, extraOk, skipAllowance = false }: Props) {
  const { t } = useTranslation();
  // 載入結果連同它對應的 id 一起存：id 換了舊結果自動作廢，不必在 effect 裡同步清空
  const [templateLoad, setTemplateLoad] = useState<{ id: string; tasks: ReturnType<typeof parseStoredTemplateBody>['tasks'] } | null>(null);
  const [maintenanceLoad, setMaintenanceLoad] = useState<{ id: string; body: Record<string, unknown> } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const maintenanceId = maintenance.skipped ? '' : maintenance.taskId.trim();
  const templateTasks = useMemo(
    () => (templateLoad && templateLoad.id === templateId ? templateLoad.tasks : []),
    [templateLoad, templateId],
  );
  const maintenanceBody = maintenanceLoad && maintenanceLoad.id === maintenanceId ? maintenanceLoad.body : null;

  useEffect(() => {
    if (!templateId.trim()) return undefined;
    let cancelled = false;
    void fetchTimeTemplateDetail(templateId)
      .then((detail) => {
        if (!cancelled) setTemplateLoad({ id: templateId, tasks: parseStoredTemplateBody(detail.body ?? {}).tasks ?? [] });
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => { cancelled = true; };
  }, [templateId]);

  useEffect(() => {
    if (!maintenanceId) return undefined;
    let cancelled = false;
    void fetchMaintenanceTaskDetail(maintenanceId)
      .then((detail) => {
        if (!cancelled) setMaintenanceLoad({ id: maintenanceId, body: detail.body ?? {} });
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => { cancelled = true; };
  }, [maintenanceId]);

  const rows: YardAllowanceRow[] = useMemo(() => {
    if (maintenance.skipped || !maintenance.taskId) return [];
    const input = normalizeMaintenanceEntrySlackBySectionInput(maintenance.entrySlackBySection);
    const slackSecondsBySection = Object.fromEntries(
      (Object.keys(input) as MaintenanceEntrySlackSectionKey[]).map((key) => [key, parseMaintenanceEntrySlackSeconds(input[key])]),
    ) as Record<MaintenanceEntrySlackSectionKey, number>;
    return checkYardEntryAllowance({
      templateTasks,
      slackSecondsBySection,
      sectionEnabled: maintenance.sectionEnabled,
      maintenanceBody,
      lockedRotationSeconds,
    });
  }, [templateTasks, maintenance, maintenanceBody, lockedRotationSeconds]);

  const invalid = rows.filter((row) => row.status === 'invalid');
  const notes = rows.filter((row) => row.status === 'clamped' || row.status === 'short');

  useEffect(() => {
    onBlockingCountChange?.(invalid.length);
  }, [invalid.length, onBlockingCountChange]);

  if (appearance === 'report') {
    if (skipAllowance) {
      return <AllowanceReport rows={[]} sections={sections} lockedRotationSeconds={lockedRotationSeconds} extra={extra} extraOk={extraOk} />;
    }
    const message = !templateId.trim()
      ? t('wizardsExt.shiftWizard.allowance.needStep2Template')
      : loadError
        ? t('wizardsExt.shiftWizard.allowance.loadFailedCompare', { error: loadError })
        : undefined;
    return <AllowanceReport rows={rows} sections={sections} lockedRotationSeconds={lockedRotationSeconds} message={message} extra={extra} extraOk={extraOk} />;
  }

  if (!templateId.trim()) {
    return (
      <p className="text-body-xs text-text-quaternary">{t('wizardsExt.shiftWizard.allowance.needStep2Template')}</p>
    );
  }
  if (loadError) {
    return <p className="text-body-xs text-status-warning">{t('wizardsExt.shiftWizard.allowance.loadFailedCompare', { error: loadError })}</p>;
  }
  if (rows.length === 0) return null;

  return (
    <div className="space-y-2 rounded-lg border border-border-quaternary bg-black-30 p-3 text-body-xs">
      <p className="text-text-tertiary">
        {t('wizardsExt.shiftWizard.allowance.compareHeading')}
        {lockedRotationSeconds == null
          ? t('wizardsExt.shiftWizard.allowance.compareInitialSuffix')
          : t('wizardsExt.shiftWizard.allowance.compareRecalcSuffix', {
              min: Math.round(lockedRotationSeconds / 6) / 10,
            })}
      </p>
      {invalid.length > 0 ? (
        <ul className="space-y-1 text-status-error-emphasis">
          {invalid.map((row) => <li key={`${row.section}-${row.taskId}`}>• {row.message}</li>)}
        </ul>
      ) : (
        <p className="text-status-success">{t('wizardsExt.shiftWizard.allowance.noEatenOk')}</p>
      )}
      {notes.length > 0 ? (
        <ul className="space-y-1 text-status-warning">
          {notes.map((row) => <li key={`${row.section}-${row.taskId}-note`}>• {row.message}</li>)}
        </ul>
      ) : null}
      <p className="text-text-quaternary">{t('wizardsExt.shiftWizard.allowance.inlineFootnote')}</p>
    </div>
  );
}

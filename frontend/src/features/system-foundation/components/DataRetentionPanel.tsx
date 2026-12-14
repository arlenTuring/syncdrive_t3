import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HardDrive, History, Trash2 } from 'lucide-react'
import { useAuth } from '../../access-control/AuthContext'
import { useDemoAccount } from '../../schedule-management/utils/demoAccountPreference'
import {
  executeCleanupPlan, fetchCleanupCategories, fetchCleanupJobs, fetchRetentionOverview,
  previewCleanup, stopCleanupJob,
  type CleanupCategory, type CleanupJob, type CleanupPreview, type RetentionOverview,
} from '../api/dataAdminApi'
import { Button, Dialog } from '../../../components/ui';
import { translateSystemFoundationText } from '../systemFoundationSettings'

export function DataRetentionPanel() {
  const { t, i18n } = useTranslation()
  const auth = useAuth()
  const [account] = useDemoAccount()
  const [overview, setOverview] = useState<RetentionOverview | null>(null)
  const [categories, setCategories] = useState<CleanupCategory[]>([])
  const [jobs, setJobs] = useState<CleanupJob[]>([])
  const [previews, setPreviews] = useState<CleanupPreview[]>([])
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const unavailableLabel = t('systemFoundationExt.retentionPanel.unavailable', { defaultValue: '無法取得' })
  const bytes = (value?: number | null) =>
    value == null
      ? unavailableLabel
      : new Intl.NumberFormat(i18n.language, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 }).format(value / 1024 / 1024)
  const date = (value?: number | string | null) =>
    value == null ? '—' : new Date(Number(value)).toLocaleString(i18n.language)
  const listSep = t('common.listSeparator', { defaultValue: '、' })

  async function load() {
    try {
      const [nextOverview, nextCategories, nextJobs] = await Promise.all([fetchRetentionOverview(account), fetchCleanupCategories(account), fetchCleanupJobs(account)])
      setOverview(nextOverview); setCategories(nextCategories); setJobs(nextJobs)
    } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) }
  }
  useEffect(() => { void load() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const hasActiveJobs = jobs.some((job) => ['queued', 'running'].includes(job.status))
  useEffect(() => {
    if (!hasActiveJobs) return
    const timer = window.setInterval(() => {
      void fetchCleanupJobs(account).then((nextJobs) => {
        setJobs(nextJobs)
        if (!nextJobs.some((job) => ['queued', 'running'].includes(job.status))) void load()
      }).catch((caught) => setError(caught instanceof Error ? caught.message : String(caught)))
    }, 750)
    return () => window.clearInterval(timer)
  }, [hasActiveJobs]) // eslint-disable-line react-hooks/exhaustive-deps

  async function createQuickPreview(categoryKeys: string[]) {
    if (!auth.require('system.data-admin.cleanup')) return
    if (categoryKeys.length === 0) return
    setBusy(true); setError(''); setPreviews([])
    try {
      const cutoff = Date.now()
      const next = await Promise.all(categoryKeys.map((category) => previewCleanup(account, { category, to: cutoff })))
      setPreviews(next)
      setConfirming(true)
    } catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) } finally { setBusy(false) }
  }
  async function runCleanup() {
    if (previews.length === 0 || !auth.require('system.data-admin.cleanup')) return
    setBusy(true); setError('')
    try { await Promise.all(previews.map((preview) => executeCleanupPlan(account, preview.planId))); setConfirming(false); setPreviews([]); await load() }
    catch (caught) { setError(caught instanceof Error ? caught.message : String(caught)) } finally { setBusy(false) }
  }

  const categoryLabel = (categoryKey: string, fallback: string) =>
    t(`systemFoundationExt.retention.categories.${categoryKey}.label`, {
      defaultValue: translateSystemFoundationText(fallback, i18n.language),
    })

  const dbIncludesNote = overview?.database.includes
    ? translateSystemFoundationText(overview.database.includes, i18n.language)
    : t('systemFoundationExt.retentionPanel.dbIncludesDefault', { defaultValue: '包含表、索引與大型欄位' })

  const backendFsNote = overview?.backendFilesystem.note
    ? translateSystemFoundationText(overview.backendFilesystem.note, i18n.language)
    : t('systemFoundationExt.retentionPanel.backendFsNoteDefault', { defaultValue: '不是瀏覽器磁碟' })

  const pgVolumeNote = overview?.databaseVolume.note
    ? translateSystemFoundationText(overview.databaseVolume.note, i18n.language)
    : t('systemFoundationExt.retentionPanel.pgVolumeNoteDefault', { defaultValue: '不以其他磁碟冒充' })

  const semanticsText = overview?.countSemantics
    ? translateSystemFoundationText(overview.countSemantics, i18n.language)
    : ''

  return <div className="space-y-3 text-body-xs">
    <section className="rounded border border-border-quaternary bg-surface-primary p-3">
      <div className="mb-3 flex items-center gap-2 text-body-s-bold">
        <HardDrive size={16} />
        {t('systemFoundationExt.retentionPanel.capacityOverview', { defaultValue: '資料容量概況' })}
        {auth.can('system.data-admin.cleanup') ? (
          <Button hierarchy="danger" className="ml-auto" disabled={busy || hasActiveJobs} onPress={() => void createQuickPreview(categories.map((item) => item.key))} leadingIcon={<Trash2 />}>
            {t('systemFoundationExt.retentionPanel.clearAll', { defaultValue: '全部清除' })}
          </Button>
        ) : null}
        <Button variant="text" className={auth.can('system.data-admin.cleanup') ? undefined : 'ml-auto'} onPress={() => void load()}>
          {t('systemFoundationExt.retentionPanel.recalculate', { defaultValue: '重新統計' })}
        </Button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Metric
          label={t('systemFoundationExt.retentionPanel.dbTotalCapacity', { defaultValue: '資料庫總容量' })}
          value={bytes(overview?.database.totalBytes)}
          note={dbIncludesNote}
        />
        <Metric
          label={t('systemFoundationExt.retentionPanel.backendFs', { defaultValue: '後端檔案系統' })}
          value={
            overview?.backendFilesystem.available
              ? t('systemFoundationExt.retentionPanel.fsFreeOfTotal', {
                  free: bytes(overview.backendFilesystem.freeBytes),
                  total: bytes(overview.backendFilesystem.totalBytes),
                  defaultValue: `${bytes(overview.backendFilesystem.freeBytes)} 可用／${bytes(overview.backendFilesystem.totalBytes)}`,
                })
              : unavailableLabel
          }
          note={backendFsNote}
        />
        <Metric
          label={t('systemFoundationExt.retentionPanel.pgVolume', { defaultValue: 'PostgreSQL 資料卷' })}
          value={unavailableLabel}
          note={pgVolumeNote}
        />
      </div>
      <div className="mt-2 overflow-auto">
        <table className="t3-table w-full text-left">
          <thead className="text-text-quaternary">
            <tr>
              <th>{t('systemFoundationExt.retentionPanel.colCategory', { defaultValue: '類別' })}</th>
              <th>{t('systemFoundationExt.retentionPanel.colCapacity', { defaultValue: '容量' })}</th>
              <th>{t('systemFoundationExt.retentionPanel.colEstimatedRows', { defaultValue: '估算筆數' })}</th>
              <th className="text-right">{t('systemFoundationExt.retentionPanel.colActions', { defaultValue: '操作' })}</th>
            </tr>
          </thead>
          <tbody>
            {overview?.categories.map((item) => {
              const job = jobs.find((candidate) => candidate.category === item.category && ['queued', 'running'].includes(candidate.status))
              const deleted = Number(job?.deleted_count ?? 0)
              const expected = Math.max(Number(job?.expected_count ?? 0), deleted)
              const progress = expected > 0 ? Math.min(100, Math.round(deleted / expected * 100)) : 0
              const jobStatusText = job?.status === 'queued'
                ? t('systemFoundationExt.retentionPanel.jobQueued', { defaultValue: '排隊中' })
                : t('systemFoundationExt.retentionPanel.jobCleaning', { progress, defaultValue: `清理中 ${progress}%` })
              const jobCountsText = t('systemFoundationExt.retentionPanel.jobCounts', {
                deleted: deleted.toLocaleString(i18n.language),
                expected: expected.toLocaleString(i18n.language),
                defaultValue: `已清除 ${deleted.toLocaleString()}／預計 ${expected.toLocaleString()} 筆`,
              })
              const pendingCount = Math.max(expected - deleted, 0).toLocaleString(i18n.language)
              const estCount = item.estimatedRows.toLocaleString(i18n.language)
              return (
                <tr key={item.category} className="border-t border-border-quaternary">
                  <td className="py-2">
                    <div>{categoryLabel(item.category, item.label)}</div>
                    {job && (
                      <div className="mt-1 w-64 max-w-full">
                        <div className="h-1.5 overflow-hidden rounded bg-link-standard-hover">
                          <div className="h-full bg-link-theme-filled transition-[width] duration-300" style={{ width: `${progress}%` }} />
                        </div>
                        <div className="mt-1 text-caption-2 text-text-theme">
                          {jobStatusText} · {jobCountsText}
                        </div>
                      </div>
                    )}
                  </td>
                  <td>{bytes(item.totalBytes)}</td>
                  <td>
                    {job
                      ? t('systemFoundationExt.retentionPanel.approxPending', {
                          count: pendingCount,
                          defaultValue: `約 ${pendingCount} 筆待清理`,
                        })
                      : t('systemFoundationExt.retentionPanel.approxRows', {
                          count: estCount,
                          defaultValue: `約 ${estCount}`,
                        })}
                  </td>
                  <td className="text-right">
                    {job ? (
                      <span className="text-text-theme">{progress}%</span>
                    ) : auth.can('system.data-admin.cleanup') ? (
                      <Button hierarchy="danger" variant="outlined" disabled={busy} onPress={() => void createQuickPreview([item.category])}>
                        {t('systemFoundationExt.retentionPanel.quickClear', { defaultValue: '快速清除' })}
                      </Button>
                    ) : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-2 text-text-quaternary">
        {t('systemFoundationExt.retentionPanel.lastCollected', {
          time: date(overview?.collectedAt),
          semantics: semanticsText,
          defaultValue: `最後統計：${date(overview?.collectedAt)}。${semanticsText}`,
        })}
      </div>
    </section>

    <p className="text-text-quaternary">
      {t('systemFoundationExt.retentionPanel.movedHint', {
        defaultValue: '自動保存天數已移到「系統基礎設定 › 資料保存天數」。',
      })}
    </p>

    <section className="rounded border border-border-quaternary bg-surface-primary p-3">
      <div className="mb-2 flex items-center gap-2 text-body-s-bold">
        <History size={16} />
        {t('systemFoundationExt.retentionPanel.cleanupHistory', { defaultValue: '清理執行紀錄' })}
      </div>
      <div className="overflow-auto">
        <table className="t3-table w-full text-left">
          <thead className="text-text-quaternary">
            <tr>
              <th>{t('systemFoundationExt.retentionPanel.colJobId', { defaultValue: '工作 ID' })}</th>
              <th>{t('systemFoundationExt.retentionPanel.colCategory', { defaultValue: '類別' })}</th>
              <th>{t('systemFoundationExt.retentionPanel.colTrigger', { defaultValue: '觸發' })}</th>
              <th>{t('systemFoundationExt.retentionPanel.colStatus', { defaultValue: '狀態' })}</th>
              <th>{t('systemFoundationExt.retentionPanel.colDeletedCount', { defaultValue: '刪除筆數' })}</th>
              <th>{t('systemFoundationExt.retentionPanel.colStartEnd', { defaultValue: '開始／完成' })}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {jobs.map((job) => {
              const catInfo = categories.find((c) => c.key === job.category)
              const jobErrorText = job.error ? translateSystemFoundationText(job.error, i18n.language) : ''
              return (
                <tr key={job.id} className="border-t border-border-quaternary">
                  <td className="py-2 font-mono">{job.id.slice(0, 8)}</td>
                  <td>{categoryLabel(job.category, catInfo?.label ?? job.category)}</td>
                  <td>
                    {job.trigger === 'policy'
                      ? t('systemFoundationExt.retentionPanel.triggerPolicy', { defaultValue: '自動政策' })
                      : t('systemFoundationExt.retentionPanel.triggerManual', { defaultValue: '手動' })}
                  </td>
                  <td>{job.status}{jobErrorText ? `: ${jobErrorText}` : ''}</td>
                  <td>{job.deleted_count}</td>
                  <td>{date(job.started_at)} / {date(job.finished_at)}</td>
                  <td>
                    {['queued', 'running'].includes(job.status) && auth.can('system.data-admin.cleanup') && (
                      <Button hierarchy="danger" variant="text" onPress={() => auth.require('system.data-admin.cleanup') && void stopCleanupJob(account, job.id).then(load)}>
                        {t('systemFoundationExt.retentionPanel.stop', { defaultValue: '停止' })}
                      </Button>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {jobs.length === 0 && (
          <div className="py-3 text-text-quaternary">
            {t('systemFoundationExt.retentionPanel.emptyJobs', { defaultValue: '尚無清理紀錄' })}
          </div>
        )}
      </div>
    </section>
    {error && (
      <div role="alert" className="rounded border border-border-danger-light bg-status-error-light p-2 text-status-error-emphasis">
        {translateSystemFoundationText(error, i18n.language)}
      </div>
    )}
    {confirming && previews.length > 0 && (
      <Dialog
        role="alertdialog"
        size="lg"
        title={<span className="text-status-error-emphasis">{t('systemFoundationExt.retentionPanel.confirmTitle', { defaultValue: '確認不可還原的資料清除' })}</span>}
        busy={busy}
        onClose={() => { setConfirming(false); setPreviews([]) }}
        footer={<>
          <Button hierarchy="subordinate" variant="tonal" onPress={() => { setConfirming(false); setPreviews([]) }}>
            {t('systemFoundationExt.retentionPanel.cancel', { defaultValue: '取消' })}
          </Button>
          <Button hierarchy="danger" disabled={busy} onPress={() => void runCleanup()}>
            {t('systemFoundationExt.retentionPanel.confirmClear', { defaultValue: '確認清除' })}
          </Button>
        </>}
      >
        <div className="space-y-3">
          <p>{t('systemFoundationExt.retentionPanel.confirmIntro', { defaultValue: '將清除下列區塊目前可安全清理的全部歷史資料：' })}</p>
          {previews.map((preview) => {
            const catKey = String(preview.criteria?.category ?? '')
            const labelText = catKey
              ? categoryLabel(catKey, preview.preview.categoryLabel)
              : translateSystemFoundationText(preview.preview.categoryLabel, i18n.language)
            const protectedItems = preview.preview.protected
              .map((item) => translateSystemFoundationText(item, i18n.language))
              .join(listSep)
            const expectedCount = preview.preview.records.toLocaleString(i18n.language)
            return (
              <div key={preview.planId} className="rounded bg-surface-secondary p-2">
                <strong>{labelText}</strong>
                {': '}
                {t('systemFoundationExt.retentionPanel.previewExpected', {
                  count: expectedCount,
                  defaultValue: `預計 ${expectedCount} 筆`,
                })}
                <div className="mt-1 text-body-xs text-text-quaternary">
                  {t('systemFoundationExt.retentionPanel.previewProtected', {
                    items: protectedItems,
                    defaultValue: `保護／排除：${protectedItems}`,
                  })}
                </div>
              </div>
            )
          })}
          <p className="text-status-warning">
            {t('systemFoundationExt.retentionPanel.confirmWarning', {
              defaultValue: '此操作無法還原。執行時仍會重新檢查權限、進行中資料與其他保護狀態。',
            })}
          </p>
        </div>
      </Dialog>
    )}
  </div>
}

function Metric({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="rounded bg-surface-sub-background p-2">
      <div className="text-text-quaternary">{label}</div>
      <div className="my-1 text-body-s-bold">{value}</div>
      <div className="text-caption-2 text-text-disabled">{note}</div>
    </div>
  )
}

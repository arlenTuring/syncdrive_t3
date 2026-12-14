import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../access-control/AuthContext'
import { useDemoAccount } from '../../schedule-management/utils/demoAccountPreference'
import { videoApi, type StoragePolicy } from '../../video/api'
import {
  fetchCleanupCategories, fetchRetentionOverview, previewRetentionPolicy, saveRetentionPolicy,
  type CleanupCategory, type RetentionPolicy,
} from '../api/dataAdminApi'
import { systemConfirm } from '../../../lib/systemDialog'
import { Button, Switch, InputNumber } from '../../../components/ui';
import { translateSystemFoundationText } from '../systemFoundationSettings'

const DAY_MS = 86_400_000
const HOUR_MS = 3_600_000
const formatDate = (value: number | string | null | undefined, locale: string) =>
  value == null ? '—' : new Date(Number(value)).toLocaleString(locale)

type Draft = { enabled: boolean; retentionValue: number; retentionUnit: 'hour' | 'day'; intervalMinutes: number }

const GROUPS: Array<{ titleKey: string; defaultTitle: string; categories: string[] }> = [
  { titleKey: 'systemFoundationExt.retention.groupDriving', defaultTitle: '行車資料', categories: ['vehicle_history', 'degraded_replay', 'telemetry'] },
  { titleKey: 'systemFoundationExt.retention.groupEvents', defaultTitle: '事件與指令', categories: ['security_events', 'bulk_logs'] },
]

function Row({ title, note, children }: { title: string; note: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border-quaternary bg-surface-primary px-3 py-2.5 text-body-s">
      <div className="min-w-[220px] flex-1">
        <div className="font-medium text-text-primary">{title}</div>
        <div className="mt-0.5 text-body-xs text-text-quaternary">{note}</div>
      </div>
      {children}
    </div>
  )
}

/**
 * 各種資料保存天數集中在這裡。資料庫類別寫 data_retention_policies（後端排程依此清理），
 * 影像寫影像儲存政策。啟用或縮短會造成不可還原的刪除，所以每一列各自儲存、先預覽再確認。
 */
export function DataRetentionSettings() {
  const { t, i18n } = useTranslation()
  const auth = useAuth()
  const [account] = useDemoAccount()
  const [policies, setPolicies] = useState<RetentionPolicy[]>([])
  const [categories, setCategories] = useState<CleanupCategory[]>([])
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [video, setVideo] = useState<StoragePolicy | null>(null)
  const [videoDays, setVideoDays] = useState(0)
  const [videoError, setVideoError] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const [overview, nextCategories] = await Promise.all([fetchRetentionOverview(account), fetchCleanupCategories(account)])
      setPolicies(overview.policies)
      setCategories(nextCategories)
      setDrafts(Object.fromEntries(overview.policies.map((p) => [p.category, {
        enabled: p.enabled, retentionValue: Number(p.retention_value), retentionUnit: p.retention_unit, intervalMinutes: Number(p.interval_minutes),
      }])))
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    }
    try {
      const status = await videoApi.storageStatus()
      setVideo(status.policy)
      setVideoDays(status.policy.retentionDays)
      setVideoError('')
    } catch (caught) {
      setVideoError(caught instanceof Error ? caught.message : String(caught))
    }
  }, [account])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load() }, [load])

  async function savePolicy(policy: RetentionPolicy) {
    if (!auth.require('system.data-admin.policy')) return
    const draft = drafts[policy.category]
    if (!draft) return
    setBusy(true); setError('')
    try {
      let confirmationPlanId: string | undefined
      const unitMs = (unit: string) => (unit === 'day' ? DAY_MS : HOUR_MS)
      const oldMs = Number(policy.retention_value) * unitMs(policy.retention_unit)
      const newMs = draft.retentionValue * unitMs(draft.retentionUnit)
      if ((draft.enabled && !policy.enabled) || (draft.enabled && newMs < oldMs)) {
        const impact = await previewRetentionPolicy(account, policy.category, draft)
        const impactText = t(`systemFoundationExt.retention.categories.${policy.category}.impact`, {
          defaultValue: translateSystemFoundationText(impact.preview.impact, i18n.language),
        })
        const confirmMsg = t('systemFoundationExt.retention.confirmPolicy', {
          records: impact.preview.records,
          impact: impactText,
          defaultValue: `政策將影響約 ${impact.preview.records} 筆資料。${impact.preview.impact}\n\n啟用或縮短保留期限後，排程會進行不可還原的刪除。是否儲存？`,
        })
        if (!(await systemConfirm(confirmMsg, { tone: 'danger' }))) return
        confirmationPlanId = impact.planId
      }
      await saveRetentionPolicy(account, policy.category, { ...draft, confirmationPlanId })
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
    }
  }

  async function saveVideo() {
    if (!video || !auth.require('events.video.recording-manage')) return
    const confirmMsg = t('systemFoundationExt.retention.confirmVideo', {
      oldDays: video.retentionDays,
      newDays: videoDays,
      defaultValue: `影像保存將由 ${video.retentionDays} 天縮短為 ${videoDays} 天，超過天數的錄影會被不可還原地刪除。是否儲存？`,
    })
    if (videoDays < video.retentionDays && !(await systemConfirm(confirmMsg, { tone: 'danger' }))) return
    setBusy(true); setError('')
    try {
      await videoApi.updateStoragePolicy({ expectedVersion: video.version, retentionDays: videoDays })
      await load()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setBusy(false)
    }
  }

  const autoCleanupLabel = t('systemFoundationExt.retention.autoCleanup', { defaultValue: '自動清理' })
  const retainPrefix = t('systemFoundationExt.retention.retainPrefix', { defaultValue: '保存' })
  const unitDayLabel = t('systemFoundationExt.retention.unitDay', { defaultValue: '天' })
  const unitHourLabel = t('systemFoundationExt.retention.unitHour', { defaultValue: '小時' })
  const saveLabel = t('systemFoundationExt.retention.save', { defaultValue: '儲存' })

  const policyRow = (category: string) => {
    const policy = policies.find((p) => p.category === category)
    const draft = drafts[category]
    if (!policy || !draft) return null
    const info = categories.find((c) => c.key === category)
    const update = (patch: Partial<Draft>) => setDrafts({ ...drafts, [category]: { ...draft, ...patch } })
    const categoryTitle = t(`systemFoundationExt.retention.categories.${category}.label`, {
      defaultValue: translateSystemFoundationText(info?.label ?? category, i18n.language),
    })
    const categoryImpact = t(`systemFoundationExt.retention.categories.${category}.impact`, {
      defaultValue: translateSystemFoundationText(info?.impact ?? '', i18n.language),
    })
    const timeStr = formatDate(policy.last_success_at, i18n.language)
    return (
      <Row
        key={category}
        title={categoryTitle}
        note={t('systemFoundationExt.retention.lastSuccess', {
          impact: categoryImpact,
          time: timeStr,
          defaultValue: `${categoryImpact}最近成功 ${timeStr}`,
        })}
      >
        <label className="inline-flex items-center gap-2 text-text-secondary">
          <Switch checked={draft.enabled} aria-label={autoCleanupLabel} onCheckedChange={(enabled) => update({ enabled })} />
          {autoCleanupLabel}
        </label>
        {draft.enabled ? (
          <label className="text-text-tertiary">
            {retainPrefix}
            <InputNumber
              ariaLabel={t('systemFoundationExt.retention.retainAria', {
                label: categoryTitle,
                defaultValue: `${categoryTitle}保存數量`,
              })}
              min={1}
              max={3650}
              value={draft.retentionValue}
              onChange={(next) => update({ retentionValue: next ?? 1 })}
              fluid={false}
              className="mx-1.5 inline-block w-24 align-middle"
            />
            {draft.retentionUnit === 'day' ? unitDayLabel : unitHourLabel}
          </label>
        ) : (
          <span className="text-text-quaternary">
            {t('systemFoundationExt.retention.keepForever', { defaultValue: '永久保存' })}
          </span>
        )}
        <Button variant="outlined" disabled={busy} onPress={() => void savePolicy(policy)}>{saveLabel}</Button>
      </Row>
    )
  }

  return (
    <div className="space-y-6">
      {error ? (
        <p role="alert" className="text-body-xs text-status-error-emphasis">
          {translateSystemFoundationText(error, i18n.language)}
        </p>
      ) : null}
      {GROUPS.map((group) => (
        <section key={group.titleKey} className="space-y-2">
          <h3 className="text-body-m-bold text-text-primary">
            {t(group.titleKey, { defaultValue: group.defaultTitle })}
          </h3>
          {group.categories.map(policyRow)}
        </section>
      ))}
      <section className="space-y-2">
        <h3 className="text-body-m-bold text-text-primary">
          {t('systemFoundationExt.retention.groupVideo', { defaultValue: '影像' })}
        </h3>
        <Row
          title={t('systemFoundationExt.retention.videoTitle', { defaultValue: '監控錄影' })}
          note={
            videoError
              ? t('systemFoundationExt.retention.videoFetchError', {
                  error: translateSystemFoundationText(videoError, i18n.language),
                  defaultValue: `無法取得影像設定：${videoError}`,
                })
              : t('systemFoundationExt.retention.videoNote', {
                  defaultValue: '超過天數的錄影由影像儲存排程刪除；容量上限與儲存位置在影像管理設定。',
                })
          }
        >
          <label className="text-text-tertiary">
            {retainPrefix}
            <InputNumber
              ariaLabel={t('systemFoundationExt.retention.videoDaysAria', { defaultValue: '監控錄影保存天數' })}
              min={1}
              max={3650}
              disabled={!video}
              value={videoDays}
              onChange={(next) => setVideoDays(next ?? 1)}
              fluid={false}
              className="mx-1.5 inline-block w-24 align-middle"
            />
            {unitDayLabel}
          </label>
          <Button variant="outlined" disabled={busy || !video} onPress={() => void saveVideo()}>{saveLabel}</Button>
        </Row>
      </section>
      <section className="space-y-2">
        <h3 className="text-body-m-bold text-text-primary">
          {t('systemFoundationExt.retention.groupAudit', { defaultValue: '稽核日誌' })}
        </h3>
        <Row
          title={t('systemFoundationExt.retention.auditTitle', { defaultValue: '操作、權限異動、登入日誌' })}
          note={t('systemFoundationExt.retention.auditNote', { defaultValue: '目前沒有自動清理，全部保留。' })}
        />
      </section>
    </div>
  )
}

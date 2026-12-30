import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import {
  writeUserLocaleOverride,
} from '../../../i18n/localePreference'
import {
  fetchHttpsCertificateStatus,
  fetchSystemFoundationSettings,
  rotateHttpsCertificate,
  saveSystemFoundationSettings,
  type HttpsCertificateStatus,
} from '../api/systemFoundationSettingsApi'
import { forgetVehicleMaxSpeedKmh } from '../api/vehicleSpeedLimits'
import {
  cloneFoundationSettings,
  createDefaultSystemFoundationSettings,
  AUDITOR_ROLE_OPTIONS,
  CIPHER_SUITE_OPTIONS,
  daysUntilSslExpiry,
  FOUNDATION_SECTIONS,
  formatNtpSyncTime,
  formatSslExpiresAtUtc,
  getApprovalValidityOptions,
  getIntervalOptions,
  getMqttAuthModeOptions,
  getMqttQosOptions,
  getTimeoutActionOptions,
  getTimeZoneOptions,
  translateSystemFoundationText,
  UI_LOCALE_OPTIONS,
  type FoundationSectionId,
  type SystemFoundationSettings,
} from '../systemFoundationSettings'
import {
  CheckboxOption,
  ChipMultiSelectField,
  FieldLabel,
  NumberStepperField,
  SelectField,
  SettingsFooter,
  TextField,
  ToggleRow,
} from './SettingsFormControls'
import { BackupSettings } from './BackupSettings'
import { DataRetentionSettings } from './DataRetentionSettings'
import { useAdminModePreference } from '../../schedule-management/utils/adminModePreference'
import { useSupervisorApprovalPreference } from '../../schedule-management/utils/supervisorApprovalPreference'
import { Button } from '../../../components/ui';
import { useAuth } from '../../access-control/AuthContext';
import { APP_VERSION, APP_VERSION_DATE } from '../../../config/appVersion';

/** 一組全域參數：標題與用途放在上方，讓人知道這些值給哪裡用 */
function ParamGroup({ title, usage, children }: { title: string; usage: string; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <section>
      <h3 className="text-body-m-bold text-text-primary">{title}</h3>
      <p className="mb-3 mt-0.5 text-body-xs text-text-quaternary">
        {t('systemFoundationExt.globalParamsExt.usagePrefix', { usage, defaultValue: `用途：${usage}` })}
      </p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
    </section>
  )
}

function SectionTitle({ children }: { children: string }) {
  return (
    <h2 className="mb-5 text-body-m-bold text-text-primary">{children}</h2>
  )
}

export function SystemFoundationSettingsPanel() {
  const { t, i18n } = useTranslation()
  // 沒有編輯權限不顯示儲存與更換憑證（BUG-083）
  const canEdit = useAuth().can('system.foundation.edit')
  const [section, setSection] = useState<FoundationSectionId>('locale')
  const [adminMode, setAdminMode] = useAdminModePreference()
  const [supervisorApproval, setSupervisorApproval] = useSupervisorApprovalPreference()
  const [saved, setSaved] = useState<SystemFoundationSettings>(() =>
    createDefaultSystemFoundationSettings(),
  )
  const [draft, setDraft] = useState<SystemFoundationSettings>(() =>
    createDefaultSystemFoundationSettings(),
  )
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [certStatus, setCertStatus] = useState<HttpsCertificateStatus | null>(
    null,
  )
  const [certLoadError, setCertLoadError] = useState<string | null>(null)
  const [certPem, setCertPem] = useState('')
  const [keyPem, setKeyPem] = useState('')
  const [rotating, setRotating] = useState(false)
  const [rotateError, setRotateError] = useState<string | null>(null)

  const loadCertificateStatus = useCallback(async () => {
    try {
      const status = await fetchHttpsCertificateStatus()
      setCertStatus(status)
      setCertLoadError(null)
    } catch (err) {
      setCertLoadError(err instanceof Error ? err.message : String(err))
    }
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const data = await fetchSystemFoundationSettings()
      setSaved(data)
      setDraft(cloneFoundationSettings(data))
      setLoadError(null)
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (section === 'ssl') void loadCertificateStatus()
  }, [section, loadCertificateStatus])

  const onCancel = () => {
    setDraft(cloneFoundationSettings(saved))
    setError(null)
  }

  const onSave = () => {
    setSaving(true)
    setError(null)
    void saveSystemFoundationSettings(draft)
      .then(async (next) => {
        // 車速上限可能改了：降級、圍籬表單下次重讀
        forgetVehicleMaxSpeedKmh()
        setSaved(next)
        setDraft(cloneFoundationSettings(next))
        // 儲存系統預設語系後同步介面
        writeUserLocaleOverride(next.locale.uiLocale)
        if (i18n.language !== next.locale.uiLocale) {
          await i18n.changeLanguage(next.locale.uiLocale)
        }
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => setSaving(false))
  }

  const onRotateCertificate = () => {
    setRotating(true)
    setRotateError(null)
    void rotateHttpsCertificate({
      certificatePem: certPem,
      privateKeyPem: keyPem,
    })
      .then((status) => {
        setCertStatus(status)
        setKeyPem('')
        setCertPem('')
      })
      .catch((err) => {
        setRotateError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => setRotating(false))
  }

  const readPemFile = (file: File | undefined, target: 'cert' | 'key') => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : ''
      if (target === 'cert') setCertPem(text)
      else setKeyPem(text)
    }
    reader.readAsText(file)
  }

  const sectionLabel = t(
    `systemFoundation.sections.${section}` as const,
  )

  return (
    <div className="flex min-h-0 flex-1 gap-4 overflow-hidden">
      <aside className="flex w-[220px] shrink-0 flex-col gap-0.5 overflow-y-auto rounded-2xl border border-border-quaternary bg-surface-popup p-2">
        {FOUNDATION_SECTIONS.map((item) => {
          const active = section === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`rounded-lg px-3 py-2.5 text-left text-body-s transition ${
                active
                  ? 'bg-link-tonal font-medium text-text-theme'
                  : 'text-text-tertiary hover:bg-link-standard hover:text-text-primary'
              }`}
            >
              {t(`systemFoundation.sections.${item.id}`)}
            </button>
          )
        })}
      </aside>

      <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border-quaternary bg-surface-popup p-5">
        {loading ? (
          <div className="flex flex-1 items-center justify-center text-body-s text-text-quaternary">
            {t('systemFoundation.loadingSettings')}
          </div>
        ) : loadError ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3">
            <p className="text-body-s text-status-error-emphasis">{translateSystemFoundationText(loadError, i18n.language)}</p>
            <Button hierarchy="subordinate" variant="tonal" onPress={() => void load()}>
              {t('common.retry')}
            </Button>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              {section === 'locale' ? (
                <>
                  <SectionTitle>{sectionLabel}</SectionTitle>
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <SelectField
                      label={t('systemFoundation.locale.uiLocale')}
                      value={draft.locale.uiLocale}
                      options={UI_LOCALE_OPTIONS}
                      onChange={(v) =>
                        setDraft((prev) => ({
                          ...prev,
                          locale: {
                            ...prev.locale,
                            uiLocale: v as typeof prev.locale.uiLocale,
                          },
                        }))
                      }
                    />
                    <SelectField
                      label={t('systemFoundation.locale.timeZone')}
                      value={draft.locale.timeZone}
                      options={getTimeZoneOptions(t)}
                      onChange={(v) =>
                        setDraft((prev) => ({
                          ...prev,
                          locale: { ...prev.locale, timeZone: v },
                        }))
                      }
                    />
                  </div>
                </>
              ) : null}

              {section === 'ntp' ? (
                <>
                  <SectionTitle>{sectionLabel}</SectionTitle>
                  <div className="space-y-4">
                    <TextField
                      label={t('systemFoundation.ntp.primary')}
                      value={draft.ntp.primaryServer}
                      onChange={(v) =>
                        setDraft((prev) => ({
                          ...prev,
                          ntp: { ...prev.ntp, primaryServer: v },
                        }))
                      }
                    />
                    <TextField
                      label={t('systemFoundation.ntp.backup')}
                      value={draft.ntp.backupServer}
                      onChange={(v) =>
                        setDraft((prev) => ({
                          ...prev,
                          ntp: { ...prev.ntp, backupServer: v },
                        }))
                      }
                    />
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <SelectField
                        label={t('systemFoundation.ntp.syncInterval')}
                        value={draft.ntp.syncInterval}
                        options={getIntervalOptions(t)}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            ntp: {
                              ...prev.ntp,
                              syncInterval:
                                v as typeof prev.ntp.syncInterval,
                            },
                          }))
                        }
                      />
                      <NumberStepperField
                        label={t('systemFoundation.ntp.maxDrift')}
                        value={draft.ntp.maxDriftMs}
                        unit={t('systemFoundation.units.ms')}
                        min={1}
                        max={60_000}
                        step={10}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            ntp: { ...prev.ntp, maxDriftMs: v },
                          }))
                        }
                      />
                    </div>
                    <div className="rounded-xl border border-border-quaternary bg-surface-sub-background px-4 py-3 text-body-s">
                      <p className="pb-1.5 text-body-xs text-text-tertiary">{t('systemFoundation.ntp.measureHint')}</p>
                      {saved.runtime?.ntp.server ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                          <span className="text-text-tertiary">{t('systemFoundation.ntp.measuredServer')}</span>
                          <span className="text-text-primary">{saved.runtime.ntp.server}</span>
                        </div>
                      ) : null}
                      {saved.runtime?.ntp.lastError ? (
                        <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                          <span className="text-text-tertiary">{t('systemFoundation.ntp.lastError')}</span>
                          <span className="text-status-warning">{translateSystemFoundationText(saved.runtime.ntp.lastError, i18n.language)}</span>
                        </div>
                      ) : null}
                      <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                        <span className="text-text-tertiary">
                          {t('systemFoundation.ntp.lastSync')}
                        </span>
                        <span className="tabular-nums text-text-primary">
                          {formatNtpSyncTime(
                            draft.ntp.lastSyncAt,
                            draft.locale.timeZone,
                            t('systemFoundation.ntp.notSynced'),
                          )}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                        <span className="text-text-tertiary">{t('systemFoundation.ntp.currentOffset')}</span>
                        <span
                          className={`tabular-nums ${
                            draft.ntp.currentOffsetMs == null
                              ? 'text-text-quaternary'
                              : Math.abs(draft.ntp.currentOffsetMs) <=
                                  draft.ntp.maxDriftMs
                                ? 'text-status-success'
                                : 'text-status-warning'
                          }`}
                        >
                          {draft.ntp.currentOffsetMs == null
                            ? '—'
                            : t('systemFoundationExt.form.offsetWithStatus', {
                                offset: `${draft.ntp.currentOffsetMs >= 0 ? '+' : ''}${draft.ntp.currentOffsetMs.toFixed(3)}`,
                                status:
                                  Math.abs(draft.ntp.currentOffsetMs) <= draft.ntp.maxDriftMs
                                    ? t('systemFoundation.ntp.normal')
                                    : t('systemFoundation.ntp.overThreshold'),
                                defaultValue: `${draft.ntp.currentOffsetMs >= 0 ? '+' : ''}${draft.ntp.currentOffsetMs.toFixed(3)} ms（${
                                  Math.abs(draft.ntp.currentOffsetMs) <= draft.ntp.maxDriftMs
                                    ? t('systemFoundation.ntp.normal')
                                    : t('systemFoundation.ntp.overThreshold')
                                }）`,
                              })}
                        </span>
                      </div>
                    </div>
                  </div>
                </>
              ) : null}

              {section === 'dataRetention' ? (
                <>
                  <SectionTitle>{sectionLabel}</SectionTitle>
                  <DataRetentionSettings />
                </>
              ) : null}

              {section === 'backup' ? (
                <>
                  <SectionTitle>{sectionLabel}</SectionTitle>
                  <BackupSettings />
                </>
              ) : null}

              {section === 'ssl' ? (
                <>
                  <div className="mb-5 flex items-start justify-between gap-3">
                    <h2 className="text-body-m-bold text-text-primary">
                      {sectionLabel}
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1.5 text-body-xs ${
                        certStatus?.protected
                          ? 'text-status-success'
                          : 'text-status-warning'
                      }`}
                    >
                      <span
                        className={`size-1.5 rounded-full ${
                          certStatus?.protected
                            ? 'bg-status-success'
                            : 'bg-status-warning'
                        }`}
                      />
                      {certStatus?.protected
                        ? t('systemFoundation.ssl.protected')
                        : t('systemFoundation.ssl.unprotected')}
                    </span>
                  </div>
                  <div className="space-y-5">
                    {certLoadError ? (
                      <p className="text-body-xs text-status-error-emphasis">{translateSystemFoundationText(certLoadError, i18n.language)}</p>
                    ) : null}

                    <div>
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h3 className="text-body-m-bold text-text-primary">
                          {t('systemFoundation.ssl.activeInfo')}
                        </h3>
                        <div className="flex items-center gap-3">
                          {certStatus?.expiresAt
                            ? (() => {
                                const days = daysUntilSslExpiry(
                                  certStatus.expiresAt,
                                )
                                return days == null ? null : (
                                  <span className="text-body-xs text-status-success">
                                    {t('systemFoundation.ssl.daysLeft', {
                                      days: days.toLocaleString('en-US'),
                                    })}
                                  </span>
                                )
                              })()
                            : null}
                          <Button hierarchy="subordinate" variant="text" onPress={() => void loadCertificateStatus()}>
                            {t('systemFoundation.ssl.reloadStatus')}
                          </Button>
                        </div>
                      </div>
                      {!certStatus?.certificatePresent ? (
                        <p className="rounded-xl border border-dashed border-border-quaternary bg-surface-sub-background px-4 py-6 text-center text-body-s text-text-quaternary">
                          {t('systemFoundation.ssl.noCert')}
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                          <div className="rounded-xl border border-border-quaternary bg-surface-sub-background px-4 py-3">
                            <p className="text-body-xs text-text-quaternary">
                              {t('systemFoundation.ssl.boundDomain')}
                            </p>
                            <p className="mt-1.5 truncate text-body-s text-text-theme">
                              {certStatus.boundDomain ?? '—'}
                            </p>
                          </div>
                          <div className="rounded-xl border border-border-quaternary bg-surface-sub-background px-4 py-3">
                            <p className="text-body-xs text-text-quaternary">
                              {t('systemFoundation.ssl.issuer')}
                            </p>
                            <p className="mt-1.5 truncate text-body-s text-text-primary">
                              {certStatus.issuer ?? '—'}
                            </p>
                          </div>
                          <div className="rounded-xl border border-border-quaternary bg-surface-sub-background px-4 py-3">
                            <p className="text-body-xs text-text-quaternary">
                              {t('systemFoundation.ssl.expiresAt')}
                            </p>
                            <p className="mt-1.5 truncate text-body-s tabular-nums text-text-primary">
                              {certStatus.expiresAt
                                ? formatSslExpiresAtUtc(certStatus.expiresAt)
                                : '—'}
                            </p>
                          </div>
                        </div>
                      )}
                      {certStatus?.certificatePresent &&
                      !certStatus.keyMatchesCertificate ? (
                        <p className="mt-2 text-body-xs text-status-warning">
                          {certStatus.privateKeyPresent
                            ? t('systemFoundation.ssl.keyMismatch')
                            : t('systemFoundation.ssl.keyMissing')}
                        </p>
                      ) : null}
                      {certStatus?.fingerprintSha256 ? (
                        <p className="mt-2 break-all text-body-xs text-text-quaternary">
                          {t('systemFoundation.ssl.fingerprint')}:{' '}
                          {certStatus.fingerprintSha256}
                        </p>
                      ) : null}
                    </div>

                    <div className="rounded-xl border border-border-quaternary bg-surface-sub-background px-4 py-4">
                      <h3 className="text-body-m-bold text-text-primary">
                        {t('systemFoundation.ssl.rotateTitle')}
                      </h3>
                      <p className="mt-1 text-body-xs text-text-quaternary">
                        {t('systemFoundation.ssl.rotateHint')}
                      </p>
                      <div className="mt-4 space-y-3">
                        <label className="block">
                          <FieldLabel>
                            {t('systemFoundation.ssl.certPem')}
                          </FieldLabel>
                          <input
                            type="file"
                            accept=".crt,.pem,.cer,.cert,text/plain"
                            className="mb-2 block w-full text-body-xs text-text-tertiary file:mr-3 file:rounded-md file:border-0 file:bg-surface-secondary file:px-3 file:py-1.5 file:text-body-xs file:text-text-primary"
                            onChange={(e) =>
                              readPemFile(e.target.files?.[0], 'cert')
                            }
                          />
                          <textarea
                            value={certPem}
                            onChange={(e) => setCertPem(e.target.value)}
                            rows={4}
                            placeholder={t(
                              'systemFoundation.ssl.pastePlaceholder',
                            )}
                            className="w-full rounded-lg border border-border-quaternary bg-surface-primary px-3 py-2 font-mono text-body-xs text-text-primary outline-none placeholder:text-text-quaternary focus:border-border-theme"
                            spellCheck={false}
                            autoComplete="off"
                          />
                        </label>
                        <label className="block">
                          <FieldLabel>
                            {t('systemFoundation.ssl.keyPem')}
                          </FieldLabel>
                          <input
                            type="file"
                            accept=".key,.pem,text/plain"
                            className="mb-2 block w-full text-body-xs text-text-tertiary file:mr-3 file:rounded-md file:border-0 file:bg-surface-secondary file:px-3 file:py-1.5 file:text-body-xs file:text-text-primary"
                            onChange={(e) =>
                              readPemFile(e.target.files?.[0], 'key')
                            }
                          />
                          <textarea
                            value={keyPem}
                            onChange={(e) => setKeyPem(e.target.value)}
                            rows={3}
                            placeholder={t(
                              'systemFoundation.ssl.pastePlaceholder',
                            )}
                            className="w-full rounded-lg border border-border-quaternary bg-surface-primary px-3 py-2 font-mono text-body-xs text-text-primary outline-none placeholder:text-text-quaternary focus:border-border-theme"
                            spellCheck={false}
                            autoComplete="off"
                          />
                        </label>
                        {rotateError ? (
                          <p className="text-body-xs text-status-error-emphasis">
                            {translateSystemFoundationText(rotateError, i18n.language)}
                          </p>
                        ) : null}
                        {canEdit ? <Button
                          disabled={rotating || !certPem.trim() || !keyPem.trim()}
                          onPress={onRotateCertificate}
                        >
                          {rotating
                            ? t('systemFoundation.ssl.rotating')
                            : t('systemFoundation.ssl.rotate')}
                        </Button> : null}
                      </div>
                    </div>

                    <div>
                      <FieldLabel>
                        {t('systemFoundation.ssl.tlsVersions')}
                      </FieldLabel>
                      <div className="mt-1 flex flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:gap-4">
                        <CheckboxOption
                          label={t('systemFoundation.ssl.tls11')}
                          checked={false}
                          disabled
                          onChange={() => undefined}
                        />
                        <CheckboxOption
                          label={t('systemFoundation.ssl.tls12')}
                          checked={draft.ssl.allowTls12}
                          onChange={(checked) =>
                            setDraft((prev) => ({
                              ...prev,
                              ssl: {
                                ...prev.ssl,
                                allowTls11: false,
                                allowTls12: checked,
                              },
                            }))
                          }
                        />
                        <CheckboxOption
                          label={t('systemFoundation.ssl.tls13')}
                          checked={draft.ssl.allowTls13}
                          onChange={(checked) =>
                            setDraft((prev) => ({
                              ...prev,
                              ssl: {
                                ...prev.ssl,
                                allowTls11: false,
                                allowTls13: checked,
                              },
                            }))
                          }
                        />
                      </div>
                    </div>

                    <SelectField
                      label={t('systemFoundation.ssl.cipherSuite')}
                      value={draft.ssl.cipherSuite}
                      options={CIPHER_SUITE_OPTIONS}
                      onChange={(v) =>
                        setDraft((prev) => ({
                          ...prev,
                          ssl: {
                            ...prev.ssl,
                            cipherSuite: v as typeof prev.ssl.cipherSuite,
                          },
                        }))
                      }
                    />
                  </div>
                </>
              ) : null}

              {section === 'security' ? (
                <>
                  <SectionTitle>{sectionLabel}</SectionTitle>
                  <div className="space-y-4">
                    <div className="rounded-xl border border-border-quaternary bg-surface-sub-background px-4 py-3">
                      <p className="mb-2 text-body-xs text-text-quaternary">{t('systemFoundation.security.mechanism')}</p>
                      <ToggleRow
                        label={t('systemFoundation.security.dualConfirm')}
                        checked={draft.security.dualConfirmEnabled}
                        onChange={(checked) =>
                          setDraft((prev) => ({
                            ...prev,
                            security: {
                              ...prev.security,
                              dualConfirmEnabled: checked,
                            },
                          }))
                        }
                      />
                    </div>

                    <div className="rounded-xl border border-border-quaternary bg-surface-sub-background px-4 py-4">
                      <p className="mb-3 text-body-xs text-text-quaternary">
                        {t('systemFoundation.security.auditLimits')}
                      </p>
                      <div className="space-y-4">
                        <ChipMultiSelectField
                          label={t('systemFoundation.security.auditorRoles')}
                          selectedIds={draft.security.auditorRoleIds}
                          options={AUDITOR_ROLE_OPTIONS}
                          placeholder={t('systemFoundation.security.pickRoles')}
                          onChange={(ids) =>
                            setDraft((prev) => ({
                              ...prev,
                              security: {
                                ...prev.security,
                                auditorRoleIds: ids,
                              },
                            }))
                          }
                        />
                        <SelectField
                          label={t('systemFoundation.security.approvalValidity')}
                          value={String(
                            draft.security.approvalValidityMinutes,
                          )}
                          options={getApprovalValidityOptions(t)}
                          onChange={(v) =>
                            setDraft((prev) => ({
                              ...prev,
                              security: {
                                ...prev.security,
                                approvalValidityMinutes: Number(
                                  v,
                                ) as typeof prev.security.approvalValidityMinutes,
                              },
                            }))
                          }
                        />
                        <SelectField
                          label={t('systemFoundation.security.timeoutAction')}
                          value={draft.security.timeoutAction}
                          options={getTimeoutActionOptions(t)}
                          onChange={(v) =>
                            setDraft((prev) => ({
                              ...prev,
                              security: {
                                ...prev.security,
                                timeoutAction:
                                  v as typeof prev.security.timeoutAction,
                              },
                            }))
                          }
                        />
                      </div>
                    </div>
                  </div>
                </>
              ) : null}

              {section === 'mqtt' ? (
                <>
                  <SectionTitle>{sectionLabel}</SectionTitle>
                  <div className="space-y-4">
                    {saved.runtime?.mqtt ? (
                      <div className="rounded-xl border border-border-quaternary bg-surface-sub-background px-4 py-3 text-body-s">
                        <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                          <span className="text-text-tertiary">{t('systemFoundation.mqtt.runtimeTitle')}</span>
                          <span className="tabular-nums text-text-primary">
                            {saved.runtime.mqtt.host}:{saved.runtime.mqtt.port}
                            {t('systemFoundationExt.form.lparen', { defaultValue: '（' })}
                            <span className={saved.runtime.mqtt.reachable ? 'text-status-success' : 'text-status-error-emphasis'}>
                              {saved.runtime.mqtt.reachable ? t('systemFoundation.mqtt.runtimeReachable') : t('systemFoundation.mqtt.runtimeUnreachable')}
                            </span>
                            {t('systemFoundationExt.form.rparen', { defaultValue: '）' })}
                          </span>
                        </div>
                        <p className="pt-1.5 text-body-xs text-text-tertiary">{t('systemFoundation.mqtt.runtimeHint')}</p>
                      </div>
                    ) : null}
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <TextField
                        label={t('systemFoundation.mqtt.brokerHost')}
                        value={draft.mqtt.brokerHost}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            mqtt: { ...prev.mqtt, brokerHost: v },
                          }))
                        }
                      />
                      <NumberStepperField
                        label={t('systemFoundation.mqtt.port')}
                        value={draft.mqtt.brokerPort}
                        min={1}
                        max={65535}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            mqtt: { ...prev.mqtt, brokerPort: v },
                          }))
                        }
                      />
                      <SelectField
                        label={t('systemFoundation.mqtt.authMode')}
                        value={draft.mqtt.authMode}
                        options={getMqttAuthModeOptions(t)}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            mqtt: {
                              ...prev.mqtt,
                              authMode: v as typeof prev.mqtt.authMode,
                            },
                          }))
                        }
                      />
                      <SelectField
                        label={t('systemFoundation.mqtt.qos')}
                        value={String(draft.mqtt.qos)}
                        options={getMqttQosOptions(t)}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            mqtt: {
                              ...prev.mqtt,
                              qos: Number(v) as typeof prev.mqtt.qos,
                            },
                          }))
                        }
                      />
                      <TextField
                        label={t('systemFoundation.mqtt.clientPrefix')}
                        value={draft.mqtt.clientIdPrefix}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            mqtt: { ...prev.mqtt, clientIdPrefix: v },
                          }))
                        }
                      />
                      <NumberStepperField
                        label={t('systemFoundation.mqtt.keepalive')}
                        value={draft.mqtt.keepaliveSeconds}
                        unit={t('systemFoundation.mqtt.seconds')}
                        min={10}
                        max={600}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            mqtt: { ...prev.mqtt, keepaliveSeconds: v },
                          }))
                        }
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 border-t border-border-quaternary pt-4 md:grid-cols-2">
                      <TextField
                        label={t('systemFoundation.mqtt.username')}
                        value={draft.mqtt.username}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            mqtt: { ...prev.mqtt, username: v },
                          }))
                        }
                      />
                      <TextField
                        label={t('systemFoundation.mqtt.password')}
                        type="password"
                        value={draft.mqtt.password}
                        placeholder="••••••••••••••••"
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            mqtt: { ...prev.mqtt, password: v },
                          }))
                        }
                      />
                    </div>
                  </div>
                </>
              ) : null}

              {section === 'globalParams' ? (
                <>
                  <SectionTitle>{sectionLabel}</SectionTitle>
                  <div className="space-y-6">
                    <ParamGroup
                      title={t('systemFoundationExt.globalParamsExt.vehicleTitle', { defaultValue: '車輛' })}
                      usage={t('systemFoundationExt.globalParamsExt.vehicleUsage', { defaultValue: '系統上線的設計值。降級運轉的限速、虛擬圍籬的速限、解除後恢復車速都不能超過它' })}
                    >
                      <NumberStepperField
                        label={t('systemFoundationExt.globalParamsExt.vehicleMaxSpeed', { defaultValue: '車輛最高設計車速' })}
                        value={draft.globalParams.vehicleMaxSpeedKmh}
                        unit="km/h"
                        min={1}
                        max={200}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            globalParams: {
                              ...prev.globalParams,
                              vehicleMaxSpeedKmh: v,
                            },
                          }))
                        }
                      />
                    </ParamGroup>
                    <ParamGroup
                      title={t('systemFoundationExt.globalParamsExt.tripOpsTitle', { defaultValue: '班次營運' })}
                      usage={t('systemFoundationExt.globalParamsExt.tripOpsUsage', { defaultValue: '班車延誤事件、班次統計、班次運行紀錄、儀表板，以及給乘客與對外 API 的 ETA 延誤狀態' })}
                    >
                      <NumberStepperField
                        label={t('systemFoundationExt.globalParamsExt.tripDelayTolerance', { defaultValue: '班車延誤判定（超過計畫）' })}
                        value={draft.globalParams.tripDelayToleranceSeconds}
                        unit={t('systemFoundation.mqtt.seconds')}
                        min={0}
                        max={3600}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            globalParams: {
                              ...prev.globalParams,
                              tripDelayToleranceSeconds: v,
                            },
                          }))
                        }
                      />
                      <NumberStepperField
                        label={t('systemFoundationExt.globalParamsExt.tripMajorDelay', { defaultValue: '班車嚴重延誤判定（超過計畫）' })}
                        value={draft.globalParams.tripMajorDelaySeconds}
                        unit={t('systemFoundation.mqtt.seconds')}
                        min={0}
                        max={3600}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            globalParams: {
                              ...prev.globalParams,
                              tripMajorDelaySeconds: v,
                            },
                          }))
                        }
                      />
                    </ParamGroup>
                    <ParamGroup
                      title={t('systemFoundationExt.globalParamsExt.degradedTitle', { defaultValue: '降級運轉' })}
                      usage={t('systemFoundationExt.globalParamsExt.degradedUsage', { defaultValue: '降級解除時，車輛恢復使用的車速上限（降級運轉管理）' })}
                    >
                      <NumberStepperField
                        label={t('systemFoundationExt.globalParamsExt.recoverySpeedLimit', { defaultValue: '解除後恢復車速上限' })}
                        value={draft.globalParams.defaultVehicleSpeedLimitKmh}
                        unit="km/h"
                        min={1}
                        max={draft.globalParams.vehicleMaxSpeedKmh}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            globalParams: {
                              ...prev.globalParams,
                              defaultVehicleSpeedLimitKmh: v,
                            },
                          }))
                        }
                      />
                    </ParamGroup>
                    <ParamGroup
                      title={t('systemFoundationExt.globalParamsExt.controlPointsTitle', { defaultValue: '控制點' })}
                      usage={t('systemFoundationExt.globalParamsExt.controlPointsUsage', { defaultValue: '建議保持停用，車輛會車由號誌管理。停用時，拓樸畫面不顯示控制點，發給車輛的訂單也不帶控制點資訊' })}
                    >
                      <ToggleRow
                        label={t('systemFoundationExt.globalParamsExt.controlPointsDisabled', { defaultValue: '停用控制點' })}
                        checked={draft.globalParams.controlPointsDisabled}
                        onChange={(v) =>
                          setDraft((prev) => ({
                            ...prev,
                            globalParams: {
                              ...prev.globalParams,
                              controlPointsDisabled: v,
                            },
                          }))
                        }
                      />
                    </ParamGroup>
                  </div>
                </>
              ) : null}
              {section === 'operation' ? (
                <>
                  <SectionTitle>{sectionLabel}</SectionTitle>
                  <p className="mb-4 text-body-xs text-text-quaternary">
                    {t('systemFoundation.operation.hint')}
                  </p>
                  <div className="max-w-xl space-y-4">
                    <div>
                      <ToggleRow
                        label={t('shell.switchAdmin')}
                        checked={adminMode}
                        onChange={setAdminMode}
                      />
                      <p className="text-body-xs text-text-quaternary">{t('shell.switchAdminHint')}</p>
                    </div>
                    <div>
                      <ToggleRow
                        label={t('shell.supervisorApproval')}
                        checked={supervisorApproval}
                        onChange={setSupervisorApproval}
                      />
                      <p className="text-body-xs text-text-quaternary">{t('shell.supervisorApprovalHint')}</p>
                    </div>
                  </div>
                </>
              ) : null}
              {section === 'version' ? (
                <>
                  <SectionTitle>{sectionLabel}</SectionTitle>
                  <div className="max-w-xl rounded-xl border border-border-quaternary bg-surface-sub-background px-4 py-3 text-body-s">
                    <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                      <span className="text-text-tertiary">{t('systemFoundation.version.number')}</span>
                      <span className="tabular-nums text-text-primary">{APP_VERSION}</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                      <span className="text-text-tertiary">{t('systemFoundation.version.date')}</span>
                      <span className="tabular-nums text-text-primary">{APP_VERSION_DATE}</span>
                    </div>
                  </div>
                  <p className="mt-3 text-body-xs text-text-quaternary">{t('systemFoundation.version.hint')}</p>
                </>
              ) : null}
            </div>

            {/* 操作模式是這台瀏覽器的偏好、切換即生效，不走系統設定的儲存流程；版本資訊只供查看 */}
            {!canEdit || section === 'operation' || section === 'dataRetention' || section === 'backup' || section === 'version' ? null : (
              <SettingsFooter
                saving={saving}
                error={error ? translateSystemFoundationText(error, i18n.language) : null}
                onCancel={onCancel}
                onSave={onSave}
              />
            )}
          </>
        )}
      </section>
    </div>
  )
}

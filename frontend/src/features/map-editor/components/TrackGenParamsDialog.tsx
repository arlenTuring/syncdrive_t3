import { useTranslation } from 'react-i18next'
import { Button, Dialog } from '../../../components/ui'
import type { TrackGenRecord, TrackKind } from '../utils/trackGenFacility'

/** 一個由軌道生成建出來的 Area，以及它生成當下的參數 */
export type TrackGenParamsEntry = {
  areaId: string
  areaName: string
  /** area＝記在 Area 上；basemap＝從還在的高精地圖元件讀；null＝都沒有留下 */
  source: 'area' | 'basemap' | null
  record: TrackGenRecord | null
  /** 地圖上這個 Area 現在的軌道數，依種類 */
  trackCounts: Record<TrackKind, number>
}

const TRACK_KINDS: TrackKind[] = ['rect', 'corner', 'taper', 'switch', 'cross']

type Props = {
  open: boolean
  entries: TrackGenParamsEntry[]
  onClose: () => void
}

/**
 * 檢視軌道生成參數。
 *
 * 只讀：要改參數得回到編輯模式選取高精地圖元件重新生成。這裡回答的是「這張圖當初
 * 怎麼調的」——軌道寬、一塊代表幾公尺、微調與合併了哪些塊。
 */
export function TrackGenParamsDialog({ open, entries, onClose }: Props) {
  const { t, i18n } = useTranslation()
  if (!open) return null

  const formatTime = (iso: string | null) => {
    if (!iso) return t('mapEditor.trackGenParams.notRecorded')
    const d = new Date(iso)
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(i18n.language)
  }

  return (
    <Dialog
      title={t('mapEditor.trackGenParams.title')}
      onClose={onClose}
      size="lg"
      footer={
        <Button hierarchy="subordinate" variant="tonal" onPress={onClose}>
          {t('common.close')}
        </Button>
      }
    >
      {entries.length === 0 ? (
        <p className="text-body-s text-text-tertiary">{t('mapEditor.trackGenParams.empty')}</p>
      ) : (
        entries.map((entry) => {
          const r = entry.record
          const counts = TRACK_KINDS.filter((k) => entry.trackCounts[k] > 0)
          return (
            <section
              key={entry.areaId}
              className="flex flex-col gap-3 rounded-lg bg-surface-sub-popup p-4"
            >
              <div className="text-body-m-bold text-text-primary">{entry.areaName}</div>

              {r ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-body-s">
                  <Row label={t('mapEditor.trackGenParams.file')}>
                    {r.fileName ?? t('mapEditor.trackGenParams.notRecorded')}
                  </Row>
                  <Row label={t('mapEditor.trackGenParams.rotation')}>
                    {r.rotationDeg == null
                      ? t('mapEditor.trackGenParams.notRecorded')
                      : `${r.rotationDeg}°`}
                  </Row>
                  <Row label={t('mapEditor.trackGenParams.trackWidth')}>
                    {`${r.blockSize.trackWidthPx} px`}
                  </Row>
                  <Row label={t('mapEditor.trackGenParams.metersX')}>
                    {`${r.blockSize.metersPerBlockX} ${t('mapEditor.trackGenParams.meters')}`}
                  </Row>
                  <Row label={t('mapEditor.trackGenParams.metersY')}>
                    {`${r.blockSize.metersPerBlockY} ${t('mapEditor.trackGenParams.meters')}`}
                  </Row>
                  <Row label={t('mapEditor.trackGenParams.nudges')}>
                    {t('mapEditor.trackGenParams.count', { n: r.nudges.length })}
                  </Row>
                  <Row label={t('mapEditor.trackGenParams.merges')}>
                    {t('mapEditor.trackGenParams.count', { n: r.merges.length })}
                  </Row>
                  {r.groups.length > 0 ? (
                    <Row label={t('mapEditor.trackGenParams.groups')}>
                      <span className="flex flex-wrap gap-2">
                        {r.groups.map((g) => (
                          <span key={g.code} className="inline-flex items-center gap-1">
                            <span
                              className="size-3 rounded-sm border border-border-tertiary"
                              style={{ backgroundColor: g.color }}
                              aria-hidden
                            />
                            {`${g.code} × ${g.count}`}
                          </span>
                        ))}
                      </span>
                    </Row>
                  ) : null}
                  <Row label={t('mapEditor.trackGenParams.generatedAt')}>
                    {formatTime(r.generatedAt)}
                  </Row>
                </dl>
              ) : (
                <p className="text-body-s text-status-warning-emphasis">
                  {t('mapEditor.trackGenParams.lost')}
                </p>
              )}

              {entry.source === 'basemap' ? (
                <p className="text-body-xs text-text-quaternary">
                  {t('mapEditor.trackGenParams.fromBasemap')}
                </p>
              ) : null}

              {counts.length > 0 ? (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-body-xs text-text-tertiary">
                  <span>{t('mapEditor.trackGenParams.tracksNow')}</span>
                  {counts.map((k) => (
                    <span key={k}>
                      {t(`mapEditor.trackGen.kinds.${k}`)}{' '}
                      <span className="text-text-primary">{entry.trackCounts[k]}</span>
                    </span>
                  ))}
                </div>
              ) : null}

              {r && r.nudges.length > 0 ? (
                <details className="text-body-xs text-text-tertiary">
                  <summary className="cursor-pointer text-text-secondary">
                    {t('mapEditor.trackGenParams.nudgeList')}
                  </summary>
                  <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1">
                    {r.nudges.map((n, i) => (
                      <li key={`${n.name}-${n.end}-${n.mouth ?? ''}-${i}`}>
                        {`${n.name}${n.mouth ? `（${n.mouth}）` : `（${n.end}）`} ${n.dPx > 0 ? '+' : ''}${n.dPx.toFixed(1)} px`}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}

              {r && r.merges.length > 0 ? (
                <details className="text-body-xs text-text-tertiary">
                  <summary className="cursor-pointer text-text-secondary">
                    {t('mapEditor.trackGenParams.mergeList')}
                  </summary>
                  <ul className="mt-2 grid grid-cols-3 gap-x-6 gap-y-1">
                    {r.merges.map((m, i) => (
                      <li key={`${m.from}-${m.to}-${i}`}>{`${m.from} → ${m.to}`}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </section>
          )
        })
      )}
    </Dialog>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-text-tertiary">{label}</dt>
      <dd className="text-text-primary">{children}</dd>
    </>
  )
}

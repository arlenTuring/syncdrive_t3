import { useTranslation } from 'react-i18next'
import type { MapAreaObject } from '../types/area'
import type { MapBasemapObject } from '../types/basemap'
import type { FacilityObject } from '../types/facility'
import {
  areaSupportsAutoFieldCoords,
} from '../utils/facilityRefFieldAuto'
import {
  shouldAutoSeedRefFieldBounds,
  syncAutoRefFieldBoundsFromPlacement,
  patchRefFieldCornersAndBounds,
} from '../utils/facilityRefFieldBoundsAuto'
import {
  describeRefFieldBoundsIssue,
  getRefFieldBounds,
  hasValidRefFieldBounds,
  isZeroRefFieldBoundsSpan,
  normalizeRefFieldBoundsParameters,
  patchRefFieldBounds,
  refFieldBoundsSpanMeters,
  type RefFieldBoundsMeters,
} from '../utils/facilityRefFieldBounds'
import {
  getRefFieldCorners,
  hasValidRefFieldCorners,
  REF_FIELD_CORNER_LABELS,
  REF_FIELD_CORNERS_M,
  type RefFieldCornerMeters,
} from '../utils/facilityRefFieldCorners'
import { Button } from '../../../components/ui';

type Props = {
  facility: FacilityObject
  area?: MapAreaObject | null
  basemaps?: readonly MapBasemapObject[]
  readOnly: boolean
  onPatchParameters: (patch: Record<string, unknown>) => void
  onFieldFocus: () => void
  onFieldBlur: () => void
}

function commitBounds(
  key: keyof RefFieldBoundsMeters,
  value: number | null,
  parameters: Record<string, unknown> | undefined,
  onPatchParameters: Props['onPatchParameters'],
) {
  onPatchParameters(patchRefFieldBounds(parameters, { [key]: value }))
}

export function FacilityRefFieldBoundsSection({
  facility,
  area = null,
  basemaps,
  readOnly,
  onPatchParameters,
  onFieldFocus,
  onFieldBlur,
}: Props) {
  const { t } = useTranslation()
  const bounds = getRefFieldBounds(facility.parameters)
  const params = facility.parameters
  const span = refFieldBoundsSpanMeters(bounds)
  const hasBounds = hasValidRefFieldBounds(facility.parameters)
  const isZero = isZeroRefFieldBoundsSpan(facility.parameters)
  const boundsIssue = describeRefFieldBoundsIssue(facility.parameters)
  const autoMapped =
    shouldAutoSeedRefFieldBounds(facility.type) &&
    !!area &&
    areaSupportsAutoFieldCoords(area, basemaps)
  const isTaper = facility.name === 'RailTaper'
  const corners = getRefFieldCorners(facility.parameters)
  const hasCorners = hasValidRefFieldCorners(facility.parameters)

  const handleBlur = () => {
    if (!isTaper) {
      const normalized = normalizeRefFieldBoundsParameters(params)
      if (normalized) onPatchParameters(normalized)
    }
    onFieldBlur()
  }

  const handleResyncFromCanvas = () => {
    if (!area || readOnly) return
    const next = syncAutoRefFieldBoundsFromPlacement(facility, area, basemaps)
    if (next === facility) return
    if (isTaper) {
      onPatchParameters({
        [REF_FIELD_CORNERS_M]: next.parameters?.[REF_FIELD_CORNERS_M],
        ...patchRefFieldBounds({}, getRefFieldBounds(next.parameters)),
      })
      return
    }
    onPatchParameters(patchRefFieldBounds({}, getRefFieldBounds(next.parameters)))
  }

  const commitCorner = (
    index: number,
    axis: 'xM' | 'yM',
    value: number | null,
  ) => {
    const next: RefFieldCornerMeters[] = corners.map((c, i) =>
      i === index ? { ...c, [axis]: value } : { ...c },
    )
    onPatchParameters(patchRefFieldCornersAndBounds(params, next))
  }

  const boundFields: {
    key: keyof RefFieldBoundsMeters
    label: string
    id: string
  }[] = [
    { key: 'xMinM', label: t('mapFenceExt.refFieldBounds.xMin'), id: 'facility-ref-x-min' },
    { key: 'xMaxM', label: t('mapFenceExt.refFieldBounds.xMax'), id: 'facility-ref-x-max' },
    { key: 'yMinM', label: t('mapFenceExt.refFieldBounds.yMin'), id: 'facility-ref-y-min' },
    { key: 'yMaxM', label: t('mapFenceExt.refFieldBounds.yMax'), id: 'facility-ref-y-max' },
  ]

  return (
    <section className="space-y-2.5 rounded-lg border border-status-success-light bg-zinc-950/45 p-3">
      <h3 className="text-caption-2 uppercase text-status-success">
        {t('mapFenceExt.refFieldBounds.title')}
      </h3>
      <p className="text-caption-2 text-text-tertiary">
        {isTaper
          ? readOnly
            ? t('mapFenceExt.refFieldBounds.taperReadOnly')
            : autoMapped
              ? t('mapFenceExt.refFieldBounds.taperAuto')
              : t('mapFenceExt.refFieldBounds.taperManual')
          : readOnly
            ? t('mapFenceExt.refFieldBounds.boxReadOnly')
            : autoMapped
              ? t('mapFenceExt.refFieldBounds.boxAuto')
              : t('mapFenceExt.refFieldBounds.boxManual')}
      </p>

      {isTaper ? (
        <>
          {!hasCorners && !isZero ? (
            <p className="text-caption-2 text-status-warning">
              {t('mapFenceExt.refFieldBounds.fillAllCorners')}
            </p>
          ) : null}
          {autoMapped && !readOnly ? (
            <Button hierarchy="subordinate" variant="outlined" onPress={handleResyncFromCanvas}>
              {hasCorners
                ? t('mapFenceExt.refFieldBounds.recalcCorners')
                : t('mapFenceExt.refFieldBounds.estimateCorners')}
            </Button>
          ) : null}
          <div className="space-y-2">
            {REF_FIELD_CORNER_LABELS.map((label, index) => {
              const corner = corners[index]!
              return (
                <div
                  key={label}
                  className="rounded-md border border-border-quaternary bg-surface-secondary p-2"
                >
                  <p className="mb-1.5 text-caption-2 text-status-success">
                    {t('mapFenceExt.refFieldBounds.cornerLabel', { label })}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { axis: 'xM' as const, axisLabel: t('mapFenceExt.refFieldBounds.axisX'), id: `taper-c${index}-x` },
                        { axis: 'yM' as const, axisLabel: t('mapFenceExt.refFieldBounds.axisY'), id: `taper-c${index}-y` },
                      ] as const
                    ).map(({ axis, axisLabel, id }) => (
                      <label key={axis} htmlFor={id} className="block text-caption-2 text-text-tertiary">
                        {axisLabel}
                        <input
                          id={id}
                          type="number"
                          step={0.1}
                          readOnly={readOnly}
                          value={corner[axis] === null ? '' : String(corner[axis])}
                          onChange={(e) => {
                            const raw = e.target.value.trim()
                            if (raw === '') {
                              commitCorner(index, axis, null)
                              return
                            }
                            const n = Number.parseFloat(raw)
                            if (!Number.isFinite(n)) return
                            commitCorner(index, axis, n)
                          }}
                          onFocus={onFieldFocus}
                          onBlur={handleBlur}
                          placeholder="—"
                          className="mt-1 w-full rounded-md border border-border-tertiary bg-surface-sub-background px-2 py-1.5 font-mono text-body-xs text-text-primary outline-none focus:border-status-success read-only:opacity-90"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </>
      ) : (
        <>
          {span ? (
            <p className="rounded-md border border-border-quaternary bg-surface-secondary px-2 py-1.5 font-mono text-body-xs text-text-primary">
              {t('mapFenceExt.refFieldBounds.spanSummary', { w: span.w.toFixed(2), h: span.h.toFixed(2) })}
            </p>
          ) : null}
          {isZero ? (
            <p className="text-caption-2 text-text-tertiary">
              {t('mapFenceExt.refFieldBounds.zeroBoundsNote')}
            </p>
          ) : null}
          {!hasBounds && !isZero && boundsIssue ? (
            <p className="text-caption-2 text-status-warning">{boundsIssue}</p>
          ) : null}
          {autoMapped && !readOnly ? (
            <Button hierarchy="subordinate" variant="outlined" onPress={handleResyncFromCanvas}>
              {hasBounds
                ? t('mapFenceExt.refFieldBounds.recalcBounds')
                : t('mapFenceExt.refFieldBounds.estimateBounds')}
            </Button>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            {boundFields.map(({ key, label, id }) => (
              <label key={key} htmlFor={id} className="block text-caption-2 text-text-tertiary">
                {label}
                <input
                  id={id}
                  type="number"
                  step={0.1}
                  readOnly={readOnly}
                  value={bounds[key] === null ? '' : String(bounds[key])}
                  onChange={(e) => {
                    const raw = e.target.value.trim()
                    if (raw === '') {
                      commitBounds(key, null, params, onPatchParameters)
                      return
                    }
                    const n = Number.parseFloat(raw)
                    if (!Number.isFinite(n)) return
                    commitBounds(key, n, params, onPatchParameters)
                  }}
                  onFocus={onFieldFocus}
                  onBlur={handleBlur}
                  placeholder="—"
                  className="mt-1 w-full rounded-md border border-border-tertiary bg-surface-sub-background px-2 py-1.5 font-mono text-body-xs text-text-primary outline-none focus:border-status-success read-only:opacity-90"
                />
              </label>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

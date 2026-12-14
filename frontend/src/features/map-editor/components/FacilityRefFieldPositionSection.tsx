import { useTranslation } from 'react-i18next'
import type { MapAreaObject } from '../types/area'
import type { MapBasemapObject } from '../types/basemap'
import type { FacilityObject } from '../types/facility'
import {
  areaSupportsAutoFieldCoords,
  shouldAutoSeedRefFieldPoint,
} from '../utils/facilityRefFieldAuto'
import {
  getRefFieldPosition,
  hasValidRefFieldPosition,
  patchRefFieldPosition,
  type RefFieldPositionMeters,
} from '../utils/facilityRefFieldPosition'

type Props = {
  facility: FacilityObject
  /** 所屬 Area；用於判定是否為高精容器（自動場域座標） */
  area?: MapAreaObject | null
  basemaps?: readonly MapBasemapObject[]
  readOnly: boolean
  onPatchParameters: (patch: Record<string, unknown>) => void
  onFieldFocus: () => void
  onFieldBlur: () => void
}

function commit(
  key: keyof RefFieldPositionMeters,
  value: number | null,
  parameters: Record<string, unknown> | undefined,
  onPatchParameters: Props['onPatchParameters'],
) {
  onPatchParameters(patchRefFieldPosition(parameters, { [key]: value }))
}

function formatInputValue(v: number | null): string {
  return v === null ? '' : String(v)
}

export function FacilityRefFieldPositionSection({
  facility,
  area = null,
  basemaps,
  readOnly,
  onPatchParameters,
  onFieldFocus,
  onFieldBlur,
}: Props) {
  const { t } = useTranslation()
  const position = getRefFieldPosition(facility.parameters)
  const params = facility.parameters
  const hasPosition = hasValidRefFieldPosition(facility.parameters)
  const autoMapped =
    shouldAutoSeedRefFieldPoint(facility.type) &&
    !!area &&
    areaSupportsAutoFieldCoords(area, basemaps)

  const fields: {
    key: keyof RefFieldPositionMeters
    label: string
    id: string
  }[] = [
    { key: 'xM', label: t('mapFenceExt.refFieldPos.xM'), id: 'facility-ref-pos-x' },
    { key: 'yM', label: t('mapFenceExt.refFieldPos.yM'), id: 'facility-ref-pos-y' },
  ]

  return (
    <section className="space-y-2.5 rounded-lg border border-border-theme-light bg-surface-theme p-3">
      <h3 className="text-caption-2 uppercase text-text-theme">
        {t('mapFenceExt.refFieldPos.title')}
      </h3>
      <p className="text-caption-2 text-text-quaternary">
        {readOnly
          ? t('mapFenceExt.refFieldPos.readOnlyHint')
          : autoMapped
            ? t('mapFenceExt.refFieldPos.autoHint')
            : t('mapFenceExt.refFieldPos.manualHint')}
      </p>
      {hasPosition ? (
        <p className="rounded-md border border-border-theme-light bg-surface-theme px-2 py-1.5 font-mono text-body-xs text-text-theme-light">
          {t('mapFenceExt.refFieldPos.pointSummary', {
            x: position.xM!.toFixed(2),
            y: position.yM!.toFixed(2),
          })}
        </p>
      ) : (
        <p className="text-caption-2 text-status-warning">
          {autoMapped
            ? t('mapFenceExt.refFieldPos.unsetAuto')
            : t('mapFenceExt.refFieldPos.unsetManual')}
        </p>
      )}
      <div className="grid grid-cols-1 gap-2">
        {fields.map(({ key, label, id }) => (
          <label key={key} htmlFor={id} className="block text-caption-2 text-text-quaternary">
            {label}
            <input
              id={id}
              type="number"
              step={0.1}
              readOnly={readOnly}
              value={formatInputValue(position[key])}
              onChange={(e) => {
                const raw = e.target.value.trim()
                if (raw === '') {
                  commit(key, null, params, onPatchParameters)
                  return
                }
                const n = Number.parseFloat(raw)
                if (!Number.isFinite(n)) return
                commit(key, n, params, onPatchParameters)
              }}
              onFocus={onFieldFocus}
              onBlur={onFieldBlur}
              placeholder="—"
              className="mt-1 w-full rounded-md border border-border-tertiary bg-surface-sub-background px-2 py-1.5 font-mono text-body-xs text-text-primary outline-none focus:border-border-theme read-only:opacity-90"
            />
          </label>
        ))}
      </div>
    </section>
  )
}

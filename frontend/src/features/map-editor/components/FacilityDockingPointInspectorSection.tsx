import { useTranslation } from 'react-i18next'
import { getValidRefFieldBounds } from '../utils/facilityRefFieldBounds'
import {
  clampPointToRefFieldBounds,
  defaultFacilityDockingPoint,
  describeFacilityDockingPointBounds,
  getFacilityDockingPoint,
  resolveFacilityDockingPointDefaultAlias,
  serializeFacilityDockingPoint,
  type FacilityDockingPoint,
} from '../utils/facilityDockingPoint'
import type { FacilityObject } from '../types/facility'
import { Button } from '../../../components/ui';

type Props = {
  facility: FacilityObject
  readOnly: boolean
  onPatchParameters: (patch: Record<string, unknown>) => void
  onFieldFocus: () => void
  onFieldBlur: () => void
}

function formatInput(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1000) / 1000)
}

export function FacilityDockingPointInspectorSection({
  facility,
  readOnly,
  onPatchParameters,
  onFieldFocus,
  onFieldBlur,
}: Props) {
  const { t } = useTranslation()
  if (facility.type !== 'Facility') return null

  const bounds = getValidRefFieldBounds(facility.parameters)
  const point = getFacilityDockingPoint(facility)
  const defaultAlias = resolveFacilityDockingPointDefaultAlias(facility)

  const commitPoint = (next: FacilityDockingPoint | null) => {
    if (next === null) {
      onPatchParameters({ facilityDockingPoint: undefined })
      return
    }
    onPatchParameters({
      facilityDockingPoint: serializeFacilityDockingPoint(next),
    })
  }

  const commitAxis = (axis: 'xM' | 'yM', raw: string) => {
    if (!bounds || !point) return
    const n = Number(raw)
    if (!Number.isFinite(n)) return
    const next = clampPointToRefFieldBounds({ ...point, [axis]: n }, bounds)
    commitPoint(next)
  }

  const commitAlias = (raw: string) => {
    if (!point) return
    const trimmed = raw.trim()
    commitPoint({
      xM: point.xM,
      yM: point.yM,
      ...(trimmed ? { alias: trimmed } : {}),
    })
  }

  return (
    <section className="space-y-2.5 rounded-lg border border-status-success-light bg-status-success-light p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-caption-2 uppercase text-status-success">
            {t('mapFenceExt.facilityDocking.title')}
          </h3>
          <p className="mt-1 text-caption-2 text-text-quaternary">
            {t('mapFenceExt.facilityDocking.hint')}
          </p>
        </div>
        {point ? (
          <span
            className="mt-0.5 size-2.5 shrink-0 rounded-full bg-status-success ring-2 ring-status-success-light"
            aria-hidden
          />
        ) : null}
      </div>

      {!bounds ? (
        <p className="rounded-md border border-dashed border-border-quaternary px-2 py-2 text-caption-2 text-text-quaternary">
          {t('mapFenceExt.facilityDocking.needFieldBounds')}
        </p>
      ) : !point ? (
        <Button hierarchy="subordinate" variant="outlined" className="w-full" disabled={readOnly} onPress={() => commitPoint(defaultFacilityDockingPoint(bounds))}>{t('mapFenceExt.facilityDocking.addDefault')}</Button>
      ) : (
        <>
          <div>
            <label
              htmlFor={`facility-dock-alias-${facility.id}`}
              className="mb-1 block text-caption-2 text-text-quaternary"
            >
              {t('mapFenceExt.facilityDocking.alias')}
            </label>
            <input
              id={`facility-dock-alias-${facility.id}`}
              type="text"
              disabled={readOnly}
              defaultValue={point.alias ?? ''}
              key={`alias-${point.alias ?? ''}-${defaultAlias}`}
              placeholder={defaultAlias}
              onFocus={onFieldFocus}
              onBlur={(e) => {
                commitAlias(e.target.value)
                onFieldBlur()
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur()
                }
              }}
              className="w-full rounded border border-border-tertiary bg-surface-sub-background px-2 py-1.5 text-body-xs text-text-primary outline-none placeholder:text-text-quaternary focus:border-status-success disabled:opacity-60"
              aria-label={t('mapFenceExt.facilityDocking.aliasAria')}
            />
            <p className="mt-1 text-caption-2 text-text-disabled">
              {t('mapFenceExt.facilityDocking.aliasHint', { alias: defaultAlias })}
            </p>
          </div>

          <p className="font-mono text-caption-2 text-text-quaternary">
            {t('mapFenceExt.facilityDocking.allowedRange', { range: describeFacilityDockingPointBounds(bounds) })}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor={`facility-dock-xm-${facility.id}`}
                className="mb-1 block text-caption-2 text-text-quaternary"
              >
                {t('mapFenceExt.facilityDocking.xMeters')}
              </label>
              <input
                id={`facility-dock-xm-${facility.id}`}
                type="number"
                step="any"
                disabled={readOnly}
                defaultValue={formatInput(point.xM)}
                key={`x-${point.xM}`}
                min={bounds.xMinM}
                max={bounds.xMaxM}
                onFocus={onFieldFocus}
                onBlur={(e) => {
                  commitAxis('xM', e.target.value)
                  onFieldBlur()
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur()
                  }
                }}
                className="w-full rounded border border-border-tertiary bg-surface-sub-background px-2 py-1.5 font-mono text-body-xs text-text-primary outline-none focus:border-status-success disabled:opacity-60"
              />
            </div>
            <div>
              <label
                htmlFor={`facility-dock-ym-${facility.id}`}
                className="mb-1 block text-caption-2 text-text-quaternary"
              >
                {t('mapFenceExt.facilityDocking.yMeters')}
              </label>
              <input
                id={`facility-dock-ym-${facility.id}`}
                type="number"
                step="any"
                disabled={readOnly}
                defaultValue={formatInput(point.yM)}
                key={`y-${point.yM}`}
                min={bounds.yMinM}
                max={bounds.yMaxM}
                onFocus={onFieldFocus}
                onBlur={(e) => {
                  commitAxis('yM', e.target.value)
                  onFieldBlur()
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur()
                  }
                }}
                className="w-full rounded border border-border-tertiary bg-surface-sub-background px-2 py-1.5 font-mono text-body-xs text-text-primary outline-none focus:border-status-success disabled:opacity-60"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button hierarchy="subordinate" variant="outlined" disabled={readOnly} onPress={() =>
                commitPoint({
                  ...defaultFacilityDockingPoint(bounds),
                  ...(point.alias ? { alias: point.alias } : {}),
                })
              }>{t('mapFenceExt.facilityDocking.resetDefault')}</Button>
            <Button hierarchy="subordinate" variant="outlined" disabled={readOnly} onPress={() => commitPoint(null)}>{t('mapFenceExt.facilityDocking.remove')}</Button>
          </div>
        </>
      )}
    </section>
  )
}

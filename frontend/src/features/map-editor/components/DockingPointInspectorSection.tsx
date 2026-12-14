import { SiteSelect } from '../../../components/SiteSelect';
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MapAreaObject } from '../types/area'
import type { FacilityObject } from '../types/facility'
import {
  DOCKING_POINT_CUSTOM_ICON_KEY,
  DOCKING_POINT_ICON_MODE_KEY,
  DOCKING_POINT_STATION_ID_KEY,
  getDockingPointStationId,
  parseDockingPointIconMode,
} from '../utils/dockingPointFacility'
import {
  normalizeStationIdInput,
  patchDockingPointStationId,
} from '../utils/dockingPointStationId'

type Props = {
  facility: FacilityObject
  areas: MapAreaObject[]
  readOnly: boolean
  onApplyDockingPoint: (facility: FacilityObject) => void
  onPatchParameters: (patch: Record<string, unknown>) => void
  onFieldFocus: () => void
  onFieldBlur: () => void
}

export function DockingPointInspectorSection({
  facility,
  areas,
  readOnly,
  onApplyDockingPoint,
  onPatchParameters,
  onFieldFocus,
  onFieldBlur,
}: Props) {
  const { t } = useTranslation()
  if (facility.type !== 'DockingPoint') return null

  const params = facility.parameters ?? {}
  const committedId =
    typeof params[DOCKING_POINT_STATION_ID_KEY] === 'string'
      ? params[DOCKING_POINT_STATION_ID_KEY]
      : getDockingPointStationId(facility)
  const iconMode = parseDockingPointIconMode(params[DOCKING_POINT_ICON_MODE_KEY])
  const customIconUrl =
    typeof params[DOCKING_POINT_CUSTOM_ICON_KEY] === 'string'
      ? params[DOCKING_POINT_CUSTOM_ICON_KEY]
      : ''

  const [draftId, setDraftId] = useState(committedId)
  const [idError, setIdError] = useState<string | null>(null)

  useEffect(() => {
    setDraftId(committedId)
    setIdError(null)
  }, [facility.id, committedId])

  const commitStationId = () => {
    const normalized = normalizeStationIdInput(draftId)
    if (!normalized) {
      setIdError(t('mapFenceExt.dockingInspector.enterStationId'))
      return
    }
    const result = patchDockingPointStationId(facility, areas, normalized)
    if (result.error) {
      setIdError(result.error)
      return
    }
    setIdError(null)
    onApplyDockingPoint(result.facility)
  }

  return (
    <section className="space-y-2.5 rounded-lg border border-border-theme-light bg-surface-theme p-3">
      <h3 className="text-caption-2 uppercase text-text-theme">
        {t('mapFenceExt.dockingInspector.title')}
      </h3>
      <p className="text-caption-2 text-text-quaternary">
        {t('mapFenceExt.dockingInspector.displayNameHint')}
      </p>

      <div>
        <label
          htmlFor="docking-station-id"
          className="mb-1 block text-caption-2 text-text-quaternary"
        >
          {t('mapFenceExt.dockingInspector.stationId')}
        </label>
        <input
          id="docking-station-id"
          readOnly={readOnly}
          value={draftId}
          onChange={(e) => {
            setDraftId(e.target.value)
            if (idError) setIdError(null)
          }}
          onFocus={onFieldFocus}
          onBlur={() => {
            onFieldBlur()
            if (!readOnly) commitStationId()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur()
            }
          }}
          placeholder={t('mapFenceExt.dockingInspector.stationIdPlaceholder')}
          className={`w-full rounded border bg-surface-sub-background px-2 py-1.5 font-mono text-body-xs text-text-primary outline-none focus:border-border-theme disabled:opacity-60 ${
            idError ? 'border-status-error' : 'border-border-tertiary'
          }`}
        />
        {idError ? (
          <p className="mt-1 text-caption-2 text-status-error-emphasis">{idError}</p>
        ) : (
          <p className="mt-1 text-caption-2 text-text-disabled">
            {t('mapFenceExt.dockingInspector.stationIdHint')}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="docking-icon-mode"
          className="mb-1 block text-caption-2 text-text-quaternary"
        >
          {t('mapFenceExt.dockingInspector.iconStyle')}
        </label>
        <SiteSelect
          id="docking-icon-mode"
          disabled={readOnly}
          value={iconMode}
          onChange={(e) => {
            const next = e.target.value
            onPatchParameters({
              [DOCKING_POINT_ICON_MODE_KEY]:
                next === 'dot' ? undefined : next,
              ...(next !== 'custom'
                ? { [DOCKING_POINT_CUSTOM_ICON_KEY]: undefined }
                : {}),
            })
          }}
          onFocus={onFieldFocus}
          onBlur={onFieldBlur}
          size="sm" className="w-full"
        >
          <option value="dot">{t('mapFenceExt.dockingInspector.iconDot')}</option>
          <option value="builtin">{t('mapFenceExt.dockingInspector.iconBuiltin')}</option>
          <option value="custom">{t('mapFenceExt.dockingInspector.iconCustom')}</option>
        </SiteSelect>
      </div>

      {iconMode === 'custom' && (
        <div>
          <label
            htmlFor="docking-custom-icon"
            className="mb-1 block text-caption-2 text-text-quaternary"
          >
            {t('mapFenceExt.dockingInspector.imageUrl')}
          </label>
          <input
            id="docking-custom-icon"
            readOnly={readOnly}
            value={customIconUrl}
            onChange={(e) =>
              onPatchParameters({
                [DOCKING_POINT_CUSTOM_ICON_KEY]:
                  e.target.value.trim() || undefined,
              })
            }
            onFocus={onFieldFocus}
            onBlur={onFieldBlur}
            placeholder={t('mapFenceExt.dockingInspector.imageUrlPlaceholder')}
            className="w-full rounded border border-border-tertiary bg-surface-sub-background px-2 py-1.5 font-mono text-body-xs text-text-primary outline-none focus:border-border-theme read-only:opacity-80"
          />
        </div>
      )}
    </section>
  )
}

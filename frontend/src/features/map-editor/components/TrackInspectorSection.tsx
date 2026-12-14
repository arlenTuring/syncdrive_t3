import { useTranslation } from 'react-i18next'
import type { FacilityObject } from '../types/facility'
import {
  DEFAULT_ORDINARY_TRACK_FILL_COLOR,
  getTrackFillOpacity,
  parseTrackColorRules,
  TRACK_FILL_OPACITY_KEY,
} from '../utils/trackFacility'
import { FillColorRulesSection } from './FillColorRulesSection'
import { FrameInspectorSection } from './FrameInspectorSection'
import { TrackCornerRadiusSection } from './TrackCornerRadiusSection'

type Props = {
  facility: FacilityObject
  sizeMeters: { w: number; h: number }
  readOnly: boolean
  onPatchParameters: (patch: Record<string, unknown>) => void
  onFieldFocus: () => void
  onFieldBlur: () => void
}

export function TrackInspectorSection({
  facility,
  sizeMeters,
  readOnly,
  onPatchParameters,
  onFieldFocus,
  onFieldBlur,
}: Props) {
  const { t } = useTranslation()
  if (facility.type !== 'Track') return null
  const params = facility.parameters ?? {}
  const rules = parseTrackColorRules(params.colorRules)
  const defaultFill =
    typeof params.defaultFillColor === 'string'
      ? params.defaultFillColor
      : DEFAULT_ORDINARY_TRACK_FILL_COLOR

  return (
    <>
      <TrackCornerRadiusSection
        facility={facility}
        sizeMeters={sizeMeters}
        readOnly={readOnly}
        onPatchParameters={onPatchParameters}
        onFieldFocus={onFieldFocus}
        onFieldBlur={onFieldBlur}
      />

      <FillColorRulesSection
        title={t('mapFenceExt.trackInspector.fillRulesTitle')}
        entityId={facility.id}
        readOnly={readOnly}
        defaultFill={defaultFill}
        rules={rules}
        onDefaultFillChange={(color) => onPatchParameters({ defaultFillColor: color })}
        onRulesChange={(next) =>
          onPatchParameters({
            colorRules: next.length > 0 ? next : undefined,
          })
        }
        onFieldFocus={onFieldFocus}
        onFieldBlur={onFieldBlur}
      />

      <section className="space-y-2 rounded-lg border border-border-quaternary bg-surface-primary p-3">
        <h3 className="text-caption-2 uppercase text-text-theme">
          {t('mapFenceExt.trackInspector.opacityTitle')}
        </h3>
        <label className="flex items-center gap-2 text-body-xs text-text-secondary">
          <span className="w-16 shrink-0">{t('mapFenceExt.trackInspector.fillLabel')}</span>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            disabled={readOnly}
            value={Math.round(getTrackFillOpacity(facility) * 100)}
            onFocus={onFieldFocus}
            onBlur={onFieldBlur}
            onChange={(e) => {
              const pct = Number(e.target.value)
              // 100（不透明）就把設定拿掉，不在每塊軌道上留一個預設值
              onPatchParameters({ [TRACK_FILL_OPACITY_KEY]: pct >= 100 ? undefined : pct / 100 })
            }}
            className="min-w-0 flex-1 accent-link-theme-filled disabled:opacity-50"
            aria-label={t('mapFenceExt.trackInspector.opacityAria')}
          />
          <span className="w-10 shrink-0 text-right font-mono text-text-tertiary">
            {Math.round(getTrackFillOpacity(facility) * 100)}%
          </span>
        </label>
        <p className="text-caption-2 text-text-quaternary">
          {t('mapFenceExt.trackInspector.opacityHint')}
        </p>
      </section>

      <FrameInspectorSection
        facility={facility}
        readOnly={readOnly}
        onPatchParameters={onPatchParameters}
        onFieldFocus={onFieldFocus}
        onFieldBlur={onFieldBlur}
      />
    </>
  )
}

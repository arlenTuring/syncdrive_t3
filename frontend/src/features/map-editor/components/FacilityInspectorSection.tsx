import { SiteSelect } from '../../../components/SiteSelect';
import { useTranslation } from 'react-i18next'
import type { FacilityObject } from '../types/facility'
import { parseFacilityColorRules } from '../utils/facilityArea'
import { FillColorRulesSection } from './FillColorRulesSection'
import { FrameInspectorSection } from './FrameInspectorSection'

type Props = {
  facility: FacilityObject
  readOnly: boolean
  onPatchParameters: (patch: Record<string, unknown>) => void
  onFieldFocus: () => void
  onFieldBlur: () => void
}

export function FacilityInspectorSection({
  facility,
  readOnly,
  onPatchParameters,
  onFieldFocus,
  onFieldBlur,
}: Props) {
  const { t } = useTranslation()
  if (facility.type !== 'Facility' || facility.name !== 'FacilityArea') return null

  const params = facility.parameters ?? {}
  const rules = parseFacilityColorRules(params.colorRules)
  const defaultFill =
    typeof params.defaultFillColor === 'string' ? params.defaultFillColor : '#334155'
  const remarks = typeof params.remarks === 'string' ? params.remarks : ''
  const iconDisplay =
    params.iconDisplay === 'builtin' || params.iconDisplay === 'custom'
      ? params.iconDisplay
      : 'none'
  const customIconUrl =
    typeof params.customIconUrl === 'string' ? params.customIconUrl : ''

  return (
    <>
      <FillColorRulesSection
        title={t('mapFenceExt.facilityInspector.fillRulesTitle')}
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

      <FrameInspectorSection
        facility={facility}
        readOnly={readOnly}
        onPatchParameters={onPatchParameters}
        onFieldFocus={onFieldFocus}
        onFieldBlur={onFieldBlur}
      />

      <section className="space-y-2.5 rounded-lg border border-border-quaternary bg-zinc-950/45 p-3">
        <h3 className="text-caption-2 uppercase text-text-quaternary">
          {t('mapFenceExt.facilityInspector.iconSection')}
        </h3>
        <div>
          <label
            htmlFor="facility-icon-display"
            className="mb-1 block text-caption-2 text-text-quaternary"
          >
            {t('mapFenceExt.facilityInspector.iconDisplay')}
          </label>
          <SiteSelect
            id="facility-icon-display"
            disabled={readOnly}
            value={iconDisplay}
            onChange={(e) => {
              const v = e.target.value
              onPatchParameters({
                iconDisplay: v === 'none' ? undefined : v,
                ...(v !== 'custom' ? { customIconUrl: undefined } : {}),
              })
            }}
            onFocus={onFieldFocus}
            onBlur={onFieldBlur}
            size="sm" className="w-full"
          >
            <option value="none">{t('mapFenceExt.facilityInspector.iconNone')}</option>
            <option value="builtin">{t('mapFenceExt.facilityInspector.iconBuiltin')}</option>
            <option value="custom">{t('mapFenceExt.facilityInspector.iconCustom')}</option>
          </SiteSelect>
        </div>
        {iconDisplay === 'custom' && (
          <div>
            <label
              htmlFor="facility-custom-icon-url"
              className="mb-1 block text-caption-2 text-text-quaternary"
            >
              {t('mapFenceExt.facilityInspector.imageUrl')}
            </label>
            <input
              id="facility-custom-icon-url"
              readOnly={readOnly}
              value={customIconUrl}
              onChange={(e) =>
                onPatchParameters({
                  customIconUrl: e.target.value.trim() || undefined,
                })
              }
              onFocus={onFieldFocus}
              onBlur={onFieldBlur}
              placeholder={t('mapFenceExt.facilityInspector.imageUrlPlaceholder')}
              className="w-full rounded border border-border-tertiary bg-surface-sub-background px-2 py-1 font-mono text-body-xs text-text-primary outline-none focus:border-border-theme read-only:opacity-80"
            />
          </div>
        )}
        <div>
          <label
            htmlFor="facility-remarks"
            className="mb-1 block text-caption-2 text-text-quaternary"
          >
            {t('mapFenceExt.facilityInspector.remarks')}
          </label>
          <textarea
            id="facility-remarks"
            rows={2}
            readOnly={readOnly}
            value={remarks}
            onChange={(e) =>
              onPatchParameters({ remarks: e.target.value || undefined })
            }
            onFocus={onFieldFocus}
            onBlur={onFieldBlur}
            className="w-full resize-y rounded-md border border-border-tertiary bg-surface-sub-background px-2 py-1.5 text-body-xs text-text-primary outline-none focus:border-border-theme read-only:opacity-80"
          />
        </div>
      </section>
    </>
  )
}

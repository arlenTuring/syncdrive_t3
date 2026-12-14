import { useTranslation } from 'react-i18next'
import type { FacilityObject } from '../types/facility'
import {
  FACILITY_PIN_TO_TOP_KEY,
  isFacilityPinToTop,
} from '../utils/facilityLayerOrder'
import { Button } from '../../../components/ui';

type Props = {
  facility: FacilityObject
  readOnly: boolean
  onPatchParameters: (patch: Record<string, unknown>) => void
}

export function FacilityLayerSection({
  facility,
  readOnly,
  onPatchParameters,
}: Props) {
  const { t } = useTranslation()
  if (facility.type === 'Slot') return null

  const pinned = isFacilityPinToTop(facility)

  return (
    <section className="space-y-2 rounded-lg border border-border-quaternary bg-black-30 p-3">
      <h3 className="text-caption-2 uppercase text-text-tertiary">
        {t('mapFenceExt.layerOrder.title')}
      </h3>
      <p className="text-caption-2 text-text-quaternary">
        {t('mapFenceExt.layerOrder.hint')}
      </p>
      <Button hierarchy="subordinate" variant="outlined" className="w-full" disabled={readOnly} onPress={() =>
          onPatchParameters({
            [FACILITY_PIN_TO_TOP_KEY]: pinned ? undefined : true,
          })
        }>{pinned ? t('mapFenceExt.layerOrder.unpin') : t('mapFenceExt.layerOrder.pinToTop')}</Button>
    </section>
  )
}

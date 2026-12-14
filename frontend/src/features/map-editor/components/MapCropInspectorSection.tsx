import { useTranslation } from 'react-i18next'
import type { MapCropWorkspace } from '../utils/mapCropMode'
import type { MapPixelSize } from '../types/area'

type Props = {
  workspace: MapCropWorkspace
  outputSize: MapPixelSize
}

export function MapCropInspectorSection({
  workspace,
  outputSize,
}: Props) {
  const { t } = useTranslation()
  const { cropRect, contentExtent } = workspace
  const viewOrigin = {
    x: cropRect.x - workspace.mapOffset.x,
    y: cropRect.y - workspace.mapOffset.y,
  }
  return (
    <aside data-inspector className="flex h-full min-h-0 flex-col bg-surface-primary">
      <div className="border-b border-status-warning-light bg-status-warning-light px-3 py-2 text-body-xs-bold uppercase text-status-warning">
        {t('mapFenceExt.cropInspector.title')}
      </div>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3 text-body-s">
        <p className="text-body-xs text-text-quaternary">
          {t('mapFenceExt.cropInspector.hintBefore')}
          <strong className="text-status-warning">{t('mapFenceExt.cropInspector.applyStrong')}</strong>
          {t('mapFenceExt.cropInspector.hintMid')}
          <strong className="text-text-secondary">{t('mapFenceExt.cropInspector.cancelStrong')}</strong>
          {t('mapFenceExt.cropInspector.hintAfter')}
        </p>
        <dl className="space-y-2 font-mono text-body-xs text-text-tertiary">
          <div className="flex justify-between gap-2">
            <dt className="text-text-disabled">{t('mapFenceExt.cropInspector.workspace')}</dt>
            <dd>
              {workspace.workspace.width}×{workspace.workspace.height} px
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-disabled">{t('mapFenceExt.cropInspector.contentExtent')}</dt>
            <dd>
              {contentExtent.width}×{contentExtent.height} px
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-text-disabled">{t('mapFenceExt.cropInspector.viewOrigin')}</dt>
            <dd>
              {viewOrigin.x}, {viewOrigin.y}
            </dd>
          </div>
          <div className="rounded-md border border-status-warning-light bg-status-warning-light px-3 py-2.5">
            <dt className="text-body-xs-bold text-status-warning">{t('mapFenceExt.cropInspector.outputResolution')}</dt>
            <dd className="mt-1 font-mono text-headline-4 tabular-nums text-status-warning">
              {outputSize.width}×{outputSize.height}
              <span className="ml-1 text-body-s-bold text-status-warning">px</span>
            </dd>
          </div>
        </dl>
      </div>
    </aside>
  )
}

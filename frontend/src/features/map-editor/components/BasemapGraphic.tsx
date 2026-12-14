import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Image, Plus } from 'lucide-react'
import type { OpenDrivePlan } from '../opendrive'
import type { BasemapWorldBounds } from '../utils/basemapGrid'
import { BasemapContentLayer } from './BasemapContentLayer'
import { BasemapGridOverlay } from './BasemapGridOverlay'
import { Button } from '../../../components/ui';

type Props = {
  width: number
  height: number
  worldBounds: BasemapWorldBounds
  mapScale?: number
  contentOpacity?: number
  imageUrl: string | null
  xodrPlan: OpenDrivePlan | null
  xodrParseFailed?: boolean
  fileName: string | null
  readOnly: boolean
  selected: boolean
  /** 確定切割後隱藏整張內容，改由 BasemapPartitionContent 分格顯示 */
  hideContent?: boolean
  onPickClick: () => void
}

export function BasemapGraphic({
  width,
  height,
  worldBounds,
  mapScale = 1,
  contentOpacity = 1,
  imageUrl,
  xodrPlan,
  xodrParseFailed = false,
  fileName,
  readOnly,
  selected,
  hideContent = false,
  onPickClick,
}: Props) {
  const { t } = useTranslation()
  const buttonSize = Math.max(28, Math.min(width, height) * 0.14)
  const hasContent = !!imageUrl || !!xodrPlan
  const showContent = hasContent && !hideContent

  const grid = useMemo(
    () => (
      <BasemapGridOverlay
        bounds={worldBounds}
        widthPx={width}
        heightPx={height}
        mapScale={mapScale}
      />
    ),
    [worldBounds, width, height, mapScale],
  )

  if (xodrParseFailed) {
    return (
      <div className="relative size-full overflow-hidden rounded-sm">
        {grid}
        <div className="relative z-[1] flex size-full flex-col items-center justify-center gap-2 border border-dashed border-border-danger-light bg-status-error-light px-3 text-center">
          <span className="text-body-xs text-status-error-emphasis">{t('mapFenceExt.basemap.parseFailed')}</span>
          {!readOnly ? (
            <Button variant="text" data-basemap-pick onPress={(e) => {
                e.stopPropagation()
                onPickClick()
              }}>{t('mapFenceExt.basemap.reselectFile')}</Button>
          ) : null}
        </div>
      </div>
    )
  }

  if (hasContent) {
    return (
      <div className="relative size-full overflow-hidden rounded-sm">
        {grid}
        {showContent ? (
          <div className="relative z-[1] size-full">
            <BasemapContentLayer
              width={width}
              height={height}
              contentOpacity={contentOpacity}
              imageUrl={imageUrl}
              xodrPlan={xodrPlan}
              fileName={fileName}
            />
          </div>
        ) : null}
        {!readOnly && selected ? (
          <button
            type="button"
            data-basemap-pick
            title={t('mapFenceExt.basemap.replaceTitle')}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              onPickClick()
            }}
            className="absolute bottom-2 right-2 z-[2] rounded-md border border-zinc-500/80 bg-surface-primary px-2 py-1 text-body-xs text-text-primary shadow-md transition hover:border-border-theme-light hover:text-text-theme-light"
          >
            {t('mapFenceExt.basemap.replaceTitle')}
          </button>
        ) : null}
        {xodrPlan && selected ? (
          <div className="pointer-events-none absolute left-2 top-2 z-[2] rounded-md border border-zinc-600/70 bg-zinc-900/85 px-2 py-1 text-caption-2 text-text-tertiary">
            {t('mapFenceExt.basemap.openDriveSummary', {
              roads: xodrPlan.roadCount,
              lanes: xodrPlan.laneCount,
            })}
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div className="relative size-full overflow-hidden rounded-sm">
      {grid}
      <div className="relative z-[1] flex size-full flex-col items-center justify-center gap-2 border border-dashed border-zinc-500/70 bg-zinc-900/20">
        {!readOnly ? (
          <button
            type="button"
            data-basemap-pick
            title={t('mapFenceExt.basemap.loadTitle')}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              onPickClick()
            }}
            className="flex items-center justify-center rounded-full border border-zinc-500/80 bg-zinc-800/90 text-text-primary shadow-md transition hover:border-border-theme-light hover:bg-link-standard-hover hover:text-text-theme-light"
            style={{ width: buttonSize, height: buttonSize }}
          >
            <Plus className="size-[55%]" strokeWidth={2.25} aria-hidden />
            <span className="sr-only">{t('mapFenceExt.basemap.loadTitle')}</span>
          </button>
        ) : (
          <Image
            className="text-text-disabled"
            style={{ width: buttonSize * 0.55, height: buttonSize * 0.55 }}
            aria-hidden
          />
        )}
        <span className="pointer-events-none select-none text-center text-body-xs text-text-quaternary">
          {readOnly ? t('mapFenceExt.basemap.unsetReadOnly') : t('mapFenceExt.basemap.clickToLoad')}
        </span>
      </div>
    </div>
  )
}

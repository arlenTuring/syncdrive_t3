import { memo, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { ParsedTrajectory } from '../types/trajectoryFile'
import { formatTrajectoryPointTime } from '../utils/trajectoryFormat'

type TrajectoryHudProps = {
  trajectory: ParsedTrajectory
  replayHeadIndex: number | null
}

export const TrajectoryHud = memo(function TrajectoryHud({
  trajectory,
  replayHeadIndex,
}: TrajectoryHudProps) {
  const { t } = useTranslation()
  const { point, index, total } = useMemo(() => {
    const pts = trajectory.points
    const n = pts.length
    if (n === 0) {
      return { point: null as (typeof pts)[0] | null, index: -1, total: 0 }
    }
    const i =
      replayHeadIndex !== null &&
      replayHeadIndex >= 0 &&
      replayHeadIndex < n
        ? replayHeadIndex
        : 0
    return { point: pts[i], index: i, total: n }
  }, [trajectory.points, replayHeadIndex])

  if (!point || total === 0) return null

  const { x, y } = point.positionMeters

  return (
    <div
      className="pointer-events-none absolute bottom-3 left-3 z-40 max-w-[min(100%,20rem)] rounded-md border border-border-theme-light bg-surface-sub-background px-3 py-2 font-mono text-body-xs text-text-primary shadow-lg backdrop-blur-sm"
      aria-live="polite"
    >
      <div className="text-caption-2 uppercase text-text-theme">
        {t('mapFenceExt.trajectoryHud.title')}
      </div>
      <div className="mt-1 text-text-tertiary">
        {t('mapFenceExt.trajectoryHud.seq')} <span className="text-text-primary">{index + 1}</span> / {total}
      </div>
      <div className="mt-0.5 text-text-tertiary">
        {t('mapFenceExt.trajectoryHud.positionM')}{' '}
        <span className="text-text-primary">
          x={x.toFixed(2)}, y={y.toFixed(2)}
        </span>
      </div>
      <div className="mt-0.5 text-text-tertiary">
        {t('mapFenceExt.trajectoryHud.time')} <span className="text-text-primary">{formatTrajectoryPointTime(point.tMs)}</span>
      </div>
      <div className="mt-0.5 text-text-quaternary">tMs={point.tMs}</div>
    </div>
  )
})

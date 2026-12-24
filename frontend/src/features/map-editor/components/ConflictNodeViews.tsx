import { useTranslation } from 'react-i18next'
import { Button, InputNumber } from '../../../components/ui'
import type { PointTopologyEdge } from '../types/pointTopology'
import type { ConflictNodeMap, ConflictNodePass } from '../utils/conflictNodes'
import type { PointTopologyEdgePathGeometry } from '../utils/pointTopology'

const MARK_RADIUS_PX = 8

const round1 = (value: number) => Math.round(value * 10) / 10

/** 路網線上的衝突節點記號：位置＝照真實距離走到線的幾成 */
export function ConflictNodeMarks({
  map,
  edge,
  twin,
  path,
  dimmed,
  labelOf,
}: {
  map: ConflictNodeMap
  edge: PointTopologyEdge
  twin: PointTopologyEdge | null
  path: PointTopologyEdgePathGeometry
  dimmed: boolean
  labelOf: (nodeId: string) => string
}) {
  const { t } = useTranslation()
  const marks = map.nodes
    .flatMap((node, index) => {
      const own = map.passes.filter((p) => p.nodeId === node.id && p.edgeId === edge.id)
      const back = twin ? map.passes.filter((p) => p.nodeId === node.id && p.edgeId === twin.id) : []
      if (own.length + back.length === 0) return []
      // 對向那條邊是同一條線倒著走
      return [{ node, index, own, back, at: own[0] ? own[0].edgeRatio : 1 - back[0]!.edgeRatio }]
    })
    .sort((a, b) => a.at - b.at)
  // 線短、節點近時記號會疊住或被站點圓圈蓋住：每個至少隔一個身位，準確位置看提示與側欄的公尺數
  const gap = Math.min(
    (MARK_RADIUS_PX * 2 + 2) / Math.max(1, Math.hypot(path.x2 - path.x1, path.y2 - path.y1)),
    1 / (marks.length + 1),
  )
  for (let i = 0; i < marks.length; i += 1) marks[i]!.at = Math.max(marks[i]!.at, i > 0 ? marks[i - 1]!.at + gap : gap)
  for (let i = marks.length - 1; i >= 0; i -= 1) {
    marks[i]!.at = Math.min(marks[i]!.at, i < marks.length - 1 ? marks[i + 1]!.at - gap : 1 - gap)
  }
  return marks.map(({ node, index, own, back, at }) => {
    const x = (1 - at) ** 2 * path.x1 + 2 * at * (1 - at) * path.cx + at ** 2 * path.x2
    const y = (1 - at) ** 2 * path.y1 + 2 * at * (1 - at) * path.cy + at ** 2 * path.y2
    return (
      <g key={node.id} transform={`translate(${x}, ${y})`} opacity={dimmed ? 0.35 : 1}>
        <title>
          {[
            t('mapEditor.pointTopology.conflictNode', { number: index + 1 }),
            ...[...own, ...back].map((pass) =>
              t('mapEditor.pointTopology.conflictNodePass', {
                leg: `${labelOf(pass.topologyNodeIds[0]!)} → ${labelOf(pass.topologyNodeIds.at(-1)!)}`,
                meters: Math.round(pass.distanceMeters),
                seconds: pass.earliestSeconds == null ? '—' : round1(pass.earliestSeconds),
              }),
            ),
          ].join('\n')}
        </title>
        <circle r={MARK_RADIUS_PX} fill="var(--status-warning)" stroke="var(--surface-sub-background)" strokeWidth={1.5} />
        <text textAnchor="middle" dominantBaseline="central" className="fill-black text-caption-2 pointer-events-none">
          {index + 1}
        </text>
      </g>
    )
  })
}

/** 選到的線所在路段上，每個衝突節點的最早抵達秒數；可逐一微調 */
export function ConflictNodeList({
  map,
  edge,
  labelOf,
  onRatioChange,
}: {
  map: ConflictNodeMap
  edge: PointTopologyEdge
  labelOf: (nodeId: string) => string
  /** null＝恢復自動 */
  onRatioChange: (key: string, ratio: number | null) => void
}) {
  const { t } = useTranslation()
  const legs = new Map<string, ConflictNodePass[]>()
  for (const pass of map.passes) {
    const ids = pass.topologyNodeIds
    if (!ids.some((id, i) => id === edge.fromNodeId && ids[i + 1] === edge.toNodeId)) continue
    const key = ids.join('>')
    legs.set(key, [...(legs.get(key) ?? []), pass])
  }
  if (legs.size === 0) return null
  return (
    <section className="space-y-2 border-t border-border-quaternary pt-3">
      <p className="text-body-xs-bold text-text-primary">{t('mapEditor.pointTopology.conflictNodes')}</p>
      <p className="text-caption-2 text-text-quaternary">{t('mapEditor.pointTopology.conflictNodesHint')}</p>
      {[...legs].map(([key, passes]) => (
        <div key={key} className="space-y-2">
          <p className="text-caption-2 text-text-tertiary">
            {t('mapEditor.pointTopology.conflictNodeLeg', {
              leg: `${labelOf(passes[0]!.topologyNodeIds[0]!)} → ${labelOf(passes[0]!.topologyNodeIds.at(-1)!)}`,
              meters: Math.round(passes[0]!.lengthMeters),
              seconds: passes[0]!.legSeconds ?? '—',
            })}
          </p>
          {passes.map((pass, i) => {
            const total = pass.legSeconds
            const name = t('mapEditor.pointTopology.conflictNode', {
              number: map.nodes.findIndex((n) => n.id === pass.nodeId) + 1,
            })
            const tuned = pass.ratio !== pass.autoRatio
            return (
              <div key={pass.key} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-caption-2 text-text-secondary">
                  <span>{name}</span>
                  <span>{Math.round(pass.distanceMeters)} m</span>
                </div>
                {total ? (
                  <InputNumber
                    ariaLabel={`${name} ${t('mapEditor.pointTopology.conflictNodeEarliest')}`}
                    value={round1(total * pass.ratio)}
                    // 先經過的節點不能比後面的晚
                    min={i > 0 ? round1(total * passes[i - 1]!.ratio) : 0}
                    max={i < passes.length - 1 ? round1(total * passes[i + 1]!.ratio) : total}
                    step={0.1}
                    unit={t('mapEditor.pointTopology.conflictNodeUnit')}
                    onChange={(value) => onRatioChange(pass.key, value == null ? null : value / total)}
                  />
                ) : (
                  <p className="text-caption-2 text-status-warning">{t('mapEditor.pointTopology.conflictNodeNeedsTime')}</p>
                )}
                {tuned && total ? (
                  <Button hierarchy="subordinate" variant="text" onPress={() => onRatioChange(pass.key, null)}>
                    {t('mapEditor.pointTopology.conflictNodeReset', { seconds: round1(total * pass.autoRatio) })}
                  </Button>
                ) : null}
              </div>
            )
          })}
        </div>
      ))}
    </section>
  )
}

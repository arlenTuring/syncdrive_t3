import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { X } from 'lucide-react'
import { Button, IconButton } from '../../../components/ui'
import type { MapAreaObject } from '../types/area'
import type { MapPlannedRoute } from '../types/mapFile'
import type { ControlPointLeg, ControlPoints, PointTopology, PointTopologyEdge, PointTopologyNode } from '../types/pointTopology'
import { controlPointSignature, planControlPoints, type ControlPointProgress } from '../utils/controlPoints'
import { NODE_RADIUS_PX, resolvePointTopologyEdgePath } from '../utils/pointTopology'
import './controlPointPlan.css'

/** 縮得比這小，線旁的快／均標籤會疊成一團，只留控制點；放大或選到那條線就會出現 */
export const EDGE_LABEL_MIN_SCALE = 0.55
/** 每比對到一組會互相影響的路線停多久，讓人看得到正在比哪兩條（毫秒） */
const STEP_MS = 70

type Point = {
  code: string
  /** legs 的索引 */
  leg: number
  /** 離起站幾公尺；0＝出發端（先等再出發） */
  atMeters: number
  /** 出發後最早幾秒能到；路線少填秒數就是 null */
  seconds: number | null
}

/** 控制點的秒數：走到那裡佔整條路線幾成，就是平均秒數的幾成 */
function pointsOf(legs: readonly ControlPointLeg[], edges: readonly PointTopologyEdge[]): Point[] {
  return legs.flatMap((leg, i) => {
    if (leg.startCode) return [{ code: leg.startCode, leg: i, atMeters: 0, seconds: 0 }]
    const parts = leg.nodeIds.slice(1).map((id, k) => edges.find((e) => e.fromNodeId === leg.nodeIds[k] && e.toNodeId === id)?.avgTravelTimeSeconds)
    const total = parts.some((avg) => avg == null) ? null : parts.reduce<number>((sum, avg) => sum + avg!, 0)
    return leg.points.map((p) => ({ code: p.code, leg: i, atMeters: p.atMeters, seconds: total == null ? null : Math.round((total * p.atMeters) / leg.lengthMeters) }))
  })
}

/** 控制點規劃的狀態：enabled＝系統沒有停用控制點 */
export function useControlPointPlan(
  { areas, routes, topology, enabled, onPlanned }:
  { areas: MapAreaObject[]; routes: readonly MapPlannedRoute[]; topology: PointTopology; enabled: boolean; onPlanned: (result: ControlPoints) => void },
) {
  const [picked, setPicked] = useState<string | null>(null)
  const [progress, setProgress] = useState<ControlPointProgress | null>(null)
  const job = useRef<Generator<ControlPointProgress, ControlPoints> | null>(null)
  const saved = enabled ? topology.controlPoints : undefined

  // 拖節點、彎線只動畫面位置，不用重算指紋
  const inputs = JSON.stringify([
    topology.nodes.map((n) => [n.id, n.kind, n.stationId]),
    topology.edges.map((e) => [e.fromNodeId, e.toNodeId, e.minTravelTimeSeconds, e.avgTravelTimeSeconds]),
  ])
  const signature = useMemo(
    () => (enabled ? controlPointSignature(areas, routes, topology) : ''),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- topology 由 inputs 代表
    [enabled, areas, routes, inputs],
  )
  const fresh = saved?.signature === signature
  const points = useMemo(
    () => (saved ? pointsOf(saved.legs, topology.edges) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 秒數由 inputs 代表
    [saved, inputs],
  )
  /** 上一次規劃好時的秒數：改過路線後，只有秒數變了的點標「待規劃」 */
  const planned = useRef<{ of: ControlPoints; seconds: Map<string, number | null> } | null>(null)
  if (saved && fresh && planned.current?.of !== saved) planned.current = { of: saved, seconds: new Map(points.map((p) => [p.code, p.seconds])) }
  const before = saved && planned.current?.of === saved ? planned.current.seconds : null

  const finish = useRef(onPlanned)
  finish.current = onPlanned
  // 規劃到一半改了路線或關掉視窗：這次不算
  useEffect(() => () => {
    job.current = null
    setProgress(null)
  }, [signature])
  useEffect(() => {
    if (!progress) return
    const id = window.setTimeout(() => {
      const running = job.current
      if (!running) return
      let next = running.next()
      while (!next.done && !next.value.related) next = running.next()
      if (!next.done) return setProgress(next.value)
      job.current = null
      setProgress(null)
      finish.current(next.value)
    }, STEP_MS)
    return () => window.clearTimeout(id)
  }, [progress])

  return {
    enabled,
    progress,
    legs: progress?.legs ?? saved?.legs ?? [],
    conflicts: saved?.conflicts ?? [],
    points: progress ? pointsOf(progress.legs, topology.edges) : points,
    picked: progress ? undefined : points.find((p) => p.code === picked),
    planned: Boolean(saved),
    /** 還沒規劃過，或規劃後地圖、路線秒數又改了 */
    needed: enabled && !progress && !fresh,
    /** 規劃過但已經過期：這時套用，訂單就不會帶控制點 */
    outdated: Boolean(saved) && !fresh,
    isStale: (p: Point) => !progress && !fresh && before?.get(p.code) !== p.seconds,
    run: () => {
      setPicked(null)
      const running = planControlPoints(areas, routes, topology)
      job.current = running
      const first = running.next()
      if (!first.done) setProgress(first.value)
      else onPlanned(first.value)
    },
    pick: (code: string | null) => setPicked(code === picked ? null : code),
  }
}
type Plan = ReturnType<typeof useControlPointPlan>

type Pt = [number, number]
type Line = { pts: Pt[]; seg: number[]; length: number }

function makeLine(ids: string[], at: Map<string, PointTopologyNode>): Line | null {
  const raw = ids.map((id) => at.get(id))
  if (raw.some((n) => !n)) return null
  const p = raw.map((n) => [n!.x, n!.y] as Pt)
  // 來回同一條線：各靠自己前進方向的右邊
  const pts = p.map((q, i) => {
    const a = p[i ? i - 1 : 0]!
    const b = p[i ? i : 1]!
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [q[0] - ((b[1] - a[1]) / n) * 4, q[1] + ((b[0] - a[0]) / n) * 4] as Pt
  })
  const inset = NODE_RADIUS_PX + 4
  const cut = (a: Pt, b: Pt): Pt => {
    const n = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    return [a[0] + ((b[0] - a[0]) / n) * inset, a[1] + ((b[1] - a[1]) / n) * inset]
  }
  const first = cut(pts[0]!, pts[1]!)
  const last = cut(pts.at(-1)!, pts.at(-2)!)
  pts[0] = first
  pts[pts.length - 1] = last
  const seg = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i]![0], q[1] - pts[i]![1]))
  return { pts, seg, length: seg.reduce((a, b) => a + b, 0) }
}

function along(line: Line, distance: number): { x: number; y: number; angle: number } {
  let s = Math.max(0, Math.min(line.length, distance))
  for (let i = 0; i < line.seg.length; i += 1) {
    const a = line.pts[i]!
    const b = line.pts[i + 1]!
    if (s <= line.seg[i]! || i === line.seg.length - 1) {
      const u = s / (line.seg[i] || 1)
      return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, angle: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI }
    }
    s -= line.seg[i]!
  }
  return { x: line.pts[0]![0], y: line.pts[0]![1], angle: 0 }
}

const BASE = 'var(--surface-sub-background)'
/** 亮得快、退得慢，連續比對時才看得到線又不閃 */
const fade = (on: boolean) => `transition-opacity motion-reduce:transition-none ${on ? 'duration-150' : 'duration-700'}`

type Box = { x: number; y: number; w: number; h: number }
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

/** 線旁「快／均」標籤佔的位置，控制點要讓開 */
function edgeLabelBoxes(edges: PointTopologyEdge[], at: Map<string, PointTopologyNode>, u: number): Box[] {
  return edges.flatMap((edge) => {
    const from = at.get(edge.fromNodeId)
    const to = at.get(edge.toNodeId)
    if (!from || !to || edge.avgTravelTimeSeconds == null) return []
    const path = resolvePointTopologyEdgePath(from, to, { curveOffsetX: edge.curveOffsetX, curveOffsetY: edge.curveOffsetY })
    const w = (edge.avgTravelTimeSeconds === edge.minTravelTimeSeconds ? 34 : 100) * Math.max(1, u)
    const h = 20 * Math.max(1, u)
    return [{ x: path.midX + path.nx * 17 - w / 2, y: path.midY + path.ny * 17 - h / 2, w, h }]
  })
}

const legName = (leg: ControlPointLeg, labelOf: (nodeId: string) => string) => `${labelOf(leg.nodeIds[0]!)}→${labelOf(leg.nodeIds.at(-1)!)}`
/** 在這個控制點要看的其他路線（legs 的索引） */
const watched = (plan: Plan, p: Point) => [...new Set(plan.conflicts.filter((c) => c.leg === p.leg && c.other !== p.leg && c.holdMeters === p.atMeters).map((c) => c.other))]

/** 控制點：比站點小的淺色圓點，裡面是代號，旁邊是最早幾秒能到；沒規劃就什麼都不畫 */
export function ControlPointOverlay({ plan, topology, scale, labelOf, onPick }: { plan: Plan; topology: PointTopology; scale: number; labelOf: (nodeId: string) => string; onPick: (code: string) => void }) {
  const { t } = useTranslation()
  const { progress, picked, legs } = plan
  if (!legs.length) return null
  const at = new Map(topology.nodes.map((n) => [n.id, n]))
  const u = 1 / scale
  /** 亮起來的路線：own＝選到（正在比）的，others＝要跟它一起看的 */
  const own = progress?.leg ?? picked?.leg
  const others = progress ? [progress.other] : picked ? watched(plan, picked) : []
  // 跟著站點一起縮放；再小也要看得到代號，但不會比站點大
  const r = Math.min(Math.max(8 * u, NODE_RADIUS_PX * 0.4), NODE_RADIUS_PX * 0.7)
  const around = (x: number, y: number, size: number): Box => ({ x: x - size, y: y - size, w: size * 2, h: size * 2 })
  const taken = [
    ...(scale < EDGE_LABEL_MIN_SCALE ? [] : edgeLabelBoxes(topology.edges, at, u)),
    ...topology.nodes.map((n) => around(n.x, n.y, NODE_RADIUS_PX)),
  ]
  const crowd = (box: Box) => taken.reduce((sum, b) => sum + overlap(b, box), 0)
  const points = plan.points.flatMap((point) => {
    const leg = legs[point.leg]!
    const line = makeLine(leg.nodeIds, at)
    if (!line) return []
    // 照距離比例放在線上；會蓋到別的東西就沿著線挪一點
    const spot = [0, 1, -1, 2, -2, 3, -3, 4, -4]
      .map((k) => along(line, Math.max(r, Math.min(line.length - r, (point.atMeters / leg.lengthMeters) * line.length + k * r))))
      .map((q, k) => ({ x: q.x, y: q.y, cost: k * u + crowd(around(q.x, q.y, r)) }))
      .reduce((a, b) => (b.cost < a.cost ? b : a))
    taken.push(around(spot.x, spot.y, r))
    const start = Boolean(leg.startCode)
    const stale = plan.isStale(point)
    /** 選了一個點，只有同一條路線的點維持明亮並寫秒數 */
    const strong = !picked || picked.leg === point.leg || stale
    const time = !strong || (start && !stale) ? '' : stale || point.seconds == null ? t('mapEditor.pointTopology.controlPointStale') : t('mapEditor.pointTopology.controlPointSeconds', { seconds: point.seconds })
    const state = start ? t('mapEditor.pointTopology.controlPointStart') : stale || point.seconds == null ? t('mapEditor.pointTopology.controlPointStale') : t('mapEditor.pointTopology.controlPointEarliest', { seconds: point.seconds })
    return [{ code: point.code, strong, start, stale, x: spot.x, y: spot.y, time, name: `${point.code} ${legName(leg, labelOf)} ${state}` }]
  })
  const labels = points.map(({ x, y, time }) => {
    if (!time) return { x, y }
    const [w, h, g] = [38 * u, 14 * u, r + 3 * u]
    const box = [[-w / 2, -g - h], [-w / 2, g], [g, -h / 2], [-g - w, -h / 2], [g * 0.7, -g - h * 0.7], [-g * 0.7 - w, -g - h * 0.7], [g * 0.7, g - h * 0.3], [-g * 0.7 - w, g - h * 0.3]]
      .map(([dx, dy]) => ({ x: x + dx!, y: y + dy!, w, h }))
      .reduce((a, b) => (crowd(b) < crowd(a) - 1 ? b : a))
    taken.push(box)
    return { x: box.x + w / 2, y: box.y + h / 2 }
  })
  return (
    <svg className="pointer-events-none absolute inset-0 z-[12] overflow-visible" width="1" height="1">
      {[false, true].map((mine) => legs.map((leg, i) => {
        const line = makeLine(leg.nodeIds, at)
        if (!line) return null
        const mid = along(line, line.length * (mine ? 0.55 : 0.3)) // 來回兩條線的箭頭錯開
        const on = mine ? own === i : others.includes(i)
        return (
          <g key={`${i}${mine}`} className={fade(on)} opacity={on ? (mine ? 0.95 : 0.7) : 0} fill="none" stroke={mine ? 'var(--text-theme-light)' : 'var(--text-secondary)'} strokeWidth={(mine ? 3 : 1.5) * u} strokeLinecap="round" strokeLinejoin="round">
            <polyline points={line.pts.map((q) => q.join(',')).join(' ')} />
            <path d="M-5 -5 L2 0 L-5 5" transform={`translate(${mid.x} ${mid.y}) rotate(${mid.angle}) scale(${u})`} strokeWidth={2} />
          </g>
        )
      }))}
      {points.map(({ code, strong, start, stale, x, y, time, name }, i) => {
        const tone = stale ? 'var(--status-warning)' : 'var(--text-primary)'
        return (
          <g
            key={code}
            className={`control-point pointer-events-auto cursor-pointer outline-none ${fade(strong)}`}
            opacity={strong ? 1 : 0.35}
            role="button"
            tabIndex={0}
            aria-label={name}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={() => onPick(code)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return
              event.preventDefault()
              onPick(code)
            }}
          >
            <title>{name}</title>
            <circle cx={x} cy={y} r={r + 4 * u} fill="transparent" />
            <circle cx={x} cy={y} r={r} fill={start ? BASE : tone} stroke={start ? tone : BASE} strokeWidth={(start ? 1.5 : 2) * u} />
            <text x={x} y={y} textAnchor="middle" dominantBaseline="central" fontSize={r * (code.length > 2 ? 0.85 : 1.05)} fontWeight={600} fill={start ? tone : BASE}>{code}</text>
            <text x={labels[i]!.x} y={labels[i]!.y} textAnchor="middle" dominantBaseline="central" fontSize={12 * u} fontWeight={500} fill={tone} stroke={BASE} strokeWidth={3 * u} paintOrder="stroke">{time}</text>
          </g>
        )
      })}
    </svg>
  )
}

/** 點了控制點才出現的小卡 */
export function ControlPointCard({ plan, labelOf }: { plan: Plan; labelOf: (nodeId: string) => string }) {
  const { t } = useTranslation()
  const point = plan.picked
  if (!point) return null
  const leg = plan.legs[point.leg]!
  const others = watched(plan, point)
  return (
    <div className="absolute right-3 top-3 z-20 w-64 rounded-xl bg-surface-popup p-2 shadow-lg">
      <div className="flex items-center justify-between pl-2">
        <p className="text-body-s-bold text-text-primary">{point.code} · {legName(leg, labelOf)}</p>
        <IconButton label={t('mapEditor.pointTopology.close')} icon={<X />} size="small" hierarchy="subordinate" variant="icon" onPress={() => plan.pick(null)} />
      </div>
      <div className="space-y-1 px-2 pb-2 text-body-xs text-text-secondary">
        <p>
          {plan.isStale(point)
            ? t('mapEditor.pointTopology.controlPointChanged')
            : leg.startCode
              ? t('mapEditor.pointTopology.controlPointStartHint')
              : point.seconds == null
                ? t('mapEditor.pointTopology.controlPointNoTime')
                : t('mapEditor.pointTopology.controlPointEarliest', { seconds: point.seconds })}
        </p>
        <p className="text-text-tertiary" title={others.map((i) => legName(plan.legs[i]!, labelOf)).join('、')}>{t('mapEditor.pointTopology.controlPointWatch', { count: others.length })}</p>
      </div>
    </div>
  )
}

/** 要規劃時亮起來並發光，規劃好就安靜下來 */
export function ControlPointButton({ plan }: { plan: Plan }) {
  const { t } = useTranslation()
  if (!plan.enabled) return null
  const { progress, needed } = plan
  return (
    <>
      <p className={`text-body-xs ${needed ? 'text-status-warning' : 'text-text-tertiary'}`} aria-live="polite">
        {progress ? '' : t(`mapEditor.pointTopology.${!needed ? 'controlPointReady' : plan.planned ? 'controlPointChanged' : 'controlPointNone'}`)}
      </p>
      <span className={needed ? 'control-point-glow inline-flex' : 'inline-flex'}>
        <Button hierarchy={needed ? 'superior' : 'subordinate'} variant={needed ? 'filled' : 'outlined'} disabled={Boolean(progress)} onPress={plan.run}>
          {progress ? t('mapEditor.pointTopology.controlPointPlanning', { done: progress.done, total: progress.total }) : t('mapEditor.pointTopology.controlPointPlan')}
        </Button>
      </span>
    </>
  )
}

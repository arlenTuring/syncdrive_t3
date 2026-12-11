/**
 * 路口辨識：照 .xodr 的連接道<strong>車道對車道</strong>的接法，判斷每個路口是什麼。
 *
 * 先前只問「有沒有兩條連接道在中途相交」：有就當交叉。可是分岔的連接道也會擦過彼此
 * （側線接回正線時，兩股各自岔進側線的那兩條就會交叉），交叉渡線、單渡線、兩路平面
 * 交叉也分不出來。路網檔本來就寫明每條連接道從哪條車道接到哪條車道，照接法分就不必猜。
 *
 * 接法以<strong>束</strong>為單位看（圖上同一對節點之間的路算同一束）：舊路網兩條單線
 * 的 road 併成一束雙線，跟對面的雙線 road 才是一對。
 *
 * - 三束以上：分岔（一束岔成兩束以上）
 * - 兩束、各兩股：
 *   - 四種配對都接得到：交叉渡線（剪刀式，兩條斜線交叉）
 *   - 三種：單渡線（兩股直通，加一條斜線）
 *   - 兩種且連接道在中途相交：平面交叉（兩股互換位置）
 *   - 其餘：直通
 * - 兩束、一邊一股另一邊兩股，且那一股兩股都接：分岔
 * - 其餘：直通
 *
 * 連接道兩頭對車道用<strong>端點座標</strong>，不用 laneLink：現場這兩份檔都有連接道
 * 漏寫 laneLink，但幾何端點一定對得上。
 */
import type { LaneCenterline } from '../opendrive/laneCenterlines'

export type JunctionKind = 'switch' | 'scissors' | 'crossover' | 'diamond' | 'through'

export type GraphJunction = {
  /** .xodr 的 junction id */
  junctionId: string
  /** 圖上的節點 */
  nodeId: string
  kind: JunctionKind
  /** 接到這個路口的 road（不含連接道本身） */
  roads: string[]
  /** 每條連接道接的兩條車道（lane key，例如 "8:-2"） */
  links: Array<{ from: string; to: string }>
  /** 對不上車道的連接道條數；不是 0 表示辨識不完整 */
  unmatched: number
}

type Pt = { x: number; y: number }

/**
 * 連接道端點離車道端點多遠以內才算接上（公尺）。
 *
 * 不能抓太緊：單股的側線、入場線，車道中心離連接道端點實測差 1.7～3.4 公尺（車道
 * 偏在參考線一側）。放寬之後靠「最近的那條要明顯比次近的近」排除模稜兩可——兩股
 * 並排時中心距約 3.5，對的那條通常不到 0.2，錯的那條 3 公尺以上。
 */
const PORT_TOLERANCE_M = 4
/**
 * 最近與次近（不同車道）至少差這麼多才算認得出來。
 *
 * 舊路網有幾條路在路口那一頭兩股收得很近，連接道端點離兩股分別是 1.18 與 2.17 公尺，
 * 只差 1 公尺；差 0.5 以上就認得出哪一股。
 */
const PORT_MARGIN_M = 0.5

export type ClassifyJunctionInput = {
  junctionId: string
  nodeId: string
  /** 這個路口的連接道車道 */
  connectorLanes: LaneCenterline[]
  /** 接到這個路口的 road 的行車道 */
  roadLanes: LaneCenterline[]
  /** lane key → 它在這個節點上屬於哪一束；查不到表示不在這個節點 */
  bundleOfLane: (laneKey: string) => string | null
  /** 連接道是否在中途相交（沿用舊的幾何判斷，只拿來分平面交叉與直通） */
  crossesMidway: boolean
}

export function classifyJunction(input: ClassifyJunctionInput): GraphJunction {
  const ports: Array<{ key: string; at: Pt }> = []
  for (const lane of input.roadLanes) {
    const pts = lane.points
    if (pts.length < 2) continue
    ports.push({ key: lane.key, at: pts[0]! }, { key: lane.key, at: pts[pts.length - 1]! })
  }
  const nearest = (p: Pt): string | null => {
    // 每條車道取它離這點最近的那一端
    const byLane = new Map<string, number>()
    for (const port of ports) {
      const d = Math.hypot(port.at.x - p.x, port.at.y - p.y)
      if (d < (byLane.get(port.key) ?? Infinity)) byLane.set(port.key, d)
    }
    const ranked = [...byLane].sort((a, b) => a[1] - b[1])
    const [best, second] = ranked
    if (!best || best[1] > PORT_TOLERANCE_M) return null
    if (second && second[1] - best[1] < PORT_MARGIN_M) return null
    return best[0]
  }

  const links: Array<{ from: string; to: string }> = []
  let unmatched = 0
  for (const c of input.connectorLanes) {
    const pts = c.points
    if (pts.length < 2) {
      unmatched += 1
      continue
    }
    const from = nearest(pts[0]!)
    const to = nearest(pts[pts.length - 1]!)
    if (!from || !to || from === to) {
      unmatched += 1
      continue
    }
    links.push({ from, to })
  }

  const roads = [...new Set(input.roadLanes.map((l) => l.roadId))]
  const base = { junctionId: input.junctionId, nodeId: input.nodeId, roads, links, unmatched }

  /* 每一束接了哪些車道 */
  const lanesOfBundle = new Map<string, Set<string>>()
  for (const l of links) {
    for (const key of [l.from, l.to]) {
      const b = input.bundleOfLane(key)
      if (!b) continue
      const set = lanesOfBundle.get(b) ?? new Set<string>()
      set.add(key)
      lanesOfBundle.set(b, set)
    }
  }

  if (lanesOfBundle.size >= 3) return { ...base, kind: 'switch' }
  if (lanesOfBundle.size !== 2) return { ...base, kind: 'through' }

  const [sideA, sideB] = [...lanesOfBundle.values()] as [Set<string>, Set<string>]
  /** 跨兩束的車道配對（不分方向） */
  const pairs = new Set<string>()
  for (const l of links) {
    const aFirst = sideA.has(l.from) && sideB.has(l.to)
    const bFirst = sideB.has(l.from) && sideA.has(l.to)
    if (aFirst) pairs.add(`${l.from}|${l.to}`)
    else if (bFirst) pairs.add(`${l.to}|${l.from}`)
  }

  if (sideA.size === 2 && sideB.size === 2) {
    if (pairs.size >= 4) return { ...base, kind: 'scissors' }
    if (pairs.size === 3) return { ...base, kind: 'crossover' }
    if (pairs.size === 2 && input.crossesMidway) return { ...base, kind: 'diamond' }
    return { ...base, kind: 'through' }
  }
  // 一股接兩股：那一股兩股都通，就是在同一束裡岔開
  if ((sideA.size === 1 && sideB.size === 2) || (sideA.size === 2 && sideB.size === 1)) {
    if (pairs.size >= 2) return { ...base, kind: 'switch' }
  }
  return { ...base, kind: 'through' }
}

/** 這幾種路口畫成交叉軌道 */
export function junctionDrawsAsCross(kind: JunctionKind): boolean {
  return kind === 'scissors' || kind === 'diamond'
}

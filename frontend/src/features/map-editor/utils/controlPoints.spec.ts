import { describe, expect, it } from 'vitest'
import type { MapAreaObject } from '../types/area'
import type { FacilityObject } from '../types/facility'
import type { MapPlannedRoute } from '../types/mapFile'
import type { PointTopology } from '../types/pointTopology'
import { controlPointSignature, planControlPoints } from './controlPoints'
import { parsePointTopology, syncPointTopologyWithAreas } from './pointTopology'

/**
 * A(0,0) ──────── (80,0) ── B(100,0)   100 公尺、100 秒
 *           C(20,-60) ╱                 在 80 公尺處併進來
 * P(0,3.5) ─────────────── Q(100,3.5)   隔壁股道，跟誰都不共用
 */
type Pt = [number, number]

const track = (id: string, real: Pt[]) =>
  ({
    id,
    type: 'Track',
    name: 'RailStraight',
    customName: id,
    parameters: {
      trackGenRealPath: real,
      trackGenLocalPath: real.map(([x, y]) => [x / 1000, y / 1000]),
      trackGenSpans: [{ road: id, lane: -1, s0: 0, s1: 100, h: 0, f0: 0, f1: 1 }],
    },
  }) as unknown as FacilityObject

const stop = (id: string, [x, y]: Pt) =>
  ({
    id,
    type: 'DockingPoint',
    name: 'DockingPoint',
    customName: id,
    parameters: { stationId: id, refFieldXM: x, refFieldYM: y },
  }) as unknown as FacilityObject

const areas = [
  {
    id: 'a',
    customName: 'a',
    facilities: [
      track('t1', [[0, 0], [80, 0]]),
      track('t2', [[80, 0], [100, 0]]),
      track('t3', [[20, -60], [80, 0]]),
      track('t4', [[0, 3.5], [100, 3.5]]),
      stop('A', [0, 0]),
      stop('B', [100, 0]),
      stop('C', [20, -60]),
      stop('P', [0, 3.5]),
      stop('Q', [100, 3.5]),
    ],
  },
] as unknown as MapAreaObject[]

const route = (from: string, to: string) =>
  ({ routeId: `${from}${to}`, displayName: '', stationIds: [from, to] }) as unknown as MapPlannedRoute
const routes = [route('A', 'B'), route('C', 'B'), route('P', 'Q')]

const edge = (from: string, to: string, avg: number | null) => ({
  id: `${from}>${to}`,
  fromNodeId: from,
  toNodeId: to,
  minTravelTimeSeconds: avg,
  avgTravelTimeSeconds: avg,
  distanceMeters: null,
})
const topology: PointTopology = {
  version: 1,
  nodes: ['A', 'B', 'C', 'P', 'Q'].map((id) => ({
    id, kind: 'docking' as const, label: id, stationId: id, x: 0, y: 0, color: '#000000',
  })),
  edges: [edge('A', 'B', 100), edge('C', 'B', 60), edge('P', 'Q', 100)],
}

const plan = (map = areas, list = routes, topo = topology) => {
  const job = planControlPoints(map, list, topo)
  const steps = []
  let step = job.next()
  for (; !step.done; step = job.next()) steps.push({ ...step.value, named: step.value.legs.filter((l) => l.startCode || l.points.length).length })
  return { ...step.value, steps }
}

describe('控制點規劃', () => {
  const result = plan()
  const leg = (from: string) => result.legs.findIndex((l) => l.stationIds[0] === from)
  const between = (a: string, b: string) => result.conflicts.filter((c) => c.leg === leg(a) && c.other === leg(b))

  it('同方向併進同一條軌道：後到的在匯入處前面等，先到的開過去才進', () => {
    const [wait] = between('C', 'A')
    expect(wait).toBeDefined()
    expect(wait!.fromMeters).toBeLessThan(result.legs[leg('C')]!.lengthMeters)
    expect(wait!.otherClearMeters).toBeGreaterThan(wait!.otherFromMeters)
    expect(between('A', 'C')).toHaveLength(1)
  })

  it('隔壁股道只差 3.5 公尺，車身碰不到，不用互相等', () => {
    expect(between('P', 'A')).toEqual([])
    expect(between('A', 'P')).toEqual([])
  })

  it('每條路線不是有控制點，就是在出發前等；代號不重複，進度算到最後一組', () => {
    for (const l of result.legs) expect(Boolean(l.startCode)).toBe(l.points.length === 0)
    const codes = result.legs.flatMap((l) => (l.startCode ? [l.startCode] : l.points.map((p) => p.code)))
    expect(new Set(codes).size).toBe(codes.length)
    expect(result.steps).toHaveLength(6)
    expect(result.steps.at(-1)).toMatchObject({ done: 6, total: 6, named: 3 })
  })

  it('迎面開來的單線：控制點放在單線前面', () => {
    // 兩端各有自己的月台，中間 200 公尺只有一條軌道
    const line = [
      {
        id: 'a',
        customName: 'a',
        facilities: [
          track('u1', [[-200, 5], [-100, 5], [-80, 0]]), track('m', [[-80, 0], [120, 0]]), track('u2', [[120, 0], [140, 5], [240, 5]]),
          track('d1', [[240, -5], [140, -5], [120, 0]]), track('d2', [[-80, 0], [-100, -5], [-200, -5]]),
          stop('U1', [-200, 5]), stop('U2', [240, 5]), stop('D1', [240, -5]), stop('D2', [-200, -5]),
        ],
      },
    ] as unknown as MapAreaObject[]
    const topo: PointTopology = {
      version: 1,
      nodes: ['U1', 'U2', 'D1', 'D2'].map((id) => ({ id, kind: 'docking' as const, label: id, stationId: id, x: 0, y: 0, color: '#000000' })),
      edges: [edge('U1', 'U2', 100), edge('D1', 'D2', 100)],
    }
    const single = plan(line, [route('U1', 'U2'), route('D1', 'D2')], topo)
    expect(single.legs.map((l) => l.points.length)).toEqual([1, 1])
    for (const l of single.legs) {
      expect(l.points[0]!.atMeters).toBeGreaterThan(60)
      expect(l.points[0]!.atMeters).toBeLessThan(125)
    }
    // 先到的要整段開完，後到的才進
    expect(single.conflicts.find((c) => c.leg === 0 && c.other === 1)!.otherClearMeters).toBeGreaterThan(290)
  })

  describe('號誌在控制點前面', () => {
    const light = (x: number, y: number, more: object) =>
      ({ id: 'L', type: 'Signal', name: 'Light', customName: 'L', ...more, parameters: { mountDirection: 'left', refFieldXM: x, refFieldYM: y } }) as unknown as FacilityObject
    // A → B 300 公尺，D 在 200 公尺處橫越；控制點約在 190 公尺
    const cross = (...lights: FacilityObject[]) =>
      [{ id: 'a', customName: 'a', facilities: [
        track('h', [[0, 0], [300, 0]]), track('v', [[200, -150], [200, 150]]),
        stop('A', [0, 0]), stop('B', [300, 0]), stop('C', [200, -150]), stop('D', [200, 150]), ...lights,
      ] }] as unknown as MapAreaObject[]
    const topo: PointTopology = {
      version: 1,
      nodes: ['A', 'B', 'C', 'D'].map((id) => ({ id, kind: 'docking' as const, label: id, stationId: id, x: 0, y: 0, color: '#000000' })),
      edges: [edge('A', 'B', 100), edge('C', 'D', 100)],
    }
    const list = [route('A', 'B'), route('C', 'D')]
    const at = (...lights: FacilityObject[]) => plan(cross(...lights), list, topo).legs[0]!.points[0]!.atMeters
    const plain = at()

    it('移到停止線前等，先後關係跟著移', () => {
      expect(plain).toBeGreaterThan(150)
      const moved = plan(cross(light(150, 3, { rotation: 0 })), list, topo)
      expect(moved.legs[0]!.points[0]!.atMeters).toBe(125)
      expect(moved.conflicts.find((c) => c.leg === 0 && c.other === 1)!.holdMeters).toBe(125)
    })

    it('給對向看的、隔壁股道的號誌不算；控制點已經在停止線前就不動', () => {
      expect(at(light(150, 3, { rotation: 180 }))).toBe(plain)
      expect(at(light(150, 7, { rotation: 0 }))).toBe(plain)
      expect(at(light(plain + 30, 3, { rotation: 0 }))).toBe(plain)
    })

    it('移動號誌要重新規劃；存檔與編輯中的欄位名稱不同，指紋一樣', () => {
      const sign = (l: FacilityObject) => controlPointSignature(cross(l), list, topo)
      const now = sign(light(150, 3, { rotation: 270 }))
      expect(sign(light(150, 3, { rotationDeg: -90 }))).toBe(now)
      expect(sign(light(151, 3, { rotation: 270 }))).not.toBe(now)
    })
  })

  it('存檔讀回、跟地圖對帳後都還在；形狀不對就當沒規劃', () => {
    const { steps: _steps, ...controlPoints } = result
    const saved = parsePointTopology(JSON.parse(JSON.stringify({ ...topology, controlPoints })))
    expect(saved.controlPoints).toEqual(controlPoints)
    expect(syncPointTopologyWithAreas(saved, areas).controlPoints).toEqual(controlPoints)
    expect(parsePointTopology({ ...topology, controlPoints: { signature: 'x' } }).controlPoints).toBeUndefined()
  })

  it('改秒數、路線、軌道就要重新規劃；只搬圖上的位置不用', () => {
    const now = controlPointSignature(areas, routes, topology)
    expect(now).toBe(result.signature)
    expect(controlPointSignature(areas, routes, { ...topology, nodes: topology.nodes.map((n) => ({ ...n, x: 9, y: 9 })) })).toBe(now)
    expect(controlPointSignature(areas, routes, { ...topology, edges: [edge('A', 'B', 101), ...topology.edges.slice(1)] })).not.toBe(now)
    expect(controlPointSignature(areas, routes.slice(1), topology)).not.toBe(now)
    const moved = [{ ...areas[0]!, facilities: [track('t1', [[0, 0], [80, 1]]), ...areas[0]!.facilities!.slice(1)] }] as unknown as MapAreaObject[]
    expect(controlPointSignature(moved, routes, topology)).not.toBe(now)
  })

  it('空地圖不出錯', () => {
    const empty = plan([], [], { version: 1, nodes: [], edges: [] })
    expect(empty.legs).toEqual([])
    expect(empty.conflicts).toEqual([])
  })
})

import { describe, expect, it } from 'vitest'
import type { MapAreaObject } from '../types/area'
import type { FacilityObject } from '../types/facility'
import type { MapPlannedRoute } from '../types/mapFile'
import type { PointTopology } from '../types/pointTopology'
import { buildConflictNodes } from './conflictNodes'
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

describe('自動找衝突節點', () => {
  const map = buildConflictNodes(areas, routes, topology)
  const pass = (key: string) => map.passes.find((p) => p.topologyNodeIds.join('') === key)

  it('100 公尺 100 秒、在 80 公尺處會車：最早約 80 秒才到節點', () => {
    expect(map.nodes).toHaveLength(1)
    expect(Math.abs(map.nodes[0]!.xM - 80)).toBeLessThan(5)
    expect(Math.abs(pass('AB')!.earliestSeconds! - 80)).toBeLessThan(5)
    expect(pass('CB')!.nodeId).toBe(pass('AB')!.nodeId)
  })

  it('隔壁股道只差 3.5 公尺，不共用軌道，不算經過節點', () => {
    expect(pass('PQ')).toBeUndefined()
  })

  it('路線順序不影響結果', () => {
    const other = buildConflictNodes(areas, [...routes].reverse(), topology)
    expect(other.nodes).toEqual(map.nodes)
  })

  it('微調只改指定那一筆；存檔讀回、跟地圖對帳後都還在', () => {
    const key = pass('AB')!.key
    const saved = parsePointTopology(JSON.parse(JSON.stringify({ ...topology, conflictNodeRatios: { [key]: 0.9, 壞: 7 } })))
    expect(saved.conflictNodeRatios).toEqual({ [key]: 0.9 })
    expect(syncPointTopologyWithAreas(saved, areas).conflictNodeRatios).toEqual({ [key]: 0.9 })
    const tuned = buildConflictNodes(areas, routes, saved)
    expect(tuned.passes.find((p) => p.key === key)!.earliestSeconds).toBeCloseTo(90)
    expect(tuned.passes.find((p) => p.topologyNodeIds[0] === 'C')).toEqual(pass('CB'))
  })

  it('沒填秒數：節點照樣找得到，只是沒有最早時間', () => {
    const blank = { ...topology, edges: [edge('A', 'B', null), edge('C', 'B', 60)] }
    const found = buildConflictNodes(areas, routes, blank)
    expect(found.nodes).toHaveLength(1)
    expect(found.passes.find((p) => p.topologyNodeIds[0] === 'A')!.earliestSeconds).toBeNull()
  })

  it('空地圖不出錯', () => {
    expect(buildConflictNodes([], [], { version: 1, nodes: [], edges: [] })).toEqual({ nodes: [], passes: [] })
  })
})

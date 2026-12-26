import { describe, expect, it } from 'vitest'
import type { PointTopology, PointTopologyNode } from '../../map-editor/types/pointTopology'
import { controlPointDelays, controlPointNodes, planControlPointOrder, type ControlPointNode, type ControlPointTrip } from './controlPointOrders'

/**
 * X ──C1── 單線 ──C2── Y：去回各 1000 公尺、100 秒，400～600 公尺共用一條軌道。
 * Y 是同一個月台：X→Y 的車要停進去，月台上的車得先開走（Y→X）。
 * E1、E2 是場區格位，經入口點 G 開到 X。
 */
const node = (id: string, kind: PointTopologyNode['kind'] = 'docking'): PointTopologyNode => ({ id, kind, label: id, stationId: kind === 'docking' ? id : null, x: 0, y: 0, color: '#000000' })
const edge = (from: string, to: string, avg: number, min = avg) => ({ id: `${from}>${to}`, fromNodeId: from, toNodeId: to, minTravelTimeSeconds: min, avgTravelTimeSeconds: avg, distanceMeters: null })
const leg = (from: string, to: string, code: string | null, extra = {}) => ({
  stationIds: [from, to], nodeIds: [from, to], lengthMeters: 1000, fromYard: false, toYard: false,
  startCode: code ? null : 'S1', points: code ? [{ code, atMeters: 398 }] : [], ...extra,
})
const single = { holdMeters: 398, fromMeters: 400, otherFromMeters: 400, otherClearMeters: 610 }
const topology: PointTopology = {
  version: 1,
  nodes: [node('X'), node('Y'), node('G', 'waypoint'), node('E1', 'facility'), node('E2', 'facility')],
  edges: [edge('X', 'Y', 100, 80), edge('Y', 'X', 100, 80), edge('G', 'X', 20), edge('X', 'G', 20), edge('E1', 'G', 50), edge('E2', 'G', 50), edge('G', 'E1', 50), edge('G', 'E2', 50)],
  controlPoints: {
    signature: 'test',
    legs: [leg('X', 'Y', 'C1'), leg('Y', 'X', 'C2'), leg('G', 'X', null, { lengthMeters: 100, fromYard: true }), leg('X', 'G', null, { lengthMeters: 100, toYard: true, startCode: 'S2' })],
    conflicts: [{ leg: 0, other: 1, ...single }, { leg: 1, other: 0, ...single }],
  },
}
const S = 1000
const trip = (orderId: string, vehicleCode: string, from: string, to: string, depart: number, seconds = 100): ControlPointTrip => ({
  orderId, vehicleCode, departAt: depart * S, arriveAt: (depart + seconds) * S, origin: { id: from }, destination: { id: to },
  stations: [{ stationId: from, arriveAt: null, departAt: depart * S }, { stationId: to, arriveAt: (depart + seconds) * S, departAt: null }],
})
const nodesOf = (trips: ControlPointTrip[], map = topology, issued?: Map<string, ControlPointNode[]>) => {
  const plan = planControlPointOrder(trips, map, issued)!
  return { plan, nodes: controlPointNodes(trips, map, plan), late: controlPointDelays(trips, map, plan) }
}

describe('控制點先後順序', () => {
  it('單線對開：先到的先走，後到的在控制點等它開過單線；時間照距離比例算', () => {
    const { nodes, plan } = nodesOf([trip('a', 'V1', 'X', 'Y', 0), trip('b', 'V2', 'Y', 'X', 10)])
    expect(nodes.get('a')).toEqual([{ code: 'C1', at_m: 398, not_before: 39800, after: [] }])
    expect(nodes.get('b')).toEqual([{ code: 'C2', at_m: 398, not_before: 49800, after: [{ order_id: 'a', past_m: 610 }] }])
    expect(plan.dropped).toEqual([])
  })

  it('前車晚了，後車跟著晚多少算得出來；趕得上的部分照最短秒數趕', () => {
    // b 計畫 49.8 秒到 C2，a 61 秒才開過單線：等 11.2 秒，剩下 60.2 秒的路最快 48.16 秒
    const { late } = nodesOf([trip('a', 'V1', 'X', 'Y', 0), trip('b', 'V2', 'Y', 'X', 10)])
    expect(late[0]).toBe(0)
    expect(late[1]).toBe(0)
    const tight = { ...topology, edges: topology.edges.map((e) => ({ ...e, minTravelTimeSeconds: e.avgTravelTimeSeconds })) }
    expect(nodesOf([trip('a', 'V1', 'X', 'Y', 0), trip('b', 'V2', 'Y', 'X', 10)], tight).late[1]).toBeCloseTo(11200)
  })

  it('月台上還停著車：要停進來的車等它開走，不看誰先到共用路段', () => {
    const map: PointTopology = {
      ...topology,
      controlPoints: {
        ...topology.controlPoints!,
        conflicts: [
          { leg: 0, other: 1, holdMeters: 398, fromMeters: 400, otherFromMeters: 0, otherClearMeters: 610 },
          { leg: 1, other: 0, holdMeters: 0, fromMeters: 0, otherFromMeters: 400, otherClearMeters: 1000 },
        ],
      },
    }
    // a 40 秒就到單線，b 60 秒才從 Y 發車，但 a 要停的就是 b 站著的月台
    const { nodes, plan } = nodesOf([trip('a', 'V1', 'X', 'Y', 0), trip('b', 'V2', 'Y', 'X', 60)], map)
    expect(nodes.get('a')![0]!.after).toEqual([{ order_id: 'b', past_m: 610 }])
    expect(nodes.get('b')!.flatMap((n) => n.after)).toEqual([])
    expect(plan.dropped).toEqual([])
  })

  it('換格：原本停在那一格的車開走了才開進來', () => {
    const { nodes } = nodesOf([trip('out', 'V1', 'E1', 'X', 200, 70), trip('early', 'V1', 'X', 'E1', 0, 70), trip('in', 'V2', 'X', 'E1', 190, 70)])
    expect(nodes.get('in')).toEqual([{ code: 'S2', at_m: 0, after: [{ order_id: 'out', past_m: 1 }] }])
  })

  it('已經發出去的單照原本寫的等；新的單會跟它互等的那一筆不寫', () => {
    const trips = [trip('a', 'V1', 'X', 'Y', 0), trip('b', 'V2', 'Y', 'X', 10)]
    const issued = new Map([['a', [{ code: 'C1', at_m: 398, not_before: 39800, after: [{ order_id: 'b', past_m: 610 }] }]]])
    const { nodes, plan } = nodesOf(trips, topology, issued)
    expect(plan.dropped).toHaveLength(1)
    expect(nodes.get('a')![0]!.after).toEqual([{ order_id: 'b', past_m: 610 }])
    expect(nodes.get('b')![0]!.after).toEqual([])
  })

  it('一整天來回對開：沒有任何一圈互等', () => {
    const trips = Array.from({ length: 200 }, (_, i) => [trip(`a${i}`, `V${i % 3}`, 'X', 'Y', i * 130), trip(`b${i}`, `W${i % 4}`, 'Y', 'X', i * 130 + ((i * 37) % 90))]).flat()
    const { plan, nodes } = nodesOf(trips)
    expect(plan.dropped).toEqual([])
    expect(nodes.size).toBe(400)
  })

  it('沒規劃過控制點：不給結果', () => {
    expect(planControlPointOrder([trip('a', 'V1', 'X', 'Y', 0)], { ...topology, controlPoints: undefined })).toBeNull()
  })
})

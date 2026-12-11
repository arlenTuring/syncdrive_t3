/**
 * @vitest-environment jsdom
 *
 * 軌道生成的固定測試：用現場兩份真的路網檔跑完整條「解析 → 建圖 → 排版」。
 *
 * - T3-2026-08.xodr：地圖_20261112 當初用的那份。生成結果要<strong>一塊都不變</strong>，
 *   那張圖已經照它調過合併與微調，結果一變，使用者的調整就對不上了。
 * - T3-2026-12-09.xodr：新版路網，匯入時轉 +90°。路口辨識要認得出 4 個交叉渡線、
 *   2 個分岔。
 *
 * 版面快照存在 __fixtures__/trackGen.snapshot.json。真的要改生成結果時（例如路口版型
 * 改版），用 TRACKGEN_SNAPSHOT_UPDATE=1 重跑這支測試更新快照，並在提交說明裡寫清楚
 * 改了什麼、為什麼。
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseLaneCenterlines } from '../opendrive/laneCenterlines'
import { rotateXodrContent } from '../opendrive/rotateXodr'
import { buildTrackGraph, type TrackGraph } from './trackGenGraph'
import { classifyJunction } from './trackGenJunctions'
import type { LaneCenterline } from '../opendrive/laneCenterlines'
import { layoutTrackGraph } from './trackGenGraphLayout'

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '../opendrive/__fixtures__')
const SNAPSHOT = join(FIXTURES, 'trackGen.snapshot.json')

/** 使用者實際用的參數：軌道寬 55、一塊 50 公尺，畫布 3152 × 642 */
const BLOCK = { trackWidthPx: 55, metersPerBlockX: 50, metersPerBlockY: 50 }
const BOX = { wPx: 3152, hPx: 642 }

const CASES = {
  'T3-2026-08': { file: 'T3-2026-08.xodr', rotationDeg: 0 },
  'T3-2026-12-09': { file: 'T3-2026-12-09.xodr', rotationDeg: 90 },
} as const
type CaseName = keyof typeof CASES

function graphOf(name: CaseName): TrackGraph {
  const c = CASES[name]
  const xml = rotateXodrContent(readFileSync(join(FIXTURES, c.file), 'utf8'), c.rotationDeg)
  return buildTrackGraph(parseLaneCenterlines(xml, { sampleStepM: 1 }))
}

const r2 = (v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)

/** 版面摘要：每一塊的名字、種類與幾何，數字取到 0.01 */
function layoutSummary(graph: TrackGraph) {
  const layout = layoutTrackGraph(graph, BLOCK, BOX)
  const shapes = layout.shapes.map((s) => {
    const o = s as unknown as Record<string, unknown>
    const out: Record<string, unknown> = { name: o.name, kind: o.kind }
    for (const k of ['lengthM', 'widthM', 'rotationDeg']) if (k in o) out[k] = r2(o[k])
    for (const k of ['centre', 'box']) {
      const v = o[k] as Record<string, unknown> | undefined
      if (v) out[k] = Object.fromEntries(Object.entries(v).map(([kk, vv]) => [kk, r2(vv)]))
    }
    return out
  })
  shapes.sort((a, b) => String(a.name).localeCompare(String(b.name)))
  return { count: shapes.length, shapes }
}

function kindsOf(graph: TrackGraph): Record<string, number> {
  const out: Record<string, number> = {}
  for (const j of graph.junctions) out[j.kind] = (out[j.kind] ?? 0) + 1
  return out
}

describe('track generation on the site road networks', () => {
  const update = process.env.TRACKGEN_SNAPSHOT_UPDATE === '1'
  const snapshot: Record<string, unknown> = existsSync(SNAPSHOT)
    ? (JSON.parse(readFileSync(SNAPSHOT, 'utf8')) as Record<string, unknown>)
    : {}

  for (const name of Object.keys(CASES) as CaseName[]) {
    it(`${name}: layout matches the locked snapshot`, () => {
      const summary = layoutSummary(graphOf(name))
      if (update) {
        snapshot[name] = summary
        writeFileSync(SNAPSHOT, `${JSON.stringify(snapshot, null, 1)}\n`)
        return
      }
      expect(snapshot[name], `沒有 ${name} 的快照，先用 TRACKGEN_SNAPSHOT_UPDATE=1 建立`).toBeTruthy()
      expect(summary).toEqual(snapshot[name])
    })
  }

  it('T3-2026-08: one scissors crossover and two switches', () => {
    const g = graphOf('T3-2026-08')
    expect(kindsOf(g)).toEqual({ scissors: 1, switch: 2 })
    // 交叉軌道只畫在交叉渡線上；分岔的連接道就算擦過彼此也不算交叉
    expect(g.crossings).toHaveLength(1)
    for (const j of g.junctions) expect(j.unmatched, `路口 ${j.junctionId}`).toBe(0)
  })

  it('T3-2026-12-09: four scissors crossovers and two switches', () => {
    const g = graphOf('T3-2026-12-09')
    expect(kindsOf(g)).toEqual({ scissors: 4, switch: 2 })
    expect(g.crossings).toHaveLength(4)
    for (const j of g.junctions) {
      // 每一條連接道都要對得上兩頭的車道，不然辨識是用猜的
      expect(j.unmatched, `路口 ${j.junctionId} 有連接道對不上車道`).toBe(0)
    }
  })

  it('the switches sit where the siding and the yard lead leave the main line', () => {
    const g = graphOf('T3-2026-12-09')
    const switches = g.junctions.filter((j) => j.kind === 'switch')
    const roads = switches.map((j) => [...j.roads].sort((a, b) => Number(a) - Number(b)).join(','))
    expect(roads.sort()).toEqual(['18,23,24', '9,10,11'])
  })

  /*
   * 路口版型：每個交叉渡線都畫成一塊兩股高的交叉軌道，彎道裡的那個（road 6／12）也不能
   * 被轉角吃掉；分岔的直行是雙線那一束，不是比較長的單線岔線。
   */
  it('T3-2026-12-09: every crossover is drawn, two tracks tall', () => {
    const shapes = layoutTrackGraph(graphOf('T3-2026-12-09'), BLOCK, BOX).shapes
    const crosses = shapes.filter((s) => s.kind === 'cross')
    expect(crosses.map((s) => s.name).sort()).toEqual([
      '1:1x24:-2',
      '3:2x4:1',
      '6:-1x12:-1',
      '8:-2x9:-1',
    ])
    for (const c of crosses) {
      if (c.kind !== 'cross') continue
      // 跨軌那一邊＝兩股；沿線那一邊至少一股長（短邊可能比兩股還短，不能取 min）
      const sides = [c.box.wM, c.box.hM]
      const two = BLOCK.trackWidthPx * 2
      expect(
        sides.some((v) => Math.abs(v - two) < 0.5),
        `${c.name} 應該剛好兩股高（${sides.map((v) => v.toFixed(1)).join('×')}）`,
      ).toBe(true)
      expect(Math.max(...sides), `${c.name} 太短`).toBeGreaterThanOrEqual(BLOCK.trackWidthPx)
    }
    const switches = shapes.filter((s) => s.kind === 'switch').map((s) => s.name)
    // 名字是「岔出^直行」：岔出是單線（road 10、18），直行在雙線那一束（road 9、24）
    expect(switches.sort()).toEqual(['10:1^9:-1', '18:1^24:-2'])
  })
})

/*
 * 現場兩份檔沒有單渡線與平面交叉，用最小的假資料把這兩種也釘住。
 * 兩股東西向軌道：上股 y=3.5、下股 y=0；左邊一束 road A（x 0→10），右邊一束 road B（x 20→30）。
 */
function lane(key: string, pts: Array<[number, number]>, inJunction = false): LaneCenterline {
  const [roadId, laneId] = key.split(':')
  return {
    key,
    roadId: roadId!,
    laneId: Number(laneId),
    laneType: 'driving',
    mmslLaneId: null,
    inJunction,
    points: pts.map(([x, y]) => ({ x, y })),
    stations: pts.map((_, i) => i),
    lengthM: pts.length - 1,
    widthM: 3.35,
  } as LaneCenterline
}
const ROAD_LANES = [
  lane('A:1', [[0, 3.5], [10, 3.5]]),
  lane('A:-1', [[0, 0], [10, 0]]),
  lane('B:1', [[20, 3.5], [30, 3.5]]),
  lane('B:-1', [[20, 0], [30, 0]]),
]
const bundleOfLane = (key: string) => (key.startsWith('A') ? 'left' : 'right')
const classify = (connectors: LaneCenterline[], crossesMidway: boolean) =>
  classifyJunction({ junctionId: 'j', nodeId: 'n', connectorLanes: connectors, roadLanes: ROAD_LANES, bundleOfLane, crossesMidway }).kind

describe('classifyJunction', () => {
  const upper = lane('c1:-1', [[10, 3.5], [20, 3.5]], true)
  const lower = lane('c2:-1', [[10, 0], [20, 0]], true)
  const diagDown = lane('c3:-1', [[10, 3.5], [20, 0]], true)
  const diagUp = lane('c4:-1', [[10, 0], [20, 3.5]], true)

  it('two straights only is a plain continuation', () => {
    expect(classify([upper, lower], false)).toBe('through')
  })
  it('two straights and one diagonal is a single crossover', () => {
    expect(classify([upper, lower, diagDown], false)).toBe('crossover')
  })
  it('two straights and both diagonals is a scissors crossover', () => {
    expect(classify([upper, lower, diagDown, diagUp], true)).toBe('scissors')
  })
  it('two tracks swapping sides is a diamond crossing', () => {
    expect(classify([diagDown, diagUp], true)).toBe('diamond')
  })
})

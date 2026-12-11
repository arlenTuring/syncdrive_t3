/**
 * 匯入 .xodr 時的方向校正：整份路網繞原點旋轉任意角度（逆時針為正）。
 *
 * 為什麼要在匯入時轉、不能匯入後再轉：高精模式的軌道生成會把橫向、縱向分別拉伸去填滿畫布，
 * 直式的路網塞進橫式畫布，形狀在排版那一刻就變形了；之後再轉 90°，轉的是變形後的圖。
 * 所以旋轉要直接改檔案內容，後面每一個讀 .xodr 的地方（底圖、軌道生成、站位）看到的都是轉正的檔。
 *
 * 只能旋轉、不提供 X/Y 對調：對調等於鏡像，車道左右會反過來（OpenDRIVE 的左右車道是相對行進方向）。
 *
 * 要改的只有平面線形的起點與方向（planView/geometry 的 x、y、hdg）。弧線、螺旋、參數曲線
 * 都是相對起點與起始方向描述，跟著轉就對；車道、物件、號誌用 s/t（沿路距離、橫向偏移），不受影響。
 * header 的 north/south/east/west 範圍一併換算。
 */

/** 逆時針 90° 的次數：0 不轉、1 逆時針 90°、2 轉 180°、3 順時針 90° */
type XodrQuarterTurns = 0 | 1 | 2 | 3

/** 角度收回 (−180, 180]，逆時針為正 */
export function normalizeXodrRotationDeg(deg: number): number {
  let d = deg % 360
  if (d > 180) d -= 360
  if (d <= -180) d += 360
  return d
}

/** 數字字串取負號，不經過浮點運算，原檔寫幾位就保留幾位 */
function negate(raw: string): string {
  const s = raw.trim()
  if (s.startsWith('-')) return s.slice(1)
  if (s.startsWith('+')) return `-${s.slice(1)}`
  if (Number.parseFloat(s) === 0) return s
  return `-${s}`
}

/** (x, y) 逆時針轉 turns 次 90°，用字串對調與取負，結果與原檔位數完全一致 */
function rotatePointStrings(x: string, y: string, turns: XodrQuarterTurns): [string, string] {
  switch (turns) {
    case 1:
      return [negate(y), x]
    case 2:
      return [negate(x), negate(y)]
    case 3:
      return [y, negate(x)]
    default:
      return [x, y]
  }
}

function formatNumber(n: number): string {
  // 15 位有效數字足夠表示原檔的精度，去掉尾端多餘的 0
  const v = Number.parseFloat(n.toPrecision(15))
  return Object.is(v, -0) ? '0' : v.toString()
}

/** 一般角度：照公式算，結果取 15 位有效數字 */
function rotatePointFloat(x: string, y: string, rad: number): [string, string] {
  const px = Number.parseFloat(x)
  const py = Number.parseFloat(y)
  if (!Number.isFinite(px) || !Number.isFinite(py)) return [x, y]
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  return [formatNumber(px * c - py * s), formatNumber(px * s + py * c)]
}

function rotateHeading(raw: string, rad: number): string {
  const hdg = Number.parseFloat(raw)
  if (!Number.isFinite(hdg)) return raw
  let next = hdg + rad
  // 收回 (−π, π]，維持多數匯出工具的慣例
  while (next > Math.PI) next -= 2 * Math.PI
  while (next <= -Math.PI) next += 2 * Math.PI
  return formatNumber(next)
}

type PointRotator = (x: string, y: string) => [string, string]

function rotateHeaderBounds(header: Element, rotate: PointRotator): void {
  const keys = ['north', 'south', 'east', 'west'] as const
  const raw = Object.fromEntries(keys.map((k) => [k, header.getAttribute(k)]))
  if (keys.some((k) => raw[k] == null)) return
  const n = Number.parseFloat(raw.north!)
  const s = Number.parseFloat(raw.south!)
  const e = Number.parseFloat(raw.east!)
  const w = Number.parseFloat(raw.west!)
  if (![n, s, e, w].every(Number.isFinite)) return
  // 範圍是 x∈[west, east]、y∈[south, north]，四個角轉完再取外框
  const corners: Array<[string, string]> = [
    [raw.west!, raw.south!],
    [raw.east!, raw.south!],
    [raw.east!, raw.north!],
    [raw.west!, raw.north!],
  ]
  const rotated = corners.map(([x, y]) => rotate(x, y))
  const byX = [...rotated].sort((a, b) => Number.parseFloat(a[0]) - Number.parseFloat(b[0]))
  const byY = [...rotated].sort((a, b) => Number.parseFloat(a[1]) - Number.parseFloat(b[1]))
  header.setAttribute('west', byX[0][0])
  header.setAttribute('east', byX[byX.length - 1][0])
  header.setAttribute('south', byY[0][1])
  header.setAttribute('north', byY[byY.length - 1][1])
}

/**
 * 回傳旋轉後的 .xodr 內容（degrees 逆時針為正）；0° 時原樣回傳。
 * 90° 的倍數用字串對調與取負，座標位數與原檔完全一致；其他角度照公式算。
 * 解析失敗會丟錯，呼叫端照一般「檔案無法解析」處理。
 */
export function rotateXodrContent(xml: string, degrees: number): string {
  const deg = normalizeXodrRotationDeg(degrees)
  if (deg === 0) return xml
  const quarter = deg / 90
  const rad = (deg * Math.PI) / 180
  const rotate: PointRotator = Number.isInteger(quarter)
    ? (x, y) => rotatePointStrings(x, y, (((quarter % 4) + 4) % 4) as XodrQuarterTurns)
    : (x, y) => rotatePointFloat(x, y, rad)
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) {
    throw new Error('OpenDRIVE XML 解析失敗')
  }
  const root = doc.querySelector('OpenDRIVE')
  if (!root) {
    throw new Error('找不到 OpenDRIVE 根節點')
  }

  for (const geom of Array.from(root.querySelectorAll(':scope > road > planView > geometry'))) {
    const x = geom.getAttribute('x') ?? '0'
    const y = geom.getAttribute('y') ?? '0'
    const [nx, ny] = rotate(x, y)
    geom.setAttribute('x', nx)
    geom.setAttribute('y', ny)
    geom.setAttribute('hdg', rotateHeading(geom.getAttribute('hdg') ?? '0', rad))
  }

  const header = root.querySelector(':scope > header')
  if (header) rotateHeaderBounds(header, rotate)

  const body = new XMLSerializer().serializeToString(doc)
  const declaration = /^\s*<\?xml[^>]*\?>/.exec(xml)?.[0]
  return declaration && !body.startsWith('<?xml') ? `${declaration.trim()}\n${body}` : body
}

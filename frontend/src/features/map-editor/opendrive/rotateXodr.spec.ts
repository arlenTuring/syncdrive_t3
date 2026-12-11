/**
 * @vitest-environment jsdom
 *
 * rotateXodrContent 用瀏覽器的 DOMParser / XMLSerializer，跟 parseOpenDriveXodr 一樣跑 jsdom。
 */
import { describe, expect, it } from 'vitest'
import { parseOpenDriveXodr } from './parseXodr'
import { rotateXodrContent } from './rotateXodr'

// 一條 100 m 往東的直線，後面接一段往北彎的弧線；header 範圍故意寫成橫長的框
const XODR = `<?xml version="1.0" encoding="UTF-8"?>
<OpenDRIVE>
  <header revMajor="1" revMinor="6" north="20" south="-5" east="140" west="10" />
  <road name="r1" length="131.4159" id="1" junction="-1">
    <planView>
      <geometry s="0" x="10.5" y="0" hdg="0" length="100">
        <line />
      </geometry>
      <geometry s="100" x="110.5" y="0" hdg="0" length="31.4159">
        <arc curvature="0.05" />
      </geometry>
    </planView>
    <lanes>
      <laneSection s="0">
        <center><lane id="0" type="none" level="false" /></center>
        <right>
          <lane id="-1" type="driving" level="false">
            <width sOffset="0" a="3" b="0" c="0" d="0" />
          </lane>
        </right>
      </laneSection>
    </lanes>
  </road>
</OpenDRIVE>`

function geometries(xml: string) {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  return Array.from(doc.querySelectorAll('planView > geometry')).map((g) => ({
    x: g.getAttribute('x'),
    y: g.getAttribute('y'),
    hdg: Number.parseFloat(g.getAttribute('hdg') ?? 'NaN'),
  }))
}

function header(xml: string) {
  const h = new DOMParser().parseFromString(xml, 'application/xml').querySelector('header')!
  return ['north', 'south', 'east', 'west'].map((k) => h.getAttribute(k))
}

describe('rotateXodrContent', () => {
  it('returns the content untouched for 0°', () => {
    expect(rotateXodrContent(XODR, 0)).toBe(XODR)
  })

  it('rotates 90° counter-clockwise: (x, y) → (−y, x), heading +90°', () => {
    const out = rotateXodrContent(XODR, 90)
    const [g0, g1] = geometries(out)
    expect(g0).toMatchObject({ x: '0', y: '10.5' })
    expect(g0.hdg).toBeCloseTo(Math.PI / 2, 12)
    expect(g1).toMatchObject({ x: '0', y: '110.5' })
    // 橫長的範圍轉完變直長：x∈[−20, 5]、y∈[10, 140]
    expect(header(out)).toEqual(['140', '10', '5', '-20'])
  })

  it('rotates 90° clockwise: (x, y) → (y, −x), heading −90°', () => {
    const [g0] = geometries(rotateXodrContent(XODR, -90))
    expect(g0).toMatchObject({ x: '0', y: '-10.5' })
    expect(g0.hdg).toBeCloseTo(-Math.PI / 2, 12)
  })

  it('rotates 180° with heading kept inside (−π, π]', () => {
    const [g0] = geometries(rotateXodrContent(XODR, 180))
    expect(g0).toMatchObject({ x: '-10.5', y: '0' })
    expect(g0.hdg).toBeCloseTo(Math.PI, 12)
  })

  it('keeps the drawn shape: lane bounds swap width and height, arc still bends to the left', () => {
    const before = parseOpenDriveXodr(XODR, { sampleStepM: 1 }).bounds
    const after = parseOpenDriveXodr(rotateXodrContent(XODR, 90), { sampleStepM: 1 }).bounds
    expect(after.xmax - after.xmin).toBeCloseTo(before.ymax - before.ymin, 6)
    expect(after.ymax - after.ymin).toBeCloseTo(before.xmax - before.xmin, 6)
    // 原本弧線往北（+y）彎；逆時針轉 90° 後應該往西（−x）彎，不是鏡像成往東
    expect(after.xmin).toBeCloseTo(-before.ymax, 6)
  })

  it('a quarter turn one way then the other gives back the original coordinates', () => {
    const back = rotateXodrContent(rotateXodrContent(XODR, 90), -90)
    const a = geometries(XODR)
    const b = geometries(back)
    expect(b.map((g) => [g.x, g.y])).toEqual(a.map((g) => [g.x, g.y]))
    b.forEach((g, i) => expect(g.hdg).toBeCloseTo(a[i].hdg, 12))
    expect(header(back)).toEqual(header(XODR))
  })

  it('270° is the same as −90°, and 360° is no rotation', () => {
    expect(rotateXodrContent(XODR, 270)).toBe(rotateXodrContent(XODR, -90))
    expect(rotateXodrContent(XODR, 360)).toBe(XODR)
  })

  it('rotates by an arbitrary angle with the rotation formula', () => {
    const out = rotateXodrContent(XODR, 30)
    const [g0, g1] = geometries(out)
    const c = Math.cos(Math.PI / 6)
    const s = Math.sin(Math.PI / 6)
    expect(Number(g0.x)).toBeCloseTo(10.5 * c, 9)
    expect(Number(g0.y)).toBeCloseTo(10.5 * s, 9)
    expect(g0.hdg).toBeCloseTo(Math.PI / 6, 12)
    expect(Number(g1.x)).toBeCloseTo(110.5 * c, 9)
    expect(Number(g1.y)).toBeCloseTo(110.5 * s, 9)
    // 轉 30° 再轉 −30° 回到原座標
    const back = geometries(rotateXodrContent(out, -30))
    expect(Number(back[1].x)).toBeCloseTo(110.5, 9)
    expect(Number(back[1].y)).toBeCloseTo(0, 9)
  })

  it('keeps the XML declaration', () => {
    expect(rotateXodrContent(XODR, 90).startsWith('<?xml')).toBe(true)
  })
})

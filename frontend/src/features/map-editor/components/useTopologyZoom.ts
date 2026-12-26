import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { PointTopologyNode } from '../types/pointTopology'
import { isCanvasZoomWheelEvent, isMouseWheelNotchEvent } from '../utils/mapWheelZoom'

const MIN_SCALE = 0.2
const MAX_SCALE = 2
/** 左側「點位清單」頁籤蓋住的寬度 */
const SIDE_TAB_PX = 48

/** 拓樸畫布的縮放與拖曳平移；手勢跟地圖編輯器一樣（滑鼠滾輪、觸控板捏合＝縮放，雙指滑動＝平移） */
export function useTopologyZoom(canvasRef: RefObject<HTMLDivElement | null>, active: boolean, pad: number) {
  const [scale, setScale] = useState(1)
  const scaleRef = useRef(1)
  /** 新倍率畫出來之後才能捲到的位置 */
  const pending = useRef<{ left: number; top: number } | null>(null)

  useLayoutEffect(() => {
    if (pending.current) canvasRef.current?.scrollTo(pending.current)
    pending.current = null
  }, [scale, canvasRef])

  const show = useCallback((next: number, left: number, top: number) => {
    if (next === scaleRef.current) {
      canvasRef.current?.scrollTo({ left, top })
      return
    }
    scaleRef.current = next
    pending.current = { left, top }
    setScale(next)
  }, [canvasRef])

  /** 縮放時，指標（沒給就用畫面中心）底下的位置不動 */
  const zoomBy = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const el = canvasRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const x = clientX == null ? el.clientWidth / 2 : clientX - rect.left
    const y = clientY == null ? el.clientHeight / 2 : clientY - rect.top
    const prev = scaleRef.current
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, prev * factor))
    if (next === prev) return
    const from = pending.current ?? { left: el.scrollLeft, top: el.scrollTop }
    show(next, pad + ((from.left + x - pad) / prev) * next - x, pad + ((from.top + y - pad) / prev) * next - y)
  }, [canvasRef, pad, show])

  /** 整張看得完 */
  const fit = useCallback((nodes: PointTopologyNode[]) => {
    const el = canvasRef.current
    if (!el || nodes.length === 0) return
    const xs = nodes.map((n) => n.x)
    const ys = nodes.map((n) => n.y)
    const x0 = Math.min(...xs) - 70
    const y0 = Math.min(...ys) - 70
    const w = Math.max(...xs) + 70 - x0
    const h = Math.max(...ys) + 70 - y0
    const free = el.clientWidth - SIDE_TAB_PX
    const s = Math.max(MIN_SCALE, Math.min(1, free / w, el.clientHeight / h))
    show(s, pad + x0 * s - SIDE_TAB_PX - (free - w * s) / 2, pad + y0 * s - (el.clientHeight - h * s) / 2)
  }, [canvasRef, pad, show])

  useEffect(() => {
    const el = canvasRef.current
    if (!active || !el) return
    const onWheel = (event: WheelEvent) => {
      const pinch = isCanvasZoomWheelEvent(event)
      if (!pinch && !isMouseWheelNotchEvent(event)) return
      event.preventDefault()
      const px = event.deltaMode === 1 ? event.deltaY * 33 : event.deltaMode === 2 ? event.deltaY * el.clientHeight : event.deltaY
      zoomBy(Math.exp(-Math.max(-120, Math.min(120, px)) * (pinch && Math.abs(px) < 50 ? 0.01 : 0.0015)), event.clientX, event.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [active, canvasRef, zoomBy])

  /** 按住拖曳平移；沒有拖動就當成點一下空白處 */
  const startPan = useCallback((event: { pointerId: number; clientX: number; clientY: number; preventDefault: () => void }, onClick?: () => void) => {
    const el = canvasRef.current
    if (!el) return
    event.preventDefault()
    const { pointerId, clientX, clientY } = event
    const { scrollLeft, scrollTop } = el
    let moved = false
    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return
      const dx = move.clientX - clientX
      const dy = move.clientY - clientY
      if (!moved && Math.hypot(dx, dy) < 4) return
      moved = true
      el.style.cursor = 'grabbing'
      el.scrollTo({ left: scrollLeft - dx, top: scrollTop - dy })
    }
    const onUp = (up: PointerEvent) => {
      if (up.pointerId !== pointerId) return
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
      el.style.cursor = ''
      if (!moved) onClick?.()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
  }, [canvasRef])

  return { scale, scaleRef, show, zoomBy, fit, startPan }
}

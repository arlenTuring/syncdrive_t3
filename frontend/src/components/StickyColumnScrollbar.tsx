import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

/**
 * 有固定欄（sticky 首欄／末欄）的表格用的橫向捲軸（設計稿：班表部署管理班次表）。
 *
 * 原生橫向捲軸會從表格最左邊畫到最右邊，壓在固定欄底下——那兩欄根本不會捲，
 * 捲軸卻從它們下面開始，看起來像整張表都在捲。這裡把原生橫向捲軸藏起來
 * （捲動容器加 `STICKY_SCROLL_CONTAINER_CLASS`），另外畫一條只橫跨中間可捲動區的捲軸：
 * 左緣＝固定首欄寬、右緣＝固定末欄寬。拖拉滑塊或點軌道都可以捲。
 *
 * 用法：捲動容器包在 `relative` 的外層裡，這個元件放在同一個外層。
 * 固定欄的判斷直接看 `thead th` 的 computed position（sticky 才算）。
 */
export const STICKY_SCROLL_CONTAINER_CLASS =
  'pb-3 [&::-webkit-scrollbar]:h-0 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-zinc-300/15 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-corner]:bg-transparent';

const MIN_THUMB_PX = 32;
const BAR_HEIGHT_PX = 12;

type Metrics = {
  left: number;
  top: number;
  width: number;
  thumbLeft: number;
  thumbWidth: number;
};

export function StickyColumnScrollbar({ targetRef }: { targetRef: RefObject<HTMLElement | null> }) {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [dragging, setDragging] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);

  const measure = useCallback(() => {
    const el = targetRef.current;
    if (!el) return;
    const range = el.scrollWidth - el.clientWidth;
    if (range <= 1) {
      setMetrics(null);
      return;
    }
    const ths = el.querySelectorAll('thead th');
    const first = ths[0] as HTMLElement | undefined;
    const last = ths[ths.length - 1] as HTMLElement | undefined;
    const leftInset = first && getComputedStyle(first).position === 'sticky' ? first.offsetWidth : 0;
    const rightInset =
      last && last !== first && getComputedStyle(last).position === 'sticky' && getComputedStyle(last).right !== 'auto'
        ? last.offsetWidth
        : 0;
    const width = Math.max(0, el.clientWidth - leftInset - rightInset);
    const thumbWidth = Math.max(MIN_THUMB_PX, (width * el.clientWidth) / el.scrollWidth);
    setMetrics({
      left: el.offsetLeft + leftInset,
      top: el.offsetTop + el.offsetHeight - BAR_HEIGHT_PX,
      width,
      thumbWidth,
      thumbLeft: ((width - thumbWidth) * el.scrollLeft) / range,
    });
  }, [targetRef]);

  useEffect(() => {
    const el = targetRef.current;
    if (!el) return undefined;
    let frame = 0;
    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    el.addEventListener('scroll', schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    const table = el.querySelector('table');
    if (table) observer.observe(table);
    // 換頁籤時表格整張換掉，要重新觀察
    const mutation = new MutationObserver(() => {
      const next = el.querySelector('table');
      if (next) observer.observe(next);
      schedule();
    });
    mutation.observe(el, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    measure();
    return () => {
      el.removeEventListener('scroll', schedule);
      observer.disconnect();
      mutation.disconnect();
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [measure, targetRef]);

  if (!metrics) return null;

  const scrollToThumbLeft = (thumbLeft: number) => {
    const el = targetRef.current;
    if (!el) return;
    const travel = metrics.width - metrics.thumbWidth;
    if (travel <= 0) return;
    const clamped = Math.min(travel, Math.max(0, thumbLeft));
    el.scrollLeft = (clamped / travel) * (el.scrollWidth - el.clientWidth);
  };

  return (
    <div
      ref={barRef}
      className="group absolute z-[6] flex cursor-pointer items-center"
      style={{ left: metrics.left, top: metrics.top, width: metrics.width, height: BAR_HEIGHT_PX }}
      aria-hidden
      onPointerDown={(event) => {
        // 點軌道：滑塊中心跳到點的位置
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        scrollToThumbLeft(event.clientX - rect.left - metrics.thumbWidth / 2);
      }}
    >
      <i
        className={`absolute top-1 h-1 rounded-full ${dragging ? 'cursor-grabbing bg-zinc-300/30' : 'cursor-grab bg-zinc-300/15 group-hover:bg-zinc-300/30'}`}
        style={{ left: metrics.thumbLeft, width: metrics.thumbWidth }}
        onPointerDown={(event) => {
          event.preventDefault();
          event.stopPropagation();
          const startX = event.clientX;
          const startLeft = metrics.thumbLeft;
          const target = event.currentTarget;
          target.setPointerCapture(event.pointerId);
          setDragging(true);
          const onMove = (moveEvent: PointerEvent) => scrollToThumbLeft(startLeft + moveEvent.clientX - startX);
          const onUp = () => {
            setDragging(false);
            target.removeEventListener('pointermove', onMove);
            target.removeEventListener('pointerup', onUp);
            target.removeEventListener('pointercancel', onUp);
          };
          target.addEventListener('pointermove', onMove);
          target.addEventListener('pointerup', onUp);
          target.addEventListener('pointercancel', onUp);
        }}
      />
    </div>
  );
}

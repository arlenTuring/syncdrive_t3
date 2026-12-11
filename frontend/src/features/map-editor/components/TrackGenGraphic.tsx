import { useMemo, useState } from 'react'
import { Plus, Route } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { LaneCenterlinePlan, RoadInfo } from '../opendrive/laneCenterlines'
import type { TrackGenSummary } from '../utils/trackGenFacility'
import type { Vec2 } from '../utils/trackGenLayout'
import { Button } from '../../../components/ui';

/**
 * 軌道生成元件的內容：只畫<strong>道路中心線</strong>。
 *
 * 這個元件的職責是「載入路網、看清楚載進來的是什麼、按下生成」。生成出來的是
 * 地圖上真正的軌道元件（圓角／斜接／一般軌道），不是這裡的示意圖形——先畫一份
 * 藍色示意方塊、再按一次「套用」把它變成真元件，中間那一層對使用者沒有意義。
 */

type Props = {
  width: number
  height: number
  centerlines: LaneCenterlinePlan | null
  parseFailed: boolean
  result: TrackGenSummary | null
  fileName: string | null
  readOnly: boolean
  selected: boolean
  onPickClick: () => void
}

/**
 * 把路網<strong>填滿</strong>元件框：橫向與縱向各自縮放。
 *
 * 不等比。使用者拖出多寬多高，載入的路網就畫成多寬多高——這個元件的框就是他要
 * 的版面比例，等比縮放只會在兩側留下大片空白，反而看不清楚。
 *
 * 留 1 像素的邊：線寬 1.4，不留的話貼著邊界的那幾條會被切掉半條。
 */
function fitTransform(
  points: Vec2[],
  width: number,
  height: number,
  padPx: number,
): { sx: number; sy: number; tx: number; ty: number } {
  if (!points.length) return { sx: 1, sy: 1, tx: 0, ty: 0 }
  let xmin = Infinity
  let ymin = Infinity
  let xmax = -Infinity
  let ymax = -Infinity
  for (const p of points) {
    if (p.x < xmin) xmin = p.x
    if (p.y < ymin) ymin = p.y
    if (p.x > xmax) xmax = p.x
    if (p.y > ymax) ymax = p.y
  }
  const w = Math.max(1e-6, xmax - xmin)
  const h = Math.max(1e-6, ymax - ymin)
  const sx = Math.max(1e-6, width - padPx * 2) / w
  const sy = Math.max(1e-6, height - padPx * 2) / h
  return { sx, sy, tx: padPx - xmin * sx, ty: padPx - ymin * sy }
}

export function TrackGenGraphic({
  width,
  height,
  centerlines,
  parseFailed,
  result,
  fileName,
  readOnly,
  selected,
  onPickClick,
}: Props) {
  const { t } = useTranslation()
  const buttonSize = Math.max(28, Math.min(width, height) * 0.18)
  /**
   * 空白狀態那行提示的字級。
   *
   * 以前寫死 11px：元件被拉大之後按鈕跟著長，字卻還是那麼小，整塊看起來像一顆
   * 大按鈕配一行螞蟻字。改成跟著元件的短邊走，上下夾住，元件很小的時候不會擠爆，
   * 很大的時候也讀得到。
   */
  const hintFontPx = Math.max(11, Math.min(28, Math.min(width, height) * 0.055))
  /**
   * 滑過哪一條 road，以及滑鼠在元件內的位置。
   *
   * 卡片跟著滑鼠走：這個元件可以被拉得很長很扁，固定貼在角落的話滑鼠在另一頭時
   * 根本看不到。
   */
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null)
  const hoverRoadId = hover?.id ?? null
  /** 量出來的卡片尺寸，用來決定要往左還是往右翻 */
  const [cardSize, setCardSize] = useState({ w: 220, h: 140 })

  const view = useMemo(() => {
    if (!centerlines) return null
    const pts = centerlines.lanes.flatMap((l) => l.points.map((p) => ({ x: p.x, y: -p.y })))
    return fitTransform(pts, width, height, 1)
  }, [centerlines, width, height])

  if (parseFailed) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-2 rounded-sm border border-dashed border-border-danger-light bg-status-error-light px-3 text-center">
        <span className="text-body-xs text-status-error-emphasis">{t('mapEditor.trackGen.graphic.parseFailed')}</span>
        {!readOnly ? (
          <Button variant="text" data-trackgen-pick onPress={(e) => {
              e.stopPropagation()
              onPickClick()
            }}>{t('mapEditor.trackGen.graphic.reselectFile')}</Button>
        ) : null}
      </div>
    )
  }

  if (!centerlines) {
    return (
      <div
        className="relative flex size-full flex-col items-center justify-center overflow-hidden rounded-sm border border-dashed border-zinc-500/70 bg-zinc-900/20"
        style={{ gap: hintFontPx * 0.9 }}
      >
        {!readOnly ? (
          <button
            type="button"
            data-trackgen-pick
            title={t('mapEditor.trackGen.graphic.loadTitle')}
            onPointerDown={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              onPickClick()
            }}
            className="flex items-center justify-center rounded-full border border-zinc-500/80 bg-zinc-800/90 text-text-primary shadow-md transition hover:border-border-theme-light hover:bg-link-standard-hover hover:text-text-theme-light"
            style={{ width: buttonSize, height: buttonSize }}
          >
            <Plus className="size-[55%]" strokeWidth={2.25} aria-hidden />
            <span className="sr-only">{t('mapEditor.trackGen.graphic.loadTitle')}</span>
          </button>
        ) : (
          <Route
            className="text-text-disabled"
            style={{ width: buttonSize * 0.55, height: buttonSize * 0.55 }}
            aria-hidden
          />
        )}
        <span
          className="pointer-events-none select-none px-3 text-center leading-snug text-text-tertiary"
          style={{ fontSize: hintFontPx }}
        >
          {readOnly
            ? t('mapEditor.trackGen.graphic.emptyReadOnly')
            : t('mapEditor.trackGen.graphic.emptyDrop')}
        </span>
      </div>
    )
  }

  const sx = view?.sx ?? 1
  const sy = view?.sy ?? 1
  const tx = view?.tx ?? 0
  const ty = view?.ty ?? 0
  const T = (p: Vec2) => `${(p.x * sx + tx).toFixed(1)},${(p.y * sy + ty).toFixed(1)}`

  /*
   * 逐 road 畫，不是逐車道。
   *
   * road 是 OpenDRIVE 本來的單位：一條 road 有自己的 id、長度、屬於哪個 junction、
   * 前後接誰、左右各有哪些車道。以它為單位畫，使用者才點得到「一條路」而不是
   * 「一條車道」，也才看得出這張圖是由幾段路組成的。
   */
  const laneByRoad = new Map<string, LaneCenterlinePlan['lanes']>()
  for (const lane of centerlines.lanes) {
    const list = laneByRoad.get(lane.roadId)
    if (list) list.push(lane)
    else laneByRoad.set(lane.roadId, [lane])
  }
  const hoveredRoad: RoadInfo | null =
    centerlines.roads.find((r) => r.id === hoverRoadId) ?? null

  // 高精圖範圍：藍灰底＋虛線框，跟灰色畫布、黑色工作區分得出來
  return (
    <div className="relative size-full overflow-hidden rounded-sm border border-dashed border-border-primary bg-gray-800">
      <svg width={width} height={height} className="block">
        {centerlines.roads.map((road) => {
          const lanesOfRoad = laneByRoad.get(road.id) ?? []
          const inJunction = road.junctionId !== '-1'
          const active = hoverRoadId === road.id
          return (
            <g
              key={road.id}
              onPointerMove={(e) => {
                const box = e.currentTarget.ownerSVGElement?.getBoundingClientRect()
                if (!box || box.width < 1) return
                /*
                 * 換算回元件的本地座標。
                 *
                 * 卡片是這個容器的子元素，而容器被地圖縮放過；直接拿螢幕像素去設
                 * left/top，滑鼠移了幾百像素卡片才動幾十——實測滑鼠從 96 移到 885，
                 * 卡片只從 19 移到 59。
                 */
                const scale = box.width / Math.max(1, width)
                setHover({
                  id: road.id,
                  x: (e.clientX - box.left) / scale,
                  y: (e.clientY - box.top) / scale,
                })
              }}
              onPointerLeave={() => setHover((v) => (v?.id === road.id ? null : v))}
              style={{ cursor: 'pointer' }}
            >
              {/* 加粗的透明線只為了好按到——中心線本身太細，滑鼠很難命中 */}
              {lanesOfRoad.map((lane) => (
                <polyline
                  key={`hit-${lane.key}`}
                  points={lane.points.map((p) => T({ x: p.x, y: -p.y })).join(' ')}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={10}
                  strokeLinecap="round"
                />
              ))}
              {lanesOfRoad.map((lane) => (
                <polyline
                  key={lane.key}
                  points={lane.points.map((p) => T({ x: p.x, y: -p.y })).join(' ')}
                  fill="none"
                  stroke={active ? '#34d399' : inJunction ? '#c08a48' : '#7f9ec2'}
                  strokeWidth={active ? 3 : 1.4}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  opacity={active ? 1 : 0.9}
                />
              ))}
            </g>
          )
        })}
      </svg>

      {hoveredRoad && hover ? (
        <div
          ref={(el) => {
            if (!el) return
            // 量到的也是螢幕像素，同樣要換回本地座標才能跟 left/top 比
            const r = el.getBoundingClientRect()
            const box = el.parentElement?.getBoundingClientRect()
            const scale = box && box.width > 1 ? box.width / Math.max(1, width) : 1
            const wLocal = r.width / scale
            const hLocal = r.height / scale
            if (Math.abs(wLocal - cardSize.w) > 1 || Math.abs(hLocal - cardSize.h) > 1) {
              setCardSize({ w: wLocal, h: hLocal })
            }
          }}
          className="pointer-events-none absolute z-[3] max-w-[250px] rounded-md border border-status-success-light bg-zinc-900/95 px-2.5 py-2 text-body-xs text-text-secondary shadow-lg"
          style={{
            // 預設放在滑鼠右下，靠近邊界就翻到另一邊，卡片才不會被切掉
            left: Math.max(
              4,
              hover.x + 14 + cardSize.w > width ? hover.x - 14 - cardSize.w : hover.x + 14,
            ),
            top: Math.max(
              4,
              hover.y + 14 + cardSize.h > height ? hover.y - 14 - cardSize.h : hover.y + 14,
            ),
          }}
        >
          <div className="mb-1 font-medium text-status-success">
            road {hoveredRoad.id}
            {hoveredRoad.name && hoveredRoad.name !== hoveredRoad.id
              ? ` · ${hoveredRoad.name}`
              : ''}
          </div>
          <div>
            {t('mapEditor.trackGen.graphic.length')}{' '}
            <b className="font-mono tabular-nums text-text-primary">
              {hoveredRoad.lengthM.toFixed(1)} m
            </b>
            {hoveredRoad.junctionId !== '-1' ? (
              <span className="text-status-warning">{` · junction ${hoveredRoad.junctionId}`}</span>
            ) : null}
          </div>
          <div>
            {t('mapEditor.trackGen.graphic.heading')}{' '}
            <b className="font-mono tabular-nums text-text-primary">
              {hoveredRoad.headingFromDeg.toFixed(0)}° → {hoveredRoad.headingToDeg.toFixed(0)}°
            </b>
          </div>
          <div>
            {t('mapEditor.trackGen.graphic.predecessor')}{' '}
            <b className="font-mono text-text-primary">
              {hoveredRoad.predecessor
                ? `${hoveredRoad.predecessor.type} ${hoveredRoad.predecessor.id}`
                : '—'}
            </b>
            {` · ${t('mapEditor.trackGen.graphic.successor')} `}
            <b className="font-mono text-text-primary">
              {hoveredRoad.successor
                ? `${hoveredRoad.successor.type} ${hoveredRoad.successor.id}`
                : '—'}
            </b>
          </div>
          <div className="mt-1 border-t border-border-quaternary pt-1">
            {t('mapEditor.trackGen.graphic.lanes')}
            {hoveredRoad.lanes.map((l) => (
              <div key={l.id} className="font-mono tabular-nums">
                {l.id > 0 ? `+${l.id}` : l.id}{' '}
                <span className={l.type === 'driving' ? 'text-status-success' : 'text-text-quaternary'}>
                  {l.type}
                </span>
                {l.widthM > 0 ? ` ${l.widthM.toFixed(2)} m` : ''}
                {l.mmslLaneId ? ` · mmsl ${l.mmslLaneId}` : ''}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {selected ? (
        <div className="pointer-events-none absolute left-2 top-2 z-[2] rounded-md border border-zinc-600/70 bg-zinc-900/85 px-2 py-1 text-caption-2 text-text-tertiary">
          {`${t('mapEditor.trackGen.graphic.summary', {
            roads: centerlines.roads.length,
            lanes: centerlines.laneCount,
          })}${fileName ? ` · ${fileName}` : ''}`}
          {result
            ? t('mapEditor.trackGen.graphic.generated', { lanes: result.lanes })
            : ''}
        </div>
      ) : null}

      {!readOnly && selected ? (
        <button
          type="button"
          data-trackgen-pick
          title={t('mapEditor.trackGen.graphic.replaceTitle')}
          onPointerDown={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation()
            onPickClick()
          }}
          className="absolute bottom-2 right-2 z-[2] rounded-md border border-zinc-500/80 bg-surface-primary px-2 py-1 text-body-xs text-text-primary shadow-md transition hover:border-border-theme-light hover:text-text-theme-light"
        >
          {t('mapEditor.trackGen.graphic.replace')}
        </button>
      ) : null}
    </div>
  )
}

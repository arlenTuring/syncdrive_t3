import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { FileCode2, Image, Upload } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { BasemapFileSelection } from '../utils/basemapFacility'
import { parseOpenDriveXodr, laneFillColor, lanePolygonToSvgPath, laneStrokeColor } from '../opendrive'
import { rotateXodrContent } from '../opendrive/rotateXodr'
import { Button, Dialog, Slider } from '../../../components/ui';

/** 匯入方向滑桿的節點（逆時針為正）；點節點文字直接跳到該角度 */
const ROTATION_MARKS = [-180, -135, -90, -45, 0, 45, 90, 135, 180]

type Props = {
  open: boolean
  initialFileName?: string | null
  /** 直接拖到元件上的檔案：開對話框時先載入，讓使用者確認方向再套用 */
  initialFile?: File | null
  onConfirm: (selection: BasemapFileSelection) => void
  onCancel: () => void
}

const ACCEPT = 'image/*,.xodr,application/xml,text/xml'

function isXodrFile(file: File): boolean {
  const name = file.name.toLowerCase()
  return name.endsWith('.xodr') || name.endsWith('.xml')
}

export function BasemapFilePickerDialog({
  open,
  initialFileName,
  initialFile,
  onConfirm,
  onCancel,
}: Props) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const previewUrlRef = useRef<string | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [xodrContent, setXodrContent] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  /**
   * 匯入方向（度，逆時針為正）。高精模式排版會把橫、縱向分別拉伸填滿畫布，
   * 方向不對時匯入後再轉也救不回來，所以在這裡先轉正、看預覽確認。
   */
  const [rotationDeg, setRotationDeg] = useState(0)
  // 拖滑桿時每一步都重算整份路網：預覽用延後的值，滑桿本身保持跟手
  const previewRotationDeg = useDeferredValue(rotationDeg)

  const rotatedXodr = useMemo(() => {
    if (!xodrContent) return null
    try {
      return rotateXodrContent(xodrContent, previewRotationDeg)
    } catch {
      return null
    }
  }, [xodrContent, previewRotationDeg])

  const xodrPreview = useMemo(() => {
    if (!rotatedXodr) return null
    try {
      return parseOpenDriveXodr(rotatedXodr, { sampleStepM: 2 })
    } catch {
      return null
    }
  }, [rotatedXodr])

  const previewBox = useMemo(() => {
    if (!xodrPreview) return { w: 320, h: 140 }
    const spanW = Math.max(1e-6, xodrPreview.bounds.xmax - xodrPreview.bounds.xmin)
    const spanH = Math.max(1e-6, xodrPreview.bounds.ymax - xodrPreview.bounds.ymin)
    return spanW >= spanH ? { w: 320, h: (320 * spanH) / spanW } : { w: (320 * spanW) / spanH, h: 320 }
  }, [xodrPreview])

  const applyFile = async (file: File | null | undefined) => {
    if (!file) return
    revokePreview()
    setPreviewUrl(null)
    setXodrContent(null)
    setRotationDeg(0)
    setSelectedFile(file)
    setError(null)

    if (isXodrFile(file)) {
      try {
        const text = await file.text()
        parseOpenDriveXodr(text, { sampleStepM: 2 })
        setXodrContent(text)
      } catch (err) {
        setSelectedFile(null)
        setError(err instanceof Error ? err.message : t('mapEditor.basemap.parseFailed'))
      }
      return
    }

    if (!file.type.startsWith('image/')) {
      setSelectedFile(null)
      setError(t('mapEditor.basemap.selectImageOrXodr'))
      return
    }

    const url = URL.createObjectURL(file)
    previewUrlRef.current = url
    setPreviewUrl(url)
  }

  const revokePreview = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
  }

  useEffect(() => {
    if (!open) {
      revokePreview()
      setSelectedFile(null)
      setPreviewUrl(null)
      setXodrContent(null)
      setError(null)
      setDragOver(false)
      return
    }
    revokePreview()
    setSelectedFile(null)
    setPreviewUrl(null)
    setXodrContent(null)
    setError(null)
    setDragOver(false)
    // 拖到元件上的檔案：重置完直接載入，使用者在對話框裡選方向再套用
    if (initialFile) void applyFile(initialFile)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在開啟或換檔時重置／載入
  }, [open, initialFile])

  useEffect(() => () => revokePreview(), [])

  if (!open) return null

  const submit = () => {
    if (!selectedFile) {
      setError(t('mapEditor.basemap.selectFirst'))
      return
    }
    if (xodrContent) {
      let content: string
      try {
        // 用滑桿目前的值（預覽可能還停在延後的值）
        content = rotateXodrContent(xodrContent, rotationDeg)
      } catch {
        setError(t('mapEditor.basemap.parseFailed'))
        return
      }
      onConfirm({ kind: 'xodr', file: selectedFile, content, rotationDeg })
      setSelectedFile(null)
      setXodrContent(null)
      return
    }
    if (!previewUrl) {
      setError(t('mapEditor.basemap.selectFirst'))
      return
    }
    const url = previewUrl
    previewUrlRef.current = null
    setPreviewUrl(null)
    setSelectedFile(null)
    onConfirm({ kind: 'image', file: selectedFile, previewUrl: url })
  }

  const canSubmit = !!selectedFile && (!!previewUrl || !!xodrContent)

  return (
    <Dialog padded={false} title={t('mapEditor.basemap.title')} onClose={() => onCancel()} widthClassName="w-full max-w-3xl">
<div className="px-6 pb-5 flex min-h-0 flex-1 flex-col overflow-auto">
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          onChange={(e) => {
            void applyFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragEnter={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setDragOver(true)
          }}
          onDragOver={(e) => {
            e.preventDefault()
            e.stopPropagation()
            e.dataTransfer.dropEffect = 'copy'
            setDragOver(true)
          }}
          onDragLeave={(e) => {
            e.preventDefault()
            e.stopPropagation()
            const next = e.relatedTarget as Node | null
            if (!next || !e.currentTarget.contains(next)) {
              setDragOver(false)
            }
          }}
          onDrop={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setDragOver(false)
            const file = e.dataTransfer.files?.[0]
            if (file) void applyFile(file)
          }}
          className={[
            // 有預覽時邊距縮到最小，讓圖盡量大
            'mt-2 flex w-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed transition',
            previewUrl || xodrPreview ? 'p-2' : 'px-4 py-8',
            dragOver
              ? 'border-border-theme bg-surface-theme text-text-theme-light'
              : 'border-border-tertiary bg-black-30 text-text-tertiary hover:border-border-theme-light hover:bg-surface-sub-background hover:text-text-primary',
          ].join(' ')}
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={selectedFile?.name ?? t('mapEditor.basemap.previewAlt')}
              className="max-h-96 max-w-full rounded-md object-contain shadow-md"
            />
          ) : xodrPreview ? (
            // 預覽保持路網真實長寬比（不拉伸），才看得出方向對不對
            <svg
              viewBox={`0 0 ${previewBox.w} ${previewBox.h}`}
              className="h-auto max-h-96 w-full rounded-md bg-surface-sub-background shadow-md"
              aria-hidden
            >
              {xodrPreview.lanes.map((lane) => (
                <path
                  key={`${lane.roadId}-${lane.laneId}-${lane.mmslLaneId ?? 'x'}`}
                  d={lanePolygonToSvgPath(lane.points, xodrPreview.bounds, previewBox.w, previewBox.h)}
                  fill={laneFillColor(lane.laneType)}
                  stroke={laneStrokeColor(lane.laneType)}
                  strokeWidth={0.6}
                />
              ))}
            </svg>
          ) : (
            <>
              <div className="flex flex-col items-center gap-2">
                <Upload className="size-8 text-text-quaternary" aria-hidden />
                <div className="flex items-center gap-2 text-text-disabled">
                  <Image className="size-5" aria-hidden />
                  <FileCode2 className="size-5" aria-hidden />
                </div>
              </div>
              <span className="text-body-s">
                {initialFileName
                  ? t('mapEditor.basemap.currentFile', { name: initialFileName })
                  : dragOver
                    ? t('mapEditor.basemap.dropToLoad')
                    : t('mapEditor.basemap.clickOrDrag')}
              </span>
            </>
          )}
        </button>

        {/* 檔名放在圖外，圖框只放圖 */}
        {selectedFile ? (
          <p className="mt-2 truncate text-body-s text-text-secondary">{selectedFile.name}</p>
        ) : null}

        {xodrContent ? (
          <div className="mt-2">
            {/* 上方留空給滑桿的數值氣泡；角度逆時針為正 */}
            <Slider
              className="mt-8"
              min={-180}
              max={180}
              step={1}
              included={false}
              value={rotationDeg}
              onChange={setRotationDeg}
              marks={ROTATION_MARKS.map((value) => ({ value, label: `${value}°` }))}
              formatLabel={(value) => `${value}°`}
              getAriaValueText={(value) => `${value}°`}
              aria-label={t('mapEditor.basemap.orientation')}
            />
          </div>
        ) : null}

        {error ? (
          <p className="mt-2 text-body-s text-status-error-emphasis" role="alert">
            {error}
          </p>
        ) : null}

        <div className="mt-5 flex justify-end gap-2">
          <Button hierarchy="subordinate" variant="outlined" onPress={onCancel}>{t('common.cancel')}</Button>
          <Button hierarchy="subordinate" variant="outlined" onPress={submit} disabled={!canSubmit}>{t('mapEditor.basemap.apply')}</Button>
        </div>
      </div>
</Dialog>
  )
}

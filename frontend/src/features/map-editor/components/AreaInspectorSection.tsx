import { SiteColorInput } from '../../../components/SiteColorInput';
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { MapAreaObject } from '../types/area'
import type { MapAreaPatch } from '../utils/areaCoords'
import { resolveAreaFillStyle } from '../utils/areaLayoutStyle'
import { Button, Checkbox } from '../../../components/ui';

type Props = {
  area: MapAreaObject
  readOnly: boolean
  onChangeId: (id: string) => void
  onChangeCustomName: (customName: string) => void
  onPatchArea: (patch: MapAreaPatch) => void
  onDelete: () => void
  onFieldFocus: () => void
  onFieldBlur: () => void
}

function InspectorNumberInput({
  value,
  readOnly,
  onCommit,
  onFieldFocus,
  onFieldBlur,
  className,
  commitOnChange = true,
}: {
  value: number
  readOnly: boolean
  onCommit: (n: number) => void
  onFieldFocus: () => void
  onFieldBlur: () => void
  className?: string
  /** false 時僅 blur 才提交，避免輸入中途反覆 clamp */
  commitOnChange?: boolean
}) {
  const [draft, setDraft] = useState<string | null>(null)

  return (
    <input
      type="text"
      inputMode="decimal"
      readOnly={readOnly}
      value={draft ?? String(value)}
      onFocus={() => {
        setDraft(String(value))
        onFieldFocus()
      }}
      onBlur={() => {
        const n = Number.parseFloat(draft ?? String(value))
        if (Number.isFinite(n)) onCommit(n)
        setDraft(null)
        onFieldBlur()
      }}
      onChange={(e) => {
        if (readOnly) return
        const raw = e.target.value
        setDraft(raw)
        if (!commitOnChange) return
        const n = Number.parseFloat(raw)
        if (Number.isFinite(n)) onCommit(n)
      }}
      className={className}
    />
  )
}

export function AreaInspectorSection({
  area,
  readOnly,
  onChangeId,
  onChangeCustomName,
  onPatchArea,
  onDelete,
  onFieldFocus,
  onFieldBlur,
}: Props) {
  const { t } = useTranslation()
  const { layout } = area
  const areaFill = resolveAreaFillStyle(layout)
  const fillEnabled = areaFill.backgroundColor !== 'transparent'
  const fillPickerHex =
    layout.fillColor &&
    layout.fillColor !== 'transparent' &&
    /^#[0-9a-f]{6}$/i.test(layout.fillColor)
      ? layout.fillColor
      : '#1e293b'

  return (
    <aside
      data-inspector
      className="flex h-full min-h-0 w-72 flex-col border-l border-border-quaternary bg-surface-primary"
    >
      <div className="border-b border-border-quaternary px-3 py-2 text-body-xs-bold uppercase text-text-quaternary">
        {t('mapFenceExt.areaInspector.title')}
        {readOnly && (
          <span className="ml-2 rounded bg-surface-secondary px-1.5 py-0.5 text-caption-2 font-normal normal-case text-text-tertiary">
            {t('mapFenceExt.areaInspector.viewBadge')}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-3 overflow-y-auto p-3 text-body-s text-text-primary">
        <section className="space-y-2.5 rounded-lg border border-border-quaternary bg-zinc-950/45 p-3">
          <h3 className="text-caption-2 uppercase text-text-quaternary">
            {t('mapFenceExt.areaInspector.identity')}
          </h3>
          <div>
            <label htmlFor="area-id" className="mb-1 block text-caption-2 text-text-quaternary">
              Area ID
            </label>
            <input
              id="area-id"
              value={area.id}
              readOnly={readOnly}
              onChange={(e) => onChangeId(e.target.value)}
              onFocus={onFieldFocus}
              onBlur={onFieldBlur}
              className="w-full rounded-md border border-border-tertiary bg-surface-sub-background px-2 py-1.5 font-mono text-text-primary outline-none focus:border-border-theme read-only:cursor-default read-only:opacity-90"
            />
          </div>
          <div>
            <label htmlFor="area-name" className="mb-1 block text-caption-2 text-text-quaternary">
              {t('mapFenceExt.areaInspector.displayName')}
            </label>
            <input
              id="area-name"
              value={area.customName}
              readOnly={readOnly}
              onChange={(e) => onChangeCustomName(e.target.value)}
              onFocus={onFieldFocus}
              onBlur={onFieldBlur}
              className="w-full rounded-md border border-border-tertiary bg-surface-sub-background px-2 py-1.5 text-text-primary outline-none focus:border-border-theme read-only:cursor-default read-only:opacity-90"
            />
          </div>
        </section>

        <section className="space-y-2.5 rounded-lg border border-border-quaternary bg-zinc-950/45 p-3">
          <h3 className="text-caption-2 uppercase text-text-quaternary">
            {t('mapFenceExt.areaInspector.canvasLayout')}
          </h3>
          <p className="text-caption-2 text-text-disabled">
            {t('mapFenceExt.areaInspector.canvasLayoutHint')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['xPx', t('mapFenceExt.areaInspector.xPx'), layout.xPx],
                ['yPx', t('mapFenceExt.areaInspector.yPx'), layout.yPx],
                ['wPx', t('mapFenceExt.areaInspector.wPx'), layout.wPx],
                ['hPx', t('mapFenceExt.areaInspector.hPx'), layout.hPx],
              ] as const
            ).map(([key, label, val]) => (
              <label key={key} className="block text-caption-2 text-text-quaternary">
                {label}
                <InspectorNumberInput
                  value={val}
                  readOnly={readOnly}
                  onCommit={(n) => {
                    onPatchArea({
                      layout: { ...layout, [key]: n },
                    })
                  }}
                  onFieldFocus={onFieldFocus}
                  onFieldBlur={onFieldBlur}
                  className="mt-1 w-full rounded-md border border-border-tertiary bg-surface-sub-background px-2 py-1 font-mono text-body-xs text-text-primary outline-none focus:border-border-theme read-only:opacity-90"
                />
              </label>
            ))}
          </div>
        </section>

        <section className="space-y-2.5 rounded-lg border border-border-quaternary bg-zinc-950/45 p-3">
          <h3 className="text-caption-2 uppercase text-text-quaternary">
            {t('mapFenceExt.areaInspector.fillSection')}
          </h3>
          <p className="text-caption-2 text-text-disabled">
            {t('mapFenceExt.areaInspector.fillHint')}
          </p>
          <label className="flex cursor-pointer items-center gap-2 text-body-xs text-text-secondary">
            <Checkbox disabled={readOnly} checked={fillEnabled} onCheckedChange={(checked) => {
                if (readOnly) return
                if (!checked) {
                  onPatchArea({
                    layout: { ...layout, fillColor: undefined },
                  })
                  return
                }
                onPatchArea({
                  layout: {
                    ...layout,
                    fillColor:
                      layout.fillColor &&
                      layout.fillColor !== 'transparent'
                        ? layout.fillColor
                        : '#1e293b',
                  },
                })
              }} onFocus={onFieldFocus} onBlur={onFieldBlur} />
            {t('mapFenceExt.areaInspector.showFill')}
          </label>
          {fillEnabled && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block text-caption-2 text-text-quaternary">
                {t('mapFenceExt.areaInspector.fillColor')}
                <SiteColorInput
                  disabled={readOnly}
                  value={fillPickerHex}
                  onChange={(e) => {
                    onPatchArea({
                      layout: { ...layout, fillColor: e.target.value },
                    })
                  }}
                  onFocus={onFieldFocus}
                  onBlur={onFieldBlur}
                  className="mt-1 h-9 w-full cursor-pointer rounded border border-border-tertiary bg-surface-sub-background disabled:opacity-60"
                 />
              </label>
              <label className="block text-caption-2 text-text-quaternary">
                {t('mapFenceExt.areaInspector.hexOrRgba')}
                <input
                  readOnly={readOnly}
                  value={layout.fillColor ?? 'transparent'}
                  onChange={(e) => {
                    const v = e.target.value.trim()
                    onPatchArea({
                      layout: {
                        ...layout,
                        fillColor: v && v !== 'transparent' ? v : undefined,
                      },
                    })
                  }}
                  onFocus={onFieldFocus}
                  onBlur={onFieldBlur}
                  placeholder="transparent"
                  className="mt-1 w-full rounded-md border border-border-tertiary bg-surface-sub-background px-2 py-1 font-mono text-caption-2 text-text-primary outline-none focus:border-border-theme read-only:opacity-90"
                />
              </label>
            </div>
          )}
        </section>

        <section className="space-y-2.5 rounded-lg border border-border-quaternary bg-zinc-950/45 p-3">
          <h3 className="text-caption-2 uppercase text-text-quaternary">
            {t('mapFenceExt.areaInspector.borderSection')}
          </h3>
          <p className="text-caption-2 text-text-disabled">
            {t('mapFenceExt.areaInspector.borderHint')}
          </p>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-caption-2 text-text-quaternary">
              {t('mapFenceExt.areaInspector.strokeWidthPx')}
              <InspectorNumberInput
                value={layout.borderPx ?? 0}
                readOnly={readOnly}
                onCommit={(n) => {
                  onPatchArea({
                    layout: { ...layout, borderPx: Math.max(0, n) },
                  })
                }}
                onFieldFocus={onFieldFocus}
                onFieldBlur={onFieldBlur}
                className="mt-1 w-full rounded-md border border-border-tertiary bg-surface-sub-background px-2 py-1 font-mono text-body-xs text-text-primary outline-none focus:border-border-theme read-only:opacity-90"
              />
            </label>
            <label className="block text-caption-2 text-text-quaternary">
              {t('mapFenceExt.areaInspector.strokeColor')}
              <div className="mt-1 flex items-center gap-2">
                <SiteColorInput
                  disabled={readOnly || (layout.borderPx ?? 0) <= 0}
                  value={
                    layout.borderColor &&
                    layout.borderColor !== 'transparent' &&
                    /^#[0-9a-f]{6}$/i.test(layout.borderColor)
                      ? layout.borderColor
                      : '#475569'
                  }
                  onChange={(e) => {
                    onPatchArea({
                      layout: {
                        ...layout,
                        borderColor: e.target.value,
                        borderPx: Math.max(1, layout.borderPx ?? 0),
                      },
                    })
                  }}
                  onFocus={onFieldFocus}
                  onBlur={onFieldBlur}
                  className="h-8 w-10 cursor-pointer rounded border border-border-tertiary bg-surface-sub-background disabled:opacity-40"
                 />
                <input
                  readOnly={readOnly}
                  value={layout.borderColor ?? 'transparent'}
                  onChange={(e) => {
                    const v = e.target.value.trim()
                    onPatchArea({
                      layout: {
                        ...layout,
                        borderColor: v || 'transparent',
                      },
                    })
                  }}
                  onFocus={onFieldFocus}
                  onBlur={onFieldBlur}
                  placeholder="transparent"
                  className="min-w-0 flex-1 rounded-md border border-border-tertiary bg-surface-sub-background px-2 py-1 font-mono text-caption-2 text-text-primary outline-none focus:border-border-theme read-only:opacity-90"
                />
              </div>
            </label>
          </div>
          {!readOnly && (
            <Button hierarchy="subordinate" variant="outlined" className="w-full" onPress={() => {
                onPatchArea({
                  layout: {
                    ...layout,
                    fillColor: undefined,
                    borderPx: 0,
                    borderColor: 'transparent',
                  },
                })
              }} onFocus={onFieldFocus} onBlur={onFieldBlur}>{t('mapFenceExt.areaInspector.resetBorder')}</Button>
          )}
        </section>

        <section className="space-y-2.5 rounded-lg border border-border-quaternary bg-zinc-950/45 p-3">
          <h3 className="text-caption-2 uppercase text-text-quaternary">
            {t('mapFenceExt.areaInspector.displayOptions')}
          </h3>
          <label className="flex cursor-pointer items-center gap-2 text-body-xs text-text-secondary">
            <Checkbox checked={area.showRuler} disabled={readOnly} onCheckedChange={(checked) => onPatchArea({ showRuler: checked })} onFocus={onFieldFocus} onBlur={onFieldBlur} />
            {t('mapFenceExt.areaInspector.showRuler')}
          </label>
          <p className="text-caption-2 text-text-quaternary">
            {t('mapFenceExt.areaInspector.rulerHint')}
          </p>
        </section>

        {!readOnly && (
          <Button hierarchy="danger" variant="outlined" className="w-full" onPress={onDelete}>{t('mapFenceExt.areaInspector.deleteArea')}</Button>
        )}
      </div>
    </aside>
  )
}

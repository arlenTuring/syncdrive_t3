import { useTranslation } from 'react-i18next';
import type { CanvasElementProps } from '../types';
import {
  DEFAULT_ROOF_INDICATOR,
  resolveRoofIndicatorConfig,
  type VehicleRoofIndicatorConfig,
} from '../../map-editor/vehicles/vehicleRoofIndicator';
import { Checkbox } from '../../../components/ui';

const inputCls = 'w-full rounded bg-surface-secondary border border-border-quaternary px-2 py-1 text-body-xs text-text-primary';

/** 圖台容器：車頂軌道進度指標（軌道名稱、進度線、百分比） */
export function VehicleRoofIndicatorSettings({
  el,
  onUpdate,
}: {
  el: CanvasElementProps;
  onUpdate: (p: Partial<CanvasElementProps>) => void;
}) {
  const { t } = useTranslation();
  const current = resolveRoofIndicatorConfig(el.vehicleRoofIndicator);
  const patch = (p: Partial<VehicleRoofIndicatorConfig>) =>
    onUpdate({ vehicleRoofIndicator: { ...current, ...p } });

  const check = (key: 'enabled' | 'showTrackName' | 'showPercent', label: string) => (
    <label className="flex items-center gap-2 text-body-xs text-text-secondary cursor-pointer">
      <Checkbox checked={current[key]} onCheckedChange={e => patch({ [key]: e })} />
      {label}
    </label>
  );
  const color = (key: 'progressColor' | 'railColor' | 'backgroundColor' | 'textColor', label: string) => (
    <label className="block text-caption-2 text-text-quaternary">
      {label}
      <input
        value={current[key]}
        onChange={e => patch({ [key]: e.target.value })}
        className={inputCls}
        placeholder={DEFAULT_ROOF_INDICATOR[key]}
      />
    </label>
  );

  return (
    <div className="space-y-2 rounded-lg border border-border-theme-light bg-surface-theme-light p-3">
      <div className="text-caption-2 uppercase text-text-theme">
        {t('dashboardExt.roofIndicator.title', { defaultValue: '車頂軌道進度' })}
      </div>
      <p className="text-caption-2 text-text-quaternary">
        {t('dashboardExt.roofIndicator.hint', {
          defaultValue: '名稱＝車目前判給的軌道；線段左端是這次通行的入口、箭頭是出口；百分比是這條軌道走了幾成（換軌道重算，不是整張訂單的進度）。停在格位、在場區移動（沒有對應軌道）時不顯示。',
        })}
      </p>
      {check('enabled', t('dashboardExt.roofIndicator.show', { defaultValue: '顯示' }))}
      {current.enabled && (
        <>
          <div className="grid grid-cols-2 gap-1.5">
            {check('showTrackName', t('dashboardExt.roofIndicator.trackName', { defaultValue: '軌道名稱' }))}
            {check('showPercent', t('dashboardExt.roofIndicator.percent', { defaultValue: '百分比' }))}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="block text-caption-2 text-text-quaternary">
              {t('dashboardExt.roofIndicator.fontSizePx', { defaultValue: '字級（px）' })}
              <input
                type="number"
                min={8}
                max={48}
                value={current.fontSizePx}
                onChange={e => patch({ fontSizePx: Math.min(48, Math.max(8, Number(e.target.value) || DEFAULT_ROOF_INDICATOR.fontSizePx)) })}
                className={inputCls}
              />
            </label>
            <label className="block text-caption-2 text-text-quaternary">
              {t('dashboardExt.roofIndicator.barLengthPx', { defaultValue: '線段長度（px）' })}
              <input
                type="number"
                min={24}
                max={240}
                value={current.barWidthPx}
                onChange={e => patch({ barWidthPx: Math.min(240, Math.max(24, Number(e.target.value) || DEFAULT_ROOF_INDICATOR.barWidthPx)) })}
                className={inputCls}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {color('progressColor', t('dashboardExt.roofIndicator.progressColor', { defaultValue: '已走線段／移動點' }))}
            {color('railColor', t('dashboardExt.roofIndicator.railColor', { defaultValue: '未走線段／入口／出口' }))}
            {color('textColor', t('dashboardExt.roofIndicator.textColor', { defaultValue: '文字' }))}
            {color('backgroundColor', t('dashboardExt.roofIndicator.bgColor', { defaultValue: '底色' }))}
          </div>
        </>
      )}
    </div>
  );
}

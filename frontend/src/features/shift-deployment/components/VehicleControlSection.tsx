import { Bus, ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ShiftDeploymentAction } from '../types';
import { Badge, Button } from '../../../components/ui';
import type { VehicleOnlineMap } from '../../vehicle-realtime/vehicleConnection';
import { useAuth } from '../../access-control/AuthContext';


export function VehicleControlSection({
  vehicles,
  online = null,
  onAction,
}: {
  vehicles: string[];
  /** 車輛連線狀態；通訊中斷的車在卡片上標示（BUG-077） */
  online?: VehicleOnlineMap | null;
  onAction: (action: ShiftDeploymentAction) => void;
}) {
  const { t } = useTranslation();
  // 設計稿預設收合（標題列右邊箭頭向下）
  const [open, setOpen] = useState(false);
  // 權限表「營運管理模組 → 載具控制 → 控制」：沒有就不顯示控制鈕（後端同一個權限擋）
  const canControl = useAuth().can('operations.vehicle-control.control');

  /*
   * 版面照設計稿（Figma T3 System「營運管理模組-班表部署管理」載具控制）：
   * 區塊淡藍底、圓角 Medium、上下內距 12／左右 16、標題列高 34、標題與卡片間距 8；
   * 卡片 6 欄、間距 12；每張卡內距 8、圓角 Small、高 100（車號 20＋按鈕 26＋4＋26）。
   */
  return (
    <section className="flex shrink-0 flex-col gap-2 rounded-xl bg-surface-theme-light px-4 py-3">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="group flex min-h-8.5 w-full items-center gap-2 text-left"
      >
        <h2 className="flex-1 text-body-m-bold text-text-primary">{t('shiftDeployment.vehicleControl.title')}</h2>
        {/* 設計稿 .ib：34×34 圖示鈕，滑過標題列時底色變亮 */}
        <span className="grid size-8.5 place-items-center rounded-lg text-text-secondary group-hover:bg-link-standard-hover" aria-hidden>
          {open ? <ChevronUp className="size-6" /> : <ChevronDown className="size-6" />}
        </span>
      </button>
      {/* 設計稿固定 6 欄等寬（repeat(6, minmax(0, 1fr))）：畫面再寬也是 6 欄、卡片跟著放寬，
          不能照最窄寬度自動多排（1820 寬會變 8 欄、卡片變窄）；窄螢幕退成 3 欄 */}
      {open ? (
        <div className="grid grid-cols-3 gap-3 xl:grid-cols-6">
          {vehicles.map((code) => (
            <article
              key={code}
              // 設計稿 .vcard：灰 4% 底、圓角 8、內距 8、間距 8（無框線）
              className="flex min-w-0 flex-col gap-2 rounded-lg bg-zinc-300/4 p-2"
            >
              <div className="flex items-center gap-2 text-body-m-bold text-text-primary">
                <Bus className="size-4.5 shrink-0 text-text-tertiary" strokeWidth={1.75} />
                <span className="truncate">{code}</span>
                {online?.get(code) === false ? <Badge tone="warning">{t('common.commLost')}</Badge> : null}
              </div>
              {canControl ? (
                // 設計稿三顆都是紅色外框（危險操作），上排兩顆平分
                <div className="flex flex-col gap-1">
                  <div className="grid grid-cols-2 gap-1">
                    <Button block size="compact" className="min-w-0 whitespace-nowrap" hierarchy="danger" variant="outlined" onPress={() => onAction({ kind: 'vehicle-stop', vehicleCode: code })}>{t('shiftDeployment.vehicleControl.stop')}</Button>
                    <Button block size="compact" className="min-w-0 whitespace-nowrap" hierarchy="danger" variant="outlined" onPress={() => onAction({ kind: 'vehicle-start', vehicleCode: code })}>{t('shiftDeployment.vehicleControl.start')}</Button>
                  </div>
                  <Button block size="compact" className="whitespace-nowrap" hierarchy="danger" variant="outlined" onPress={() => onAction({ kind: 'vehicle-reset', vehicleCode: code })}>{t('shiftDeployment.vehicleControl.reset')}</Button>
                </div>
              ) : (
                <p className="text-body-xs text-text-quaternary">{t('shiftDeployment.vehicleControl.noPermission')}</p>
              )}
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}

import { Bus, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import type { ShiftDeploymentAction } from '../types';
import { Button } from '../../../components/ui';
import { useAuth } from '../../access-control/AuthContext';


export function VehicleControlSection({
  vehicles,
  onAction,
}: {
  vehicles: string[];
  onAction: (action: ShiftDeploymentAction) => void;
}) {
  const [open, setOpen] = useState(true);
  // 權限表「營運管理模組 → 載具控制 → 控制」：沒有就不顯示控制鈕（後端同一個權限擋）
  const canControl = useAuth().can('operations.vehicle-control.control');

  /*
   * 版面照設計稿（Figma T3 System「營運管理模組-班表部署管理」載具控制）：
   * 區塊淡藍底、圓角 Medium、上下內距 12／左右 16、標題列高 34、標題與卡片間距 8；
   * 卡片 6 欄、間距 12；每張卡內距 8、圓角 Small、高 100（車號 20＋按鈕 26＋4＋26）。
   */
  return (
    <section className="flex flex-col gap-2 rounded-lg bg-surface-theme-light px-4 py-3">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex h-8.5 w-full items-center justify-between text-left"
      >
        <h2 className="text-body-m-bold text-text-primary">載具控制</h2>
        <ChevronUp
          className={`size-4 text-text-tertiary transition ${open ? 'rotate-0' : 'rotate-180'}`}
        />
      </button>
      {/* 能排幾欄就排幾欄：每張卡最窄 152px；設計稿寬度（1072）剛好 6 欄 */}
      {open ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(152px,1fr))] gap-3">
          {vehicles.map((code) => (
            <article
              key={code}
              // 框線用內陰影畫，不佔尺寸：卡片高度維持設計稿的 100
              className="flex flex-col gap-2 rounded-md bg-surface-primary p-2 ring-1 ring-inset ring-border-quaternary"
            >
              <div className="flex h-5 items-center gap-2 text-body-s-bold text-text-primary">
                <Bus className="size-4 shrink-0 text-text-primary" strokeWidth={1.75} />
                <span className="truncate">{code}</span>
              </div>
              {canControl ? (
                <div className="flex flex-col gap-1">
                  <div className="grid grid-cols-2 gap-1">
                    <Button block size="compact" className="whitespace-nowrap" hierarchy="superior" variant="outlined" onPress={() => onAction({ kind: 'vehicle-stop', vehicleCode: code })}>自駕停駛</Button>
                    <Button block size="compact" className="whitespace-nowrap" hierarchy="superior" variant="outlined" onPress={() => onAction({ kind: 'vehicle-start', vehicleCode: code })}>自駕啟動</Button>
                  </div>
                  <Button block size="compact" className="whitespace-nowrap" hierarchy="danger" variant="outlined" onPress={() => onAction({ kind: 'vehicle-reset', vehicleCode: code })}>系統重置</Button>
                </div>
              ) : (
                <p className="text-body-xs text-text-quaternary">無控制權限</p>
              )}
            </article>
          ))}
        </div>
      ) : null}
    </section>
  );
}

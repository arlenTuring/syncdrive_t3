import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DrivingCapabilityModal } from '../shift-records/components/DrivingCapabilityModal';
import { DeploymentShiftTable } from './components/DeploymentShiftTable';
import { ScheduleAdjustApplyDialog } from './components/ScheduleAdjustApplyDialog';
import { SummaryCards } from './components/SummaryCards';
import { VehicleControlSection } from './components/VehicleControlSection';
import { cancelShiftOrder, setDispatchEnabled, useDeploymentData } from './hooks/useDeploymentData';
import type { ShiftDeploymentAction } from './types';
import { systemConfirm } from '../../lib/systemDialog';
import { Button } from '../../components/ui';
import { VehicleFleetMqttProvider } from '../dashboard/context/VehicleFleetMqttContext';
import { useVehicleOnline, VehicleCommBanner } from '../vehicle-realtime/vehicleConnection';

function ShiftDeploymentContent() {
  const { t } = useTranslation();
  const data = useDeploymentData();
  const online = useVehicleOnline();
  const [hint, setHint] = useState<string | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);

  const describeAction = (action: ShiftDeploymentAction): string => {
    switch (action.kind) {
      case 'event-open':
        return t('shiftDeployment.actions.eventOpen');
      case 'vehicle-stop':
        return t('shiftDeployment.actions.vehicleStop', { vehicleCode: action.vehicleCode });
      case 'vehicle-start':
        return t('shiftDeployment.actions.vehicleStart', { vehicleCode: action.vehicleCode });
      case 'vehicle-reset':
        return t('shiftDeployment.actions.vehicleReset', { vehicleCode: action.vehicleCode });
      default:
        return t('shiftDeployment.actions.fallback');
    }
  };

  const onAction = async (action: ShiftDeploymentAction) => {
    if (action.kind === 'schedule-adjust') {
      setHint(null);
      setAdjustOpen(true);
      return;
    }
    if (action.kind === 'shift-detail') {
      setHint(null);
      setDetailOrderId(action.row.shiftKey);
      return;
    }
    if (action.kind === 'shift-cancel') {
      const { row } = action;
      if (!(await systemConfirm(t('shiftDeployment.actions.confirmCancel', { tripCode: row.tripCode })))) {
        return;
      }
      setHint(null);
      cancelShiftOrder(row.shiftKey)
        .then(() => {
          setHint(t('shiftDeployment.actions.cancelSuccess', { tripCode: row.tripCode }));
          data.reload();
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          setHint(t('shiftDeployment.actions.cancelFailed', { message }));
        });
      return;
    }
    if (action.kind === 'dispatch-pause' || action.kind === 'dispatch-start') {
      const enabling = action.kind === 'dispatch-start';
      // 設計稿確認框：標題「確認暫停／開始部署？」、說明、主要按鈕就是那個動作
      const key = enabling ? 'confirmDispatchStart' : 'confirmDispatchPause';
      const confirmed = await systemConfirm(t(`shiftDeployment.actions.${key}`), {
        title: t(`shiftDeployment.actions.${key}Title`),
        confirmLabel: t(enabling ? 'shiftDeployment.dispatch.start' : 'shiftDeployment.dispatch.pause'),
        // 設計稿確認框左上是黃色警示圖示（.ev-ic）
        tone: 'warning',
      });
      if (!confirmed) return;
      setHint(null);
      setDispatchEnabled(enabling)
        .then(() => {
          setHint(t(enabling
            ? 'shiftDeployment.actions.dispatchStarted'
            : 'shiftDeployment.actions.dispatchPaused'));
          data.reload();
        })
        .catch((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          setHint(t('shiftDeployment.actions.dispatchToggleFailed', { message }));
        });
      return;
    }
    setHint(describeAction(action));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {hint ? (
        <div className="shrink-0 border-b border-border-theme-light bg-surface-theme px-5 py-2 text-body-xs text-text-theme">
          {hint}
          <Button variant="text" className="ml-3" onPress={() => setHint(null)}>{t('common.close')}</Button>
        </div>
      ) : null}
      {/* 版面照設計稿（Figma T3 System「營運管理模組-班表部署管理」）：卡片內距 12、區塊間距 12 */}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-3 pb-3">
        <VehicleCommBanner online={online} />
        <SummaryCards
          mode={data.mode}
          stats={data.stats}
          schedule={data.schedule}
          event={data.event}
          dispatchEnabled={data.dispatchEnabled}
          onAction={onAction}
        />
        <VehicleControlSection vehicles={data.vehicles} online={online} onAction={onAction} />
        <div className="flex min-h-[320px] flex-1 flex-col">
          <DeploymentShiftTable
            scheduleName={data.schedule.scheduleName}
            pendingName={data.schedule.request?.name ?? null}
            mainline={data.mainline}
            maintenance={data.maintenance}
            onAction={onAction}
          />
        </div>
      </div>
      {adjustOpen ? (
        <ScheduleAdjustApplyDialog
          onClose={() => setAdjustOpen(false)}
          currentScheduleName={data.schedule.scheduleName}
          onApplied={data.reload}
        />
      ) : null}
      {detailOrderId ? (
        <DrivingCapabilityModal
          orderId={detailOrderId}
          onClose={() => setDetailOrderId(null)}
        />
      ) : null}
    </div>
  );
}

/**
 * 班次進度跟著車端 MQTT（operation/update）即時推進：跟儀表板、降級頁同一個車隊 hub。
 * 班次清單本身（換單、狀態、延誤）由後端寫庫後推送的失效事件觸發重查，見 useDeploymentData。
 */
export function ShiftDeploymentPage() {
  return (
    <VehicleFleetMqttProvider>
      <ShiftDeploymentContent />
    </VehicleFleetMqttProvider>
  );
}

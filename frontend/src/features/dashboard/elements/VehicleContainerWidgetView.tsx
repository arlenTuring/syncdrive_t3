import { Bus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { VehicleContainerWidget } from '../types';
import { VehicleDefinitionMapView } from '../../vehicle-editor/elements/VehicleDefinitionMapView';
import { resolveVehicleDefinition } from '../../vehicle-editor/storage/vehicleDefinitionStorage';
import { useEditMode } from '../context/EditModeContext';
import { VehicleContainerBehaviorOverlay } from './VehicleContainerBehaviorOverlay';

export function VehicleContainerWidgetView({
  widget,
  isSelected = false,
  editorScale = 1,
  onPatchWidget,
}: {
  widget: VehicleContainerWidget;
  isSelected?: boolean;
  editorScale?: number;
  onPatchWidget?: (patch: Partial<VehicleContainerWidget>) => void;
}) {
  const { t } = useTranslation();
  const isEditMode = useEditMode();
  const definition = resolveVehicleDefinition(widget.vehicleDefinitionId);

  return (
    <div className="relative h-full w-full overflow-visible">
      {isEditMode && (
        <span className="pointer-events-none absolute -top-4 left-0 z-30 rounded bg-status-warning-light px-1.5 py-px text-caption-3 font-semibold text-status-warning">
          {t('dashboardExt.widgetTypes.vehicle-container', { defaultValue: '載具樣板' })}
        </span>
      )}
      {definition ? (
        <VehicleDefinitionMapView
          definition={definition}
          displayWidth={widget.width}
          displayHeight={widget.height}
        />
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-1 rounded bg-surface-sub-background text-text-quaternary">
          <Bus size={20} className="text-status-warning" />
          <span className="text-caption-2">
            {t('dashboardExt.widgetChrome.selectVehicleModel', { defaultValue: '請選擇車輛模型' })}
          </span>
        </div>
      )}
      <VehicleContainerBehaviorOverlay
        widget={widget}
        vehicleCenterX={widget.width / 2}
        vehicleCenterY={widget.height / 2}
        isSelected={isSelected}
        editorScale={editorScale}
        onPatch={onPatchWidget}
      />
    </div>
  );
}

import { useTranslation } from 'react-i18next';
import { OBSTACLE_DIRECTIONS, type ObstacleRingWidget as ObstacleRingWidgetType } from '../types';
import { useMqttData } from './useMqttData';
import { useIsEditMode } from '../utils/widgetEditPreview';
import {
  evaluateObstacleDirection,
  OBSTACLE_DIRECTION_CELL,
  OBSTACLE_DIRECTION_LABELS,
  OBSTACLE_UNKNOWN_REASON,
} from '../utils/obstacleDirection';

export function ObstacleRingWidget({ widget }: { widget: ObstacleRingWidgetType }) {
  const { t } = useTranslation();
  const isEditMode = useIsEditMode();
  const mqtt = useMqttData({
    mqttDataSourceId: widget.mqttDataSourceId,
    mqttTopic: widget.mqttTopic,
  });
  const payload = mqtt.data && typeof mqtt.data === 'object' ? mqtt.data : null;
  const size = Math.max(2, widget.dotSize ?? 8);

  return (
    <div className="relative h-full w-full" style={{ pointerEvents: 'none' }}>
      {OBSTACLE_DIRECTIONS.map((direction) => {
        const result = evaluateObstacleDirection(payload, widget.directions?.[direction]);
        const cell = OBSTACLE_DIRECTION_CELL[direction];
        const color = result.state === 'detected' ? widget.alertColor : widget.idleColor;
        const dirLabel = t(`dashboardExt.propsExt.directions.${direction}`, {
          defaultValue: OBSTACLE_DIRECTION_LABELS[direction],
        });
        const title =
          result.state === 'unknown'
            ? t('dashboardExt.widgetChrome.obstacleUnknown', {
                dir: dirLabel,
                reason: t(`dashboardExt.propsExt.unknownReasons.${result.reason}`, {
                  defaultValue: OBSTACLE_UNKNOWN_REASON[result.reason],
                }),
                defaultValue: `${dirLabel}：未知（${OBSTACLE_UNKNOWN_REASON[result.reason]}）`,
              })
            : result.state === 'detected'
              ? t('dashboardExt.widgetChrome.obstacleDetected', {
                  dir: dirLabel,
                  defaultValue: `${dirLabel}：偵測到障礙`,
                })
              : t('dashboardExt.widgetChrome.obstacleClear', {
                  dir: dirLabel,
                  defaultValue: `${dirLabel}：未偵測到`,
                });
        return (
          <span
            key={direction}
            data-direction={direction}
            data-state={result.state}
            title={title}
            style={{
              position: 'absolute',
              left: `calc(${cell.col * 50}% - ${(cell.col * size) / 2}px)`,
              top: `calc(${cell.row * 50}% - ${(cell.row * size) / 2}px)`,
              width: size,
              height: size,
              borderRadius: '50%',
              background: color,
              opacity: result.state === 'unknown' ? (isEditMode ? 0.6 : 0.35) : 1,
              pointerEvents: 'auto',
            }}
          />
        );
      })}
    </div>
  );
}

import type { FacilityObject } from '../types/facility';
export declare const MQTT_COLOR_SIM_PALETTE: readonly ["#22c55e", "#eab308", "#ef4444", "#3b82f6", "#a855f7", "#06b6d4"];
export type MqttColorSimTarget = {
    facility: FacilityObject;
    entityId: string;
    topic: string;
    label: string;
};
export declare function pickMqttColorSimTargets(facilities: FacilityObject[], max?: number): MqttColorSimTarget[];
export declare function buildMqttColorSimPayload(facility: FacilityObject, entityId: string, colorIndex: number): Record<string, unknown>;

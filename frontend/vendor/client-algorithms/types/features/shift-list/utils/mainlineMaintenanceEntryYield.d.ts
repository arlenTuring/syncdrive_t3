import type { GeneratedSchedulePlan } from './schedule-engine/types';
export type MaintenanceYieldOptions = {
    maintenanceBody?: Record<string, unknown> | null;
    onPassengerRemoved?: (blockId: string, reason: PassengerRemovalReason) => void;
};
export type PassengerRemovalReason = 'crosses-yards' | 'past-midnight' | 'incomplete-rotation';
export declare function applyMainlineMaintenanceEntryYield(timelines: GeneratedSchedulePlan['timelines'], options?: MaintenanceYieldOptions): GeneratedSchedulePlan['timelines'];
export declare function pushPassengerPastPrecedingYard(timelines: GeneratedSchedulePlan['timelines'], options?: MaintenanceYieldOptions): GeneratedSchedulePlan['timelines'];

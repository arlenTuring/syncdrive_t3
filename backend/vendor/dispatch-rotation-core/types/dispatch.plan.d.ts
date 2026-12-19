import type { TimetableTripDto } from '@syncdrive/schedule-safety-core';
import type { YardMove } from './dispatch.yard-moves';
import type { BlockPurpose } from './dispatch.service-purpose';
import type { StationHold, YardTask } from './dispatch.yard-tasks';
export type PlannedDispatch = {
    kind: 'passenger' | 'movement' | 'maintenance';
    maintenance: {
        yardSlotId: string;
        typeLabel: string;
        typeBg: string;
        typeColor: string;
        taskType: string;
        charging: ChargingSpec | null;
    } | null;
    orderId: string;
    tripCode: string;
    planBlockId?: string | null;
    vehicleCode: string;
    timelineRow: number;
    taskType: string;
    cardLabel: string;
    routeCode: string | null;
    routeName: string | null;
    departAt: number;
    arriveAt: number;
    origin: DispatchPoint | null;
    destination: DispatchPoint | null;
    stations: DispatchStation[];
    transitionPurpose?: 'yard_exit' | 'yard_entry' | 'standby' | 'hold' | null;
    transitionFacility?: string | null;
    servicePurpose?: BlockPurpose | null;
    stationHold?: boolean;
};
export type ChargingSpec = {
    equipmentCode: string;
    rateKwhPerMin: number | null;
    upperLimitPercent: number;
    maintenanceTaskId: string | null;
    error: string | null;
};
export type DispatchPoint = {
    id: string;
    name: string;
    kind: 'station' | 'facility';
    arriveAt: number | null;
    departAt: number | null;
};
export type DispatchStation = {
    order: number;
    stationId: string;
    stationName: string;
    role: string;
    arriveAt: number | null;
    departAt: number | null;
    dwellSeconds: number;
};
export declare function buildOrderId(tripCode: string, departAt: number): string;
export declare function vehicleForRow(row: number, fleet: readonly string[]): string | null;
export declare function planDispatches(args: {
    trips: TimetableTripDto[];
    fleet: readonly string[];
    taskTypes: string[];
    reference: number;
}): {
    planned: PlannedDispatch[];
    skipped: Array<{
        tripCode: string;
        reason: string;
    }>;
};
export declare function planYardMoves(args: {
    moves: YardMove[];
    fleet: readonly string[];
    reference: number;
}): {
    planned: PlannedDispatch[];
    skipped: Array<{
        tripCode: string;
        reason: string;
    }>;
};
export declare function planYardTasks(args: {
    tasks: YardTask[];
    fleet: readonly string[];
    reference: number;
    chargingFor?: (yardSlotId: string) => ChargingSpec;
}): {
    planned: PlannedDispatch[];
    skipped: Array<{
        tripCode: string;
        reason: string;
    }>;
};
export declare function planStationHolds(args: {
    holds: StationHold[];
    fleet: readonly string[];
    reference: number;
}): {
    planned: PlannedDispatch[];
    skipped: Array<{
        tripCode: string;
        reason: string;
    }>;
};
export declare function fillMissingEndpoints(planned: PlannedDispatch[]): PlannedDispatch[];
export declare function dispatchDecision(args: {
    departAt: number;
    now: number;
    leadSeconds: number;
    catchUpSeconds: number;
    windowEndAt?: number | null;
}): 'wait' | 'dispatch' | 'expired';
export declare const MIN_REMAINING_WINDOW_MS = 60000;
export declare function dropDuplicateOrderIds(planned: PlannedDispatch[]): {
    planned: PlannedDispatch[];
    skipped: Array<{
        tripCode: string;
        reason: string;
    }>;
};

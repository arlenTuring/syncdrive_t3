import type { PlannedDispatch } from '@syncdrive/dispatch-rotation-core';
import type { PlannedStop, StationHoldSpan } from './station-eta';
export type StationPlan = {
    stops: PlannedStop[];
    stopsByTrip: Map<string, string[]>;
    names: Map<string, string>;
    holds: StationHoldSpan[];
    keyByOrderId: Map<string, string>;
};
export declare function tripKeyOf(operatingDay: string, tripCode: string): string;
export declare function buildStationPlan(sources: Array<{
    operatingDay: string;
    planned: PlannedDispatch[];
}>): StationPlan;

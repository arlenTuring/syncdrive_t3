import type { PointTopology } from '../../map-editor/types/pointTopology';
type TripPoint = {
    id: string;
};
export type ControlPointTrip = {
    orderId: string;
    vehicleCode: string;
    departAt: number;
    arriveAt: number;
    origin: TripPoint | null;
    destination: TripPoint | null;
    stations: readonly {
        stationId: string;
        arriveAt: number | null;
        departAt: number | null;
    }[];
};
export type ControlPointNode = {
    code: string;
    at_m: number;
    not_before?: number;
    after: {
        order_id: string;
        past_m: number;
    }[];
};
type Move = {
    trip: number;
    leg: number;
    offset: number;
    start: number;
    end: number;
    holds: number[];
    prev: number | null;
    next: number | null;
    passing: boolean;
    slotTo: string | null;
    event: number;
};
type Wait = {
    move: number;
    hold: number;
    on: number;
    clear: number;
};
export type ControlPointPlan = {
    moves: Move[];
    waits: Wait[];
    dropped: Wait[];
};
export declare function planControlPointOrder(trips: readonly ControlPointTrip[], topology: PointTopology, issued?: ReadonlyMap<string, readonly ControlPointNode[]>): ControlPointPlan | null;
export declare function controlPointDelays(trips: readonly ControlPointTrip[], topology: PointTopology, plan: ControlPointPlan): number[];
export declare function controlPointNodes(trips: readonly ControlPointTrip[], topology: PointTopology, plan: ControlPointPlan): Map<string, ControlPointNode[]>;
export {};

import type { VehicleTrajectory } from './pathOccupancy';
export type ShiftVariable = {
    key: string;
    timelineRow: number;
    trajectories: VehicleTrajectory[];
    fixedLastDepartSecond: number | null;
    parkedBefore?: {
        resource: string;
        fromSecond: number;
    } | null;
    parkedAfter?: {
        resource: string;
        untilSecond: number;
    } | null;
    min: number;
    max: number;
};
type Interval = [number, number];
type Visit = {
    node: string;
    a: number;
    d: number;
    dFixed: boolean;
    aFixed?: boolean;
    berth?: boolean;
};
type Edge = {
    from: string;
    to: string;
    enter: number;
    exit: number;
};
declare function nodeForbidden(mine: Visit, oa: number, od: number, buffer: number, after?: number): Interval | null;
declare function overtakeForbidden(mine: Edge, other: Edge): Interval | null;
declare function feasiblePoints(min: number, max: number, forbidden: Interval[]): number[];
export type SolveResult = {
    shifts: Map<string, number>;
    cost: number;
    nodes: number;
    unsolvable: string[];
};
export declare function solveMoveShifts(args: {
    variables: ShiftVariable[];
    fixed: VehicleTrajectory[];
    bufferSeconds: number;
    nodeBudget?: number;
}): SolveResult | null;
export declare const moveConflictSolverInternals: {
    feasiblePoints: typeof feasiblePoints;
    nodeForbidden: typeof nodeForbidden;
    overtakeForbidden: typeof overtakeForbidden;
};
export {};

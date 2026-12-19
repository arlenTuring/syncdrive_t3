import type { ShiftScheduleSelectedRoute } from '../types/create';
import { type ShiftRouteRelationGraph, type ShiftRouteRelationNextKind } from './routeRelationGraph';
export type ThroughStationOption = {
    stationId: string;
    stationName: string;
    groupKey: string;
    groupLabel: string;
};
export type ThroughStationOptionGroup = {
    label: string;
    options: Array<{
        value: string;
        label: string;
    }>;
};
export declare function collectThroughStationOptions(routes: ShiftScheduleSelectedRoute[]): ThroughStationOption[];
export declare function buildThroughStationMenuGroups(options: ThroughStationOption[], excludeIds?: ReadonlySet<string> | readonly string[]): ThroughStationOptionGroup[];
export type RouteThroughCycle = {
    id: string;
    instanceIds: string[];
    labels: string[];
    startStationId: string;
    startStationName: string;
    endStationId: string;
    endStationName: string;
    hopCount: number;
    secondaryCount: number;
    linkKinds: ShiftRouteRelationNextKind[];
    minTravelSeconds: number;
    avgTravelSeconds: number;
    dwellSeconds: number;
    switchBufferSeconds: number;
    recoverySeconds: number;
    minCycleSeconds: number;
    avgCycleSeconds: number;
};
export declare function computeRouteThroughPaths(args: {
    startStationIds?: string[];
    endStationIds?: string[];
    startInstanceIds?: string[];
    endInstanceIds?: string[];
    routes: ShiftScheduleSelectedRoute[];
    graph: ShiftRouteRelationGraph;
    minimumRecoveryTimeSeconds?: number | null;
}): RouteThroughCycle[];
export type ShiftRouteThroughAnchorsDraft = {
    startStationIds: string[];
    endStationIds: string[];
    startInstanceIds: string[];
    endInstanceIds: string[];
    verifiedFingerprint: string | null;
    verifiedPathCount: number;
    preferredThroughCycleId: string | null;
    listedThroughCycles: RouteThroughCycle[];
    listedFingerprint: string | null;
};
export declare function invalidateThroughAnchorsForRouteChange(anchors: ShiftRouteThroughAnchorsDraft, changedInstanceIds: ReadonlySet<string>): {
    anchors: ShiftRouteThroughAnchorsDraft;
    changed: boolean;
};
export declare function emptyShiftRouteThroughAnchorsDraft(): ShiftRouteThroughAnchorsDraft;
export declare function sortListedThroughCycles(cycles: RouteThroughCycle[]): RouteThroughCycle[];
export declare function resolvePreferredThroughCycle(cycles: RouteThroughCycle[], preferredThroughCycleId?: string | null): RouteThroughCycle | null;
export declare function parseShiftRouteThroughAnchorsDraft(raw: unknown): ShiftRouteThroughAnchorsDraft;
export declare function buildThroughVerificationFingerprint(input: {
    startStationIds?: string[];
    endStationIds?: string[];
    startInstanceIds?: string[];
    endInstanceIds?: string[];
    routes: ShiftScheduleSelectedRoute[];
    graph: ShiftRouteRelationGraph;
    minimumRecoveryTimeSeconds?: number | null;
    turnaroundLimitSeconds?: number | null;
}): string;
export declare function isThroughVerificationCurrent(input: {
    anchors: ShiftRouteThroughAnchorsDraft | null | undefined;
    routes: ShiftScheduleSelectedRoute[];
    graph: ShiftRouteRelationGraph;
    minimumRecoveryTimeSeconds?: number | null;
    turnaroundLimitSeconds?: number | null;
}): boolean;

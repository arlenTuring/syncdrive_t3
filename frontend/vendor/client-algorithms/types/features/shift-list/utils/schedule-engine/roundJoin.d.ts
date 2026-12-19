import type { PointTopology } from '../../../map-editor/types/pointTopology';
import type { ShiftScheduleSelectedRoute } from '../../types/create';
import type { FeasibilityIssue, GeneratedScheduleBlock, GeneratedSchedulePlan } from './types';
type Plan = GeneratedSchedulePlan['timelines'];
export declare function roundJoinNote(args: {
    timelineRow: number;
    joinBlockId: string;
    description: string;
    dropped: GeneratedScheduleBlock[];
    why: string;
}): FeasibilityIssue;
export declare function listOnlineBoundaries(plan: Plan): Array<{
    row: number;
    yard: GeneratedScheduleBlock;
    first: GeneratedScheduleBlock;
}>;
export declare function emptyRunSecondsToTripOrigin(args: {
    topology: PointTopology | null | undefined;
    fromNodeId: string | null | undefined;
    trip: GeneratedScheduleBlock;
    selectedRoutes: ShiftScheduleSelectedRoute[];
}): number | null;
export type RoundJoinDroppedStore = Map<string, GeneratedScheduleBlock[]>;
export declare function applyRoundJoinAtYardExit(args: {
    timelines: Plan;
    topology: PointTopology | null | undefined;
    selectedRoutes: ShiftScheduleSelectedRoute[];
    warnings: FeasibilityIssue[];
    dropped?: RoundJoinDroppedStore;
}): Plan;
export declare function reconcileRoundJoinWithYardLocations(args: {
    pre: Plan;
    located: Plan;
    topology: PointTopology | null | undefined;
    selectedRoutes: ShiftScheduleSelectedRoute[];
    warnings: readonly FeasibilityIssue[];
    dropped: RoundJoinDroppedStore;
    onlyYardBlockIds?: ReadonlySet<string>;
    restoreDroppedTrips?: boolean;
    joinNearer?: boolean;
}): {
    timelines: Plan;
    warnings: FeasibilityIssue[];
    changes: Array<{
        yardBlockId: string;
        timelineRow: number;
        kind: 'join' | 'unjoin';
        firstTripId: string;
        bayNodeId: string;
    }>;
};
export {};

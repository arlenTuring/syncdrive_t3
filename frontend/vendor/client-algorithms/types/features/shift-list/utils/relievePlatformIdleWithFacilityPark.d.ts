import type { PointTopology } from '../../map-editor/types/pointTopology';
import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { FeasibilityIssue, GeneratedScheduleTimeline } from './schedule-engine/types';
export type EntryWaitUnresolved = {
    timelineRow: number;
    occupancyBlockId: string;
    stationId: string;
    busySpots: Array<{
        nodeId: string;
        label: string;
        blockers: Array<{
            blockId: string;
            timelineRow: number;
        }>;
    }>;
};
export declare function relievePlatformIdleWithFacilityPark(args: {
    timelines: GeneratedScheduleTimeline[];
    selectedRoutes: ShiftScheduleSelectedRoute[];
    topology?: PointTopology | null;
    standbyFacilityCodes: string[];
    collisionProtectionSeconds: number;
    minimumRecoveryTimeSeconds?: number;
    onlyRows?: ReadonlySet<number>;
    maxRelief?: number;
    warnings?: FeasibilityIssue[];
}): {
    timelines: GeneratedScheduleTimeline[];
    parked: number;
    entryWaitUnresolved: EntryWaitUnresolved[];
};

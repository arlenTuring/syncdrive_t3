import type { SearchBudget } from './schedule-engine/searchBudget';
import { type MaintenanceEntrySlackBySection } from './resolveMaintenanceEntrySlackSeconds';
import type { PointTopology } from '../../map-editor/types/pointTopology';
import type { MapAreaObject } from '../../map-editor/types/area';
import type { ShiftScheduleSelectedRoute } from '../types/create';
import { type TopologyEdgeRef } from './findTopologyPath';
import { type MaintenanceSectionCodeBySection } from './maintenanceSectionCode';
import { type GeneratedSchedulePlan } from './schedule-engine/types';
export type TransferBlocker = {
    kind: 'facility' | 'mainline-berth' | 'reserved-for-yard-task' | 'junction';
    nodeId: string;
    junctionNodeId?: string;
    role?: 'destination-occupied' | 'origin-next-occupant' | 'junction';
    adjustable?: boolean;
    blockingRow: number;
    blockingBlockId?: string;
    occupiedFrom: number;
    occupiedTo: number;
    wantedFrom: number;
    wantedTo: number;
    requiredGapSeconds: number;
};
export type MaintenanceTransferCardsResult = {
    timelines: GeneratedSchedulePlan['timelines'];
    inserted: number;
    ateYardTail: number;
    yardHeadExtended: number;
    laterTaskCompressed: number;
    yardWorkShortened: Array<{
        timelineRow: number;
        blockId: string;
        taskType: string;
        kind: 'late-start' | 'early-end';
        seconds: number;
        remainingWorkSeconds: number;
        minimumWorkSeconds: number;
        limitSeconds?: number;
        reason: string;
    }>;
    skipped: Array<{
        transferKind: 'entry' | 'exit' | 'transit';
        timelineRow: number;
        blockId?: string;
        taskType?: string;
        fromTaskType?: string;
        toTaskType?: string;
        reason: string;
        chargingEntry?: {
            startSecond: number;
            endSecond: number;
            requiredSeconds: number;
            passengerReleaseSecond: number;
            recoverySeconds: number;
            candidates: Array<{
                facilityId: string;
                nodeIds: string[];
                travelSeconds: number;
                latestDeparture: number;
            }>;
        };
        necessity?: 'not_needed';
        exitDelay?: {
            nextBlockId: string;
            seconds: number;
        };
        junctionReservation?: Array<{
            nodeId: string;
            instant: number;
        }>;
        blockers?: TransferBlocker[];
        missingTravelTimeEdges?: TopologyEdgeRef[];
        departureWindow?: {
            earliestSecond: number;
            earliestReason: string;
            earliestFixed: boolean;
            latestSecond: number;
            latestReason: string;
            latestFixed: boolean;
        };
        onlyMissingData?: boolean;
    }>;
    facilityUnavailable: Array<{
        timelineRow: number;
        blockId: string;
        taskType: string;
        facilityCount: number;
        reason: string;
    }>;
    facilityYields: Array<{
        timelineRow: number;
        blockId: string;
        taskType: string;
        facilityLabel: string;
        movedRows: number[];
    }>;
    standbyRelocations: Array<{
        timelineRow: number;
        blockId: string;
        taskType: string;
        fromLabel: string;
        toLabel: string;
        toNodeId: string;
        reason: string;
    }>;
    entryEarlyBlocked: Array<{
        timelineRow: number;
        blockId: string;
        taskType: string;
        facilityLabel: string;
        blockedMinutes: number;
        waitStationName: string;
    }>;
};
export declare function insertMaintenanceTransferCards(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    topology: PointTopology | null | undefined;
    areas?: MapAreaObject[] | null;
    maintenanceBody: Record<string, unknown> | null | undefined;
    selectedRoutes: ShiftScheduleSelectedRoute[];
    minimumRecoveryTimeSeconds: number;
    collisionProtectionSeconds: number;
    sectionCodes?: MaintenanceSectionCodeBySection | null;
    decideOnly?: boolean;
    reservedJunctionPasses?: Array<{
        nodeId: string;
        instant: number;
        timelineRow: number;
    }>;
    avoidYardSpots?: ReadonlyArray<{
        blockId: string;
        nodeId: string;
    }>;
    searchBudget?: SearchBudget;
    maintenanceEntrySlackBySection?: MaintenanceEntrySlackBySection | null;
}): MaintenanceTransferCardsResult;

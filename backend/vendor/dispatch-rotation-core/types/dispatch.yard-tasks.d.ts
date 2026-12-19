import { type BlockPurpose } from './dispatch.service-purpose';
export type YardTask = {
    blockId: string;
    servicePurpose?: BlockPurpose;
    taskType: string;
    timelineRow: number;
    tripCode: string;
    cardLabel: string;
    maintTypeLabel: string;
    maintTypeBg: string;
    maintTypeColor: string;
    yardSlotId: string;
    facilityNodeId: string;
    startMinute: number;
    endMinute: number;
};
export declare function maintenanceMetaForSlot(yardSlotId: string): {
    label: string;
    bg: string;
    color: string;
};
export declare function extractYardTasks(body: Record<string, unknown>): {
    tasks: YardTask[];
    skipped: Array<{
        blockId: string;
        reason: string;
    }>;
};
export type StationHold = {
    blockId: string;
    servicePurpose?: BlockPurpose;
    taskType: string;
    timelineRow: number;
    tripCode: string;
    cardLabel: string;
    stationId: string;
    stationName: string;
    startMinute: number;
    endMinute: number;
};
export declare function extractStationHolds(body: Record<string, unknown>): {
    holds: StationHold[];
    skipped: Array<{
        blockId: string;
        reason: string;
    }>;
};

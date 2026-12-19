import type { TaskTypeKey } from '../../time-templates/types/editor';
import type { MaintenanceBodySectionKey } from './maintenanceFirstTripOrigins';
export declare const FACILITY_SECTION_BY_TASK_TYPE: Partial<Record<TaskTypeKey, MaintenanceBodySectionKey>>;
export declare const YARD_TASK_TYPES: Set<string>;
export declare function normalizeMoveCardCode(raw: string): string;
export declare function nodeMatchesMoveCardCodes(node: {
    id: string;
    label?: string;
}, codes: string[]): boolean;
export type MoveCardFacilityBooking = {
    facilityNodeId: string;
    startSecond: number;
    endSecond: number;
    timelineRow: number;
    blockId?: string;
};
export declare function daySegmentsOf(startSecond: number, endSecond: number): Array<[number, number]>;
export declare function daySegmentOverlapSeconds(aStartSecond: number, aEndSecond: number, bStartSecond: number, bEndSecond: number): number;
export declare function moveCardFacilityIsFree(bookings: MoveCardFacilityBooking[], facilityNodeId: string, startSecond: number, endSecond: number, timelineRow: number, handoverSeconds?: number): boolean;
export declare function findMoveCardFacilityConflict(bookings: MoveCardFacilityBooking[], facilityNodeId: string, startSecond: number, endSecond: number, timelineRow: number, handoverSeconds?: number): MoveCardFacilityBooking | null;

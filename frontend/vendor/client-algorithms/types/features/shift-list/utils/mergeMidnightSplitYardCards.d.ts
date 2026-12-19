import type { GeneratedScheduleBlock, GeneratedScheduleTimeline, MidnightJoin } from './schedule-engine/types';
export type { MidnightJoin };
export type MidnightMergeRecord = {
    timelineRow: number;
    blockId: string;
    headBlockId: string;
};
export declare function mergeMidnightSplitYardCards(timelines: GeneratedScheduleTimeline[]): MidnightMergeRecord[];
export declare function splitMidnightJoinedSpans(block: Pick<GeneratedScheduleBlock, 'id' | 'plannedStartMinute' | 'plannedEndMinute' | 'midnightJoin'>): Array<{
    id: string;
    startMinute: number;
    endMinute: number;
}>;
export declare function remapMergedBlockIds(issues: ReadonlyArray<{
    detail?: unknown;
}>, records: ReadonlyArray<MidnightMergeRecord>): void;

import { type BlockPurpose } from './dispatch.service-purpose';
export type YardMoveEndpoint = {
    id: string;
    name: string;
    kind: 'station' | 'facility';
};
export type YardMove = {
    blockId: string;
    servicePurpose?: BlockPurpose;
    timelineRow: number;
    tripCode: string;
    label: string;
    direction: 'exit' | 'entry';
    sectionCode: string | null;
    startMinute: number;
    endMinute: number;
    origin: YardMoveEndpoint | null;
    destination: YardMoveEndpoint | null;
    via: Array<{
        stationId: string;
        name: string;
        offsetSeconds: number;
    }>;
};
export declare function extractYardMoves(body: Record<string, unknown>): {
    moves: YardMove[];
    skipped: Array<{
        blockId: string;
        reason: string;
    }>;
};

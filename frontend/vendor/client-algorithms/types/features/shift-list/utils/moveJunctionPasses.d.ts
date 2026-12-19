import type { PointTopology } from '../../map-editor/types/pointTopology';
import type { GeneratedScheduleTimeline } from './schedule-engine/types';
export type MoveJunctionPass = {
    nodeId: string;
    nodeLabel: string;
    instant: number;
    timelineRow: number;
    blockId: string;
};
export type MoveJunctionGap = {
    blockId: string;
    timelineRow: number;
    fromLabel: string;
    toLabel: string;
    reason: 'missing-time' | 'no-edge' | 'unknown-node' | 'ambiguous-node';
};
export declare function collectMoveJunctionPasses(timelines: GeneratedScheduleTimeline[], topology: PointTopology | null | undefined, onMissingTravelTime?: (gap: MoveJunctionGap) => void): MoveJunctionPass[];
export declare function findJunctionConflictsForBlocks(passes: MoveJunctionPass[], blockIds: ReadonlySet<string>, bufferSeconds: number): Array<{
    mine: MoveJunctionPass;
    other: MoveJunctionPass;
    gapSeconds: number;
}>;

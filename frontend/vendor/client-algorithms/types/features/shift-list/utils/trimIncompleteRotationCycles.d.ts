import type { GeneratedSchedulePlan } from './schedule-engine/types';
export type TrimIncompleteRotationResult = {
    timelines: GeneratedSchedulePlan['timelines'];
    trimmedByRow: Record<number, number>;
    trimmedTotal: number;
};
export declare function trimIncompleteRotationCyclesOnTimelines(args: {
    timelines: GeneratedSchedulePlan['timelines'];
    routeCount: number;
    onRemoved?: (blockId: string) => void;
}): TrimIncompleteRotationResult;

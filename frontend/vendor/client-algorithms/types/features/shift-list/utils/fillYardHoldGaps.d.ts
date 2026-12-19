import type { ShiftScheduleSelectedRoute } from '../types/create';
import type { GeneratedScheduleTimeline } from './schedule-engine/types';
export declare function rebuildRowHoldCards(timeline: GeneratedScheduleTimeline, selectedRoutes: ShiftScheduleSelectedRoute[]): void;
export declare function fillYardHoldGaps(args: {
    timelines: GeneratedScheduleTimeline[];
    selectedRoutes?: ShiftScheduleSelectedRoute[] | null;
}): {
    timelines: GeneratedScheduleTimeline[];
    inserted: number;
    heldSeconds: number;
    stationInserted: number;
    stationHeldSeconds: number;
};

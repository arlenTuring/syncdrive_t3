import type { GeneratedScheduleTimeline } from './schedule-engine/types';
export declare function closeYardHeadGaps(args: {
    timelines: GeneratedScheduleTimeline[];
}): {
    timelines: GeneratedScheduleTimeline[];
    closed: number;
    secondsRecovered: number;
};

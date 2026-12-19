export declare const DAY_COPY_COUNT = 3;
export declare const PRIMARY_DAY_COPY_INDEX = 1;
export declare function scrollScheduleGridToMinute(grid: HTMLElement, minuteOfDay: number, rowLabelWidth: number): void;
export declare const CULL_BUCKET_MINUTES = 60;
export declare const CULL_OVERSCAN_MINUTES = 180;
export type DayCycleViewWindow = {
    startMinute: number;
    endMinute: number;
};
export declare function isWithinDayCycleWindow(window: DayCycleViewWindow, copyIndex: number, spans: ReadonlyArray<{
    start: number;
    end: number;
}>): boolean;
export declare function useDayCycleGridScroll<T extends HTMLElement>(args: {
    slotWidthPx: number;
    slotMinutes: number;
    rowLabelWidth: number;
}): {
    scrollRef: React.RefObject<T | null>;
    dayWidthPx: number;
    totalTrackWidthPx: number;
    dayCopies: number[];
    viewWindow: DayCycleViewWindow;
};

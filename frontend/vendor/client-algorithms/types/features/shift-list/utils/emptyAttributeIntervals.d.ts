import { type MinuteRange, type TimeSlotInterval } from '../../time-templates/types/editor';
export declare function listEmptyAttributeMinuteRanges(intervals: TimeSlotInterval[]): MinuteRange[];
export declare function templateHasEmptyAttributePeriods(intervals: TimeSlotInterval[]): boolean;
export declare function findEmptyRangeEndingAt(emptyRanges: MinuteRange[], windowStartMinute: number, epsilon?: number): MinuteRange | null;
export declare function findEmptyRangeStartingAt(emptyRanges: MinuteRange[], windowEndMinute: number, epsilon?: number): MinuteRange | null;

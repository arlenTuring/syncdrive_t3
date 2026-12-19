export type Weekly = Record<string, string[]>;
export declare const WEEKDAYS: readonly ["1", "2", "3", "4", "5", "6", "7"];
export declare function assertTimeZone(raw: unknown): string;
export declare function zonedParts(epoch: number, tz: string): {
    date: string;
    time: string;
    second: number;
    weekday: number;
};
export declare function zonedToEpoch(date: string, time: string, tz: string): number;
export declare function addDays(date: string, days: number): string;
export declare function assertDate(raw: unknown, label: string): string;
export declare function normaliseWeekly(raw: unknown): Weekly;
export declare function weekdayLabel(day: string): string;
export declare function parseLocalDateTime(raw: unknown): {
    date: string;
    time: string;
};
export declare function nextTimedOccurrence(input: {
    startDate: string;
    endDate: string | null;
    weekly: Weekly;
    timeZone: string;
}, after: number): number | null;
export declare function countTimedOccurrences(input: Parameters<typeof nextTimedOccurrence>[0], from: number, to: number, cap?: number): number;

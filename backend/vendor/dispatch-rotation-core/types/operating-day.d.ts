export declare const DELAY_TOLERANCE_MS = 60000;
export declare function localMidnight(at: number): number;
export declare function operatingDayOf(at: number): string;
export declare function isOperatingDay(value: unknown): value is string;
export declare function operatingDayStart(day: string): number | null;
export declare function operatingDayReference(day: string): number | null;

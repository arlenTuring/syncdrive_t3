export declare const MAX_SEQ = "9223372036854775807";
export declare function parseSeq(value: unknown, name?: string): string | null;
export declare function parseEpochMs(value: unknown, name: string): number;
export declare function parseZonedDateTime(value: unknown, name: string): number;
export declare function compareSeq(a: string, b: string): number;

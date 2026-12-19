export type TransitionCardCodeKey = 'entry' | 'exit' | 'hold';
export type TransitionCardCodes = Record<TransitionCardCodeKey, string>;
export declare const TRANSITION_CARD_CODE_LABEL: Record<TransitionCardCodeKey, string>;
type SectionKey = 'charging' | 'carWash' | 'maintenance' | 'preTrip' | 'mobile' | 'maneuver';
export type CardCodeSettings = {
    version: 1 | 2;
    sectionCodes: Record<SectionKey, string>;
    transitionCodes: TransitionCardCodes | null;
};
export type CardCodeKind = {
    group: 'maintenance';
    key: SectionKey;
    label: string;
} | {
    group: 'transition';
    key: TransitionCardCodeKey;
    label: string;
};
export declare function normalizeCardCode(raw: unknown): string;
export declare function isValidCardCode(code: string): boolean;
export declare function formatRow(row: number): string;
export declare function formatHhmm(minute: number): string;
export declare function readCardCodeSettings(body: Record<string, unknown>): CardCodeSettings;
export declare function cardCodeKind(block: {
    taskType?: unknown;
    source?: unknown;
}): CardCodeKind | null;
export declare function cardCodePrefix(kind: CardCodeKind, settings: CardCodeSettings): string | null;
export declare function cardDisplayCode(block: {
    taskType?: unknown;
    source?: unknown;
    plannedStartMinute?: unknown;
    timelineRow?: unknown;
}, settings: CardCodeSettings): string | null;
export type CardCodeIssue = {
    code: string;
    message: string;
};
export declare function findCardCodeConfigIssues(args: {
    settings: CardCodeSettings;
    usedKinds: ReadonlyArray<CardCodeKind>;
    routeCodes: ReadonlyArray<string>;
}): CardCodeIssue[];
export type CardCodeConflictEntry = {
    kind: string;
    blockId: string;
    timelineRow: number;
    plannedStartMinute: number;
    time: string;
};
export type CardCodeConflict = {
    code: string;
    entries: CardCodeConflictEntry[];
};
export declare function findCardCodeConflicts(entries: ReadonlyArray<CardCodeConflictEntry & {
    code: string;
}>): CardCodeConflict[];
export type CardCodeReport = {
    version: 1 | 2;
    configIssues: CardCodeIssue[];
    conflicts: CardCodeConflict[];
};
export declare function checkShiftCardCodes(body: Record<string, unknown>, passengerCodes?: ReadonlyArray<CardCodeConflictEntry & {
    code: string;
}>): CardCodeReport;
export declare function describeCardCodeConflict(conflict: CardCodeConflict): string;
export {};

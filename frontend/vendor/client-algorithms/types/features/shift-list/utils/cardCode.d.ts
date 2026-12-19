import type { MaintenanceSectionCodeBySection, MaintenanceSectionCodeKey } from './maintenanceSectionCode';
export type TransitionCardCodeKey = 'entry' | 'exit' | 'hold';
export type TransitionCardCodes = Record<TransitionCardCodeKey, string>;
export declare const TRANSITION_CARD_CODE_KEYS: TransitionCardCodeKey[];
export declare const TRANSITION_CARD_CODE_META: Record<TransitionCardCodeKey, {
    label: string;
    description: string;
}>;
export declare function emptyTransitionCardCodes(): TransitionCardCodes;
export declare function normalizeCardCode(raw: unknown): string;
export declare function isValidCardCode(code: string): boolean;
export declare function cardCodeFormatError(code: string): string | null;
export declare function parseTransitionCardCodes(raw: unknown): TransitionCardCodes | null;
export declare function formatRow(row: number): string;
export declare function formatHhmm(minute: number): string;
export type CardCodeKind = {
    group: 'maintenance';
    key: MaintenanceSectionCodeKey;
    label: string;
} | {
    group: 'transition';
    key: TransitionCardCodeKey;
    label: string;
};
export declare function cardCodeKind(block: {
    taskType?: string;
    source?: string;
}): CardCodeKind | null;
export type CardCodeSettings = {
    sectionCodes: MaintenanceSectionCodeBySection | null | undefined;
    transitionCodes: TransitionCardCodes;
};
export declare function cardDisplayCode(block: {
    taskType?: string;
    source?: string;
    plannedStartMinute: number;
    timelineRow?: number;
}, settings: CardCodeSettings): string | null;
export declare function isTransitionCardCodeRequired(key: TransitionCardCodeKey, maintenanceSkipped: boolean): boolean;
export type CardCodeIssue = {
    key?: TransitionCardCodeKey;
    code: string;
    message: string;
};
export declare function findCardCodeConfigIssues(args: {
    sectionCodes: MaintenanceSectionCodeBySection | null | undefined;
    sectionEnabled: Partial<Record<MaintenanceSectionCodeKey, boolean>>;
    transitionCodes: TransitionCardCodes;
    maintenanceSkipped: boolean;
    routeCodes: ReadonlyArray<string | null | undefined>;
}): CardCodeIssue[];
export declare function findDuplicateRouteCodes(routes: ReadonlyArray<{
    routeId: string;
    routeCode?: string | null;
    routeName?: string | null;
    backupForRouteId?: string | null;
    backupForInstanceId?: string | null;
}>): string[];
export type CardCodeConflictEntry = {
    kind: string;
    blockId: string;
    timelineRow: number;
    plannedStartMinute: number;
};
export type CardCodeConflict = {
    code: string;
    entries: CardCodeConflictEntry[];
};
export declare function findCardCodeConflicts(entries: ReadonlyArray<CardCodeConflictEntry & {
    code: string;
}>): CardCodeConflict[];
export declare function describeCardCodeConflict(conflict: CardCodeConflict): string;

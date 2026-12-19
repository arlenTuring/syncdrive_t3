import type { TaskTypeKey } from '../../time-templates/types/editor';
export declare const DEFAULT_MAINTENANCE_ENTRY_SLACK_SECONDS = 600;
export declare const DEFAULT_EMPTY_INTERVAL_MAINLINE_SLACK_SECONDS = 600;
export type MaintenanceEntrySlackBySectionInput = {
    charging: string;
    carWash: string;
    maintenance: string;
    preTrip: string;
    mobile: string;
    maneuver: string;
};
export type MaintenanceEntrySlackBySection = {
    charging: number;
    carWash: number;
    maintenance: number;
    preTrip: number;
    mobile: number;
    maneuver: number;
};
export type MaintenanceEntrySlackSectionKey = keyof MaintenanceEntrySlackBySection;
export declare function normalizeMaintenanceEntrySlackSecondsInput(raw: unknown): string;
export declare function parseMaintenanceEntrySlackSeconds(raw: unknown): number;
export declare function emptyMaintenanceEntrySlackBySectionInput(): MaintenanceEntrySlackBySectionInput;
export declare function normalizeMaintenanceEntrySlackBySectionInput(raw: Partial<MaintenanceEntrySlackBySectionInput> | null | undefined): MaintenanceEntrySlackBySectionInput;
export declare function parseMaintenanceEntrySlackBySection(raw: Partial<MaintenanceEntrySlackBySectionInput> | null | undefined): MaintenanceEntrySlackBySection;
export declare function buildMaintenanceEntrySlackFingerprint(input: MaintenanceEntrySlackBySectionInput): string;
export declare function resolveMaintenanceEntrySlackSeconds(taskType: TaskTypeKey, slackBySection: MaintenanceEntrySlackBySection | null | undefined): number;
export declare function normalizeEmptyIntervalMainlineSlackSecondsInput(raw: unknown): string;
export declare function parseEmptyIntervalMainlineSlackSeconds(raw: unknown): number;

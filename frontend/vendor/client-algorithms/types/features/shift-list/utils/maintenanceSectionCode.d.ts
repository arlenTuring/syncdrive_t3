import type { ScheduleEngineTaskType } from '../../time-templates/types/editor';
import { type TransitionCardCodes } from './cardCode';
export type MaintenanceSectionCodeBySection = {
    charging: string;
    carWash: string;
    maintenance: string;
    preTrip: string;
    mobile: string;
    maneuver: string;
};
export type MaintenanceSectionCodeKey = keyof MaintenanceSectionCodeBySection;
export type MaintenanceSectionCardLabelBySection = Record<MaintenanceSectionCodeKey, string>;
export declare function defaultMaintenanceSectionCardLabelBySection(): MaintenanceSectionCardLabelBySection;
export declare function sanitizeMaintenanceSectionCardLabelInput(raw: unknown): string;
export declare function normalizeMaintenanceSectionCardLabelBySection(raw: Partial<MaintenanceSectionCardLabelBySection> | null | undefined): MaintenanceSectionCardLabelBySection;
export declare function emptyMaintenanceSectionCodeBySection(): MaintenanceSectionCodeBySection;
export declare function sanitizeMaintenanceSectionCodeInput(raw: string): string;
export declare function normalizeMaintenanceSectionCodeInput(raw: unknown): string;
export declare function normalizeMaintenanceSectionCodeBySection(raw: Partial<MaintenanceSectionCodeBySection> | null | undefined): MaintenanceSectionCodeBySection;
export declare function isValidMaintenanceSectionCode(code: string): boolean;
export declare function findMaintenanceSectionCodeIssues(codes: MaintenanceSectionCodeBySection, enabled: Partial<Record<MaintenanceSectionCodeKey, boolean>>): Array<{
    key: MaintenanceSectionCodeKey;
    message: string;
}>;
export declare function isMaintenanceSectionCodesComplete(codes: MaintenanceSectionCodeBySection, enabled: Partial<Record<MaintenanceSectionCodeKey, boolean>>): boolean;
export declare function buildMaintenanceSectionCodeFingerprint(codes: MaintenanceSectionCodeBySection): string;
export declare function resolveMaintenanceSectionCodeForTaskType(taskType: ScheduleEngineTaskType, codes: MaintenanceSectionCodeBySection | null | undefined): string | null;
export declare function resolveMaintenanceSectionLabelForTaskType(taskType: ScheduleEngineTaskType): string | null;
export declare const MOVE_CARD_DIRECTION_BY_SOURCE: Record<string, 'I' | 'O'>;
export declare function isMoveCardBlockSource(source: string | undefined): boolean;
export declare function resolveMoveCardPrefix(block: {
    source?: string;
    yardExitSectionCode?: string;
}): string | null;
export declare function timelineRowToColumnCode(rowIndex: number): string;
export declare function formatMinuteToHmCompact(minute: number): string;
export declare function buildScheduleBlockTripCode(args: {
    prefixCode: string | null | undefined;
    timelineRow: number;
    startMinute: number;
    includeColumnCode?: boolean;
}): string;
export declare function resolveGeneratedBlockTripCode(block: {
    source?: string;
    taskType: ScheduleEngineTaskType | string;
    routeCode?: string;
    routeId?: string;
    entryServiceSectionCode?: string;
    yardExitSectionCode?: string;
    yardDispatchPrefix?: string;
    timelineRow: number;
    plannedStartMinute: number;
}, index?: number, sectionCodes?: MaintenanceSectionCodeBySection | null, transitionCodes?: TransitionCardCodes | null): string;

import { type ShiftActionBehavior, type ShiftActionCategoryId, type ShiftActionOffsetUnit, type ShiftActionTargetKind, type ShiftActionZoneKind } from './actionSettingsCatalog';
export type ActionSettingsRouteStationsRef = {
    routeId: string;
    routeName: string;
    routeCode?: string | null;
    stationIds: string[];
    stationDwells: Array<{
        stationId: string;
        stationName: string;
    }>;
};
export type ShiftRouteSegmentAction = {
    id: string;
    categoryId: ShiftActionCategoryId | null;
    revealedStageCount: number;
    offsetValue: number | null;
    offsetUnit: ShiftActionOffsetUnit | null;
    targetKind: ShiftActionTargetKind | null;
    targetId: string | null;
    behavior: ShiftActionBehavior | null;
    resourceId: string | null;
};
export type ShiftStationActionBlock = {
    stationId: string;
    stationName: string;
    beforeArrive: ShiftRouteSegmentAction[];
    afterArrive: ShiftRouteSegmentAction[];
};
export type ShiftMovingActionBlock = {
    fromStationId: string;
    fromStationName: string;
    toStationId: string;
    toStationName: string;
    actions: ShiftRouteSegmentAction[];
};
export type ShiftRouteActionSettings = {
    routeId: string;
    routeName: string;
    routeCode?: string | null;
    stations: ShiftStationActionBlock[];
    movingLegs: ShiftMovingActionBlock[];
};
export type ShiftScheduleActionSettingsDraft = {
    routes: ShiftRouteActionSettings[];
};
export declare function emptyShiftScheduleActionSettingsDraft(): ShiftScheduleActionSettingsDraft;
export declare function createEmptySegmentAction(defaults?: Partial<ShiftRouteSegmentAction>): ShiftRouteSegmentAction;
export type ActionModuleSource = {
    key: string;
    zone: ShiftActionZoneKind;
    routeId: string;
    routeName: string;
    label: string;
    actions: ShiftRouteSegmentAction[];
};
export declare function listActionModuleSources(draft: ShiftScheduleActionSettingsDraft, zone: ShiftActionZoneKind, excludeKey?: string | null): ActionModuleSource[];
export declare function buildActionModuleKey(zone: ShiftActionZoneKind, routeId: string, stationOrLegKey: string): string;
export declare function cloneActionsForModuleApply(sourceActions: ShiftRouteSegmentAction[], stationIdForStationZone: string | null): ShiftRouteSegmentAction[];
export declare function syncActionSettingsWithSelectedRoutes(draft: ShiftScheduleActionSettingsDraft, selectedRoutes: ActionSettingsRouteStationsRef[]): ShiftScheduleActionSettingsDraft;
export declare function parseShiftScheduleActionSettings(raw: unknown): ShiftScheduleActionSettingsDraft;
export declare function isSegmentActionComplete(action: ShiftRouteSegmentAction): boolean;
export declare function isActionSettingsDraftComplete(draft: ShiftScheduleActionSettingsDraft): boolean;
export declare function canRevealNextActionStage(action: ShiftRouteSegmentAction): boolean;
export declare function shouldShowResourceStage(action: ShiftRouteSegmentAction): boolean;
export declare function resolveVisibleActionStages(action: ShiftRouteSegmentAction): Array<'offset' | 'target' | 'behavior' | 'resource'>;
export declare function reorderActionsInList(actions: ShiftRouteSegmentAction[], actionId: string, direction: 'up' | 'down'): ShiftRouteSegmentAction[];
export declare function countActionsInDraft(draft: ShiftScheduleActionSettingsDraft): number;
export declare function listCategoriesAllowedInZone(zone: ShiftActionZoneKind): import("./actionSettingsCatalog").ShiftActionCategoryDef[];

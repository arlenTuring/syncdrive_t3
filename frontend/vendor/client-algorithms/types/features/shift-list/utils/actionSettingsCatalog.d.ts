export type ShiftActionCategoryId = 'before_arrive_station' | 'vehicle_stopped' | 'station_dwelling' | 'about_to_depart' | 'left_station' | 'approaching_facility' | 'facility_waiting' | 'passed_facility';
export type ShiftActionZoneKind = 'before_arrive' | 'after_arrive' | 'moving';
export type ShiftActionOffsetUnit = 'meters' | 'seconds';
export type ShiftActionTargetKind = 'specific_station' | 'general_station' | 'specific_facility' | 'general_facility';
export type ShiftActionBehavior = 'play_music';
export type ShiftActionResourceRule = 'always' | 'media_only' | 'never';
export type ShiftActionFieldStage = 'category' | 'offset' | 'target' | 'behavior' | 'resource';
export type ShiftActionCategoryDef = {
    id: ShiftActionCategoryId;
    group: 'station' | 'facility';
    zone: ShiftActionZoneKind;
    label: string;
    offsetLabel: string | null;
    offsetUnits: ShiftActionOffsetUnit[];
    targetKinds: ShiftActionTargetKind[];
    requiresTargetSelect: boolean;
    behaviors: ShiftActionBehavior[];
    resourceRule: ShiftActionResourceRule;
};
export declare const SHIFT_ACTION_OFFSET_UNIT_OPTIONS: Array<{
    value: ShiftActionOffsetUnit;
    label: string;
}>;
export declare const SHIFT_ACTION_TARGET_KIND_OPTIONS: Array<{
    value: ShiftActionTargetKind;
    label: string;
}>;
export declare const SHIFT_ACTION_BEHAVIOR_OPTIONS: Array<{
    value: ShiftActionBehavior;
    label: string;
}>;
export declare const SHIFT_ACTION_ZONE_LABELS: Record<ShiftActionZoneKind, string>;
export declare const SHIFT_ACTION_CATEGORY_CATALOG: ShiftActionCategoryDef[];
export declare function resolveShiftActionCategory(id: ShiftActionCategoryId | null | undefined): ShiftActionCategoryDef | null;
export declare function categoriesForZone(zone: ShiftActionZoneKind): ShiftActionCategoryDef[];
export declare function isMediaBehavior(behavior: ShiftActionBehavior | null | undefined): boolean;
export declare function doesActionNeedResource(category: ShiftActionCategoryDef | null, behavior: ShiftActionBehavior | null | undefined): boolean;
export declare function resolveActionFieldStages(category: ShiftActionCategoryDef | null): ShiftActionFieldStage[];
export declare function resolveDefaultOffsetUnit(category: ShiftActionCategoryDef | null): ShiftActionOffsetUnit | null;
export declare function labelForActionTargetKind(kind: ShiftActionTargetKind): string;
export declare function labelForActionBehavior(behavior: ShiftActionBehavior): string;
export declare function labelForOffsetUnit(unit: ShiftActionOffsetUnit): string;

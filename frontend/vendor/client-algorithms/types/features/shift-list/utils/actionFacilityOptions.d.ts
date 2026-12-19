import type { FacilityObject } from '../../map-editor/types/facility';
import type { ShiftActionTargetKind } from './actionSettingsCatalog';
export declare const ACTION_FACILITY_TYPES: readonly ["Signal", "Pole", "PSD", "Facility"];
export type ActionFacilityType = (typeof ACTION_FACILITY_TYPES)[number];
export type ActionFacilityItemOption = {
    id: string;
    name: string;
};
export type ActionFacilityTypeGroup = {
    type: ActionFacilityType;
    category: 'equipment' | 'facility_area';
    typeLabel: string;
    generalLabel: string;
    facilities: ActionFacilityItemOption[];
};
export declare function labelForActionFacilityType(type: ActionFacilityType): string;
export declare function generalLabelForActionFacilityType(type: ActionFacilityType): string;
export declare function encodeFacilityTargetValue(targetKind: ShiftActionTargetKind | null, targetId: string | null): string;
export declare function decodeFacilityTargetValue(raw: string): {
    targetKind: ShiftActionTargetKind | null;
    targetId: string | null;
};
export declare function resolveFacilityTargetLabel(targetKind: ShiftActionTargetKind | null, targetId: string | null, groups: ActionFacilityTypeGroup[]): string;
export declare function findFacilityTypeForTarget(targetKind: ShiftActionTargetKind | null, targetId: string | null, groups: ActionFacilityTypeGroup[]): ActionFacilityType | null;
export declare function buildActionFacilityGroupsFromAreas(areas: Array<{
    facilities?: FacilityObject[];
}>): ActionFacilityTypeGroup[];
export declare function loadActionFacilityGroups(mapId: string): Promise<ActionFacilityTypeGroup[]>;

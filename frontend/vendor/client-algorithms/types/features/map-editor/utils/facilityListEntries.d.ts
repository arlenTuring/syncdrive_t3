import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export type FacilityListEntry = {
    areaId: string;
    areaName: string;
    facilityId: string;
    facilityType: FacilityObject['type'];
    name: string;
    purpose: string;
    refFieldText: string;
    refFieldKey: string;
    pxX: number;
    pxY: number;
    pointKind?: 'docking' | 'facility-docking' | 'waypoint';
};
export declare function resolveFacilityFieldMeters(facility: FacilityObject): {
    xM: number;
    yM: number;
};
export declare function collectDockingPointEntries(areas: MapAreaObject[]): FacilityListEntry[];
export declare function collectFacilityDockingPointEntries(areas: MapAreaObject[]): FacilityListEntry[];
export declare function collectWaypointEntries(areas: MapAreaObject[]): FacilityListEntry[];
export declare function collectFacilityEntries(areas: MapAreaObject[]): FacilityListEntry[];
export declare function collectGeofenceEntries(areas: MapAreaObject[]): FacilityListEntry[];
export declare function collectEquipmentEntries(areas: MapAreaObject[]): {
    signals: FacilityListEntry[];
    poles: FacilityListEntry[];
    psds: FacilityListEntry[];
};
export declare function resolveFacilityFocusPx(areas: MapAreaObject[], areaId: string, facilityId: string): {
    x: number;
    y: number;
} | null;

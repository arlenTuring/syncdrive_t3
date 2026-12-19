import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export declare function facilityGeometrySignature(f: FacilityObject): string;
export type GeometrySnapshot = Map<string, string>;
export declare function snapshotGeometry(areas: MapAreaObject[]): GeometrySnapshot;
export declare const MAX_MOVED_FOR_REBUILD = 12;
export declare function movedFacilityKeys(prev: GeometrySnapshot, next: GeometrySnapshot): string[] | null;
export type RebuildOutcome = {
    areas: MapAreaObject[];
    rebuilt: Array<{
        areaId: string;
        facilityId: string;
        label: string;
        changedM: number;
    }>;
};
export declare function rebuildStaleAmong(areas: MapAreaObject[], keys: string[]): RebuildOutcome;

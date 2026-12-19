import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export declare function isYardParkableFacilityId(slotId: string): boolean;
export declare function parseYardSlotFromPayload(payload: Record<string, unknown> | undefined): {
    slotId: string;
    subIndex?: number;
} | null;
export type YardSlotFieldBox = {
    slotId: string;
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
};
export declare function collectYardSlotFieldBoxes(areas: MapAreaObject[]): YardSlotFieldBox[];
export declare function findYardSlotAtFieldMeters(boxes: readonly YardSlotFieldBox[], xM: number, yM: number): string | null;
export declare function resolveYardFacilityFieldMeters(slotId: string, areas: MapAreaObject[], _options?: {
    subIndex?: number;
}): {
    xM: number;
    yM: number;
    facility: FacilityObject;
    area: MapAreaObject;
} | null;
export declare function resolveParkingSlotFieldMeters(slotId: string, areas: MapAreaObject[], options?: {
    subIndex?: number;
}): {
    xM: number;
    yM: number;
    facility: FacilityObject;
    area: MapAreaObject;
} | null;

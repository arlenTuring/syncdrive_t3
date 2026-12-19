import type { MapAreaLayout, MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
export type MarqueeRect = {
    x: number;
    y: number;
    w: number;
    h: number;
};
export declare function facilityIdsInMarqueeRect(facilities: FacilityObject[], rect: MarqueeRect, domain: MapAreaObject['domain'], layout: MapAreaLayout, domainSpan: {
    w: number;
    h: number;
}): string[];

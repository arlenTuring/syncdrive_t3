import type { MapAreaDomain, MapAreaObject } from '../types/area';
export type MapRulerDisplayMode = 'off' | 'scale' | 'field';
export declare function cycleMapRulerDisplayMode(mode: MapRulerDisplayMode): MapRulerDisplayMode;
export type FieldAabbMeters = {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
};
export declare function trackGenFieldAabb(area: MapAreaObject): FieldAabbMeters | null;
export declare function rulerFieldMetersAtDomain(domain: MapAreaDomain, domainXM: number, domainYM: number, area?: MapAreaObject | null): {
    xM: number;
    yM: number;
};
export declare function rulerDomainAtFieldMeters(domain: MapAreaDomain, fieldXM: number, fieldYM: number, area?: MapAreaObject | null): {
    xM: number;
    yM: number;
};

import type { MapAreaObject } from '../types/area';
import type { MapPlannedRoute, MapRoutePathWaypoint } from '../types/mapFile';
import type { PointTopology } from '../types/pointTopology';
import type { EditPoint, SnapTargets } from '../components/SimRoutePathOverlay';
export declare function buildDefaultSimRouteEditPoints(areas: MapAreaObject[], pointTopology: PointTopology | null | undefined, route: Pick<MapPlannedRoute, 'stationIds'>): EditPoint[];
export declare function isLegacyAutoPathWaypoints(areas: MapAreaObject[], pointTopology: PointTopology | null | undefined, route: MapPlannedRoute): boolean;
export declare function editPointsFromPathWaypoints(areas: MapAreaObject[], waypoints: MapRoutePathWaypoint[]): EditPoint[];
export type FieldBox = {
    id: string;
    type: string;
    code: string;
    x: number;
    y: number;
    w: number;
    h: number;
    areaId: string;
    facilityId: string;
};
export declare function collectSimRouteFieldTargets(areas: MapAreaObject[]): {
    boxes: FieldBox[];
    crossDiagonals: Array<{
        id: string;
        code: string;
        a: {
            px: number;
            py: number;
        };
        b: {
            px: number;
            py: number;
        };
    }>;
};
export declare function buildSimRouteSnapTargets(areas: MapAreaObject[]): SnapTargets;
export declare function isSimRoutePointOnField(areas: MapAreaObject[], p: {
    x: number;
    y: number;
}): boolean;
export declare function editPointsToPathWaypoints(areas: MapAreaObject[], points: EditPoint[]): MapRoutePathWaypoint[];
export declare function startSimRouteEditPoints(areas: MapAreaObject[], pointTopology: PointTopology | null | undefined, route: MapPlannedRoute): EditPoint[];
export declare function geometryFromPathWaypoints(areas: MapAreaObject[], route: MapPlannedRoute, pointTopology?: PointTopology | null): {
    stations: Array<{
        stationId: string;
        stationName: string;
        x: number;
        y: number;
    }>;
    pathPx: Array<{
        x: number;
        y: number;
    }>;
    pathLegs: Array<Array<{
        x: number;
        y: number;
    }>>;
    brokenLegs: Array<Array<{
        x: number;
        y: number;
    }>>;
} | null;

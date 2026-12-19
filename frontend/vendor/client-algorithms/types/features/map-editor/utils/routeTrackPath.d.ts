import type { MapAreaObject } from '../types/area';
import { type RouteStationPoint } from './routePlanning';
import type { PointTopology } from '../types/pointTopology';
export type RouteLegWarning = {
    fromStationId: string;
    toStationId: string;
    message: string;
};
export type RoutePreviewGeometry = {
    stations: RouteStationPoint[];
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
    warnings: RouteLegWarning[];
    followsTracks: boolean;
};
export declare function rightAngleConnectPx(from: {
    x: number;
    y: number;
}, to: {
    x: number;
    y: number;
}, prefer?: 'horizontal-first' | 'vertical-first' | 'auto'): Array<{
    x: number;
    y: number;
}>;
export declare function collapseColinearPathPx(points: Array<{
    x: number;
    y: number;
}>, eps?: number): Array<{
    x: number;
    y: number;
}>;
export declare function ensureRightAnglePathPx(points: Array<{
    x: number;
    y: number;
}>, prefer?: 'horizontal-first' | 'vertical-first' | 'auto'): Array<{
    x: number;
    y: number;
}>;
export declare function resolveRoutePreviewGeometry(areas: MapAreaObject[], stationIds: string[], pointTopology?: PointTopology | null): RoutePreviewGeometry;
export type RouteStationAppendOption = {
    stationId: string;
    stationName: string;
    reason?: string;
};
export type RouteStationAppendPartition = {
    selectable: RouteStationAppendOption[];
    disabled: RouteStationAppendOption[];
};
export declare function partitionStationsForRouteAppend(areas: MapAreaObject[], currentStationIds: string[]): RouteStationAppendPartition;
export declare function canAppendStationToRoute(areas: MapAreaObject[], currentStationIds: string[], candidateStationId: string): boolean;

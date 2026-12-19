import type { FacilityName, FacilityType } from './facility';
import type { PointTopology } from './pointTopology';
export declare const MAP_FILE_SCHEMA_VERSION = 2;
export declare const MAP_FILE_SCHEMA_VERSION_V1 = 1;
export interface MapPixelSize {
    width: number;
    height: number;
}
export interface MapAreaLayoutEntry {
    xPx: number;
    yPx: number;
    wPx: number;
    hPx: number;
    borderPx: number;
    borderColor?: string;
    fillColor?: string;
}
export interface MapAreaDomainEntry {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
}
export interface MapAreaMqttFieldsEntry {
    topic?: string;
    vehicleIdField?: string;
    xField?: string;
    yField?: string;
    latField?: string;
    lonField?: string;
}
export interface MapAreaViewEntry {
    panXM: number;
    panYM: number;
    zoom: number;
    pxPerMeterX?: number;
    pxPerMeterY?: number;
    contentOffsetPxX?: number;
    contentOffsetPxY?: number;
}
export interface MapTrackCornerRadiusMeters {
    tl?: number;
    tr?: number;
    br?: number;
    bl?: number;
}
export interface MapGeofenceLabel {
    id: string;
    text: string;
    x: number;
    y: number;
    rotationDeg?: number;
    fontSizePx?: number;
    fontWeight?: 'normal' | 'bold';
    labelBoxWidthPx?: number;
    labelBoxHeightPx?: number;
}
export interface MapGeofenceParameters {
    verticesMeters?: Array<{
        x: number;
        y: number;
    }>;
    strokeStyle?: 'solid' | 'dashed' | 'dotted';
    strokeWidthPx?: number;
    strokeColor?: string;
    fillEnabled?: boolean;
    fillColor?: string;
    fillOpacity?: number;
    labels?: MapGeofenceLabel[];
    refFieldXMinM?: number | null;
    refFieldXMaxM?: number | null;
    refFieldYMinM?: number | null;
    refFieldYMaxM?: number | null;
}
export interface MapRefFieldPositionParameters {
    refFieldXM?: number | null;
    refFieldYM?: number | null;
}
export interface MapRefFieldBoundsParameters {
    refFieldXMinM?: number | null;
    refFieldXMaxM?: number | null;
    refFieldYMinM?: number | null;
    refFieldYMaxM?: number | null;
}
export interface MapFileFacilityEntry {
    id: string;
    type: FacilityType;
    name: FacilityName;
    customName: string;
    positionMeters: {
        x: number;
        y: number;
    };
    areaPosition?: {
        x: number;
        y: number;
    };
    areaPositionPx?: {
        x: number;
        y: number;
    };
    areaSizePx?: {
        w: number;
        h: number;
    };
    areaLayoutAnchor?: {
        wPx: number;
        hPx: number;
    };
    rotationDeg: number;
    currentState?: string;
    slotOccupancy?: string;
    slotEquipmentState?: string;
    slotOccupancyEnabled?: Record<string, boolean>;
    slotEquipmentEnabled?: Record<string, boolean>;
    sizeMeters?: {
        w: number;
        h: number;
    };
    parameters?: Record<string, unknown>;
}
export interface MapFileAreaEntry {
    id: string;
    customName: string;
    layout: MapAreaLayoutEntry;
    domain: MapAreaDomainEntry;
    showRuler?: boolean;
    mqtt?: MapAreaMqttFieldsEntry;
    view?: MapAreaViewEntry;
    facilities: MapFileFacilityEntry[];
    trackGenRecord?: unknown;
    trackJoints?: Array<{
        id: string;
        px: number;
        py: number;
        xM: number;
        yM: number;
    }>;
}
export interface MapRouteGroup {
    groupId: string;
    displayName: string;
    routeIds: string[];
    createdAt?: string;
    updatedAt?: string;
}
export interface MapRoutePathWaypoint {
    px: number;
    py: number;
    x?: number;
    y?: number;
    stationId?: string;
}
export interface MapPlannedRoute {
    routeId: string;
    displayName: string;
    stationIds: string[];
    pathWaypoints?: MapRoutePathWaypoint[];
    avgTravelTimeSeconds?: number | null;
    minTravelTimeSeconds?: number | null;
    createdAt?: string;
    updatedAt?: string;
}
export interface MapFileBasemapEntry {
    id: string;
    customName?: string;
    layout: MapAreaLayoutEntry;
    parameters?: Record<string, unknown>;
}
export interface MapFileV2 {
    schemaVersion: typeof MAP_FILE_SCHEMA_VERSION;
    mapId: string;
    displayName: string;
    description?: string;
    version?: string;
    createdAt?: string;
    updatedAt?: string;
    pixelSize: MapPixelSize;
    pixelOrigin?: {
        x: number;
        y: number;
    };
    areas: MapFileAreaEntry[];
    basemaps?: MapFileBasemapEntry[];
    routeGroups?: MapRouteGroup[];
    routes?: MapPlannedRoute[];
    visibleRouteIds?: string[];
    pointTopology?: PointTopology;
    creationMode?: MapCreationMode;
    idHighWater?: number;
}
export type MapCreationMode = 'blank' | 'trackGen';
export interface MapFileCoordinateSystem {
    extentMeters: {
        width: number;
        height: number;
    };
    description?: string;
}
export interface MapFileV1 {
    schemaVersion: typeof MAP_FILE_SCHEMA_VERSION_V1;
    mapId: string;
    displayName: string;
    description?: string;
    coordinateSystem: MapFileCoordinateSystem;
    mapCenterMeters?: {
        x: number;
        y: number;
    };
    facilities: MapFileFacilityEntry[];
}
export type MapFileV1OrV2 = MapFileV1 | MapFileV2;

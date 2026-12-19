import type { MapAreaDomain, MapAreaLayout, MapAreaView } from '../types/area';
import type { FacilityObject, GeofenceFacility } from '../types/facility';
export type GeofenceVertexMeters = {
    x: number;
    y: number;
};
export declare const GEOFENCE_DEFAULT_SIZE_METERS: {
    readonly w: 36;
    readonly h: 15;
};
export type GeofenceStrokeStyle = 'solid' | 'dashed' | 'dotted';
export type GeofenceTextLabel = {
    id: string;
    text: string;
    x: number;
    y: number;
    rotationDeg: number;
    fontSizePx: number;
    fontWeight: 'normal' | 'bold';
    textAlign?: 'left' | 'center' | 'right';
    verticalAlign?: 'top' | 'center' | 'bottom';
    textWrap?: 'single' | 'wrap';
    labelBoxWidthPx?: number;
    labelBoxHeightPx?: number;
};
export type GeofenceParameters = {
    verticesMeters?: GeofenceVertexMeters[];
    strokeStyle?: GeofenceStrokeStyle;
    strokeWidthPx?: number;
    strokeColor?: string;
    fillEnabled?: boolean;
    fillColor?: string;
    fillOpacity?: number;
    labels?: GeofenceTextLabel[];
};
export declare const DEFAULT_GEOFENCE_STROKE_COLOR = "#22d3ee";
export declare const DEFAULT_GEOFENCE_FILL_COLOR = "rgba(34,211,238,0.12)";
export declare const DEFAULT_GEOFENCE_FILL_BASE_COLOR = "#22d3ee";
export declare const DEFAULT_GEOFENCE_FILL_OPACITY = 0.12;
export declare const DEFAULT_GEOFENCE_STROKE_WIDTH_PX = 3;
export declare function clampGeofenceFillOpacity(value: number): number;
export declare function rgbToHex(r: number, g: number, b: number): string;
export declare function resolveGeofenceFillBaseColor(fillColor?: string): string;
export declare function resolveGeofenceFillOpacity(fillColor?: string, fillOpacity?: number): number;
export declare function composeGeofenceFillColor(baseColor: string, opacity: number): string;
export declare function resolveGeofenceFillColor(params: Pick<GeofenceParameters, 'fillColor' | 'fillOpacity'>): string;
export declare function isGeofenceFacility(f: FacilityObject): f is GeofenceFacility;
export declare function parseGeofenceParameters(raw: Record<string, unknown> | undefined): GeofenceParameters;
export declare function parseVerticesMeters(raw: unknown): GeofenceVertexMeters[];
export declare function parseGeofenceLabels(raw: unknown): GeofenceTextLabel[];
export declare function getGeofenceParams(f: FacilityObject): Required<Pick<GeofenceParameters, 'strokeStyle' | 'strokeWidthPx' | 'strokeColor' | 'fillEnabled' | 'fillColor' | 'fillOpacity'>> & {
    verticesMeters: GeofenceVertexMeters[];
    labels: GeofenceTextLabel[];
    fillBaseColor: string;
    resolvedFillColor: string;
};
export declare function defaultRectVerticesMeters(centerMeters: {
    x: number;
    y: number;
}, widthM?: number, heightM?: number): GeofenceVertexMeters[];
export declare function verticesToAreaLocalPx(verticesMeters: GeofenceVertexMeters[], domain: MapAreaDomain, layout: MapAreaLayout, view?: MapAreaView): {
    x: number;
    y: number;
}[];
export declare function verticesToWorldPx(verticesMeters: GeofenceVertexMeters[]): {
    x: number;
    y: number;
}[];
export declare function bboxWorldPx(verticesPx: {
    x: number;
    y: number;
}[]): {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    w: number;
    h: number;
};
export declare function bboxMeters(verticesMeters: GeofenceVertexMeters[]): {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    w: number;
    h: number;
};
export type GeofenceScaleCorner = 'nw' | 'ne' | 'se' | 'sw';
export declare function geofenceScaleAnchor(box: ReturnType<typeof bboxMeters>, corner: GeofenceScaleCorner): GeofenceVertexMeters;
export declare function geofenceBboxCorner(box: ReturnType<typeof bboxMeters>, corner: GeofenceScaleCorner): GeofenceVertexMeters;
export declare function scaleGeofenceFromAnchor(verticesMeters: GeofenceVertexMeters[], labels: GeofenceTextLabel[], anchor: GeofenceVertexMeters, scaleX: number, scaleY: number): {
    verticesMeters: GeofenceVertexMeters[];
    labels: GeofenceTextLabel[];
};
export declare function scaleGeofenceToDraggedCorner(startVerts: GeofenceVertexMeters[], startLabels: GeofenceTextLabel[], corner: GeofenceScaleCorner, dragMeter: GeofenceVertexMeters, minSizeM?: number): {
    verticesMeters: GeofenceVertexMeters[];
    labels: GeofenceTextLabel[];
};
export declare function positionFromVerticesMeters(verticesMeters: GeofenceVertexMeters[]): {
    x: number;
    y: number;
};
export declare function sizeMetersFromVertices(verticesMeters: GeofenceVertexMeters[]): {
    w: number;
    h: number;
};
export declare function pointInPolygon(x: number, y: number, polygon: {
    x: number;
    y: number;
}[]): boolean;
export declare function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number;
export declare const GEOFENCE_HIT_STROKE_PX = 16;
export declare const GEOFENCE_HIT_FILL = "rgba(0,0,0,0.01)";
export declare function findEdgeIndexAtWorldPoint(worldX: number, worldY: number, verticesPx: {
    x: number;
    y: number;
}[]): number | null;
export declare function midpointOfEdge(verticesPx: {
    x: number;
    y: number;
}[], edgeIndex: number): {
    x: number;
    y: number;
};
export declare function insertVertexOnEdge(verticesMeters: GeofenceVertexMeters[], edgeIndex: number): GeofenceVertexMeters[];
export declare function strokeDashArray(style: GeofenceStrokeStyle, width: number): string | undefined;
export declare function geofenceContainsWorldPoint(f: GeofenceFacility, worldX: number, worldY: number): boolean;
export declare function newGeofenceLabelId(): string;
export declare function labelCenterWorldPx(label: GeofenceTextLabel): {
    x: number;
    y: number;
};
export declare function syncGeofenceVerticesAfterLayoutResize(f: GeofenceFacility, domain: MapAreaDomain, oldLayout: MapAreaLayout, newLayout: MapAreaLayout): GeofenceFacility;
export declare function syncGeofenceFacility(f: GeofenceFacility): GeofenceFacility;
export declare function isLabelInsideGeofence(f: GeofenceFacility, label: GeofenceTextLabel): boolean;

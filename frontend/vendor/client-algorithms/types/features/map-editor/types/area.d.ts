import type { FacilityObject } from './facility';
import type { TrackGenRecord } from '../utils/trackGenFacility';
export interface MapAreaLayout {
    xPx: number;
    yPx: number;
    wPx: number;
    hPx: number;
    borderPx: number;
    borderColor?: string;
    fillColor?: string;
}
export interface MapAreaDomain {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
}
export interface MapAreaMqttFields {
    topic?: string;
    vehicleIdField?: string;
    xField?: string;
    yField?: string;
    latField?: string;
    lonField?: string;
    vehicleIdAllowList?: string[];
}
export interface MapAreaView {
    panXM: number;
    panYM: number;
    zoom: number;
    pxPerMeterX?: number;
    pxPerMeterY?: number;
    contentOffsetPxX?: number;
    contentOffsetPxY?: number;
}
export interface MapAreaObject {
    id: string;
    customName: string;
    layout: MapAreaLayout;
    domain: MapAreaDomain;
    showRuler: boolean;
    mqtt?: MapAreaMqttFields;
    view: MapAreaView;
    facilities: FacilityObject[];
    trackGenRecord?: TrackGenRecord;
    trackJoints?: TrackJoint[];
}
export interface TrackJoint {
    id: string;
    px: number;
    py: number;
    xM: number;
    yM: number;
}
export interface MapPixelSize {
    width: number;
    height: number;
}
export interface MapPixelOrigin {
    x: number;
    y: number;
}
export declare const DEFAULT_MAP_PIXEL_SIZE: MapPixelSize;
export declare const DEFAULT_MAP_PIXEL_ORIGIN: MapPixelOrigin;
export declare function defaultMapAreaView(): MapAreaView;
export declare function defaultMapAreaDomain(): MapAreaDomain;
export declare function createBlankArea(id: string, mapPixelSize: MapPixelSize): MapAreaObject;

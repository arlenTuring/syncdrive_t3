import type { OpenDriveBounds, OpenDriveLanePolygon, OpenDrivePlan, OpenDrivePoint, ParsedLane, RefSample } from './types';
export type RoadLaneSection = {
    s: number;
    lanes: ParsedLane[];
};
export declare function buildLanePolygonsForRoad(roadId: string, sections: RoadLaneSection[], refLine: RefSample[]): OpenDriveLanePolygon[];
export declare function boundsFromPolygons(lanes: OpenDriveLanePolygon[], marginM?: number): OpenDriveBounds;
export declare function mergeOpenDrivePlan(roadPlans: OpenDriveLanePolygon[][], roadCount: number): OpenDrivePlan;
export declare function laneFillColor(laneType: string): string;
export declare function laneStrokeColor(laneType: string): string;
export declare function worldToBasemapLocal(x: number, y: number, bounds: OpenDriveBounds, widthPx: number, heightPx: number): OpenDrivePoint;
export declare function lanePolygonToSvgPath(points: OpenDrivePoint[], bounds: OpenDriveBounds, widthPx: number, heightPx: number): string;

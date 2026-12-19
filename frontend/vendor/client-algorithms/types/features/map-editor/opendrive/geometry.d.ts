import type { RefSample } from './types';
export type LineGeometry = {
    kind: 'line';
    s: number;
    x: number;
    y: number;
    hdg: number;
    length: number;
};
export type ArcGeometry = {
    kind: 'arc';
    s: number;
    x: number;
    y: number;
    hdg: number;
    length: number;
    curvature: number;
};
export type RoadGeometry = LineGeometry | ArcGeometry;
export declare function sampleReferenceLine(geometries: RoadGeometry[], stepM?: number): RefSample[];
export declare function evalGeometryAt(geom: RoadGeometry, ds: number): {
    x: number;
    y: number;
    hdg: number;
};
export declare function offsetFromReference(x: number, y: number, hdg: number, t: number): {
    x: number;
    y: number;
};

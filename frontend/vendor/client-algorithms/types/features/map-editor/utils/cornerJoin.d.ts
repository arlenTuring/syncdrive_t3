import { type CornerTrackGeometry } from './trackShapes';
import type { EndSegment } from './taperJoin';
type Built = {
    geometry: CornerTrackGeometry;
    box: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
};
export declare function alignCornerFaces(cur: {
    a: EndSegment;
    b: EndSegment;
}, end: 'a' | 'b', target: EndSegment): {
    a: EndSegment;
    b: EndSegment;
} | null;
export declare function buildCornerFromEndSegments(a: EndSegment, b: EndSegment): Built | null;
export declare function cornerGeometryWithPreservedBulge(built: CornerTrackGeometry, previous: Record<string, unknown> | undefined): CornerTrackGeometry;
export {};

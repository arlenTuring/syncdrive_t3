import { type SwitchTrackGeometry } from './trackShapes';
import type { EndSegment } from './taperJoin';
type Built = {
    geometry: SwitchTrackGeometry;
    box: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
};
export declare function buildSwitchFromEndSegments(a: EndSegment, m: EndSegment, b: EndSegment): Built | null;
export declare function alignSwitchFaces(cur: {
    a: EndSegment;
    m: EndSegment;
    b: EndSegment;
}, end: 'a' | 'm' | 'b', target: EndSegment): {
    a: EndSegment;
    m: EndSegment;
    b: EndSegment;
} | null;
export {};

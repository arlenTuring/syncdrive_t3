import { type TaperTrackGeometry } from './trackShapes';
export type EndSegment = readonly [{
    x: number;
    y: number;
}, {
    x: number;
    y: number;
}];
type Built = {
    geometry: TaperTrackGeometry;
    box: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
};
export declare function alignTaperFaces(cur: {
    a: EndSegment;
    b: EndSegment;
}, end: 'a' | 'b', target: EndSegment): {
    a: EndSegment;
    b: EndSegment;
} | null;
export declare function buildTaperFromEndSegments(a: EndSegment, b: EndSegment): Built | null;
export {};

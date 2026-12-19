import type { EndSegment } from './taperJoin';
type Built = {
    box: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
    rotationDeg: number;
};
export declare function buildRectFromEndSegments(target: EndSegment, other: EndSegment): Built | null;
export {};

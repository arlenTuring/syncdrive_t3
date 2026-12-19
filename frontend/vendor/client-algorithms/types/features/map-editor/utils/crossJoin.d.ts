import { type CrossHandleKey, type CrossTrackGeometry } from './trackShapes';
import type { EndSegment } from './taperJoin';
type Faces = Record<CrossHandleKey, EndSegment>;
type Built = {
    geometry: CrossTrackGeometry;
    box: {
        x: number;
        y: number;
        w: number;
        h: number;
    };
};
export declare function buildCrossFromEndSegments(faces: Faces): Built | null;
export declare function alignCrossFaces(cur: Faces, end: CrossHandleKey, target: EndSegment): Faces | null;
export {};

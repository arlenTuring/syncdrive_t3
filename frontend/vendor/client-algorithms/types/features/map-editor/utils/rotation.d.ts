export declare function normalizeDegrees(deg: number): number;
export type RotatedRectAabb = {
    w: number;
    h: number;
    offsetLeft: number;
    offsetTop: number;
};
export declare function resolveRotatedRectAabb(w: number, h: number, rotationDeg: number): RotatedRectAabb;
export declare function resolveVisualAxisSizePx(w: number, h: number, rotationDeg: number): {
    w: number;
    h: number;
};

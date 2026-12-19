export type ShapePoint = {
    x: number;
    y: number;
};
export type CornerTrackGeometry = {
    arcXRatio: number;
    arcYRatio: number;
    innerXRatio: number;
    innerYRatio: number;
    outerBulge: number;
    innerBulge: number;
    entryDeg: number;
};
export declare const DEFAULT_CORNER_TRACK: CornerTrackGeometry;
export declare const MIN_CORNER_BULGE = 0.5;
export declare const MAX_CORNER_BULGE = 2.4;
export declare function cornerTrackPath(g: CornerTrackGeometry, boxWPx: number, boxHPx: number): string;
export type CornerHandleKey = 'arcY' | 'arcX' | 'innerY' | 'innerX' | 'outer' | 'inner';
export declare function cornerTrackHandlesPx(g: CornerTrackGeometry, boxWPx: number, boxHPx: number): Record<CornerHandleKey, {
    x: number;
    y: number;
}>;
export declare function readCornerTrack(parameters: Record<string, unknown> | undefined): CornerTrackGeometry;
export declare function cornerArcCentrePx(entryDeg: number, boxWPx: number, boxHPx: number): ShapePoint;
export declare function cornerTrackEndsPx(g: CornerTrackGeometry, boxWPx: number, boxHPx: number): {
    a: ShapePoint;
    b: ShapePoint;
};
export declare function cornerTrackEndSegmentsPx(g: CornerTrackGeometry, boxWPx: number, boxHPx: number): {
    a: [ShapePoint, ShapePoint];
    b: [ShapePoint, ShapePoint];
};
export declare function taperTrackEndsPx(g: TaperTrackGeometry, boxWPx: number, boxHPx: number): {
    a: ShapePoint;
    b: ShapePoint;
};
export declare const CORNER_TRACK_KEY = "cornerTrack";
export type TaperTrackGeometry = {
    aFrom: number;
    aTo: number;
    bFrom: number;
    bTo: number;
    entryDeg: number;
};
export declare const TAPER_TRACK_KEY = "taperTrack";
export declare const DEFAULT_TAPER_TRACK: TaperTrackGeometry;
export declare function normalizeTaperTrackGeometry(g: TaperTrackGeometry): TaperTrackGeometry;
export declare function readTaperTrack(parameters: Record<string, unknown> | undefined): TaperTrackGeometry;
export declare function taperTrackPath(g: TaperTrackGeometry, boxWPx: number, boxHPx: number): string;
export type TaperHandleKey = 'a' | 'b';
export declare function taperTrackHandlesPx(g: TaperTrackGeometry, boxWPx: number, boxHPx: number): Record<TaperHandleKey, {
    x: number;
    y: number;
}>;
export declare function taperTrackEndSegmentsPx(g: TaperTrackGeometry, boxWPx: number, boxHPx: number): {
    a: [ShapePoint, ShapePoint];
    b: [ShapePoint, ShapePoint];
};
export declare function taperTrackCornersPx(g: TaperTrackGeometry, boxWPx: number, boxHPx: number): Record<'A' | 'B' | 'C' | 'D', ShapePoint>;
export type SwitchTrackGeometry = {
    aFrom: number;
    aTo: number;
    mFrom: number;
    mTo: number;
    bFrom: number;
    bTo: number;
    mAt: number;
    bAt: number;
    entryDeg: number;
};
export declare const SWITCH_TRACK_KEY = "switchTrack";
export declare const DEFAULT_SWITCH_TRACK: SwitchTrackGeometry;
export declare function normalizeSwitchTrackGeometry(g: SwitchTrackGeometry): SwitchTrackGeometry;
export declare function readSwitchTrack(parameters: Record<string, unknown> | undefined): SwitchTrackGeometry;
export declare function switchTrackPath(g: SwitchTrackGeometry, boxWPx: number, boxHPx: number, options?: {
    includeStraight?: boolean;
    includeBranch?: boolean;
}): string;
export declare function switchTrackPartPaths(g: SwitchTrackGeometry, boxWPx: number, boxHPx: number): {
    straight: string;
    branch: string;
};
export declare function switchTrackPartCenterlinePaths(g: SwitchTrackGeometry, boxWPx: number, boxHPx: number): {
    straight: string;
    branch: string;
};
export type SwitchHandleKey = 'a' | 'm' | 'b';
export declare function switchTrackHandlesPx(g: SwitchTrackGeometry, boxWPx: number, boxHPx: number): Record<SwitchHandleKey, {
    x: number;
    y: number;
}>;
export declare function switchTrackPartCentresPx(g: SwitchTrackGeometry, boxWPx: number, boxHPx: number): {
    straight: ShapePoint;
    branch: ShapePoint;
};
export declare function switchTrackEndSegmentsPx(g: SwitchTrackGeometry, boxWPx: number, boxHPx: number): {
    a: [ShapePoint, ShapePoint];
    m: [ShapePoint, ShapePoint];
    b: [ShapePoint, ShapePoint];
};
export type CrossFace = {
    at: number;
    from: number;
    to: number;
};
export type CrossTrackGeometry = {
    lt: CrossFace;
    lb: CrossFace;
    rt: CrossFace;
    rb: CrossFace;
    entryDeg: number;
};
export declare const CROSS_TRACK_KEY = "crossTrack";
export declare const DEFAULT_CROSS_TRACK: CrossTrackGeometry;
export declare function readCrossTrack(parameters: Record<string, unknown> | undefined): CrossTrackGeometry;
export declare function crossTrackPath(g: CrossTrackGeometry, boxWPx: number, boxHPx: number): string;
export declare function crossTrackPartPaths(g: CrossTrackGeometry, boxWPx: number, boxHPx: number): {
    up: string;
    down: string;
};
export declare function crossTrackGuidesPx(g: CrossTrackGeometry, boxWPx: number, boxHPx: number): {
    diagonals: Array<[ShapePoint, ShapePoint]>;
    divider: [ShapePoint, ShapePoint];
};
export declare function crossTrackPartCentresPx(g: CrossTrackGeometry, boxWPx: number, boxHPx: number): {
    up: ShapePoint;
    down: ShapePoint;
    diagUp: ShapePoint;
    diagDown: ShapePoint;
};
export type CrossHandleKey = 'lt' | 'lb' | 'rt' | 'rb';
export declare const CROSS_HANDLE_KEYS: CrossHandleKey[];
export declare function crossTrackHandlesPx(g: CrossTrackGeometry, boxWPx: number, boxHPx: number): Record<CrossHandleKey, {
    x: number;
    y: number;
}>;
export declare function crossTrackEndSegmentsPx(g: CrossTrackGeometry, boxWPx: number, boxHPx: number): Record<CrossHandleKey, [ShapePoint, ShapePoint]>;

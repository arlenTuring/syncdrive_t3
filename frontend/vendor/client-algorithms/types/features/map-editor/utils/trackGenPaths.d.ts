export declare const TRACKGEN_REAL_PATH_KEY = "trackGenRealPath";
export declare const TRACKGEN_LOCAL_PATH_KEY = "trackGenLocalPath";
export declare const TRACKGEN_LAT_PER_BOX_KEY = "trackGenLatPerBox";
export declare const TRACKGEN_LAT_MODE_KEY = "trackGenLatMode";
export type TrackGenLatMode = 'axis' | 'arc';
export declare const TRACKGEN_SPANS_KEY = "trackGenSpans";
export type TrackGenSpan = {
    road: string;
    lane: number;
    s0: number;
    s1: number;
    h: number | null;
    f0: number;
    f1: number;
};
export declare function getTrackGenSpans(parameters: Record<string, unknown> | undefined): TrackGenSpan[];
export type PathXY = Array<[number, number]>;
export declare function getTrackGenPaths(parameters: Record<string, unknown> | undefined): {
    real: PathXY;
    local: PathXY;
} | null;
export declare function getTrackGenLatMode(parameters: Record<string, unknown> | undefined): TrackGenLatMode;
export declare function getTrackGenLatPerBox(parameters: Record<string, unknown> | undefined): [number, number] | null;
export declare function projectAlongPath(path: PathXY, x: number, y: number, range?: {
    from: number;
    to: number;
}): {
    along: number;
    distance: number;
    side: number;
};
export declare function tangentAlongPath(path: PathXY, along: number): {
    x: number;
    y: number;
};
export declare function pointAlongPath(path: PathXY, along: number): {
    x: number;
    y: number;
};
export declare const LONG_LINE_BONUS_M = 0.75;
export declare function trackGenPickScore(parameters: Record<string, unknown> | undefined, xM: number, yM: number): number | null;

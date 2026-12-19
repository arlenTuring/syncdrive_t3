import type { CornerTrackGeometry, CrossTrackGeometry, SwitchTrackGeometry, TaperTrackGeometry } from './trackShapes';
export type Vec2 = {
    x: number;
    y: number;
};
export type LaneRole = 'road' | 'junction';
export declare const LANE_W_M = 3.35;
export declare const TRACK_GEN_KIND_COLOR: {
    readonly rect: {
        readonly fill: "#191F2F";
        readonly stroke: "#05070a";
    };
    readonly corner: {
        readonly fill: "#2f4f4a";
        readonly stroke: "#05070a";
    };
    readonly taper: {
        readonly fill: "#33435c";
        readonly stroke: "#05070a";
    };
    readonly switch: {
        readonly fill: "#463c5e";
        readonly stroke: "#05070a";
    };
    readonly cross: {
        readonly fill: "#5c3a3a";
        readonly stroke: "#05070a";
    };
};
export type RealLateral = {
    lineKey: string;
    lineLengthM: number;
    latScalePerM?: number;
    realLatFromM: number;
    realLatToM: number;
    samples: Vec2[];
    realPath?: Vec2[];
    spans?: TrackSpan[];
};
export type TrackSpan = {
    roadId: string;
    laneId: number;
    sFromM: number;
    sToM: number;
    headingRad: number;
    pathFrom: number;
    pathTo: number;
};
export type LayoutRect = RealLateral & {
    kind: 'rect';
    name: string;
    role: LaneRole;
    centre: Vec2;
    lengthM: number;
    widthM: number;
    rotationDeg: number;
    sFrom: number;
    sTo: number;
};
export type LayoutCorner = RealLateral & {
    kind: 'corner';
    name: string;
    role: LaneRole;
    geometry: CornerTrackGeometry;
    box: {
        xM: number;
        yM: number;
        wM: number;
        hM: number;
    };
    outerRadiusM: number;
    sFrom: number;
    sTo: number;
};
export type LayoutTaper = RealLateral & {
    kind: 'taper';
    name: string;
    role: LaneRole;
    geometry: TaperTrackGeometry;
    box: {
        xM: number;
        yM: number;
        wM: number;
        hM: number;
    };
    sFrom: number;
    sTo: number;
};
export type LayoutSwitch = RealLateral & {
    kind: 'switch';
    name: string;
    role: LaneRole;
    geometry: SwitchTrackGeometry;
    box: {
        xM: number;
        yM: number;
        wM: number;
        hM: number;
    };
    sFrom: number;
    sTo: number;
};
export type LayoutCross = RealLateral & {
    kind: 'cross';
    name: string;
    role: LaneRole;
    geometry: CrossTrackGeometry;
    box: {
        xM: number;
        yM: number;
        wM: number;
        hM: number;
    };
    sFrom: number;
    sTo: number;
};
export type LayoutShape = LayoutRect | LayoutCorner | LayoutTaper | LayoutSwitch | LayoutCross;
export type TrackGenLayout = {
    shapes: LayoutShape[];
    latScalePerM: number;
    bounds: {
        xMin: number;
        yMin: number;
        xMax: number;
        yMax: number;
    };
};
export declare function fitCornerAt(centre: Vec2, outerAM: number, outerBM: number, bandWM: number, p0: Vec2, p1: Vec2): {
    geometry: CornerTrackGeometry;
    box: {
        xM: number;
        yM: number;
        wM: number;
        hM: number;
    };
};
export declare function fitTaperAt(p0: Vec2, p1: Vec2, bandWM: number, alongDeg: number): {
    geometry: TaperTrackGeometry;
    box: {
        xM: number;
        yM: number;
        wM: number;
        hM: number;
    };
};
export declare function fitSwitchAt(stem: Vec2, main: Vec2, branch: Vec2, bandWM: number, alongDeg?: number): {
    geometry: SwitchTrackGeometry;
    box: {
        xM: number;
        yM: number;
        wM: number;
        hM: number;
    };
} | null;
export declare function blocksInSpan(spanM: number, perBlockM: number, minRunM: number): number;

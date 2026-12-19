import type { LayoutShape, Vec2 } from './trackGenLayout';
import { type CrossHandleKey, type SwitchHandleKey } from './trackShapes';
import type { EndSegment } from './taperJoin';
type Axis = 'x' | 'y';
export type JunctionMouth = SwitchHandleKey | CrossHandleKey | 'cornerA' | 'cornerB';
export declare const SWITCH_MOUTHS: SwitchHandleKey[];
export declare const CROSS_MOUTHS: CrossHandleKey[];
export declare function mouthAxis(seg: EndSegment): Axis;
export declare function junctionMouthsOf(s: LayoutShape): {
    mouth: JunctionMouth;
    seg: EndSegment;
    axis: Axis;
    at: number;
}[];
export declare function junctionMouthSeg(s: LayoutShape, mouth: JunctionMouth): EndSegment | null;
export declare function resizeJunctionMouth(s: LayoutShape, mouth: JunctionMouth, dPx: number): LayoutShape | null;
export declare function junctionMouthJoint(s: LayoutShape, mouth: JunctionMouth): Vec2 | null;
export {};

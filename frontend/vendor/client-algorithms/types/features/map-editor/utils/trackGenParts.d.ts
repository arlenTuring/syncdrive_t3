import type { FacilityObject } from '../types/facility';
import { type TrackGenPart } from './trackGenGroups';
export type { TrackGenPart } from './trackGenGroups';
export declare const TRACKGEN_PART_NAMES_KEY = "trackGenPartNames";
export declare const TRACKGEN_PART_COLORS_KEY = "trackGenPartColors";
export declare const TRACKGEN_PART_FONT_KEY = "trackGenPartFontPx";
export declare const TRACKGEN_PART_STYLES_KEY = "trackGenPartStyles";
export declare const TRACKGEN_PART_LABEL_OFFSETS_KEY = "trackGenPartLabelOffsets";
export type TrackGenPartStyle = 'fill' | 'dashed';
export declare const DEFAULT_PART_FONT_PX = 16;
export declare const MIN_PART_FONT_PX = 6;
export declare const MAX_PART_FONT_PX = 48;
export declare const TRACKGEN_PART_LABEL_HIDDEN_KEY = "trackGenPartLabelHidden";
export declare function facilityParts(f: FacilityObject): readonly TrackGenPart[] | null;
export declare function partLabelCanHide(part: TrackGenPart): boolean;
export declare function getTrackGenPartLabelHidden(f: FacilityObject): Record<string, boolean>;
export declare function patchTrackGenPartLabelHidden(f: FacilityObject, part: TrackGenPart, hidden: boolean): Record<string, unknown>;
export declare function getTrackGenPartNames(f: FacilityObject): Record<string, string>;
export declare function getTrackGenPartColors(f: FacilityObject): Record<string, string>;
export declare function getTrackGenPartFontPx(f: FacilityObject): Record<string, number>;
export declare function getTrackGenPartStyles(f: FacilityObject): Record<string, TrackGenPartStyle>;
export declare function getTrackGenPartStyle(f: FacilityObject, part: TrackGenPart): TrackGenPartStyle;
export declare function getTrackGenPartLabelOffsets(f: FacilityObject): Record<string, {
    x: number;
    y: number;
}>;
export declare function getTrackGenPartLabelOffset(f: FacilityObject, part: TrackGenPart): {
    x: number;
    y: number;
};
export declare function patchTrackGenPartName(f: FacilityObject, part: TrackGenPart, name: string): Record<string, unknown>;
export declare function patchTrackGenPartColor(f: FacilityObject, part: TrackGenPart, color: string): Record<string, unknown>;
export declare function patchTrackGenPartFont(f: FacilityObject, part: TrackGenPart, px: number | null): Record<string, unknown>;
export declare function patchTrackGenPartStyle(f: FacilityObject, part: TrackGenPart, style: TrackGenPartStyle): Record<string, unknown>;
export declare function patchTrackGenPartLabelOffset(f: FacilityObject, part: TrackGenPart, offset: {
    x: number;
    y: number;
} | null): Record<string, unknown>;

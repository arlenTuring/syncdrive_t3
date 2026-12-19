import type { TextHorizontalAlign, TextVerticalAlign } from '../../../lib/textAlignment';
import type { TextWrapMode } from '../../../lib/textLayout';
import type { MapAreaObject } from '../types/area';
import type { FacilityObject, FacilityType } from '../types/facility';
export declare const LABEL_STYLE_PARAM_KEY = "labelStyle";
export declare const DEFAULT_AUTO_LABEL_FONT_PX = 16;
export declare const EXAMPLE_MAP_DEFAULT_LABEL_FONT_PX = 16;
export declare const TRACK_DEFAULT_LABEL_FONT_PX = 16;
export declare const UNIFORM_LABEL_MAP_IDS: Set<string>;
export declare const LABEL_PLACEMENTS: readonly ["above", "below", "left", "right", "center"];
export type LabelPlacement = (typeof LABEL_PLACEMENTS)[number];
export type FacilityLabelStyle = {
    visible?: boolean;
    fontSizePx?: number;
    color?: string;
    fontWeight?: 'normal' | 'bold';
    fontStyle?: 'normal' | 'italic';
    labelPlacement?: LabelPlacement;
    labelOffsetPx?: {
        x: number;
        y: number;
    };
    labelOffsetCustom?: boolean;
    labelRotationDeg?: number;
    textAlign?: TextHorizontalAlign;
    verticalAlign?: TextVerticalAlign;
    textWrap?: TextWrapMode;
    labelBoxWidthPx?: number;
    labelBoxHeightPx?: number;
};
export declare function parseLabelPlacement(raw: unknown): LabelPlacement | undefined;
export declare function labelPlacementFlexClass(placement: LabelPlacement): string;
export declare const LABEL_PLACEMENT_LABELS: Record<LabelPlacement, string>;
export declare function resolveLabelPlacement(facility: FacilityObject, style: FacilityLabelStyle): LabelPlacement;
export declare function parseLabelOffsetPx(raw: unknown): {
    x: number;
    y: number;
} | undefined;
export declare function defaultLabelOffsetFromPlacement(placement: LabelPlacement, iconWorld: number, fontSize: number): {
    x: number;
    y: number;
};
export declare function clampLabelOffsetPx(offset: {
    x: number;
    y: number;
}, boxW: number, boxH: number): {
    x: number;
    y: number;
};
export type ResolveLabelOffsetOptions = {
    mapLabelMode?: boolean;
};
export declare function resolveLabelOffsetPx(style: FacilityLabelStyle, placement: LabelPlacement, iconWorld: number, fontSize: number, boxW: number, boxH: number, options?: ResolveLabelOffsetOptions): {
    x: number;
    y: number;
};
export declare function defaultLabelFontPxForFacility(_minDim: number): number;
export declare function parseFacilityLabelStyle(raw: unknown): FacilityLabelStyle;
export declare function resolveLabelRotationDeg(style: FacilityLabelStyle): number;
export declare function getFacilityLabelStyle(facility: FacilityObject): FacilityLabelStyle;
export declare function mergeFacilityLabelStyle(current: FacilityLabelStyle, patch: Partial<FacilityLabelStyle>): FacilityLabelStyle;
export declare function labelStyleToParameters(style: FacilityLabelStyle): Record<string, unknown>;
export declare function resolveLabelFontPx(minDim: number, style: FacilityLabelStyle, facilityType?: FacilityType): number;
export declare function resolveLabelCss(style: FacilityLabelStyle, minDim: number, facilityType?: FacilityType): {
    fontSize: number;
    color: string;
    fontWeight: number | 'bold' | 'normal';
    fontStyle: 'normal' | 'italic';
    textAlign: TextHorizontalAlign;
    verticalAlign: TextVerticalAlign;
    textWrap: TextWrapMode;
    labelBoxWidthPx?: number;
    labelBoxHeightPx?: number;
};
export declare function shouldShowFacilityLabel(style: FacilityLabelStyle): boolean;
export declare function applyExampleMapDefaultLabelStyle(facilities: FacilityObject[], mapId: string): FacilityObject[];
export declare function applyExampleMapDefaultLabelStyleToAreas(areas: MapAreaObject[], mapId: string): MapAreaObject[];

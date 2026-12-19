export type TextWrapMode = 'single' | 'wrap';
export declare const DEFAULT_TEXT_WRAP_MODE: TextWrapMode;
export declare function resolveTextWrapMode(value: unknown, fallback?: TextWrapMode): TextWrapMode;
export declare function textWrapToWhiteSpace(mode: TextWrapMode): 'nowrap' | 'normal';
export declare function clampLabelBoxDimension(value: number, min: number, max: number): number;
export declare function resolveLabelBoxDimensions(opts: {
    fontSize: number;
    facilityBoxW: number;
    customWidth?: number;
    customHeight?: number;
    textWrap: TextWrapMode;
    minWidth?: number;
    maxWidth?: number;
}): {
    width: number | 'max-content';
    height: number;
    maxWidth: number;
    minWidth: number;
};

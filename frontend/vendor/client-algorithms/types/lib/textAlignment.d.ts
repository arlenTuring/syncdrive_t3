export type TextHorizontalAlign = 'left' | 'center' | 'right';
export type TextVerticalAlign = 'top' | 'center' | 'bottom';
export declare const DEFAULT_TEXT_HORIZONTAL_ALIGN: TextHorizontalAlign;
export declare const DEFAULT_TEXT_VERTICAL_ALIGN: TextVerticalAlign;
export declare function resolveTextHorizontalAlign(value: unknown, fallback?: TextHorizontalAlign): TextHorizontalAlign;
export declare function resolveTextVerticalAlign(value: unknown, fallback?: TextVerticalAlign): TextVerticalAlign;
export declare function textHorizontalToJustify(align: TextHorizontalAlign): 'flex-start' | 'center' | 'flex-end';
export declare function textVerticalToAlignItems(align: TextVerticalAlign): 'flex-start' | 'center' | 'flex-end';
export declare function textAlignmentFlexStyle(horizontal: TextHorizontalAlign, vertical: TextVerticalAlign): {
    display: 'flex';
    textAlign: TextHorizontalAlign;
    alignItems: 'flex-start' | 'center' | 'flex-end';
    justifyContent: 'flex-start' | 'center' | 'flex-end';
};

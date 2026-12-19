import type { StatusTone } from '../../styles/tokens';
export type ButtonHierarchy = 'superior' | 'subordinate' | 'danger';
export type ButtonStyle = 'filled' | 'tonal' | 'outlined' | 'standard' | 'text';
export type IconButtonStyle = 'filled' | 'tonal' | 'outlined' | 'standard' | 'icon';
export type IconButtonSize = 'medium' | 'small';
export declare function buttonAttributes(hierarchy?: ButtonHierarchy, variant?: ButtonStyle): {
    readonly className: "t3-button text-body-s-bold";
    readonly 'data-hierarchy': ButtonHierarchy;
    readonly 'data-style': ButtonStyle;
};
export type FieldSize = 'sm' | 'md';
export type FieldStyle = 'tonal-theme' | 'tonal-gray' | 'outlined';
export declare function fieldClass(options?: {
    size?: FieldSize;
    invalid?: boolean;
    multiline?: boolean;
    fullWidth?: boolean;
    style?: FieldStyle;
}): string;
export declare const LABEL_CLASS = "block px-2 text-body-s-bold text-text-tertiary";
export declare const HINT_CLASS = "px-3 py-1 text-body-xs text-text-tertiary";
export declare const ERROR_TEXT_CLASS = "px-3 py-1 text-body-xs text-status-error";
export type SurfaceLevel = 'background' | 'sub-background' | 'primary' | 'secondary' | 'popup' | 'sub-popup';
export declare function surfaceClass(level?: SurfaceLevel, options?: {
    bordered?: boolean;
}): string;
export type BadgeTone = StatusTone | 'theme' | 'neutral';
export declare function badgeToneColors(tone?: BadgeTone): {
    container: string;
    dot: string;
};
export type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';
export declare const DIALOG_WIDTHS: Record<DialogSize, string>;
export declare const DIALOG_OVERLAY_CLASS = "fixed inset-0 flex items-center justify-center bg-black-50 p-4 backdrop-blur-sm";
export declare const DIALOG_PANEL_CLASS = "t3-dialog-surface flex max-h-[calc(100vh-2rem)] flex-col overflow-hidden";
export declare const MENU_PANEL_CLASS = "t3-menu-panel max-h-78 overflow-y-auto rounded-lg bg-surface-background py-1 ring-1 ring-border-quaternary shadow-xl";
export declare const MENU_GROUP_LABEL_CLASS = "px-3 py-2 text-caption-1 text-text-quaternary";
export declare const MENU_EMPTY_CLASS = "px-3 py-2 text-body-s text-text-quaternary";
export declare const MENU_BADGE_CLASS = "shrink-0 text-body-xs text-text-quaternary";
export declare const MENU_CHECK_CLASS = "size-4 shrink-0 text-text-theme";
export declare function menuItemClass(active?: boolean): string;
export declare const MENU_OFFSET = 7;
export declare const PLACEHOLDER_TEXT_CLASS = "text-text-tertiary";
export declare const TRIGGER_ICON_CLASS = "size-5 shrink-0 text-text-tertiary";

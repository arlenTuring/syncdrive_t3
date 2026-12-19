import type { CSSProperties, ReactNode, RefObject } from 'react';
export declare function AnchoredPopover({ open, anchorRef, onClose, children, align, offset, className, style, role, ariaLabel, ariaMultiselectable, autoFocus, }: {
    open: boolean;
    anchorRef: RefObject<HTMLElement | null>;
    onClose: (reason: 'outside' | 'escape' | 'scroll-away') => void;
    children: ReactNode;
    align?: 'start' | 'end';
    offset?: number;
    className?: string;
    style?: CSSProperties;
    role?: 'menu' | 'listbox' | 'dialog';
    ariaLabel?: string;
    ariaMultiselectable?: boolean;
    autoFocus?: boolean;
}): import("react").ReactPortal | null;

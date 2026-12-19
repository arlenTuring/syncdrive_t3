import type { ReactNode } from 'react';
export type HeaderType = 'web' | 'subheader' | 'title' | 'edit' | 'subtitle' | 'label';
export declare function Header({ type, icon, title, titleAfter, actions, as: Heading, className, }: {
    type?: HeaderType;
    icon?: ReactNode;
    title: string;
    titleAfter?: ReactNode;
    actions?: ReactNode;
    as?: 'h1' | 'h2' | 'h3';
    className?: string;
}): import("react/jsx-runtime").JSX.Element;
export declare function HeaderIconButton({ label, icon, onPress, settings, pressed, }: {
    label: string;
    icon: ReactNode;
    onPress?: () => void;
    settings?: boolean;
    pressed?: boolean;
}): import("react/jsx-runtime").JSX.Element;
export declare function HeaderAvatar({ label, icon, badge, onPress, expanded, controls }: {
    label: string;
    icon: ReactNode;
    badge?: ReactNode;
    onPress?: () => void;
    expanded?: boolean;
    controls?: string;
}): import("react/jsx-runtime").JSX.Element;
export declare function HeaderDivider(): import("react/jsx-runtime").JSX.Element;

import { type ButtonHTMLAttributes, type MouseEvent, type ReactNode } from 'react';
import { type ButtonHierarchy, type ButtonStyle, type IconButtonSize, type IconButtonStyle } from '../variants';
export type { ButtonHierarchy, ButtonStyle, IconButtonSize, IconButtonStyle };
type NativeButton = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'style'>;
export type ButtonProps = NativeButton & {
    hierarchy?: ButtonHierarchy;
    variant?: ButtonStyle;
    label?: ReactNode;
    children?: ReactNode;
    leadingIcon?: ReactNode;
    trailingIcon?: ReactNode;
    block?: boolean;
    size?: 'medium' | 'compact';
    onPress?: (event: MouseEvent<HTMLButtonElement>) => void;
};
export declare const Button: import("react").ForwardRefExoticComponent<NativeButton & {
    hierarchy?: ButtonHierarchy;
    variant?: ButtonStyle;
    label?: ReactNode;
    children?: ReactNode;
    leadingIcon?: ReactNode;
    trailingIcon?: ReactNode;
    block?: boolean;
    size?: "medium" | "compact";
    onPress?: (event: MouseEvent<HTMLButtonElement>) => void;
} & import("react").RefAttributes<HTMLButtonElement>>;
export type IconButtonProps = NativeButton & {
    label: string;
    icon: ReactNode;
    size?: IconButtonSize;
    hierarchy?: ButtonHierarchy;
    variant?: IconButtonStyle;
    pressed?: boolean;
    onPress?: (event: MouseEvent<HTMLButtonElement>) => void;
};
export declare const IconButton: import("react").ForwardRefExoticComponent<NativeButton & {
    label: string;
    icon: ReactNode;
    size?: IconButtonSize;
    hierarchy?: ButtonHierarchy;
    variant?: IconButtonStyle;
    pressed?: boolean;
    onPress?: (event: MouseEvent<HTMLButtonElement>) => void;
} & import("react").RefAttributes<HTMLButtonElement>>;

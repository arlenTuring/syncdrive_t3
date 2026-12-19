import { type InputHTMLAttributes, type ReactNode } from 'react';
export type CheckboxSize = 'medium' | 'small';
export type CheckboxVariant = 'basic' | 'error';
export type CheckboxChecked = boolean | 'mixed';
export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size' | 'checked' | 'defaultChecked' | 'onChange' | 'children'> & {
    checked: CheckboxChecked;
    onCheckedChange?: (checked: boolean) => void;
    size?: CheckboxSize;
    variant?: CheckboxVariant;
    label?: ReactNode;
    labelClassName?: string;
    className?: string;
};
export declare const Checkbox: import("react").ForwardRefExoticComponent<Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "size" | "children" | "defaultChecked" | "onChange" | "checked"> & {
    checked: CheckboxChecked;
    onCheckedChange?: (checked: boolean) => void;
    size?: CheckboxSize;
    variant?: CheckboxVariant;
    label?: ReactNode;
    labelClassName?: string;
    className?: string;
} & import("react").RefAttributes<HTMLInputElement>>;
export declare function CheckboxIndicator({ checked, size, disabled }: {
    checked: CheckboxChecked;
    size?: CheckboxSize;
    disabled?: boolean;
}): import("react/jsx-runtime").JSX.Element;

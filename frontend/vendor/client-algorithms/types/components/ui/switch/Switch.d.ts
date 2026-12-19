import { type InputHTMLAttributes } from 'react';
export type SwitchConfiguration = 'basic' | 'with-text';
export type SwitchProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role' | 'checked' | 'defaultChecked' | 'onChange' | 'children'> & {
    checked: boolean;
    onCheckedChange?: (checked: boolean) => void;
    text?: string;
    configuration?: SwitchConfiguration;
    'aria-label'?: string;
    className?: string;
};
export declare const Switch: import("react").ForwardRefExoticComponent<Omit<InputHTMLAttributes<HTMLInputElement>, "role" | "type" | "children" | "defaultChecked" | "onChange" | "checked"> & {
    checked: boolean;
    onCheckedChange?: (checked: boolean) => void;
    text?: string;
    configuration?: SwitchConfiguration;
    'aria-label'?: string;
    className?: string;
} & import("react").RefAttributes<HTMLInputElement>>;

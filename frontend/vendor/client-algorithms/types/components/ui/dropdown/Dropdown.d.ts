import { type ReactNode } from 'react';
import '../../ensureAuthLogsI18n';
import type { FieldStyle } from '../variants';
export type DropdownOption<T extends string = string> = {
    value: T;
    label: ReactNode;
    disabled?: boolean;
};
type Common<T extends string> = {
    options: ReadonlyArray<DropdownOption<T>>;
    label?: ReactNode;
    ariaLabel?: string;
    required?: boolean;
    help?: ReactNode;
    placeholder?: string;
    disabled?: boolean;
    fieldStyle?: FieldStyle;
    textOnly?: boolean;
    hierarchy?: 'subordinate' | 'superior';
    className?: string;
};
export type DropdownProps<T extends string = string> = Common<T> & ({
    multiple?: false;
    value: T | null;
    onChange: (value: T | null) => void;
} | {
    multiple: true;
    value: readonly T[];
    onChange: (value: T[]) => void;
});
export declare function Dropdown<T extends string = string>(props: DropdownProps<T>): import("react/jsx-runtime").JSX.Element;
export {};

import { type InputHTMLAttributes, type ReactNode } from 'react';
export type RadioSize = 'medium' | 'small';
export type RadioProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'size' | 'children'> & {
    label?: ReactNode;
    size?: RadioSize;
    className?: string;
};
export declare function Radio({ label, size, className, ...rest }: RadioProps): import("react/jsx-runtime").JSX.Element;
export type RadioOption<T extends string> = {
    value: T;
    label: ReactNode;
    disabled?: boolean;
};
export declare function RadioGroup<T extends string>({ legend, hideLegend, name, value, onValueChange, options, size, disabled, orientation, className, }: {
    legend: ReactNode;
    hideLegend?: boolean;
    name?: string;
    value: T | null;
    onValueChange: (value: T) => void;
    options: ReadonlyArray<RadioOption<T>>;
    size?: RadioSize;
    disabled?: boolean;
    orientation?: 'horizontal' | 'vertical';
    className?: string;
}): import("react/jsx-runtime").JSX.Element;

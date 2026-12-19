import { type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import '../../ensureAuthLogsI18n';
import { type FieldSize, type FieldStyle } from '../variants';
export type TextInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'size' | 'style'> & {
    size?: FieldSize;
    invalid?: boolean;
    fieldStyle?: FieldStyle;
    leading?: ReactNode | true;
    unit?: ReactNode;
    clearable?: boolean;
    password?: boolean;
};
export declare const TextInput: import("react").ForwardRefExoticComponent<Omit<InputHTMLAttributes<HTMLInputElement>, "style" | "size"> & {
    size?: FieldSize;
    invalid?: boolean;
    fieldStyle?: FieldStyle;
    leading?: ReactNode | true;
    unit?: ReactNode;
    clearable?: boolean;
    password?: boolean;
} & import("react").RefAttributes<HTMLInputElement>>;
export type TextAreaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'style'> & {
    invalid?: boolean;
    fieldStyle?: FieldStyle;
    autoGrow?: boolean;
    showCount?: boolean;
    clearable?: boolean;
};
export declare function countGraphemes(text: string): number;
export declare const TextArea: import("react").ForwardRefExoticComponent<Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "style"> & {
    invalid?: boolean;
    fieldStyle?: FieldStyle;
    autoGrow?: boolean;
    showCount?: boolean;
    clearable?: boolean;
} & import("react").RefAttributes<HTMLTextAreaElement>>;
export declare function Field({ label, hint, error, required, className, children, }: {
    label: ReactNode;
    hint?: ReactNode;
    error?: ReactNode;
    required?: boolean;
    className?: string;
    children: ReactNode | ((id: string) => ReactNode);
}): import("react/jsx-runtime").JSX.Element;
export type SelectFieldConfig = 'text' | 'color' | 'input-chip' | 'toggle' | 'checkbox-list' | 'radio' | 'checkbox-column' | 'radio-column' | 'empty';
export declare function SelectField({ label, required, config, className, children, }: {
    label: ReactNode;
    required?: boolean;
    config?: SelectFieldConfig;
    className?: string;
    children: ReactNode;
}): import("react/jsx-runtime").JSX.Element;

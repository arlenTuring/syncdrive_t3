import { type ReactNode } from 'react';
import '../../ensureAuthLogsI18n';
import type { FieldStyle } from '../variants';
export type PickerMode = 'date' | 'week' | 'month' | 'quarter' | 'year' | 'time' | 'dateTime' | 'dateRange' | 'monthRange' | 'yearRange';
export type PickerRange = [Date | null, Date | null];
export declare function formatPickerValue(mode: PickerMode, value: Date | PickerRange | null, showSeconds?: boolean): string;
export type TimePart = {
    value: number;
    max: number;
    step?: number;
    onChange: (n: number) => void;
    label: string;
};
export declare function PickerTimeColumns({ parts }: {
    parts: TimePart[];
}): import("react/jsx-runtime").JSX.Element;
export type DatePickerPanelProps = {
    mode: PickerMode;
    value: Date | PickerRange | null;
    onChange: (value: Date | PickerRange) => void;
    onNow?: () => Date;
    showSeconds?: boolean;
    secondStep?: number;
    arrow?: boolean;
    className?: string;
};
export declare function DatePickerPanel({ mode, value, onChange, onNow, showSeconds, secondStep, arrow, className }: DatePickerPanelProps): import("react/jsx-runtime").JSX.Element;
export type DatePickerProps = {
    mode?: PickerMode;
    value: Date | PickerRange | null;
    onChange: (value: Date | PickerRange) => void;
    label?: ReactNode;
    ariaLabel?: string;
    required?: boolean;
    help?: ReactNode;
    placeholder?: string;
    disabled?: boolean;
    fieldStyle?: FieldStyle;
    showSeconds?: boolean;
    fluid?: boolean;
    className?: string;
};
export declare function DatePicker({ mode, value, onChange, label, ariaLabel, required, help, placeholder, disabled, fieldStyle, showSeconds, fluid, className, }: DatePickerProps): import("react/jsx-runtime").JSX.Element;

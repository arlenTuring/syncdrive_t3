import { type ReactNode } from 'react';
import '../../ensureAuthLogsI18n';
export type SliderVariant = 'discrete' | 'continuous';
export type SliderThumbStyle = 'filled' | 'icon';
export type SliderTickStyle = 'dot' | 'line';
type CommonProps = {
    min?: number;
    max?: number;
    step?: number;
    variant?: SliderVariant;
    disabled?: boolean;
    thumbStyle?: SliderThumbStyle;
    tickStyle?: SliderTickStyle;
    showLabel?: boolean;
    formatLabel?: (value: number) => ReactNode;
    'aria-label'?: string;
    'aria-labelledby'?: string;
    getAriaValueText?: (value: number) => string;
    className?: string;
    marks?: ReadonlyArray<{
        value: number;
        label?: ReactNode;
    }>;
    included?: boolean;
};
export type SliderProps = CommonProps & ({
    range?: false;
    value: number;
    onChange: (value: number) => void;
    onChangeEnd?: (value: number) => void;
} | {
    range: true;
    value: [number, number];
    onChange: (value: [number, number]) => void;
    onChangeEnd?: (value: [number, number]) => void;
});
export declare function Slider(props: SliderProps): import("react/jsx-runtime").JSX.Element;
export {};

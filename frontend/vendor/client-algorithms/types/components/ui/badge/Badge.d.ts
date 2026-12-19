import type { ReactNode } from 'react';
import { type BadgeTone } from '../variants';
export type BadgeColors = {
    container: string;
    dot: string;
};
export type BadgeSize = 'sm' | 'md';
export declare function Badge({ tone, colors, size, dot, className, children, }: {
    tone?: BadgeTone;
    colors?: BadgeColors;
    size?: BadgeSize;
    dot?: boolean;
    className?: string;
    children: ReactNode;
}): import("react/jsx-runtime").JSX.Element;

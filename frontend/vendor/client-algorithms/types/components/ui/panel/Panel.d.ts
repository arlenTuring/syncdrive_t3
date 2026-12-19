import type { HTMLAttributes, ReactNode } from 'react';
import { type SurfaceLevel } from '../variants';
export declare function Panel({ level, bordered, padded, title, actions, className, children, ...rest }: HTMLAttributes<HTMLDivElement> & {
    level?: SurfaceLevel;
    bordered?: boolean;
    padded?: boolean;
    title?: ReactNode;
    actions?: ReactNode;
}): import("react/jsx-runtime").JSX.Element;

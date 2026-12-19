import { type ReactNode } from 'react';
import '../../ensureAuthLogsI18n';
export type TabsVariant = 'top' | 'bottom' | 'tonal' | 'fill-h' | 'fill-v' | 'left' | 'right';
export type TabItem<T extends string> = {
    id: T;
    label: ReactNode;
    disabled?: boolean;
    icon?: ReactNode;
    badge?: ReactNode;
};
export declare function tabPanelProps(idBase: string, activeId: string): {
    role: "tabpanel";
    id: string;
    'aria-labelledby': string;
    tabIndex: number;
};
export declare function TabPanel({ idBase, activeId, className, children }: {
    idBase: string;
    activeId: string;
    className?: string;
    children: ReactNode;
}): import("react/jsx-runtime").JSX.Element;
export declare function Tabs<T extends string>({ items, value, onChange, label, className, variant, idBase, onMore, panelPerTab, }: {
    items: ReadonlyArray<TabItem<T>>;
    value: T;
    onChange: (id: T) => void;
    label?: string;
    className?: string;
    variant?: TabsVariant;
    idBase?: string;
    onMore?: (id: T) => void;
    panelPerTab?: boolean;
}): import("react/jsx-runtime").JSX.Element;
export declare function SegmentedControl<T extends string>({ options, value, onChange, label, className, }: {
    options: ReadonlyArray<TabItem<T>>;
    value: T;
    onChange: (id: T) => void;
    label?: string;
    className?: string;
}): import("react/jsx-runtime").JSX.Element;

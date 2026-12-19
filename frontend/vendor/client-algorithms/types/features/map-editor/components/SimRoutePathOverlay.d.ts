export type EditPoint = {
    px: number;
    py: number;
    stationId?: string;
    name?: string;
    brokenAhead?: boolean;
};
export type SnapLine = {
    value: number;
    from: number;
    to: number;
    slack: number;
    label: string;
    kind: 'track' | 'point';
};
export type SnapSegment = {
    ax: number;
    ay: number;
    bx: number;
    by: number;
    label: string;
};
export type SnapTargets = {
    verticals: SnapLine[];
    horizontals: SnapLine[];
    segments: SnapSegment[];
};
type RoutePathOverlayProps = {
    points: EditPoint[];
    isOnField: (p: {
        x: number;
        y: number;
    }) => boolean;
    snapTargets: SnapTargets;
    bounds: {
        left: number;
        top: number;
        right: number;
        bottom: number;
    };
    onChange: (next: EditPoint[]) => void;
    vehicleSamples?: Array<{
        px: number;
        py: number;
    }>;
};
export declare function SimRoutePathOverlay({ points, isOnField, snapTargets, bounds, onChange, vehicleSamples, }: RoutePathOverlayProps): import("react/jsx-runtime").JSX.Element | null;
export {};

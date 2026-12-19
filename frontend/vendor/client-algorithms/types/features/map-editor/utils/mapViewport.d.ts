import type { FacilityObject } from '../types/facility';
export type MapWorldBounds = {
    worldW: number;
    worldH: number;
};
export declare function scrollViewportToMapCenter(viewport: HTMLDivElement | null, scaleX: number, scaleY: number, worldBounds?: MapWorldBounds): void;
export declare function scrollViewportToFacilitiesFocus(viewport: HTMLDivElement | null, scaleX: number, scaleY: number, facilities: FacilityObject[], worldBounds?: MapWorldBounds): void;
export declare function scrollViewportToWorldPoint(viewport: HTMLDivElement | null, scaleX: number, scaleY: number, worldX: number, worldY: number, worldBounds?: MapWorldBounds): void;
export declare function scrollViewportToMapOrigin(viewport: HTMLDivElement | null, scaleX: number, scaleY: number, worldBounds?: MapWorldBounds): void;
export declare function scrollViewportToTrajectoryMeters(viewport: HTMLDivElement | null, scaleX: number, scaleY: number, points: {
    positionMeters: {
        x: number;
        y: number;
    };
}[]): void;
export declare function scrollViewportToTrajectoryHead(viewport: HTMLDivElement | null, scaleX: number, scaleY: number, points: {
    positionMeters: {
        x: number;
        y: number;
    };
}[], headIndex: number | null): void;
export declare function scrollViewportToMapCenterMeters(viewport: HTMLDivElement | null, scaleX: number, scaleY: number, centerMeters: {
    x: number;
    y: number;
}): void;
export declare function scrollViewportAfterMapLoad(viewport: HTMLDivElement | null, scaleX: number, scaleY: number, facilities: FacilityObject[], mapCenterMeters: {
    x: number;
    y: number;
} | null, worldBounds?: MapWorldBounds): void;
export declare function preserveViewportWorldCenterOnScaleChange(viewport: HTMLDivElement | null, prevScaleX: number, prevScaleY: number, newScaleX: number, newScaleY: number, worldBounds?: MapWorldBounds): void;

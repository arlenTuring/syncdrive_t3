import type { FacilityType } from '../types/facility';
import type { MapWorldBounds } from './mapViewport';
export declare function computeViewportCenterPosition(viewport: HTMLDivElement | null, scaleX: number, scaleY: number, facilityType?: FacilityType, worldBounds?: MapWorldBounds): {
    x: number;
    y: number;
};

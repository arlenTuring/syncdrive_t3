import type { MapWorldBounds } from './mapViewport';
export declare function preserveViewportWorldPointAtClient(viewport: HTMLDivElement, prevScaleX: number, prevScaleY: number, newScaleX: number, newScaleY: number, clientX: number, clientY: number, worldBounds?: MapWorldBounds): void;
export declare function isCanvasZoomWheelEvent(e: WheelEvent): boolean;
export declare function isMouseWheelNotchEvent(e: WheelEvent): boolean;

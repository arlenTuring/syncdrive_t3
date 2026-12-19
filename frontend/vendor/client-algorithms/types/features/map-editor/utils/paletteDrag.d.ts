import { type AreaPaletteItem, type BasemapPaletteItem, type FacilityPaletteItem, type PaletteItem, type TrackGenPaletteItem } from '../constants/palette';
export declare const PALETTE_DRAG_MIME = "application/x-syncdrive-palette-item";
export declare function isAreaPaletteItem(item: PaletteItem): item is AreaPaletteItem;
export declare function isBasemapPaletteItem(item: PaletteItem): item is BasemapPaletteItem;
export declare function isTrackGenPaletteItem(item: PaletteItem): item is TrackGenPaletteItem;
export declare function isMapCanvasPaletteItem(item: PaletteItem): item is AreaPaletteItem | BasemapPaletteItem | TrackGenPaletteItem;
export declare function encodePaletteDragItem(item: PaletteItem): string;
export declare function decodePaletteDragItem(raw: string): PaletteItem | null;
export type { FacilityPaletteItem, PaletteItem };

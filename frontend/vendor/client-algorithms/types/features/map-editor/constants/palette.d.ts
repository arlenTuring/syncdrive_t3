import type { FacilityName, FacilityType } from '../types/facility';
export interface FacilityPaletteItem {
    label: string;
    type: FacilityType;
    name: FacilityName;
    hint: string;
}
export interface AreaPaletteItem {
    label: string;
    type: 'Area';
    hint: string;
}
export interface BasemapPaletteItem {
    label: string;
    type: 'Basemap';
    hint: string;
}
export interface TrackGenPaletteItem {
    label: string;
    type: 'TrackGen';
    hint: string;
}
export type PaletteItem = FacilityPaletteItem | AreaPaletteItem | BasemapPaletteItem | TrackGenPaletteItem;
export declare const AREA_PALETTE_ITEM: AreaPaletteItem;
export declare const BASEMAP_PALETTE_ITEM: BasemapPaletteItem;
export declare const TRACKGEN_PALETTE_ITEM: TrackGenPaletteItem;
export declare const FACILITY_PALETTE_ITEMS: readonly FacilityPaletteItem[];
export declare const PALETTE_ITEMS: readonly FacilityPaletteItem[];

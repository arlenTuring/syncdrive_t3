import type { OpenDriveBounds, OpenDrivePlan } from '../opendrive';
import { type BasemapWorldBounds } from './basemapGrid';
import { type BasemapCellNode, BASEMAP_CELL_TREE_KEY, parseBasemapCellTree } from './basemapCellTree';
import { BASEMAP_PARTITION_KEY, parseBasemapPartition } from './basemapPartition';
export declare const BASEMAP_PREVIEW_URL_KEY = "basemapPreviewUrl";
export declare const BASEMAP_FILE_NAME_KEY = "basemapFileName";
export declare const BASEMAP_SOURCE_TYPE_KEY = "basemapSourceType";
export declare const BASEMAP_XODR_CONTENT_KEY = "basemapXodrContent";
export declare const BASEMAP_WORLD_BOUNDS_KEY = "basemapWorldBounds";
export declare const BASEMAP_OPACITY_KEY = "basemapOpacity";
export declare const BASEMAP_ABOVE_AREAS_KEY = "basemapAboveAreas";
export declare const MAP_BASEMAP_Z_BELOW_BASE = 1;
export declare const MAP_BASEMAP_Z_ABOVE_BASE = 5000;
export declare const MAP_BASEMAP_SELECTED_Z_BOOST = 10000;
export type BasemapSourceType = 'image' | 'xodr';
export type BasemapFileSelection = {
    kind: 'image';
    file: File;
    previewUrl: string;
} | {
    kind: 'xodr';
    file: File;
    content: string;
    rotationDeg?: number;
};
export declare function getBasemapSourceType(parameters: Record<string, unknown> | undefined): BasemapSourceType | null;
export declare function getBasemapPreviewUrl(parameters: Record<string, unknown> | undefined): string | null;
export declare function getBasemapFileName(parameters: Record<string, unknown> | undefined): string | null;
export declare function getBasemapXodrContent(parameters: Record<string, unknown> | undefined): string | null;
export declare function getBasemapOpacity(parameters: Record<string, unknown> | undefined): number;
export declare function isBasemapAboveAreas(parameters: Record<string, unknown> | undefined): boolean;
export declare function partitionMapBasemaps<T extends {
    parameters?: Record<string, unknown>;
}>(basemaps: T[]): {
    below: T[];
    above: T[];
};
export declare function parseBasemapOpenDrivePlan(parameters: Record<string, unknown> | undefined): OpenDrivePlan | null;
export declare function getBasemapWorldBounds(parameters: Record<string, unknown> | undefined, layout: {
    wPx: number;
    hPx: number;
}, xodrPlan: OpenDrivePlan | null): BasemapWorldBounds;
export declare function setBasemapWorldBoundsPatch(bounds: BasemapWorldBounds): Record<string, unknown>;
export declare function openDriveSpanM(bounds: OpenDriveBounds): {
    w: number;
    h: number;
};
export declare function defaultBasemapParameters(): Record<string, unknown>;
export { BASEMAP_CELL_TREE_KEY, parseBasemapCellTree, BASEMAP_PARTITION_KEY, parseBasemapPartition };
export type { BasemapCellNode };

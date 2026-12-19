import { type BasemapWorldBounds } from './basemapGrid';
export type BasemapPartitionCell = {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    locked: boolean;
};
export type BasemapNormRect = {
    x: number;
    y: number;
    w: number;
    h: number;
};
export type BasemapPartition = {
    cells: BasemapPartitionCell[];
    pinnedRects?: Record<string, BasemapNormRect>;
    cutsConfirmed?: boolean;
    cellWorldBounds?: Record<string, BasemapWorldBounds>;
};
export type BasemapCellPxRect = {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    locked: boolean;
};
export type BasemapSharedDivider = {
    id: string;
    axis: 'row' | 'col';
    x: number;
    y: number;
    length: number;
    cellAId: string;
    cellBId: string;
};
export type BasemapLockedResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export declare const BASEMAP_PARTITION_KEY = "basemapPartition";
export declare function resetBasemapPartitionIdCounter(n?: number): void;
export declare function isBasemapPartitionConfirmed(partition: BasemapPartition): boolean;
export declare function getBasemapCellNormRect(partition: BasemapPartition, cell: BasemapPartitionCell): BasemapNormRect;
export declare function createDefaultBasemapPartition(): BasemapPartition;
export declare function partitionFromCellTree(parameters: Record<string, unknown> | undefined, widthPx: number, heightPx: number): BasemapPartition;
export declare function parseBasemapPartition(parameters: Record<string, unknown> | undefined, widthPx: number, heightPx: number): BasemapPartition;
export declare function partitionCellsToPx(partition: BasemapPartition, widthPx: number, heightPx: number): BasemapCellPxRect[];
export declare function clientToBasemapLocalPx(rootEl: HTMLElement, clientX: number, clientY: number, widthPx: number, heightPx: number): {
    x: number;
    y: number;
};
export declare function hitBasemapPartitionCellAt(partition: BasemapPartition, widthPx: number, heightPx: number, localX: number, localY: number): string | null;
export declare function splitBasemapPartitionCell(partition: BasemapPartition, cellId: string, axis: 'row' | 'col'): {
    partition: BasemapPartition;
    newCellIds: [string, string];
} | null;
export declare function confirmBasemapPartitionCuts(partition: BasemapPartition): BasemapPartition | null;
export declare function reopenBasemapPartitionCuts(partition: BasemapPartition): BasemapPartition | null;
export declare function lockBasemapPartitionCell(partition: BasemapPartition, cellId: string): BasemapPartition | null;
export declare function unlockBasemapPartitionCell(partition: BasemapPartition, cellId: string): BasemapPartition | null;
export declare function collectSharedPartitionDividers(partition: BasemapPartition, widthPx: number, heightPx: number): BasemapSharedDivider[];
export declare function adjustSharedPartitionDivider(partition: BasemapPartition, divider: BasemapSharedDivider, localX: number, localY: number, widthPx: number, heightPx: number): BasemapPartition | null;
export declare function resizeBasemapLockedCellFromOrigin(partition: BasemapPartition, cellId: string, handle: BasemapLockedResizeHandle, originRect: BasemapNormRect, totalDxNorm: number, totalDyNorm: number): BasemapPartition | null;
export declare function resizeBasemapLockedCell(partition: BasemapPartition, cellId: string, handle: BasemapLockedResizeHandle, dxNorm: number, dyNorm: number): BasemapPartition | null;
export declare function getBasemapPartitionCell(partition: BasemapPartition, cellId: string): BasemapPartitionCell | null;

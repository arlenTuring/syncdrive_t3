import type { BasemapWorldBounds } from './basemapGrid';
import type { BasemapNormRect, BasemapPartition } from './basemapPartition';
export declare function normRectToWorldBounds(rect: BasemapNormRect, parent: BasemapWorldBounds): BasemapWorldBounds;
export declare function attachPartitionCellWorldBounds(partition: BasemapPartition, parentWorldBounds: BasemapWorldBounds): BasemapPartition;
export declare function getPartitionCellWorldBounds(partition: BasemapPartition, cellId: string, parentWorldBounds: BasemapWorldBounds): BasemapWorldBounds | null;
export declare function isPartitionCellWorldBoundsMap(v: unknown): v is Record<string, BasemapWorldBounds>;

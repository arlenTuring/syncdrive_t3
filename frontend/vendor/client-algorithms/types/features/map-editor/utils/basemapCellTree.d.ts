export type BasemapCellLeaf = {
    kind: 'leaf';
    id: string;
};
export type BasemapCellSplit = {
    kind: 'split';
    id: string;
    axis: 'row' | 'col';
    ratio: number;
    a: BasemapCellNode;
    b: BasemapCellNode;
};
export type BasemapCellNode = BasemapCellLeaf | BasemapCellSplit;
export type BasemapCellRect = {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
};
export type BasemapSplitDivider = {
    splitId: string;
    axis: 'row' | 'col';
    x: number;
    y: number;
    length: number;
};
export declare const BASEMAP_CELL_TREE_KEY = "basemapCellTree";
export declare function resetBasemapCellIdCounter(n?: number): void;
export declare function createDefaultBasemapCellTree(): BasemapCellLeaf;
export declare function parseBasemapCellTree(parameters: Record<string, unknown> | undefined): BasemapCellNode;
export declare function findBasemapCellNode(node: BasemapCellNode, cellId: string): BasemapCellNode | null;
export declare function findParentSplitOfLeaf(node: BasemapCellNode, leafId: string, parent?: BasemapCellSplit | null): BasemapCellSplit | null;
export declare function collectBasemapLeafRects(node: BasemapCellNode, bounds: {
    x: number;
    y: number;
    w: number;
    h: number;
}): BasemapCellRect[];
export declare function collectBasemapSplitDividers(node: BasemapCellNode, bounds: {
    x: number;
    y: number;
    w: number;
    h: number;
}): BasemapSplitDivider[];
export declare function splitBasemapCell(tree: BasemapCellNode, leafId: string, axis: 'row' | 'col'): {
    tree: BasemapCellNode;
    newLeafIds: [string, string];
} | null;
export declare function setBasemapSplitRatio(tree: BasemapCellNode, splitId: string, ratio: number): BasemapCellNode | null;
export declare function ratioFromDividerDrag(divider: BasemapSplitDivider, bounds: {
    x: number;
    y: number;
    w: number;
    h: number;
}, clientLocalX: number, clientLocalY: number): number;
export declare function hitBasemapLeafAt(tree: BasemapCellNode, widthPx: number, heightPx: number, localX: number, localY: number): string | null;
export declare function getSplitBounds(tree: BasemapCellNode, splitId: string, widthPx: number, heightPx: number): {
    x: number;
    y: number;
    w: number;
    h: number;
} | null;

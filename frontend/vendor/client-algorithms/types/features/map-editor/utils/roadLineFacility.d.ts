export declare const ROAD_LINE_STYLE_KEY = "roadLineStyle";
export declare const ROAD_LINE_WIDTH_PX_KEY = "roadLineWidthPx";
export declare const ROAD_LINE_COLOR_KEY = "roadLineColor";
export type RoadLineStyle = 'singleSolid' | 'doubleSolid' | 'dotted' | 'dashed' | 'dashedArrows' | 'continuousArrows';
export declare const ROAD_LINE_STYLES: readonly {
    value: RoadLineStyle;
    label: string;
}[];
export declare const DEFAULT_ROAD_LINE_STYLE: RoadLineStyle;
export declare const DEFAULT_ROAD_LINE_WIDTH_PX = 4;
export declare const DEFAULT_ROAD_LINE_COLOR = "#ffffff";
export declare function parseRoadLineStyle(raw: unknown): RoadLineStyle;
export declare function parseRoadLineWidthPx(raw: unknown): number;
export declare function parseRoadLineColor(raw: unknown): string;
export declare function resolveRoadLineAreaHeightPx(heightPx: number, strokeWidthPx: number): number;
export declare function defaultRoadLineParameters(): Record<string, unknown>;

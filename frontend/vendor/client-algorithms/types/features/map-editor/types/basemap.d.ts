export interface MapBasemapLayout {
    xPx: number;
    yPx: number;
    wPx: number;
    hPx: number;
}
export interface MapBasemapObject {
    id: string;
    customName: string;
    layout: MapBasemapLayout;
    parameters?: Record<string, unknown>;
}
export declare function createBlankBasemap(id: string, mapPointPx: {
    x: number;
    y: number;
}, sizePx?: {
    w: number;
    h: number;
}): MapBasemapObject;

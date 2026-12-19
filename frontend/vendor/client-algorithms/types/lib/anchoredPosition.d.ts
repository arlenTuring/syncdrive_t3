export interface AnchoredPosition {
    top: number;
    left: number;
    placement: 'bottom' | 'top';
}
export declare function computeAnchoredPosition(anchor: {
    top: number;
    bottom: number;
    left: number;
    right: number;
}, panel: {
    width: number;
    height: number;
}, viewport: {
    width: number;
    height: number;
}, align: 'start' | 'end', offset?: number): AnchoredPosition;

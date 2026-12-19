import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
import { type CrossHandleKey } from './trackShapes';
export declare const CROSS_PORTAL_KEYS: CrossHandleKey[];
export type CrossPortalKey = CrossHandleKey;
export declare const CROSS_PORTAL_UI_ORDER: readonly CrossPortalKey[];
type CrossPortalPing = {
    facilityId: string;
    key: CrossPortalKey;
    seq: number;
};
export declare function pingCrossPortal(facilityId: string, key: CrossPortalKey): void;
export declare function getCrossPortalPing(): CrossPortalPing | null;
export declare function subscribeCrossPortalPing(listener: () => void): () => void;
export type CrossPortalState = {
    waypointCode: string;
    alias?: string;
    xM: number | null;
    yM: number | null;
};
export type CrossPortals = Record<CrossPortalKey, CrossPortalState>;
export declare const CROSS_PORTALS_KEY = "crossTrackPortals";
export declare const CROSS_ROUTES_KEY = "crossTrackRoutes";
export declare const CROSS_SHOW_PORTAL_LABELS_KEY = "crossShowPortalLabels";
export declare function getCrossShowPortalLabels(facility: FacilityObject): boolean;
export declare const CROSS_ROUTE_KEYS: readonly ["straightTop", "straightBottom", "diagDown", "diagUp"];
export type CrossRouteKey = (typeof CROSS_ROUTE_KEYS)[number];
export declare const CROSS_ROUTE_ENDS: Record<CrossRouteKey, [CrossPortalKey, CrossPortalKey]>;
export type CrossRouteDirection = 'off' | 'both' | 'forward' | 'reverse';
export declare const CROSS_ROUTE_DIRECTIONS: readonly CrossRouteDirection[];
export type CrossRoutes = Record<CrossRouteKey, CrossRouteDirection>;
export declare const DEFAULT_CROSS_ROUTES: CrossRoutes;
export declare function defaultCrossPortalCode(facilityId: string, key: CrossPortalKey): string;
export declare const CROSS_PORTAL_TOPOLOGY_ID_PREFIX = "xcwp:";
export declare function crossPortalTopologyNodeId(facilityId: string, key: CrossPortalKey): string;
export declare function parseCrossPortalTopologyNodeId(nodeId: string): {
    facilityId: string;
    key: CrossPortalKey;
} | null;
export declare function resolveCrossPortalDisplayName(portal: CrossPortalState): string;
export declare function getCrossPortals(facility: FacilityObject): CrossPortals;
export declare function getCrossRoutes(facility: FacilityObject): CrossRoutes;
export declare function patchCrossPortal(facility: FacilityObject, key: CrossPortalKey, patch: Partial<CrossPortalState>): Record<string, unknown>;
export declare function patchCrossRoute(facility: FacilityObject, key: CrossRouteKey, direction: CrossRouteDirection): Record<string, unknown>;
export declare const CROSS_PORTAL_NEAR_PX = 30;
export declare const CROSS_PORTAL_FIELD_SLACK_M = 15;
export declare function neighbourEndField(facility: FacilityObject, area: MapAreaObject, handle: {
    x: number;
    y: number;
}, estimate: {
    xM: number;
    yM: number;
}): {
    xM: number;
    yM: number;
} | null;
export declare function resolveCrossPortalFields(facility: FacilityObject, area: MapAreaObject | null | undefined): Record<CrossPortalKey, {
    xM: number | null;
    yM: number | null;
    auto: boolean;
}>;
export declare const CROSS_DIAG_STROKE_DOWN_KEY = "crossDiagStrokeColorDown";
export declare const CROSS_DIAG_STROKE_UP_KEY = "crossDiagStrokeColorUp";
export declare const DEFAULT_CROSS_DIAG_STROKE_DOWN = "#86efac";
export declare const DEFAULT_CROSS_DIAG_STROKE_UP = "#fbbf24";
export declare function getCrossDiagStrokeColors(f: FacilityObject): {
    down: string;
    up: string;
};
export {};

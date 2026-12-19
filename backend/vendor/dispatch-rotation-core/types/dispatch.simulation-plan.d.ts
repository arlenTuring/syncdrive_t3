import type { PlannedDispatch } from './dispatch.plan';
export type SimulationMapDocument = Record<string, unknown>;
export type SimulationReadiness = {
    simulatable: boolean;
    blockingReasons: string[];
    warnings: string[];
};
export declare function stableStringify(value: unknown): string;
export declare function contentDigest(value: unknown): string;
export declare function readShiftMapReference(body: Record<string, unknown>): {
    mapId: string | null;
    selectedRouteIds: string[];
};
export declare function mapStationIds(doc: SimulationMapDocument): Set<string>;
export declare function mapRouteIds(doc: SimulationMapDocument): Set<string>;
export declare function assessSimulationReadiness(input: {
    hasSchedulePlan: boolean;
    publishBlockReason: string | null;
    mapId: string | null;
    mapDocument: SimulationMapDocument | null;
    mapLookupError: string | null;
    selectedRouteIds: string[];
    planned: PlannedDispatch[];
    skipped: Array<{
        tripCode: string;
        reason: string;
    }>;
    resolveFacility: (facilityId: string) => boolean;
    generatedAt: string | null;
    mapUpdatedAt: string | null;
}): SimulationReadiness & {
    unresolvedStations: string[];
    unresolvedFacilities: string[];
    missingRoutes: string[];
};
export declare function planDigestOf(planned: PlannedDispatch[]): string;
export declare function planVersionOf(planned: PlannedDispatch[]): string;

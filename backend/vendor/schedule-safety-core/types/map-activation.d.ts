export type ActivationIssueCode = 'ROUTE_MISSING' | 'STATION_MISSING' | 'ROUTE_STATIONS_CHANGED' | 'NO_ROUTES' | 'NO_STATIONS';
export type ActivationIssue = {
    code: ActivationIssueCode;
    message: string;
};
export type ActivationCheckResult = {
    mapId: string;
    displayName: string | null;
    alreadyActive: boolean;
    currentActive: {
        mapId: string;
        displayName: string | null;
    };
    routeCount: number;
    stationCount: number;
    deployedShift: {
        shiftId: string;
        shiftName: string;
    } | null;
    blockers: ActivationIssue[];
    warnings: ActivationIssue[];
    canActivate: boolean;
};
export type CandidateMap = {
    mapId: string;
    displayName: string | null;
    routes: Array<{
        routeId: string;
        displayName?: string;
        stationIds: string[];
    }>;
    stationIds: ReadonlySet<string>;
};
export type DeployedShiftInput = {
    shiftId: string;
    shiftName: string;
    body: Record<string, unknown>;
} | null;
export declare function mapDocumentRoutes(mapDocument: Record<string, unknown> | null | undefined): CandidateMap['routes'];
export declare function checkMapActivation(args: {
    candidate: CandidateMap;
    currentActive: {
        mapId: string;
        displayName: string | null;
    };
    deployedShift: DeployedShiftInput;
}): ActivationCheckResult;

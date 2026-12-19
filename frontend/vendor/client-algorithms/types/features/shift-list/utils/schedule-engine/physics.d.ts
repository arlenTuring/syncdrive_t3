import type { ShiftScheduleSelectedRoute, ShiftScheduleStationDwell } from '../../types/create';
export declare const SHIFT_SCHEDULE_DEFAULT_SWITCH_BUFFER_SECONDS = 0;
export declare const SHIFT_SCHEDULE_DEFAULT_DWELL_SLACK_SECONDS = 0;
export declare const SHIFT_SCHEDULE_CLOCK_ALIGN_SECONDS = 10;
export declare const SHIFT_SCHEDULE_DEFAULT_RECOVERY_TIME_SECONDS = 30;
export declare const SHIFT_SCHEDULE_DEFAULT_COLLISION_PROTECTION_SECONDS = 30;
export declare function normalizeSwitchBufferAfterSeconds(raw: unknown): number;
export declare function normalizeDwellSlackSeconds(raw: unknown): number;
export declare function normalizeMinimumRecoveryTimeSeconds(raw: unknown): number;
export declare function normalizeCollisionProtectionSeconds(raw: unknown): number;
export declare function applyDwellSlackSeconds(dwellSeconds: number, slackSeconds: number): number;
export declare function resolveStationDwellMode(dwell: Pick<ShiftScheduleStationDwell, 'dwellMode'>): NonNullable<ShiftScheduleStationDwell['dwellMode']> | 'seconds';
export declare function stationDwellSkipsSlack(dwell: ShiftScheduleStationDwell): boolean;
export declare function applyStationDwellWithSlack(dwell: ShiftScheduleStationDwell, dwellSlackSeconds: number, index?: number): number;
export declare function snapUpToClockAlignSeconds(seconds: number, gridSeconds?: number): number;
export declare function snapDownToClockAlignSeconds(seconds: number, gridSeconds?: number): number;
export declare function isClockAlignedSeconds(seconds: number, gridSeconds?: number): boolean;
export declare const STATION_ARRIVAL_MAX_AVG_STRETCH = 1.3;
export declare function sortSelectedRoutesByExecutionOrder(routes: ShiftScheduleSelectedRoute[]): ShiftScheduleSelectedRoute[];
export declare function sumStationDwellSeconds(dwells: ShiftScheduleStationDwell[]): number | null;
export declare function sumStationDwellSecondsWithSlack(dwells: ShiftScheduleStationDwell[], dwellSlackSeconds: number): number | null;
export declare function resolveRouteOriginStationId(route: Pick<ShiftScheduleSelectedRoute, 'stationIds' | 'stationDwells'>): string | null;
export declare function resolveRouteTerminalStationId(route: Pick<ShiftScheduleSelectedRoute, 'stationIds' | 'stationDwells'>): string | null;
export declare function routesShareTurnaroundStation(previousRoute: Pick<ShiftScheduleSelectedRoute, 'stationIds' | 'stationDwells'>, nextRoute: Pick<ShiftScheduleSelectedRoute, 'stationIds' | 'stationDwells'>): boolean;
export declare function isStationDwellRequired(dwell: ShiftScheduleStationDwell): boolean;
export declare function resolveStationDwellListRole(dwell: ShiftScheduleStationDwell, index: number): 'origin' | 'pass_through' | 'editable';
export declare function formatStationDwellRoleLabel(role: ReturnType<typeof resolveStationDwellListRole>): string;
export declare function isStationDwellEntryComplete(dwell: ShiftScheduleStationDwell): boolean;
export declare function areStationDwellsComplete(dwells: ShiftScheduleStationDwell[]): boolean;
export declare function resolveRouteCycleSeconds(travelSeconds: number | null, dwells: ShiftScheduleStationDwell[], dwellSlackSeconds?: number): number | null;
export declare function resolveRouteMinTurnaroundBudgetSeconds(route: ShiftScheduleSelectedRoute, minimumRecoveryTimeSeconds: number): number | null;
export declare function isMainlineRouteWithinTurnaroundLimit(route: ShiftScheduleSelectedRoute, turnaroundLimitSeconds: number | null, minimumRecoveryTimeSeconds?: number): boolean;
export declare function resolveNextRouteInExecutionOrder(routes: ShiftScheduleSelectedRoute[], routeId: string): ShiftScheduleSelectedRoute | null;
export declare function resolvePassengerRouteOccupancy(route: ShiftScheduleSelectedRoute): {
    travelSeconds: number;
    dwellSeconds: number;
    occupancySeconds: number;
    minOccupancySeconds: number;
} | null;
export declare function resolveStationAlignedMinTravelSeconds(route: ShiftScheduleSelectedRoute): number | null;
export declare function resolveOccupancyClampedToTravelBounds(route: ShiftScheduleSelectedRoute, targetSeconds: number): number | null;
export declare function shouldIncludeRecoveryForRouteSwitch(args: {
    previousRoute: Pick<ShiftScheduleSelectedRoute, 'routeId' | 'executionOrder'>;
    nextRoute: Pick<ShiftScheduleSelectedRoute, 'routeId' | 'executionOrder'>;
    rotationRoutes: Array<Pick<ShiftScheduleSelectedRoute, 'routeId' | 'executionOrder'>>;
}): boolean;
export declare function resolveInterTripGapSeconds(args: {
    minimumRecoveryTimeSeconds: number;
    previousRouteSwitchBufferSeconds?: number | null;
    isRouteSwitch: boolean;
    includeRecovery?: boolean;
    previousRoute?: Pick<ShiftScheduleSelectedRoute, 'stationIds' | 'stationDwells'>;
    nextRoute?: Pick<ShiftScheduleSelectedRoute, 'stationIds' | 'stationDwells'>;
}): number;
export declare function resolveFleetPhysicalHeadwayFloorSeconds(route: ShiftScheduleSelectedRoute, scheduleRowCount: number): number;
export declare function resolveRouteRotationMinSeconds(routes: ShiftScheduleSelectedRoute[]): number | null;
export declare function buildRouteGroupsParamsFingerprint(input: {
    minimumRecoveryTimeSeconds: number | null;
    collisionProtectionSeconds?: number | null;
    selectedRoutes: ShiftScheduleSelectedRoute[];
    routeRelationGraph?: {
        nodes: Array<{
            instanceId: string;
            x: number;
            y: number;
        }>;
        links: Array<{
            id: string;
            fromInstanceId: string;
            toInstanceId: string;
            nextKind?: 'priority' | 'secondary' | 'primary' | 'backup';
        }>;
    } | null;
    throughStartStationIds?: string[];
    throughEndStationIds?: string[];
    throughAnchors?: {
        startStationIds?: string[];
        endStationIds?: string[];
        startInstanceIds?: string[];
        endInstanceIds?: string[];
    };
}): string;

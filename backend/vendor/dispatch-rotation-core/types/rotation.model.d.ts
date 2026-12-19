export type PlanTaskKind = 'passenger' | 'movement' | 'maintenance';
export type PlanTask = {
    order_id: string;
    trip_code: string;
    vehicle_code: string | null;
    timeline_row: number;
    depart_at: number;
    arrive_at: number | null;
    kind: PlanTaskKind;
    origin: string;
    destination: string;
    maintenance?: {
        maintenance_task_type?: string;
    } | null;
    stops?: readonly PlanStop[];
};
export type PlanStop = {
    name: string;
    arriveAt: number | null;
    departAt: number | null;
};
export type RotationMode = 'confirm' | 'auto';
export type RotationRules = {
    intervalKm: number;
    takeoverRows: number[];
    windowStart: string;
    windowEnd: string;
    mode: RotationMode;
    reportBy: string;
};
export declare const DEFAULT_ROTATION_RULES: RotationRules;
export type HoldState = 'available' | 'reserved' | 'overhaul';
export type FleetCar = {
    code: string;
    row: number;
    onLine: boolean;
    currentKm: number;
    lastRotationKm: number;
    batteryPct: number | null;
    restSince: number | null;
    hold: HoldState;
    rotatedOutAt?: number | null;
};
export declare const HOLD_LABEL: Record<HoldState, string>;
export declare function nextRotationKm(car: FleetCar, rules: RotationRules): number;
export declare function onTakeoverRow(car: FleetCar, rules: RotationRules): boolean;
export declare function isDue(car: FleetCar, rules: RotationRules): boolean;
export declare function rotationQueue(cars: readonly FleetCar[], rules: RotationRules): FleetCar[];
export declare function takeoverBlockers(car: FleetCar, rules: RotationRules, dayStart: number): string[];
export declare function takeoverCandidates(args: {
    cars: readonly FleetCar[];
    rules: RotationRules;
    dayStart: number;
}): FleetCar[];
type HourLoad = {
    hour: number;
    startAt: number;
    departures: number;
};
export declare function zoneLabel(task: PlanTask): string;
export type SwapWindow = {
    id: string;
    type: 'yard' | 'platform';
    row: number;
    location: string;
    zone: string;
    readyAt: number;
    next: PlanTask;
    endOfDay: boolean;
    meetAt: string;
    skippedService: string[];
    cancelled: PlanTask[];
    hourDepartures: number;
    slackMs: number;
    moveInMs: number;
    moveInEstimated: boolean;
    takeoverDepartAt: number;
    outAt?: number;
    entry?: boolean;
    park?: ParkSwap;
};
export type ParkSwap = {
    slot: string;
    spareSlot: string;
    tempSlot: string;
    legs: ParkLeg[];
};
export type ParkLeg = {
    key: 'in' | 'out' | 'final';
    from: string;
    to: string;
    departAt: number;
    ms: number;
    estimated: boolean;
    hops: MoveHop[];
};
export declare function travelEdges(tasks: readonly PlanTask[]): Map<string, Map<string, number>>;
export type MoveHop = {
    from: string;
    to: string;
    ms: number;
};
export declare function movePath(edges: Map<string, Map<string, number>>, from: string, to: string, fallbackMs: number): {
    ms: number;
    estimated: boolean;
    hops: MoveHop[];
};
export declare function shuntConflict(args: {
    tasks: readonly PlanTask[];
    ignoreRows: ReadonlySet<number>;
    ignore: ReadonlySet<string>;
    hops: readonly MoveHop[];
    departAt: number;
    holdUntil?: number;
}): string | null;
export declare function rowPositionAt(tasks: readonly PlanTask[], row: number, at: number): {
    location: string | null;
    moving: boolean;
    headingTo: string | null;
};
export declare function rowLocationAt(tasks: readonly PlanTask[], row: number, at: number): string | null;
export declare function findSwapWindows(args: {
    tasks: readonly PlanTask[];
    row: number;
    takeoverRow: number;
    dayStart: number;
    notBefore: number;
    allowDepart?: (at: number) => boolean;
    parkRange?: [number, number];
    busy?: ReadonlyArray<[number, number]>;
    nextTasks?: readonly PlanTask[];
}): SwapWindow[];
export declare function parkSwapWindow(args: {
    tasks: readonly PlanTask[];
    row: number;
    takeoverRow: number;
    range: [number, number];
    notBefore: number;
    edges: Map<string, Map<string, number>>;
    load: HourLoad[];
    dayStart: number;
    busy?: ReadonlyArray<[number, number]>;
    nextTasks?: readonly PlanTask[];
}): SwapWindow | null;
export type ChangeKind = 'add' | 'cancel' | 'reassign';
export type ShuntChange = {
    key: string;
    at: number;
    kind: ChangeKind;
    taskKind: PlanTaskKind;
    tripCode: string | null;
    route: string;
    before: string | null;
    after: string | null;
    estimated?: boolean;
    durationMs?: number;
};
export type ShuntOrder = {
    code: string;
    outgoing: string;
    incoming: string;
    window: SwapWindow;
    changes: ShuntChange[];
    context: PlanTask[];
    counts: {
        add: number;
        cancel: number;
        reassign: number;
        passenger: number;
        unaffected: number;
    };
};
export declare function buildShuntOrder(args: {
    tasks: readonly PlanTask[];
    outgoing: FleetCar;
    incoming: FleetCar;
    window: SwapWindow;
}): ShuntOrder;
export declare function rowStateAt(tasks: readonly PlanTask[], row: number, at: number): string;
export declare function inTimeRange(at: number, start: string, end: string): boolean;
export declare function noWindowReason(tasks: readonly PlanTask[], row: number, rules: RotationRules): string;
export type DailyReport = {
    orders: ShuntOrder[];
    blocked: {
        code: string;
        reason: string;
    }[];
};
export declare function ruleRange(rules: RotationRules, dayStart: number): [number, number];
export declare const ROTATION_RESOURCE_BUFFER_MS: number;
export declare function orderSpan(order: ShuntOrder): [number, number];
export declare function buildDailyReport(args: {
    tasks: readonly PlanTask[];
    cars: readonly FleetCar[];
    rules: RotationRules;
    now: number;
    dayStart: number;
    notBefore: number;
    keep?: readonly {
        order: ShuntOrder;
        status: string;
    }[];
    nextTasks?: readonly PlanTask[];
}): DailyReport;
export {};

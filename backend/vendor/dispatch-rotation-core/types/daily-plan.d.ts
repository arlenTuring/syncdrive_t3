export type DailyPlanTrip = {
    id: string;
    code: string;
    classification: 'passenger';
    start: number | null;
    end: number | null;
};
export type DailyPlanTask = {
    id: string;
    code: string;
    classification: 'passenger' | 'movement' | 'maintenance';
    start: number | null;
    end: number | null;
    vehicle_code: string | null;
    task_type: string | null;
};
export type DailyPlanAdoptionVia = 'deploy' | 'simulator' | 'auto_deployed' | 'manual';
export type DailyPlanAdoption = {
    task_snapshot_version?: 2;
    operating_day: string;
    shift_id: string;
    shift_name: string;
    shift_version: string | null;
    shift_updated_at: number | null;
    plan_digest: string;
    plan_version?: string;
    load_digest: string | null;
    tasks: DailyPlanTask[];
    passenger_trips: DailyPlanTrip[];
    counts: {
        passenger: number;
        movement: number;
        maintenance: number;
        skipped: number;
    };
    adopted_at: number;
    adopted_via: DailyPlanAdoptionVia;
    adopted_by: string | null;
    history: Array<{
        shift_id: string;
        shift_name: string;
        plan_digest: string;
        passenger: number;
        adopted_at: number;
        adopted_via: DailyPlanAdoptionVia;
        replaced_at: number;
    }>;
};
export declare function tripsInWindow(adoption: DailyPlanAdoption, start: number, end: number): DailyPlanTrip[];
export declare const DAILY_PLAN_PAYLOAD_KEYS: {
    readonly operatingDay: "operating_day";
    readonly shiftId: "plan_shift_id";
    readonly planDigest: "plan_digest";
    readonly planVersion: "plan_version";
    readonly tripCode: "plan_trip_code";
    readonly blockId: "plan_block_id";
};
export declare function dailyPlanSettingKey(day: string): string;
export declare function dailyPlanCounts(planned: ReadonlyArray<{
    tripCode: string;
    kind: string;
}>, scheduleTrips: ReadonlyArray<{
    trip_code: string;
    task_type: string;
}>): {
    passenger: number;
    movement: number;
    maintenance: number;
};
export declare function buildAdoption(args: {
    operatingDay: string;
    shift: {
        id: string;
        name: string;
        version: string | null;
        updatedAt: number | null;
    };
    planDigest: string;
    planVersion: string;
    loadDigest: string | null;
    planned: Array<{
        tripCode: string;
        kind: 'passenger' | 'movement' | 'maintenance';
        departAt: number;
        arriveAt: number;
        vehicleCode?: string | null;
        taskType?: string | null;
    }>;
    scheduleTrips: Array<{
        trip_code: string;
        task_type: string;
        start?: number | null;
        end?: number | null;
    }>;
    skipped: number;
    via: DailyPlanAdoptionVia;
    by: string | null;
    now: number;
    previous: DailyPlanAdoption | null;
}): DailyPlanAdoption;
export declare function describeSwitch(previous: DailyPlanAdoption | null, next: DailyPlanAdoption): {
    changed: boolean;
    kind: "new";
    message: string;
    previous?: undefined;
} | {
    changed: boolean;
    kind: "same";
    message: string;
    previous?: undefined;
} | {
    changed: boolean;
    kind: "revised" | "replaced";
    message: string;
    previous: {
        shift_id: string;
        shift_name: string;
        plan_digest: string;
        passenger: number;
    };
};
export type DailyPlanOrderRow = {
    orderId: string;
    tripCode: string;
    status: string;
    planDigest: string | null;
    planVersion?: string | null;
    closedReason: string | null;
    completedAt: number | null;
    delayMinutes: number;
};
export type ShiftCenterSummary = {
    state: 'ok' | 'no_plan' | 'incomplete';
    message: string | null;
    operating_day: string;
    operating_now: number;
    total_shifts: number | null;
    completed_shifts: number | null;
    delayed_shifts: number | null;
    achievement_pct: number;
    achievement_line: string;
    remaining_shifts: number | null;
    remaining_line: string;
    unachieved: {
        faulted: number;
        cancelled: number;
        in_progress: number;
        pending: number;
        not_run_overdue: number;
        not_due: number;
    } | null;
    unachieved_line: string;
    other_version_orders: number;
    shift_name: string | null;
    plan: {
        shift_id: string;
        plan_digest: string;
        adopted_at: number;
        adopted_via: DailyPlanAdoptionVia;
    } | null;
    range?: {
        start: number;
        end: number;
        start_time: string;
        timezone: string;
    };
    trips?: Array<DailyPlanTrip & {
        operating_day: string;
        completed: boolean;
        delayed: boolean;
    }>;
    missing_days?: string[];
};
export declare function noPlanSummary(operatingDay: string, operatingNow: number): ShiftCenterSummary;
export declare function orderMatchesAdoption(order: {
    planDigest: string | null;
    planVersion?: string | null;
}, adoption: Pick<DailyPlanAdoption, 'plan_digest' | 'plan_version'>): boolean;
export declare function summarizeDailyPlan(adoption: DailyPlanAdoption, orders: DailyPlanOrderRow[], operatingNow: number): ShiftCenterSummary;

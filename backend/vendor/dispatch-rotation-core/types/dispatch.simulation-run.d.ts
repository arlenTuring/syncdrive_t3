export declare const SIMULATION_RUN_PAYLOAD_KEYS: {
    readonly runId: "plan_run_id";
    readonly shiftId: "plan_shift_id";
    readonly loadDigest: "plan_load_digest";
    readonly runTotal: "plan_run_total";
};
export type SimulationRunOrderRow = {
    orderId: string;
    tripCode: string;
    vehicleCode: string;
    status: string;
    payload: Record<string, unknown> | null;
};
export type SimulationOrderCategory = 'waiting_start' | 'running' | 'fault_pending' | 'cancel_pending' | 'completed' | 'aborted' | 'faulted';
export declare const SIMULATION_ORDER_CATEGORY_LABEL: Record<SimulationOrderCategory, string>;
export type SimulationRunState = 'no_orders' | 'waiting_vehicle_report' | 'in_progress' | 'closed';
export type SimulationRunOutcome = 'all_completed' | 'closed_with_issues' | 'incomplete' | 'plan_size_unknown';
export declare function classifySimulationOrder(row: SimulationRunOrderRow): SimulationOrderCategory;
export declare function summarizeSimulationRun(runId: string, rows: SimulationRunOrderRow[]): {
    run_id: string;
    payload_keys: {
        readonly runId: "plan_run_id";
        readonly shiftId: "plan_shift_id";
        readonly loadDigest: "plan_load_digest";
        readonly runTotal: "plan_run_total";
    };
    state: SimulationRunState;
    outcome: SimulationRunOutcome | null;
    planned_total: number | null;
    orders_created: number;
    not_created: number | null;
    open_orders_count: number;
    counts: Record<SimulationOrderCategory, number>;
    category_labels: Record<SimulationOrderCategory, string>;
    vehicle: {
        started: number;
        with_report: number;
        last_rest_report_at: string | null;
        last_mqtt_report_at: string | null;
    };
    shift_ids: string[];
    load_digests: string[];
    issues: string[];
    open_orders: Record<string, unknown>[];
};

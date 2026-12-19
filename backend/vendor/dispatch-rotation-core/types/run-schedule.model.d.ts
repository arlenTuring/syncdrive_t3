import type { PlannedDispatch } from './dispatch.plan';
export type RunScheduleSettings = {
    generateAt: string;
    beforeHours: number;
    afterHours: number;
};
export declare const DEFAULT_RUN_SCHEDULE_SETTINGS: RunScheduleSettings;
export declare const HOURS_MIN = -12;
export declare const HOURS_MAX = 24;
export declare const MIN_SPAN_HOURS = 1;
export declare const nextDay: (day: string) => string;
export declare const previousDay: (day: string) => string;
export declare function parseSettings(input: unknown): RunScheduleSettings;
export declare function windowFor(day: string, settings: RunScheduleSettings): {
    start: number;
    end: number;
};
export declare function generateTimeOn(day: string, settings: RunScheduleSettings): number;
export declare function targetDayAt(now: number, settings: RunScheduleSettings): string;
export declare function planDaysFor(window: {
    start: number;
    end: number;
}): string[];
export type CardKind = 'passenger' | 'movement' | 'maintenance' | 'rotation';
export type CardLane = 'line' | 'yard' | 'dispatch';
export declare function laneOf(kind: CardKind, stationHold?: boolean): CardLane;
export type RunCard = {
    id: string;
    vehicle: string;
    kind: CardKind;
    lane: CardLane;
    tripCode: string;
    label: string;
    badge: string | null;
    from: string | null;
    to: string | null;
    start: number;
    end: number;
    planDay: string;
    rotationRole: string | null;
    baseKind: Exclude<CardKind, 'rotation'>;
};
export type RotationLegInput = PlannedDispatch & {
    role?: string;
    superseded?: boolean;
    planDay?: string;
};
export declare function toCard(item: PlannedDispatch, planDay: string, rotationRole?: string | null): RunCard;
export declare function collectCards(args: {
    plans: ReadonlyArray<{
        day: string;
        planned: readonly PlannedDispatch[];
    }>;
    rotationLegs: ReadonlyArray<{
        operatingDay: string;
        legs: readonly RotationLegInput[];
    }>;
    window: {
        start: number;
        end: number;
    };
}): RunCard[];
export declare const RETIME_MS = 60000;
export declare const DEVIATION_MS = 120000;
export type PlanChange = 'added' | 'removed' | 'retimed' | 'reassigned';
export type Deviation = 'not_started' | 'started_late' | 'overrun' | 'faulted' | 'cancelled' | 'rotated' | 'expired' | 'vehicle_mismatch' | 'unplanned';
export type CardFlag = PlanChange | Deviation;
export declare const FLAG_LABELS: Record<CardFlag, string>;
export declare const DEVIATIONS: ReadonlySet<CardFlag>;
export declare function planChanges(published: RunCard | undefined, current: RunCard | undefined): PlanChange[];
export type LiveOrder = {
    orderId: string;
    planOrderId: string | null;
    vehicle: string;
    status: string;
    plannedStart: number | null;
    plannedEnd: number | null;
    startedAt: number | null;
    endedAt: number | null;
    cancelRequested: boolean;
    closedReason: string | null;
    cancelSource?: string | null;
    tripCode: string | null;
};
export type CardState = 'planned' | 'issued' | 'running' | 'done' | 'faulted' | 'cancelled';
export declare function cardState(order: LiveOrder | undefined): CardState;
export declare function deviations(card: RunCard, order: LiveOrder | undefined, now: number): Deviation[];
export declare function compareVersions(previous: readonly RunCard[], next: readonly RunCard[]): {
    added: number;
    removed: number;
    retimed: number;
    reassigned: number;
};

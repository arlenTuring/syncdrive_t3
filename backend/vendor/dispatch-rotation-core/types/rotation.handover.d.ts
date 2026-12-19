import { type PlannedDispatch } from './dispatch.plan';
import type { PlanTask, RotationRules, ShuntOrder } from './rotation.model';
import type { ShuntLeg } from './rotation.recovery';
export declare const shuntTripCode: (day: string, row: number, side: "A" | "B" | "C") => string;
export declare function toPlanTask(item: PlannedDispatch): PlanTask;
export declare function shuntDispatch(args: {
    planned: readonly PlannedDispatch[];
    tripCode: string;
    vehicleCode: string;
    row: number;
    from: string;
    to: string;
    departAt: number;
    arriveAt: number;
    label: string;
}): PlannedDispatch;
export declare function handoverCards(args: {
    planned: readonly PlannedDispatch[];
    nextPlanned: readonly PlannedDispatch[];
    order: ShuntOrder;
    spareRow: number | undefined;
    outgoingFrom: number;
    incomingFrom: number;
    handoverAt: number;
}): {
    blocking: string | null;
    cancelled: string[];
    ownNext: PlannedDispatch | null;
    spareNext: PlannedDispatch | null;
};
export declare function holdLeg(args: {
    after: PlannedDispatch;
    vehicleCode: string;
    row: number;
    until: number | null;
    day: string;
    role: 'stay' | 'rest';
}): ShuntLeg | null;
export declare function rowAtDayEnd(planned: readonly PlannedDispatch[], vehicleCode: string): number | undefined;
export declare function rowsAtDayEnd(tasks: readonly PlanTask[]): Map<string, {
    row: number;
    passenger: boolean;
}>;
export declare function parkShunts(day: string, order: ShuntOrder, planned: readonly PlannedDispatch[]): ShuntLeg[];
export declare function buildShuntsForOrder(day: string, order: ShuntOrder, planned: readonly PlannedDispatch[]): ShuntLeg[];
export declare function retimedDispatch(leg: PlannedDispatch, departAt: number): Pick<PlannedDispatch, 'departAt' | 'arriveAt' | 'origin' | 'destination'>;
export declare function validateRotationRules(input: unknown): RotationRules;
export declare function doneButShuntFailed(status: string, steps: ReadonlyArray<{
    key: string;
    status: string;
}>): boolean;
export declare function formatShuntFailedText(row: {
    outgoing: string;
    incoming: string;
}, steps: ReadonlyArray<{
    key: string;
    label: string;
    status: string;
}>): string;
export declare function isAbandonedUnstarted(order: {
    status: string;
    startedAt: number | null;
    plannedEnd: number | null;
}, operatingNow: number): boolean;

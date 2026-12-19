import type { PlannedDispatch } from './dispatch.plan';
import { type BusinessLineKind } from './order-business-kind';
export declare function originalTaskType(item: Pick<PlannedDispatch, 'taskType'> & {
    maintenance?: Pick<NonNullable<PlannedDispatch['maintenance']>, 'taskType'> | null;
}): string;
export declare function transitionShortLabel(purpose: PlannedDispatch['transitionPurpose'], facility: string | null | undefined): string | null;
export declare function businessLineKind(item: Pick<PlannedDispatch, 'kind' | 'taskType'> & {
    maintenance?: Pick<NonNullable<PlannedDispatch['maintenance']>, 'taskType'> | null;
}): BusinessLineKind;
export declare function dispatchOrderFields(item: PlannedDispatch): {
    line_kind: BusinessLineKind;
    maint_type_label?: string;
    maint_type_bg?: string;
    maint_type_color?: string;
    maint_station?: string;
    payload: Record<string, unknown>;
};

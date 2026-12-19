import type { PointTopology } from '../../../map-editor/types/pointTopology';
import type { PlanEvaluationContext } from './evaluatePlan';
import type { FeasibilityIssue, GeneratedSchedulePlan } from './types';
type Plan = GeneratedSchedulePlan['timelines'];
export declare function avoidYardExchangeSwap(args: {
    timelines: Plan;
    topology: PointTopology | null | undefined;
    ctx: PlanEvaluationContext;
    warnings: FeasibilityIssue[];
    onlyFirstTripIds?: ReadonlySet<string>;
}): {
    timelines: Plan;
    swaps: number;
    rerouted: number;
};
export {};

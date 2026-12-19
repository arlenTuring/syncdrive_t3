import type { ShiftScheduleSelectedRoute } from '../../types/create';
import { type ShiftRouteRelationGraph } from '../routeRelationGraph';
import { type RouteThroughCycle, type ShiftRouteThroughAnchorsDraft } from '../routeRelationThroughCycles';
export declare const ROUTE_SUCCESSOR_ALGORITHM_GRAPH: "relation-graph-through-anchors-v1";
export declare const ROUTE_SUCCESSOR_ALGORITHM_INVALID_GRAPH: "invalid-relation-graph-v1";
export type RouteSuccessorAlgorithm = typeof ROUTE_SUCCESSOR_ALGORITHM_GRAPH | typeof ROUTE_SUCCESSOR_ALGORITHM_INVALID_GRAPH;
export type RouteSuccessorPolicyIssue = 'RELATION_GRAPH_MISSING' | 'THROUGH_VERIFICATION_INVALID' | 'NO_PRIORITY_THROUGH_PATH' | 'THROUGH_PATH_ROUTE_MISSING';
export type RouteSuccessorPolicy = {
    algorithm: RouteSuccessorAlgorithm;
    valid: boolean;
    issue?: RouteSuccessorPolicyIssue;
    routesByInstanceId: Map<string, ShiftScheduleSelectedRoute>;
    rotationRoutes: ShiftScheduleSelectedRoute[];
    prioritySuccessors: Map<string, string[]>;
    secondarySuccessors: Map<string, string[]>;
    startInstanceIds: string[];
    endInstanceIds: Set<string>;
    canonicalCycleInstanceIds: string[];
    throughCycles: RouteThroughCycle[];
};
export declare function buildRouteSuccessorPolicy(input: {
    routes: ShiftScheduleSelectedRoute[];
    graph?: ShiftRouteRelationGraph | null;
    throughAnchors?: ShiftRouteThroughAnchorsDraft | null;
    minimumRecoveryTimeSeconds?: number | null;
}): RouteSuccessorPolicy;
export declare function resolveStartInstanceCandidates(policy: RouteSuccessorPolicy, exitStationId?: string | null): string[];
export declare function resolveStartInstanceId(policy: RouteSuccessorPolicy, exitStationId?: string | null): string | null;
export declare function resolveRouteIndexInRotation(policy: RouteSuccessorPolicy, instanceId: string): number;
export declare function resolveNextInstanceId(policy: RouteSuccessorPolicy, currentInstanceId: string, options?: {
    allowSecondary?: boolean;
}): {
    instanceId: string;
    kind: 'priority' | 'secondary' | 'ring';
} | null;
export declare function listNextInstanceCandidates(policy: RouteSuccessorPolicy, currentInstanceId: string, options?: {
    allowSecondary?: boolean;
}): Array<{
    instanceId: string;
    kind: 'priority' | 'secondary' | 'ring';
}>;
export declare function isCycleClosingInstance(policy: RouteSuccessorPolicy, instanceId: string): boolean;
export declare function estimatePolicyCycleSeconds(policy: RouteSuccessorPolicy, startInstanceId: string, minimumRecoveryTimeSeconds: number): number;
export declare function resolveLockedRotationMinSeconds(policy: RouteSuccessorPolicy): number | null;
export declare function routeAssignmentAlgorithmId(policy: RouteSuccessorPolicy): string;
export declare function rotationCompletionAlgorithmId(policy: RouteSuccessorPolicy): string;

import type { LaneCenterlinePlan } from '../opendrive/laneCenterlines';
import { type GraphJunction } from './trackGenJunctions';
export type GraphNode = {
    id: string;
    realX: number;
    realY: number;
    x: number;
    y: number;
};
export type GraphEdge = {
    id: string;
    roadId: string;
    from: string;
    to: string;
    lengthM: number;
    sFromM: number;
    sToM: number;
    orient: 'h' | 'v';
    sign: 1 | -1;
    lanes: Array<{
        key: string;
        laneId: number;
        widthM: number;
        points: Array<{
            x: number;
            y: number;
        }>;
    }>;
    points: Array<{
        x: number;
        y: number;
    }>;
    innerGapM: number[];
};
export type NodeMovement = {
    nodeId: string;
    a: string;
    b: string;
};
export type NodeCrossing = {
    nodeId: string;
    atX: number;
    atY: number;
    spanM: number;
};
export type TrackGraph = {
    nodes: GraphNode[];
    edges: GraphEdge[];
    movements: NodeMovement[];
    crossings: NodeCrossing[];
    junctions: GraphJunction[];
    cycles: number;
    components: number;
};
export type BuildGraphOptions = {
    minRunM?: number;
};
export declare function buildTrackGraph(plan: LaneCenterlinePlan, options?: BuildGraphOptions): TrackGraph;

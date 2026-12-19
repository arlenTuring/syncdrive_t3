import type { LaneCenterline } from '../opendrive/laneCenterlines';
export type JunctionKind = 'switch' | 'scissors' | 'crossover' | 'diamond' | 'through';
export type GraphJunction = {
    junctionId: string;
    nodeId: string;
    kind: JunctionKind;
    roads: string[];
    links: Array<{
        from: string;
        to: string;
    }>;
    unmatched: number;
};
export type ClassifyJunctionInput = {
    junctionId: string;
    nodeId: string;
    connectorLanes: LaneCenterline[];
    roadLanes: LaneCenterline[];
    bundleOfLane: (laneKey: string) => string | null;
    crossesMidway: boolean;
};
export declare function classifyJunction(input: ClassifyJunctionInput): GraphJunction;
export declare function junctionDrawsAsCross(kind: JunctionKind): boolean;

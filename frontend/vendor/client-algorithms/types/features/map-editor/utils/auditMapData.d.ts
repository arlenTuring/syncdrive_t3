import type { MapAreaObject } from '../types/area';
export type MapDataIssue = {
    kind: 'docking' | 'zone' | 'slot';
    target: string;
    detail: string;
};
export declare function auditMapData(areas: MapAreaObject[]): MapDataIssue[];
export declare function describeMapDataIssues(issues: MapDataIssue[]): string;

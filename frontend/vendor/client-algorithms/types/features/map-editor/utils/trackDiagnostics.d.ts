import type { MapAreaObject } from '../types/area';
import { type TrackAnchor } from './shapedTrackPaths';
export type TrackIssueSeverity = 'error' | 'warn';
export type TrackIssueKind = 'junction' | 'overlap' | 'switch-face';
export type TrackIssue = {
    key: string;
    areaId: string;
    facilityId: string;
    label: string;
    kind: TrackIssueKind;
    severity: TrackIssueSeverity;
    title: string;
    detail: string;
    suggestion: string;
};
export type TrackDiagnostics = {
    issues: TrackIssue[];
    statusByFacility: Map<string, TrackIssueSeverity>;
};
export declare const JUNCTION_OK_M = 3;
export declare const JUNCTION_ERROR_M = 15;
export declare const SPAN_OVERLAP_M = 5;
export declare function diagnoseTracks(areas: MapAreaObject[]): TrackDiagnostics;
export type { TrackAnchor };

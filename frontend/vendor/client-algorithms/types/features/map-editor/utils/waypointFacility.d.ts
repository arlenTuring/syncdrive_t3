import type { FacilityObject } from '../types/facility';
export declare const WAYPOINT_CODE_KEY = "waypointCode";
export declare const WAYPOINT_NAME_KEY = "waypointName";
export declare function getWaypointCode(facility: FacilityObject): string;
export declare function getWaypointName(facility: FacilityObject): string;
export declare function resolveWaypointDisplayName(facility: FacilityObject): string;

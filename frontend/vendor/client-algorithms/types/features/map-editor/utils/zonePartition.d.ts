import type { MapAreaObject } from '../types/area';
import type { FacilityObject } from '../types/facility';
import { type RefFieldBoundsMeters } from './facilityRefFieldBounds';
export declare const ZONE_ENTRANCE_LINKS_KEY = "zoneEntranceLinks";
export declare const ZONE_ENTRANCE_WAYPOINT_ID_KEY = "zoneEntranceWaypointId";
export declare const ZONE_PARTITION_LINK_ID_KEY = "zonePartitionLinkId";
export declare const ZONE_PARTITION_ENTRANCE_ID_KEY = "zonePartitionEntranceId";
export declare const PARENT_ZONE_ID_KEY = "parentZoneId";
export declare const ZONE_LOCAL_FIELD_KEY = "zoneLocalField";
export type ZoneEntranceLink = {
    id: string;
    name: string;
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
    zoneFacilityId?: string;
};
export type ZoneLocalField = {
    u: number;
    v: number;
    du?: number;
    dv?: number;
};
export declare function isZoneEntrance(f: FacilityObject): boolean;
export declare function isZonePartition(f: FacilityObject): boolean;
export declare function isFacilityAreaBlock(f: FacilityObject): boolean;
export declare function canBelongToParentZone(f: FacilityObject): boolean;
export declare function sanitizeZoneParameters(facility: FacilityObject): FacilityObject;
export declare function isFacilityFamilyBlock(f: FacilityObject): boolean;
export declare function readZoneEntranceLinks(parameters: Record<string, unknown> | undefined): ZoneEntranceLink[];
export declare function patchZoneEntranceLinks(links: ZoneEntranceLink[]): Record<string, unknown>;
export declare function createZoneEntranceLink(partial?: Partial<ZoneEntranceLink>): ZoneEntranceLink;
export declare function linkBounds(link: ZoneEntranceLink): {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
};
export declare function zonePartitionParametersFromLink(entranceId: string, link: ZoneEntranceLink): Record<string, unknown>;
export declare function readZonePartitionBinding(parameters: Record<string, unknown> | undefined): {
    entranceId: string;
    linkId: string;
} | null;
export declare function readParentZoneId(parameters: Record<string, unknown> | undefined): string | null;
export declare function readZoneLocalField(parameters: Record<string, unknown> | undefined): ZoneLocalField | null;
export declare function absoluteToZoneLocal(xM: number, yM: number, bounds: Pick<RefFieldBoundsMeters, 'xMinM' | 'xMaxM' | 'yMinM' | 'yMaxM'>): ZoneLocalField;
export declare function zoneLocalRectToAbsolute(local: ZoneLocalField, bounds: Pick<RefFieldBoundsMeters, 'xMinM' | 'xMaxM' | 'yMinM' | 'yMaxM'>): {
    xMinM: number;
    xMaxM: number;
    yMinM: number;
    yMaxM: number;
} | null;
export declare function zoneLocalToAbsolute(local: ZoneLocalField, bounds: Pick<RefFieldBoundsMeters, 'xMinM' | 'xMaxM' | 'yMinM' | 'yMaxM'>): {
    xM: number;
    yM: number;
};
export declare function syncPatchesFromEntranceLinks(links: ZoneEntranceLink[], entranceId: string): Record<string, Record<string, unknown>>;
export declare function zoneLocalFromCanvasPlacement(child: FacilityObject, zone: FacilityObject, area: MapAreaObject): ZoneLocalField | null;
export declare function clampFacilityInsideParentZone(facility: FacilityObject, area: MapAreaObject): FacilityObject;
export declare function createFacilityAreaInsideZone(zone: FacilityObject, area: MapAreaObject, id: string, sizePx?: {
    w: number;
    h: number;
}): FacilityObject | null;
export declare function syncZoneChildFieldFromPlacement(facility: FacilityObject, area: MapAreaObject): FacilityObject;
export declare function resyncZoneChildrenFromLocal(facilities: FacilityObject[], zoneId: string, area?: MapAreaObject): FacilityObject[];
export declare function listChildFacilityIdsInZone(facilities: readonly FacilityObject[], zoneId: string): string[];
export declare function ensureZoneChildrenLocalFields(facilities: FacilityObject[], zoneId: string, area: MapAreaObject): FacilityObject[];
export declare function rematerializeZoneChildrenOntoZoneCanvas(facilities: FacilityObject[], zoneId: string, area: MapAreaObject): FacilityObject[];
type ZoneFrameRect = {
    x: number;
    y: number;
    w: number;
    h: number;
};
export declare function zoneFrameRect(zone: FacilityObject, area: MapAreaObject): ZoneFrameRect;
export declare function zoneChildrenFrameBounds(facilities: readonly FacilityObject[], zoneId: string, area: MapAreaObject): {
    left: number;
    top: number;
    right: number;
    bottom: number;
} | null;
export declare function expandZoneFrameToContainChildren(rect: ZoneFrameRect, children: {
    left: number;
    top: number;
    right: number;
    bottom: number;
} | null): ZoneFrameRect;
export declare function applyZoneFrameRect(zone: FacilityObject, rect: ZoneFrameRect, area: Pick<MapAreaObject, 'domain' | 'layout'>): FacilityObject;
export declare function refitZoneFrameKeepingChildren(facilities: FacilityObject[], zoneId: string, prev: ZoneFrameRect, area: MapAreaObject): FacilityObject[];
export declare function applyEntranceLinksToAreaFacilities(facilities: FacilityObject[], entranceId: string, links: ZoneEntranceLink[], area?: MapAreaObject): FacilityObject[];
export declare function listZonePartitionsInArea(facilities: readonly FacilityObject[]): FacilityObject[];
export declare function linkedZoneFacilityIds(facilities: readonly FacilityObject[]): Set<string>;
export declare function readZoneEntranceWaypointId(parameters: Record<string, unknown> | undefined): string;
export declare function listWaypointsInArea(facilities: readonly FacilityObject[]): FacilityObject[];
export declare function resolveEntranceWaypointForFacility(facilities: readonly FacilityObject[], facility: FacilityObject): FacilityObject | null;
export declare function availableZonePartitionsForEntrance(facilities: readonly FacilityObject[]): FacilityObject[];
export declare function createZoneEntranceLinkFromPartition(zone: FacilityObject): ZoneEntranceLink;
export declare function facilityAbsoluteFieldCenter(facility: FacilityObject): {
    xM: number;
    yM: number;
} | null;
export declare function resyncZoneChildBoundsInAreas(areas: MapAreaObject[]): {
    areas: MapAreaObject[];
    changed: string[];
};
export declare function facilityCopyWithoutZoneBinding(facility: FacilityObject): FacilityObject;
export declare function dropDuplicateZoneBindingsInAreas(areas: MapAreaObject[]): {
    areas: MapAreaObject[];
    unbound: string[];
};
export declare function resolveFacilityYardZones(areas: readonly MapAreaObject[] | null | undefined, dockingNodeId?: (facilityId: string) => string): Map<string, string>;
export {};

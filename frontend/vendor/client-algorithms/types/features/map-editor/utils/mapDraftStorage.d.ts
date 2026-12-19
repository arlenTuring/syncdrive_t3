export declare const MAP_DRAFT_PREFIX = "syncdrive-map-draft:";
export declare const MAP_OFFICIAL_PREFIX = "syncdrive-map-official:";
export declare function saveMapDraft(mapId: string, jsonString: string): void;
export declare function clearMapDraft(mapId: string): void;
export declare function saveMapOfficialVersion(mapId: string, jsonString: string): void;
export declare function clearMapOfficialVersion(mapId: string): void;
export declare function getMapOfficialVersion(mapId: string): string | null;

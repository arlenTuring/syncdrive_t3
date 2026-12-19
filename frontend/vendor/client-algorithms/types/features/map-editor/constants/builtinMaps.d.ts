export declare const BUILTIN_EXAMPLE_MAPS: readonly [{
    readonly id: "t3-main-version";
    readonly displayName: "軌道合併加道路線";
    readonly path: "/maps/t3-main-version.json";
}];
export declare const BUILTIN_MAPS: readonly [{
    readonly id: "blank";
    readonly displayName: "（空白）";
    readonly path: string | null;
}, {
    readonly id: "t3-main-version";
    readonly displayName: "軌道合併加道路線";
    readonly path: "/maps/t3-main-version.json";
}];
export type BuiltinMapId = (typeof BUILTIN_MAPS)[number]['id'];
export declare const LEGACY_BUILTIN_DISPLAY_NAMES: Partial<Record<string, (typeof BUILTIN_EXAMPLE_MAPS)[number]['id']>>;
export declare function resolveMapId(mapId: string): string;
export declare function resolveBuiltinMapIdFromLibraryEntry(entry: {
    builtinId?: string;
    libraryId: string;
    displayName: string;
    mapDocument: {
        mapId: string;
    };
}): (typeof BUILTIN_EXAMPLE_MAPS)[number]['id'] | null;

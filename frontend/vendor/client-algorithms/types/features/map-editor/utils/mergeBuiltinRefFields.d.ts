import type { ParsedMapFile } from './mapFileJson';
export declare function mergeBuiltinRefreshPreservingEditorData(remoteParsed: ParsedMapFile, localParsed: ParsedMapFile): ParsedMapFile;
export declare function builtinRefFieldsNeedMerge(local: ParsedMapFile, remote: ParsedMapFile): boolean;
export declare function mergeBuiltinRefFieldsIntoParsed(local: ParsedMapFile, remote: ParsedMapFile): ParsedMapFile;
export declare function mergePlatformRefFieldsFromBuiltin(local: ParsedMapFile, remote: ParsedMapFile): ParsedMapFile;
export declare function applyRefFieldZeroPolicyToParsed(parsed: ParsedMapFile): ParsedMapFile;

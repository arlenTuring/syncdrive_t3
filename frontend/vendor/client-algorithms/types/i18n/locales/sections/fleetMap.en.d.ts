import type { zhFleetMap } from "./fleetMap.zh";
type DeepStringify<T> = {
    [K in keyof T]: T[K] extends string ? string : DeepStringify<T[K]>;
};
export declare const enFleetMap: DeepStringify<typeof zhFleetMap>;
export {};

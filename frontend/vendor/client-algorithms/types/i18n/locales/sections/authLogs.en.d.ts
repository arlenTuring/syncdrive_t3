import type { zhAuthLogs } from './authLogs.zh';
type DeepStringify<T> = {
    [K in keyof T]: T[K] extends string ? string : DeepStringify<T[K]>;
};
export declare const enAuthLogs: DeepStringify<typeof zhAuthLogs>;
export {};

export declare function copyName(base: string, attempt?: number, max?: number): string;
export declare function freeCopyName(base: string, isTaken: (name: string) => Promise<boolean> | boolean, max?: number): Promise<string>;

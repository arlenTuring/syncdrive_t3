import { ConflictException } from '@nestjs/common';
export declare function hasExpectedRevision(expected: unknown): expected is string | number;
export declare function staleRevision(label: string): ConflictException;
export declare function assertRevision(current: string | number | null | undefined, expected: unknown, label: string): void;

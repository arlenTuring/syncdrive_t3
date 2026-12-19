export type TaskGroupRow = {
    task_name?: string;
    status?: string;
};
export declare function deriveOperationActionFromTaskGroup(taskGroup: unknown): 'enter' | 'exit' | null;
export declare function buildProtocolTaskId(orderId: string, taskName: string, sequence: number): string;

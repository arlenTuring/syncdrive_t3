export type MqttLiveEntry = {
    positionMeters?: {
        x: number;
        y: number;
    };
    rotationDeg?: number;
    slotOccupancy?: 'Vacant' | 'Occupied';
    slotEquipmentState?: string;
    psdOpenPercent?: number;
    psdAlarm?: boolean;
    fillColor?: string;
    signalLamp?: 'green' | 'red' | 'offline';
    blinkSeq?: number;
    highlightSeq?: number;
    highlightUntil?: number;
    lastReceived?: {
        topic: string;
        at: number;
        preview: string;
    };
    payloadObject?: Record<string, unknown>;
};
export type MqttLogLine = {
    ts: number;
    topic: string;
    payload: string;
};

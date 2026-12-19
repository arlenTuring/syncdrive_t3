export type FacilityType = 'Slot' | 'Facility' | 'Geofence' | 'PSD' | 'Signal' | 'Track' | 'Pole' | 'DockingPoint' | 'Waypoint' | 'RoadLine' | 'Basemap';
export type FacilityName = 'Parking' | 'Charging' | 'Wash' | 'Repair' | 'FacilityArea' | 'ZoneEntrance' | 'ZonePartition' | 'Geofence' | 'Gate' | 'Light' | 'Rail' | 'RailCorner' | 'RailTaper' | 'RailSwitch' | 'RailCross' | 'SmartPole' | 'DockingPoint' | 'Waypoint' | 'RoadLine' | 'Basemap';
export type RotationDeg = number;
export type SlotOccupancy = 'Vacant' | 'Occupied';
export type SlotEquipmentState = 'Idle' | 'Working' | 'Charging' | 'Repairing' | 'Error';
export type PSDState = 'Open' | 'Closed' | 'Moving' | 'Alarm';
export type SignalState = 'Normal' | 'Warning' | 'Fault' | 'Offline';
export type TrackState = 'Idle' | 'Occupied' | 'Error';
export type PoleState = 'Normal' | 'Error';
export type DockingPointState = 'Normal' | 'Inactive';
export type WaypointState = 'Normal' | 'Inactive';
export type RoadLineState = 'Normal';
export type BasemapState = 'Normal';
export type GeofenceState = 'Normal';
export type FacilityAreaState = 'Normal' | 'Occupied' | 'Warning' | 'Error';
export type NonSlotFacilityState = PSDState | SignalState | TrackState | PoleState | DockingPointState | WaypointState | RoadLineState | BasemapState | FacilityAreaState | GeofenceState;
export type FacilityState = NonSlotFacilityState;
export type SlotOccupancyEnabledMap = Partial<Record<SlotOccupancy, boolean>>;
export type SlotEquipmentEnabledMap = Partial<Record<SlotEquipmentState, boolean>>;
export type FacilityObject = {
    id: string;
    type: 'Slot';
    name: FacilityName;
    customName: string;
    areaPosition: {
        x: number;
        y: number;
    };
    areaLayoutAnchor?: {
        wPx: number;
        hPx: number;
    };
    position: {
        x: number;
        y: number;
    };
    rotation: RotationDeg;
    slotOccupancy: SlotOccupancy;
    slotEquipmentState: SlotEquipmentState;
    slotOccupancyEnabled?: SlotOccupancyEnabledMap;
    slotEquipmentEnabled?: SlotEquipmentEnabledMap;
    areaSizePx?: {
        w: number;
        h: number;
    };
    parameters?: Record<string, unknown>;
} | {
    id: string;
    type: 'PSD' | 'Signal' | 'Track' | 'Pole' | 'Facility' | 'DockingPoint' | 'Waypoint' | 'RoadLine' | 'Basemap';
    name: FacilityName;
    customName: string;
    areaPosition: {
        x: number;
        y: number;
    };
    areaLayoutAnchor?: {
        wPx: number;
        hPx: number;
    };
    position: {
        x: number;
        y: number;
    };
    rotation: RotationDeg;
    currentState: NonSlotFacilityState;
    areaSizePx?: {
        w: number;
        h: number;
    };
    parameters?: Record<string, unknown>;
} | {
    id: string;
    type: 'Geofence';
    name: 'Geofence';
    customName: string;
    areaPosition: {
        x: number;
        y: number;
    };
    areaLayoutAnchor?: {
        wPx: number;
        hPx: number;
    };
    position: {
        x: number;
        y: number;
    };
    rotation: RotationDeg;
    currentState: GeofenceState;
    areaSizePx?: {
        w: number;
        h: number;
    };
    parameters?: Record<string, unknown>;
};
export type SlotFacility = Extract<FacilityObject, {
    type: 'Slot';
}>;
export type FacilityFacility = Extract<FacilityObject, {
    type: 'Facility';
}>;
export type GeofenceFacility = Extract<FacilityObject, {
    type: 'Geofence';
}>;
export type ZoneFacility = FacilityFacility;

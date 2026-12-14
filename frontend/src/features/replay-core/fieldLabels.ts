import i18n from "../../i18n";
import { enFleetMap } from "../../i18n/locales/sections/fleetMap.en";
import { zhFleetMap } from "../../i18n/locales/sections/fleetMap.zh";

export type FieldCategory =
  | "basic"
  | "pose"
  | "motion"
  | "actuation"
  | "energy"
  | "operation"
  | "leg"
  | "tasks"
  | "health"
  | "events"
  | "other";

export const CATEGORY_ORDER: readonly FieldCategory[] = [
  "basic",
  "pose",
  "motion",
  "actuation",
  "energy",
  "operation",
  "leg",
  "tasks",
  "health",
  "events",
  "other",
];

function activeReplayCore() {
  return i18n.language?.startsWith("en") ? enFleetMap.replayCore : zhFleetMap.replayCore;
}

export function categoryLabel(category: FieldCategory): string {
  const key = `replayCore.categories.${category}`;
  if (i18n.exists(key)) return i18n.t(key);
  return activeReplayCore().categories[category];
}

export const CATEGORY_LABEL: Record<FieldCategory, string> = new Proxy(
  Object.fromEntries(CATEGORY_ORDER.map((c) => [c, ""])) as Record<FieldCategory, string>,
  {
    get(_t, prop) {
      if (typeof prop !== "string") return undefined;
      return prop in zhFleetMap.replayCore.categories
        ? categoryLabel(prop as FieldCategory)
        : undefined;
    },
  },
);

type UnitSpec = "Unix ms" | "m" | "rad" | "m/s" | "m/s²" | "rad/s" | "%" | "@deg" | "@sec" | "@min";
type FieldMeta = { category: FieldCategory; unit?: UnitSpec };
type FieldInfo = { label: string; unit?: string; category: FieldCategory };

const m = (category: FieldCategory, unit?: UnitSpec): FieldMeta => ({ category, unit });

function resolveUnit(unit?: UnitSpec): string | undefined {
  if (!unit) return undefined;
  if (unit === "@deg" || unit === "@sec" || unit === "@min") {
    const k = unit.slice(1) as "deg" | "sec" | "min";
    const i18nKey = `replayCore.units.${k}`;
    return i18n.exists(i18nKey) ? i18n.t(i18nKey) : activeReplayCore().units[k];
  }
  return unit;
}

function patternToLocaleKey(pattern: string): string {
  return pattern.replace(/\[\]/g, "_arr").replace(/\./g, "__");
}

function lookupFieldLabel(stream: string, pattern: string): string | null {
  const locKey = patternToLocaleKey(pattern);
  const i18nKey = `replayCore.fields.${stream}.${locKey}`;
  if (i18n.exists(i18nKey)) return i18n.t(i18nKey);
  const streamTable = (activeReplayCore().fields as Record<string, Record<string, string>>)[stream];
  return streamTable?.[locKey] ?? null;
}

const FIELD_META: Record<string, Record<string, FieldMeta>> = {
  telemetry: {
    vehicle_code: m("basic"),
    timestamp: m("basic", "Unix ms"),
    global_pose: m("pose"),
    "global_pose.latitude": m("pose", "@deg"),
    "global_pose.longitude": m("pose", "@deg"),
    "global_pose.altitude": m("pose", "m"),
    local_pose: m("pose"),
    "local_pose.position": m("pose"),
    "local_pose.position.x": m("pose", "m"),
    "local_pose.position.y": m("pose", "m"),
    "local_pose.position.z": m("pose", "m"),
    "local_pose.orientation": m("pose"),
    "local_pose.orientation.w": m("pose"),
    "local_pose.orientation.x": m("pose"),
    "local_pose.orientation.y": m("pose"),
    "local_pose.orientation.z": m("pose"),
    "local_pose.heading": m("pose", "rad"),
    kinematics: m("motion"),
    "kinematics.velocity": m("motion", "m/s"),
    "kinematics.acceleration": m("motion", "m/s²"),
    "kinematics.angular_velocity": m("motion", "rad/s"),
    prediction: m("motion"),
    "prediction.path": m("motion"),
    "prediction.path[]": m("motion"),
    "prediction.path[].x": m("motion", "m"),
    "prediction.path[].y": m("motion", "m"),
    actuation_feedback: m("actuation"),
    "actuation_feedback.throttle": m("actuation", "%"),
    "actuation_feedback.brake": m("actuation", "%"),
    "actuation_feedback.steering_angle": m("actuation", "rad"),
    "actuation_feedback.gear": m("actuation"),
    energy: m("energy"),
    "energy.battery_level": m("energy", "%"),
    signals: m("energy"),
    "signals.turn_indicator": m("energy"),
    "signals.hazard_light": m("energy"),
  },
  operation: {
    vehicle_code: m("basic"),
    timestamp: m("basic", "Unix ms"),
    order_id: m("operation"),
    trip_code: m("operation"),
    vehicle_phase: m("operation"),
    current_leg: m("leg"),
    "current_leg.target_station_id": m("leg"),
    "current_leg.distance_to_target_m": m("leg", "m"),
    "current_leg.eta_seconds": m("leg", "@sec"),
    task_group: m("tasks"),
    "task_group[]": m("tasks"),
    "task_group[].task_id": m("tasks"),
    "task_group[].task_name": m("tasks"),
    "task_group[].task_params": m("tasks"),
    "task_group[].task_params.node_id": m("tasks"),
    "task_group[].status": m("tasks"),
    "task_group[].actual_start_time": m("tasks", "Unix ms"),
    "task_group[].actual_end_time": m("tasks", "Unix ms"),
    "task_group[].note": m("tasks"),
  },
  health: {
    vehicle_code: m("basic"),
    timestamp: m("basic", "Unix ms"),
    overall_health: m("health"),
    subsystems: m("health"),
    "subsystems.COMPUTING": m("health"),
    "subsystems.COMPUTING.status": m("health"),
    "subsystems.COMPUTING.error_codes": m("health"),
    "subsystems.SENSING": m("health"),
    "subsystems.SENSING.status": m("health"),
    "subsystems.SENSING.error_codes": m("health"),
    "subsystems.COMMUNICATION": m("health"),
    "subsystems.COMMUNICATION.status": m("health"),
    "subsystems.COMMUNICATION.error_codes": m("health"),
    "subsystems.CHASSIS": m("health"),
    "subsystems.CHASSIS.status": m("health"),
    "subsystems.CHASSIS.error_codes": m("health"),
  },
  event: {
    event_id: m("events"),
    vehicle_code: m("events"),
    timestamp: m("events", "Unix ms"),
    event_code: m("events"),
    severity: m("events"),
    location: m("events"),
    "location.lat": m("events", "@deg"),
    "location.lng": m("events", "@deg"),
    detail: m("events"),
    params: m("events"),
  },
  command_ack: {
    command_id: m("events"),
    vehicle_code: m("events"),
    timestamp: m("events", "Unix ms"),
    action: m("events"),
    status: m("events"),
    result: m("events"),
    reason: m("events"),
  },
  order: {
    order_id: m("operation"),
    trip_code: m("operation"),
    vehicle_code: m("operation"),
    status: m("operation"),
    line_kind: m("operation"),
    route_id: m("operation"),
    priority_level: m("operation"),
    planned_start: m("operation", "Unix ms"),
    planned_end: m("operation", "Unix ms"),
    delay_minutes: m("operation", "@min"),
    plan_shift_id: m("operation"),
    plan_digest: m("operation"),
    plan_trip_code: m("operation"),
    plan_block_id: m("operation"),
    plan_run_id: m("operation"),
    transition_purpose: m("operation"),
    transition_facility: m("operation"),
    created_at: m("operation", "Unix ms"),
    completed_at: m("operation", "Unix ms"),
    origin: m("operation"),
    destination: m("operation"),
    route_name: m("operation"),
    stations: m("operation"),
    vehicle_phase: m("operation"),
    actual_started_at: m("operation", "Unix ms"),
    op_started_at: m("operation", "Unix ms"),
    op_completed_at: m("operation", "Unix ms"),
    vehicle_progress_at: m("operation"),
    cancel_requested_at: m("operation", "Unix ms"),
    closed_reason: m("operation"),
    vehicle_fault: m("operation"),
    operating_day: m("operation"),
    change: m("operation"),
  },
  order_action: {
    action_id: m("tasks"),
    order_id: m("tasks"),
    station_id: m("tasks"),
    action_type: m("tasks"),
    action_status: m("tasks"),
    node_id: m("tasks"),
    trigger_offset_m: m("tasks", "m"),
    actual_start_time: m("tasks", "Unix ms"),
    actual_end_time: m("tasks", "Unix ms"),
    note: m("tasks"),
    change: m("tasks"),
  },
};

export const FIELD_LABELS: Record<string, Record<string, FieldInfo>> = Object.fromEntries(
  Object.entries(FIELD_META).map(([stream, fields]) => [
    stream,
    new Proxy(
      Object.fromEntries(Object.keys(fields).map((k) => [k, null as unknown as FieldInfo])),
      {
        get(_t, prop) {
          if (typeof prop !== "string" || !(prop in fields)) return undefined;
          const meta = fields[prop]!;
          return {
            label: lookupFieldLabel(stream, prop) ?? prop,
            unit: resolveUnit(meta.unit),
            category: meta.category,
          };
        },
      },
    ),
  ]),
);

const PREFIX_CATEGORY: Array<[string, FieldCategory]> = [
  ["global_pose", "pose"],
  ["local_pose", "pose"],
  ["kinematics", "motion"],
  ["prediction", "motion"],
  ["actuation_feedback", "actuation"],
  ["energy", "energy"],
  ["signals", "energy"],
  ["current_leg", "leg"],
  ["task_group", "tasks"],
  ["subsystems", "health"],
];

export function patternPath(path: readonly (string | number)[]): string {
  let out = "";
  for (const part of path) {
    if (typeof part === "number") out += "[]";
    else out += out ? `.${part}` : part;
  }
  return out;
}

export function displayPath(path: readonly (string | number)[]): string {
  let out = "";
  for (const part of path) {
    if (typeof part === "number") out += `[${part}]`;
    else out += out ? `.${part}` : part;
  }
  return out;
}

export type ResolvedField = { label: string | null; unit?: string; category: FieldCategory };

export function resolveField(stream: string, path: readonly (string | number)[]): ResolvedField {
  const pattern = patternPath(path);
  const meta = FIELD_META[stream]?.[pattern];
  if (meta) {
    return {
      label: lookupFieldLabel(stream, pattern),
      unit: resolveUnit(meta.unit),
      category: meta.category,
    };
  }
  const top = typeof path[0] === "string" ? path[0] : "";
  const byPrefix = PREFIX_CATEGORY.find(([prefix]) => top === prefix)?.[1];
  const streamCategory: FieldCategory | undefined =
    stream === "health"
      ? "health"
      : stream === "event" || stream === "command_ack"
        ? "events"
        : stream === "order_action"
          ? "tasks"
          : stream === "order"
            ? "operation"
            : undefined;
  return { label: null, category: byPrefix ?? streamCategory ?? "other" };
}

export const EXPECTED_TOP_FIELDS: Record<string, readonly string[]> = {
  telemetry: [
    "vehicle_code",
    "timestamp",
    "global_pose",
    "local_pose",
    "kinematics",
    "actuation_feedback",
    "energy",
    "signals",
    "prediction",
  ],
  operation: [
    "vehicle_code",
    "timestamp",
    "order_id",
    "trip_code",
    "vehicle_phase",
    "current_leg",
    "task_group",
  ],
  health: ["vehicle_code", "timestamp", "overall_health", "subsystems"],
};

const VALUE_PATTERNS = [
  "actuation_feedback.gear",
  "signals.turn_indicator",
  "overall_health",
  "task_group[].status",
  "task_group[].task_name",
  "severity",
] as const;

function lookupEnumValueLabel(pattern: string, code: string): string | undefined {
  const locPattern = patternToLocaleKey(pattern);
  const valuesSource = zhFleetMap.replayCore.values as Record<string, Record<string, string>>;
  if (!(code in (valuesSource[locPattern] ?? {}))) return undefined;
  const i18nKey = `replayCore.values.${locPattern}.${code}`;
  if (i18n.exists(i18nKey)) return i18n.t(i18nKey);
  return (activeReplayCore().values as Record<string, Record<string, string>>)[locPattern]?.[code];
}

export const VALUE_LABELS: Record<string, Record<string, string>> = Object.fromEntries(
  VALUE_PATTERNS.map((pattern) => {
    const locPattern = patternToLocaleKey(pattern);
    const codes = Object.keys(
      (zhFleetMap.replayCore.values as Record<string, Record<string, string>>)[locPattern] ?? {},
    );
    const target = Object.fromEntries(codes.map((c) => [c, ""]));
    return [
      pattern,
      new Proxy(target, {
        get(_t, prop) {
          if (typeof prop !== "string") return undefined;
          return lookupEnumValueLabel(pattern, prop);
        },
      }),
    ];
  }),
);

export function valueLabel(path: readonly (string | number)[], value: unknown): string | null {
  if (typeof value !== "string") return null;
  const pattern = patternPath(path);
  const table =
    VALUE_LABELS[pattern]
    ?? (pattern.startsWith("subsystems.") && pattern.endsWith(".status")
      ? VALUE_LABELS.overall_health
      : undefined);
  return table?.[value] ?? null;
}

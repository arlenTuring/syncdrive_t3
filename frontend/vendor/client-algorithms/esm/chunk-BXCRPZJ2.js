import{n as N}from"./chunk-X7PDQTT2.js";import{a as l}from"./chunk-UM4QCIXS.js";import{useState as at,useCallback as it,useEffect as st}from"react";var d="(EXTRACT(EPOCH FROM (NOW() - INTERVAL '7 days')) * 1000)::bigint";function a(t){let e=`COALESCE(NULLIF(${t}.payload->>'maintenance_task_type', ''), NULLIF(${t}.payload->>'task_type', ''))`;return`CASE
      WHEN ${t}.line_kind IN ('MAINLINE', 'TRANSITION', 'MAINTENANCE') THEN ${t}.line_kind
      WHEN COALESCE(${t}.line_kind, '') = ''
        OR (${t}.line_kind = 'TEST' AND ${t}.payload->>'source' = 'plan_replay') THEN
        CASE
          WHEN ${t}.payload->>'kind' = 'passenger' OR ${e} = 'passenger' THEN 'MAINLINE'
          WHEN ${t}.payload->>'kind' = 'movement' OR ${e} IN ('dispatch', 'standby', 'idle') THEN 'TRANSITION'
          WHEN ${t}.payload->>'kind' = 'maintenance' AND ${e} IS NOT NULL THEN 'MAINTENANCE'
        END
      WHEN ${t}.line_kind = 'TEST' THEN 'TEST'
    END`}function E(t){return`NOT (${t}.status = 'FAULTED' AND ${t}.payload ? 'cancel_requested_at')`}var O=2*60*60*1e3,R=6e5;function S(t){return`(${t}.status = 'PROCESSING'
      AND COALESCE((${t}.payload->>'updated_at')::bigint, 0) >= (EXTRACT(EPOCH FROM now()) * 1000)::bigint - ${R})`}function c(t,e=6e5){return`(
      (
        ${t}.payload->>'operating_day' = operating_day()
        OR (
          ${t}.payload->>'operating_day' IS NULL
          AND ${t}.planned_start >= operating_day_start_ms()
          AND ${t}.planned_start < operating_day_start_ms() + 86400000
        )
        OR (
          ${t}.planned_start <= operating_now_ms()
          AND COALESCE(${t}.planned_end, ${t}.planned_start + ${e}) >= operating_now_ms() - 60000
        )
        OR ${S(t)}
      )
      AND (
        COALESCE(${t}.planned_end, ${t}.planned_start + ${e}) >= operating_now_ms() - 60000
        OR ${S(t)}
      )
      AND (${t}.status <> 'PENDING' OR ${t}.planned_start <= operating_now_ms() + ${O})
    )`}function i(t){return`CASE ${t}.status WHEN 'PROCESSING' THEN 0 WHEN 'FAULTED' THEN 1 ELSE 2 END`}function T(t){return`CASE
    WHEN NULLIF(TRIM(${t}.payload->>'transition_label'), '') IS NOT NULL THEN TRIM(${t}.payload->>'transition_label')
    WHEN COALESCE(NULLIF(${t}.payload->>'maintenance_task_type', ''), ${t}.payload->>'task_type') = 'standby'
      THEN TRIM(CONCAT('\u5F85\u547D ', COALESCE(${t}.maint_station, '')))
    WHEN COALESCE(NULLIF(${t}.payload->>'maintenance_task_type', ''), ${t}.payload->>'task_type') = 'idle'
      THEN TRIM(CONCAT('\u66AB\u505C ', COALESCE(${t}.maint_station, '')))
    ELSE '\u904E\u6E21'
  END`}var g=`map_station_names AS (
  SELECT DISTINCT ON (mv.map_id, k.station_key)
    mv.map_id,
    k.station_key,
    CASE WHEN f->>'type' = 'Waypoint'
      THEN NULLIF(regexp_replace(TRIM(f->>'customName'), '\\s+', ' ', 'g'), '')
      ELSE COALESCE(
        NULLIF(regexp_replace(TRIM(f->>'customName'), '\\s+', ' ', 'g'), ''),
        NULLIF(regexp_replace(TRIM(f->'parameters'->>'stationName'), '\\s+', ' ', 'g'), ''),
        CASE WHEN f->'parameters'->>'dockingStation' IN ('N2W', 'T3', 'S2W') THEN f->'parameters'->>'dockingStation' END
      )
    END AS station_name
  FROM map_versions mv
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(mv.body->'areas') = 'array' THEN mv.body->'areas' ELSE '[]'::jsonb END) a
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(a->'facilities') = 'array' THEN a->'facilities' ELSE '[]'::jsonb END) f
  CROSS JOIN LATERAL (VALUES (f->>'id'), (CASE WHEN f->>'type' = 'DockingPoint' THEN TRIM(f->'parameters'->>'stationId') END)) k(station_key)
  WHERE mv.version = 0
    AND (
      (f->>'type' = 'DockingPoint' AND NULLIF(TRIM(f->'parameters'->>'stationId'), '') IS NOT NULL)
      OR (f->>'type' = 'Waypoint' AND NULLIF(TRIM(f->>'customName'), '') IS NOT NULL)
    )
    AND jsonb_typeof(f->'parameters'->'refFieldXM') = 'number'
    AND jsonb_typeof(f->'parameters'->'refFieldYM') = 'number'
    AND NULLIF(k.station_key, '') IS NOT NULL
  ORDER BY mv.map_id, k.station_key, (f->>'type' = 'DockingPoint') DESC
)`;function u(t,e){return`(SELECT msn.station_name FROM map_station_names msn
      WHERE msn.map_id = ${t}.payload->>'plan_map_id' AND msn.station_key = ${e} AND msn.station_name IS NOT NULL
      LIMIT 1)`}function D(t){return`COALESCE((
      SELECT jsonb_agg(
        CASE WHEN msn.station_name IS NOT NULL THEN s.st || jsonb_build_object('station_name', msn.station_name) ELSE s.st END
        ORDER BY s.ord
      )
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(${t}.payload->'stations') = 'array' THEN ${t}.payload->'stations' ELSE '[]'::jsonb END
      ) WITH ORDINALITY AS s(st, ord)
      LEFT JOIN map_station_names msn
        ON msn.map_id = ${t}.payload->>'plan_map_id' AND msn.station_key = s.st->>'station_id' AND msn.station_name IS NOT NULL
    ), '[]'::jsonb)`}var M=`
SELECT
  COUNT(*)::int AS total_events,
  COUNT(*) FILTER (WHERE NOT COALESCE(is_acknowledged, false))::int AS unprocessed_events,
  COUNT(*) FILTER (WHERE COALESCE(is_acknowledged, false))::int AS processed_events
FROM security_event_logs
WHERE created_at >= ${d}
`.trim();var W=`
SELECT
  -- event_key\uFF1A\u4E2D\u5FC3\u7AEF\u5167\u90E8\u8B58\u5225\uFF0C\u4E8B\u4EF6\u8F2A\u64AD\u7528\u5B83\u7576\u6BCF\u4E00\u5217\u7684 key\u3002event_id \u662F\u8ECA\u7AEF\u539F\u503C\uFF0C\u4E0D\u540C\u8ECA\u3001
  -- \u4E0D\u540C\u65E5\u53EF\u4EE5\u76F8\u540C\uFF08\u5354\u8B70\u662F\u6BCF\u65E5\u91CD\u7F6E\u7684\u6D41\u6C34\u865F\uFF09\uFF0C\u4E0D\u80FD\u7576 key
  id::text AS event_key,
  event_id,
  COALESCE(category_label, '\u672A\u5206\u985E') AS category,
  vehicle_code,
  CASE WHEN COALESCE(is_acknowledged, false) THEN '\u5DF2\u78BA\u8A8D' ELSE '\u672A\u78BA\u8A8D' END AS status_label,
  to_char(to_timestamp((created_at::bigint) / 1000.0), 'YYYY.MM.DD HH24:MI:SS') AS event_time,
  COALESCE(display_message, detail, event_code::text) AS message,
  COALESCE(sub_label, vehicle_code) AS sub_label,
  COALESCE(is_acknowledged, false) AS is_acknowledged,
  severity::text AS severity
FROM security_event_logs
WHERE created_at >= ${d}
-- \u7F6E\u9802\uFF1A\u672A\u78BA\u8A8D\u7684\u56B4\u91CD\u3001\u8B66\u544A\u4E8B\u4EF6\u6392\u5728\u524D\u9762\uFF0C\u540C\u4E00\u7D1A\u518D\u7167\u6642\u9593\uFF08BUG-072\uFF09\u3002\u8DEF\u53E3\u806F\u9396\u8ACB\u6C42\u4E00\u5929\u5169\u5343\u591A\u7B46\uFF0C
-- \u53EA\u7167\u6642\u9593\u6392\u6703\u628A\u6545\u969C\u64E0\u51FA\u6E05\u55AE
ORDER BY
  CASE
    WHEN COALESCE(is_acknowledged, false) THEN 3
    WHEN severity::text = 'CRITICAL' THEN 0
    WHEN severity::text = 'WARNING' THEN 1
    ELSE 2
  END,
  created_at DESC
LIMIT 12
`.trim();var w=`
SELECT
  COUNT(*)::int AS total_shifts,
  COUNT(*) FILTER (WHERE status = 'END')::int AS completed_shifts,
  COUNT(*) FILTER (WHERE status = 'FAULTED' AND NOT (payload ? 'cancel_requested_at'))::int AS delayed_shifts,
  COALESCE(
    ROUND(
      100.0 * COUNT(*) FILTER (WHERE status = 'END')::numeric
      / NULLIF(COUNT(*)::numeric, 0)
    )::int,
    0
  ) AS achievement_pct,
  (
    '\u9054\u6210\u4E86 '
    || COALESCE(
      ROUND(
        100.0 * COUNT(*) FILTER (WHERE status = 'END')::numeric
        / NULLIF(COUNT(*)::numeric, 0)
      )::int,
      0
    )::text
    || '%'
  ) AS achievement_line,
  (COUNT(*) - COUNT(*) FILTER (WHERE status = 'END'))::int AS remaining_shifts,
  CASE
    WHEN COALESCE(
      ROUND(
        100.0 * COUNT(*) FILTER (WHERE status = 'END')::numeric
        / NULLIF(COUNT(*)::numeric, 0)
      )::int,
      0
    ) >= 100 THEN ''
    ELSE (
      '\u5269\u9918'
      || (COUNT(*) - COUNT(*) FILTER (WHERE status = 'END'))::text
      || '\u73ED\u6B21'
    )
  END AS remaining_line
FROM operation_orders
WHERE created_at >= ${d}
  AND (order_id LIKE 'DEMO-%' OR vehicle_code LIKE 'PMS%')
`.trim(),x=`
SELECT
  CASE WHEN d.level IS NULL THEN '\u6B63\u5E38\u71DF\u904B' ELSE '\u964D\u7D1A\u904B\u8F49' END AS mode_label,
  'Level ' || COALESCE(d.level, 1)::text AS mode_level
FROM (SELECT 1) AS one
LEFT JOIN LATERAL (
  SELECT level FROM degraded_operation_executions
  WHERE execution_status = 'active'
  ORDER BY created_at DESC
  LIMIT 1
) AS d ON true
`.trim(),P=`
WITH t AS (
  SELECT
    status,
    COALESCE(delay_minutes, 0) AS delay_min,
    (COALESCE(payload->'cancel_requested_at', 'null'::jsonb) <> 'null'::jsonb) AS cancelled
  FROM operation_orders
  WHERE payload->>'operating_day' = operating_day()
    AND payload->>'task_type' = 'passenger'
),
c AS (
  SELECT
    COUNT(*)::int AS total,
    COUNT(*) FILTER (WHERE status = 'END')::int AS done,
    COUNT(*) FILTER (WHERE status = 'END' AND delay_min = 0)::int AS done_ontime,
    COUNT(*) FILTER (WHERE delay_min > 0 AND status IN ('PROCESSING', 'END'))::int AS delayed,
    COUNT(*) FILTER (WHERE status = 'FAULTED' AND NOT cancelled)::int AS abnormal,
    COUNT(*) FILTER (WHERE status = 'FAULTED' AND cancelled)::int AS cancelled_n
  FROM t
)
SELECT
  CASE WHEN done > 0 THEN ROUND(done_ontime * 1000.0 / done) / 10 ELSE 0 END::float AS ontime_pct,
  ('\u6E96\u9EDE\u7387 ' || TO_CHAR(CASE WHEN done > 0 THEN ROUND(done_ontime * 1000.0 / done) / 10 ELSE 0 END, 'FM990.0') || '%') AS ontime_badge,
  CASE WHEN total > 0 THEN ROUND(done * 1000.0 / total) / 10 ELSE 0 END::float AS achievement_pct,
  total AS total_count,
  done AS completed_count,
  delayed AS delayed_count,
  abnormal AS abnormal_count,
  cancelled_n AS cancelled_count,
  ('\u7E3D\u5171 ' || total::text) AS total_pill,
  ('\u5B8C\u6210 ' || done::text) AS completed_pill
FROM c
`.trim(),k=`
SELECT
  '\u7576\u524D\u73ED\u8868 \u57F7\u884C\u65BC 00:00'::text AS schedule_meta,
  '\u9032\u884C\u4E2D'::text AS status_label,
  'RUNNING'::text AS status_code,
  '\u9AD8\u904B\u91CF\u73ED\u8868'::text AS schedule_name,
  'Jack'::text AS reviewer_name,
  '\u51CC\u6668\u6642\u6BB5 \u73ED\u8DDD 540 \u79D2 \u904B\u91CF 400 pphp'::text AS period_1,
  '\u96E2\u5CF0\u6642\u6BB5 \u73ED\u8DDD 360 \u79D2 \u904B\u91CF 600 pphp'::text AS period_2,
  '\u5C16\u5CF0\u6642\u6BB5 \u73ED\u8DDD 180 \u79D2 \u904B\u91CF 1,200 pphp'::text AS period_3
`.trim(),$=`
SELECT
  COALESCE(NULLIF(display_message, ''), NULLIF(category_label, ''), event_code::text) AS event_title,
  COALESCE(vehicle_code, '') || ' \u56B4\u91CD' AS event_level,
  TO_CHAR(to_timestamp(created_at / 1000) AT TIME ZONE current_setting('TimeZone'), 'YYYY.MM.DD') AS event_date,
  TO_CHAR(to_timestamp(created_at / 1000) AT TIME ZONE current_setting('TimeZone'), 'HH24:MI:SS') AS event_time,
  '\u7121\u66F4\u591A\u4E8B\u4EF6'::text AS empty_hint
FROM security_event_logs
WHERE severity = 'CRITICAL'
  AND created_at >= operating_day_start_ms()
ORDER BY created_at DESC
LIMIT 1
`.trim(),G=`
SELECT
  vehicle_code
FROM vehicles
WHERE vehicle_code LIKE 'PMS%'
ORDER BY vehicle_code
`.trim(),j=`
SELECT
  (
    SELECT utilization FROM capacity_trend_demo_points
    WHERE demo_set_id = 'DEMO'
    ORDER BY ABS(offset_minutes)
    LIMIT 1
  )::int AS live_val,
  1200 AS target_val,
  200 AS avail_val,
  '\u53EF\u8ABF\u5EA62\u8F1B' AS avail_hint,
  (
    SELECT utilization FROM capacity_trend_demo_points
    WHERE demo_set_id = 'DEMO' AND offset_minutes >= 30
    ORDER BY offset_minutes ASC
    LIMIT 1
  )::int AS next_val,
  to_char(date_trunc('minute', timezone(current_setting('TimeZone'), NOW())) + interval '60 minutes', 'HH24:MI') AS next_hint
`.trim(),B=`
SELECT
  to_char(
    date_trunc('minute', timezone(current_setting('TimeZone'), NOW())) + (offset_minutes || ' minutes')::interval,
    'HH24:MI'
  ) AS time,
  actual_util,
  forecast_util,
  segment_code,
  is_anomaly,
  anomaly_label
FROM capacity_trend_demo_points
WHERE demo_set_id = 'DEMO'
ORDER BY offset_minutes
`.trim();var Y=`
SELECT
  COUNT(DISTINCT fs.zone)::int AS active_zones,
  (SELECT COUNT(DISTINCT zone) FROM facility_slots WHERE zone LIKE '\u6574\u5099-%' AND is_active = true)::int AS total_zones
FROM facility_slots fs
LEFT JOIN slot_statuses st ON st.slot_id = fs.slot_id
WHERE fs.zone LIKE '\u6574\u5099-%' AND fs.is_active = true
  AND (
    COALESCE((st.raw_payload->>'occupancy')::int, 0) > 0
    OR st.status IN ('OCCUPIED', 'CHARGING', 'ERROR')
    OR st.vehicle_code IS NOT NULL
  )
`.trim();var z=`
SELECT
  status_code,
  ROUND(100.0 * COUNT(*)::numeric / NULLIF(SUM(COUNT(*)) OVER (), 0), 1) AS pct,
  COUNT(*)::int AS vehicle_count
FROM (
  SELECT
    CASE
      WHEN EXISTS (
        SELECT 1 FROM operation_orders o
        WHERE o.vehicle_code = v.vehicle_code
          AND ${a("o")} IN ('MAINLINE', 'TEST')
          AND o.status = 'PROCESSING'
          AND o.planned_start <= operating_now_ms()
          AND COALESCE(o.planned_end, o.planned_start + 600000)
              >= operating_now_ms() - 60000
      ) THEN 'IN_SERVICE'
      WHEN EXISTS (
        SELECT 1 FROM operation_orders o
        WHERE o.vehicle_code = v.vehicle_code
          AND ${a("o")} = 'MAINTENANCE'
          AND o.status = 'PROCESSING'
          AND o.planned_start <= operating_now_ms()
          AND COALESCE(o.planned_end, o.planned_start + 1800000)
              >= operating_now_ms() - 60000
      ) THEN 'MAINTENANCE'
      WHEN EXISTS (
        SELECT 1 FROM slot_statuses ss
        JOIN facility_slots fs ON fs.slot_id = ss.slot_id
        WHERE ss.vehicle_code = v.vehicle_code
          AND fs.zone LIKE '\u6574\u5099-%'
          AND ss.status IN ('OCCUPIED', 'CHARGING', 'ERROR')
          AND ss.last_updated >= (EXTRACT(EPOCH FROM now()) * 1000)::bigint - 120000
      ) THEN 'MAINTENANCE'
      ELSE 'STANDBY'
    END AS status_code
  FROM vehicles v
  WHERE v.is_active = true
    AND (v.vehicle_code LIKE 'PMS%' OR v.vehicle_code LIKE 'AMR-%' OR v.vehicle_code LIKE 'AGV-%')
) fleet
GROUP BY status_code
ORDER BY CASE status_code
  WHEN 'IN_SERVICE' THEN 1
  WHEN 'MAINTENANCE' THEN 2
  ELSE 3
END
`.trim(),q=`
SELECT
  v.vehicle_code,
  COALESCE(v.display_name, v.vehicle_code) AS vehicle_display,
  active_order.priority_level,
  active_order.business_kind AS line_kind,
  active_order.status AS order_status,
  active_order.trip_code,
  active_order.maint_type_label,
  active_order.maint_type_bg,
  active_order.maint_type_color,
  CASE
    WHEN active_order.business_kind = 'MAINLINE' THEN active_order.trip_code
    WHEN active_order.business_kind = 'MAINTENANCE' THEN active_order.maint_type_label
    WHEN active_order.business_kind = 'TRANSITION' THEN '\u904E\u6E21'
    ELSE NULL
  END AS badge_label,
  CASE
    WHEN active_order.business_kind = 'MAINLINE' THEN 'mainline'
    WHEN active_order.business_kind = 'MAINTENANCE' THEN 'maintenance'
    WHEN active_order.business_kind = 'TRANSITION' THEN 'transition'
    ELSE NULL
  END AS badge_kind,
  -- \u904E\u6E21\u6A19\u7C64\u7684\u63D0\u793A\uFF1A\u51FA\u5EE0 E3\u3001\u5165\u5EE0 D2\u3001\u5F85\u547D D3\u3001\u66AB\u505C D1\uFF08\u8DDF\u73ED\u6B21\u5361\u6A19\u984C\u540C\u4E00\u5957\u898F\u5247\uFF09
  CASE
    WHEN active_order.business_kind = 'TRANSITION' THEN ${T("active_order")}
    ELSE active_order.trip_code
  END AS badge_detail,
  CASE
    WHEN active_order.business_kind = 'MAINTENANCE' THEN COALESCE(active_order.maint_type_bg, '#422006')
    WHEN active_order.business_kind = 'TRANSITION' THEN '#6D28D9'
    ELSE COALESCE(m.trip_badge_bg, '#7e57c2')
  END AS trip_badge_bg,
  CASE
    WHEN active_order.business_kind = 'MAINTENANCE' THEN COALESCE(active_order.maint_type_color, '#FD9A00')
    WHEN active_order.business_kind = 'TRANSITION' THEN '#FFFFFF'
    ELSE COALESCE(m.trip_badge_color, '#f3e8ff')
  END AS trip_badge_color,
  COALESCE(m.badge_outline, '0') AS badge_outline,
  NULL::text AS overall_health,
  ''::text AS alert_message,
  '#52525b'::text AS card_border_color,
  NULL::text AS status_computing,
  NULL::text AS status_sensing,
  NULL::text AS status_communication,
  NULL::text AS status_chassis,
  COALESCE(NULLIF(TRIM(m.segment_label), ''), '\u2014') AS segment_label,
  m.demo_speed::numeric AS demo_speed,
  m.demo_load::numeric AS demo_load
FROM vehicles v
LEFT JOIN vehicle_monitor_demo m ON m.vehicle_code = v.vehicle_code
LEFT JOIN LATERAL (
  SELECT o.*, ${a("o")} AS business_kind
  FROM operation_orders o
  WHERE o.vehicle_code = v.vehicle_code
    AND o.status IN ('PENDING', 'PROCESSING', 'FAULTED')
    AND ${E("o")}
    AND ${c("o")}
  ORDER BY ${i("o")}, o.priority_level DESC, o.planned_start
  LIMIT 1
) active_order ON true
WHERE v.is_active = true
  AND v.vehicle_code LIKE 'PMS%'
ORDER BY v.vehicle_code
`.trim(),Q=`
SELECT
  COALESCE(active_zones, 0)::text || ' / ' || COALESCE(total_zones, 6)::text AS header_line
FROM (
  SELECT
    COUNT(DISTINCT fs.zone) FILTER (
      WHERE st.status IN ('OCCUPIED', 'CHARGING', 'ERROR') OR st.vehicle_code IS NOT NULL
    )::int AS active_zones,
    (SELECT COUNT(DISTINCT zone) FROM facility_slots WHERE zone LIKE '\u6574\u5099-%' AND is_active = true)::int AS total_zones
  FROM facility_slots fs
  LEFT JOIN slot_statuses st ON st.slot_id = fs.slot_id
  WHERE fs.zone LIKE '\u6574\u5099-%' AND fs.is_active = true
) sub
`.trim(),J=`
-- \u6642\u9593\u7167\u7CFB\u7D71\u57FA\u790E\u8A2D\u5B9A\u7684\u6642\u5340\uFF1A\u67E5\u8A62\u670D\u52D9\u6BCF\u6B21\u57F7\u884C\u524D\u628A\u9023\u7DDA\u6642\u5340\u8A2D\u6210\u5B83\uFF08BUG-093\uFF09\uFF0C\u4E0D\u5BEB\u6B7B\u53F0\u5317
WITH ${g},
active_orders AS (
  SELECT
    o.*,
    v.display_name,
    -- \u7AD9\u5E8F\u8207\u8D77\u8A16\u9EDE\u63DB\u6210\u76EE\u524D\u5716\u8CC7\u4E0A\u7684\u7AD9\u540D\uFF08\u540C\u4E00\u5F35\u5716\u3001\u540C\u4E00\u500B\u7AD9\u9EDE ID\uFF1B\u5716\u4E0A\u6C92\u6709\u5C31\u4FDD\u7559\u4E0B\u55AE\u6642\u7684\u5FEB\u7167\uFF09
    ${D("o")} AS current_stations,
    ${u("o","o.payload->'origin'->>'id'")} AS current_origin_name,
    ${u("o","o.payload->'destination'->>'id'")} AS current_destination_name,
    COALESCE(NULLIF(TRIM(o.payload->>'card_label'), ''), '\u71DF\u904B') AS card_label,
    ${a("o")} AS business_kind,
    CASE
      WHEN o.planned_start IS NOT NULL THEN
        EXTRACT(HOUR FROM timezone(current_setting('TimeZone'), to_timestamp(o.planned_start / 1000)))::int * 60
        + EXTRACT(MINUTE FROM timezone(current_setting('TimeZone'), to_timestamp(o.planned_start / 1000)))::int
      -- \u6C92\u6709\u8A08\u756B\u767C\u8ECA\u6642\u523B\u5C31\u662F\u6C92\u6709\uFF0C\u4E0D\u5F9E\u73ED\u6B21\u4EE3\u865F\u63A8
      ELSE NULL
    END AS trip_start_minutes,
    first_st.station_id AS route_origin,
    mid_st.station_id AS route_mid,
    last_st.station_id AS route_destination,
    /*
     * \u4E00\u53F0\u8ECA\u53EA\u5217\u4E00\u5F35\u55AE\uFF0C\u800C\u4E14<strong>\u8ECA\u5BE6\u969B\u5728\u505A\u7684\u90A3\u5F35\u512A\u5148</strong>\u3002
     *
     * \u4EE5\u524D\u5148\u6BD4\u300C\u8A08\u756B\u6642\u9593\u7A97\u6709\u6C92\u6709\u6DB5\u84CB\u73FE\u5728\u300D\uFF1A\u524D\u73ED\u665A\u4E86\u5E7E\u5341\u79D2\u3001\u4E0B\u4E00\u73ED\u7684\u6642\u9593\u7A97\u5DF2\u7D93\u958B\u59CB\uFF0C
     * \u5361\u7247\u5C31\u5148\u63DB\u6210\u4E0B\u4E00\u73ED\u2014\u2014\u756B\u9762\u4E0A\u986F\u793A\u4E0B\u4E00\u73ED\u5F85\u767C\uFF0C\u8ECA\u537B\u9084\u5728\u8DD1\u4E0A\u4E00\u73ED\u3002\u73FE\u5728\u4F9D\u5BE6\u969B\u72C0\u614B\u6392\uFF1A
     * \u57F7\u884C\u4E2D\u7684\u55AE\u6C38\u9060\u6392\u524D\u9762\uFF08\u4E0D\u7BA1\u8A08\u756B\u7D50\u675F\u6642\u9593\u904E\u4E86\u6C92\uFF09\uFF0C\u5176\u6B21\u662F\u6545\u969C\uFF1B\u63A5\u4E0B\u4F86\u8981\u767C\u7684 PENDING \u53EA\u6709\u5728\u9019\u53F0
     * \u8ECA\u6C92\u6709\u9032\u884C\u4E2D\u7684\u55AE\u6642\u624D\u6703\u51FA\u73FE\u3002
     */
    ROW_NUMBER() OVER (
      PARTITION BY o.vehicle_code
      ORDER BY
        ${i("o")},
        o.priority_level DESC,
        CASE ${a("o")} WHEN 'MAINLINE' THEN 0 WHEN 'TRANSITION' THEN 1 ELSE 2 END,
        (
          o.planned_start <= operating_now_ms()
          AND COALESCE(o.planned_end, o.planned_start + 600000)
              >= operating_now_ms()
        ) DESC,
        o.planned_start
    ) AS vehicle_rank,
    /* \u8ECA\u7AEF\u6700\u5F8C\u4E00\u6B21\u56DE\u5831\u8DDD\u4ECA\u591A\u4E45\uFF08\u6BEB\u79D2\uFF09\uFF1B\u5F9E\u6C92\u56DE\u5831\u904E\u5C31\u7576\u4F5C\u5F88\u4E45 */
    (EXTRACT(EPOCH FROM now()) * 1000)::bigint
      - COALESCE((o.payload->>'updated_at')::bigint, 0) AS report_age_ms,
    /* \u9019\u73ED\u9084\u5728\u8DD1\uFF0C\u5DF2\u88AB\u5224\u5B9A\u5EF6\u8AA4\uFF08\u5224\u5B9A\u5728\u5F8C\u7AEF\u5BEB\u9032 delay_minutes\uFF0C\u9019\u88E1\u4E0D\u6BD4\u6642\u9593\uFF09 */
    (o.status = 'PROCESSING' AND COALESCE(o.delay_minutes, 0) > 0) AS is_overdue,
    /* \u540C\u4E00\u53F0\u8ECA\u6709\u4E0B\u4E00\u73ED\u5DF2\u7D93\u5230\u9EDE\u3001\u53EA\u662F\u88AB\u9019\u73ED\u4F54\u4F4F */
    EXISTS (
      SELECT 1 FROM operation_orders nx
      WHERE nx.vehicle_code = o.vehicle_code
        AND nx.order_id <> o.order_id
        AND nx.status = 'PENDING'
        AND nx.planned_start <= operating_now_ms()
        AND COALESCE(nx.planned_end, nx.planned_start + 600000)
            >= operating_now_ms() - 60000
    ) AS next_due_waiting
  FROM operation_orders o
  JOIN vehicles v ON v.vehicle_code = o.vehicle_code
  LEFT JOIN operation_routes r ON r.route_id = o.route_id
  LEFT JOIN LATERAL (
    SELECT station_id FROM operation_route_stations
    WHERE route_id = o.route_id ORDER BY sequence_order ASC LIMIT 1
  ) first_st ON true
  LEFT JOIN LATERAL (
    SELECT station_id FROM operation_route_stations
    WHERE route_id = o.route_id ORDER BY sequence_order ASC OFFSET 1 LIMIT 1
  ) mid_st ON true
  LEFT JOIN LATERAL (
    SELECT station_id FROM operation_route_stations
    WHERE route_id = o.route_id ORDER BY sequence_order DESC LIMIT 1
  ) last_st ON true
  -- \u6B63\u7DDA\u8207\u904E\u6E21\uFF08\u4EBA\u5DE5\u6E2C\u8A66\u55AE\u53E6\u5217\u70BA TEST\uFF0C\u7167\u820A\u986F\u793A\u5728\u9019\u88E1\uFF0C\u4F46\u4E0D\u7B97\u6B63\u7DDA\u71DF\u904B\u6578\uFF09\uFF1B\u6574\u5099\u55AE\u53EA\u5728\u6574\u5099\u540D\u518A
  WHERE ${a("o")} IN ('MAINLINE', 'TRANSITION', 'TEST')
    AND NULLIF(TRIM(o.trip_code), '') IS NOT NULL
    AND o.status IN ('PENDING', 'PROCESSING', 'FAULTED')
    AND ${E("o")}
    /*
     * \u53EA\u770B\u76EE\u524D\u6709\u6548\u7684\u4EFB\u52D9\uFF08liveTaskScopeSql\uFF09\uFF1A\u76EE\u524D\u71DF\u904B\u65E5\u3001\u6642\u7A97\u6DB5\u84CB\u73FE\u5728\u6216\u8ECA\u7AEF\u9084\u5728\u56DE\u5831\u7684\u55AE\u3002
     *
     * \u5C11\u4E86\u71DF\u904B\u65E5\u689D\u4EF6\uFF0C\u540C\u4E00\u500B\u73ED\u6B21\u4EE3\u865F\u6703\u628A\u6BCF\u4E00\u5929\u7684\u90A3\u4E00\u7B46\u90FD\u6488\u51FA\u4F86\uFF08\u5BE6\u6E2C TS1217 \u4E00\u6B21\u56DE\u5341\u4E5D\u5217\uFF09\uFF1B
     * \u5C11\u4E86\u300C\u9084\u6C92\u7D50\u675F\u300D\uFF0C\u6392\u73ED\u5F15\u64CE\u6C92\u6536\u4E7E\u6DE8\u7684\u5E7E\u767E\u7B46\u6BAD\u5C4D PROCESSING \u6703\u585E\u6EFF\u5361\u7247\u3002\u57F7\u884C\u4E2D\u7684\u55AE\u4E0D\u770B\u8A08\u756B\u7D50\u675F
     * \u6642\u9593\uFF0C\u770B\u8ECA\u7AEF\u5341\u5206\u9418\u5167\u6709\u6C92\u6709\u56DE\u5831\uFF1B\u534A\u5206\u9418\u5230\u5341\u5206\u9418\u4E4B\u9593\u6A19\u300C\u8CC7\u6599\u904E\u671F\u300D\uFF0C\u4E0D\u81EA\u52D5\u63DB\u6210\u5225\u7684\u73ED\u6B21\u3002
     */
    AND ${c("o")}
),
route_json AS (
  SELECT
    o.order_id,
    json_agg(
      json_build_object(
        'name', COALESCE(NULLIF(rs.station_display_name, ''), rs.station_id),
        'station_id', rs.station_id,
        'actions', COALESCE((
          SELECT json_agg(json_build_object(
            'action_id', a.action_id,
            'action_type', a.action_type,
            'action_status', a.action_status,
            'trigger_offset_m', a.trigger_offset_m
          ) ORDER BY a.action_id)
          FROM order_action_states a
          WHERE a.order_id = o.order_id AND a.station_id = rs.station_id
        ), '[]'::json)
      ) ORDER BY rs.sequence_order
    )::text AS route_stations
  FROM active_orders o
  JOIN operation_route_stations rs ON rs.route_id = o.route_id
  GROUP BY o.order_id
)
SELECT
  o.order_id AS shift_key,
  o.vehicle_code,
  o.trip_code,
  -- \u5361\u7247\u6A19\u984C\uFF1A\u904E\u6E21\u55AE\u7528\u300C\u7528\u9014\uFF0B\u8A2D\u65BD\u300D\u77ED\u540D\u7A31\uFF08\u51FA\u5EE0 E3\u3001\u5165\u5EE0 D2\u3001\u5F85\u547D D3\u3001\u66AB\u505C D1\uFF09\uFF0C\u4F86\u81EA\u4E0B\u55AE\u6642\u5B58\u7684
  -- transition_label\uFF1B\u820A\u55AE\u6C92\u6709\u5C31\u7167\u7D50\u69CB\u5316\u7684\u4EFB\u52D9\u5B50\u985E\u578B\u63A8\u5F85\u547D\uFF0F\u66AB\u505C\uFF0C\u5176\u4ED6\u4E00\u5F8B\u4E2D\u6027\u7684\u300C\u904E\u6E21\u300D\uFF0C\u4E0D\u5F9E\u4EE3\u865F\u731C\u3002
  -- trip_code \u539F\u6A23\u4FDD\u7559\uFF08\u8A73\u60C5\u3001\u7D00\u9304\u3001MQTT \u5C0D\u61C9\u90FD\u7528\u5B83\uFF09
  CASE
    WHEN o.business_kind <> 'TRANSITION' THEN o.trip_code
    ELSE ${T("o")}
  END AS display_code,
  CONCAT(o.trip_code, ' ', COALESCE(o.display_name, o.vehicle_code)) AS trip_header,
  CASE WHEN o.business_kind = 'TRANSITION' THEN '\u904E\u6E21' ELSE o.card_label END AS direction_label,
  '#2B7FFF' AS direction_pill_bg,
  '#FFFFFF' AS direction_pill_color,
  '\u4E0B\u4E00\u7AD9' AS station_label,
  CASE
    WHEN o.status = 'PROCESSING' AND o.report_age_ms > 30000 THEN '\u901A\u8A0A\u4E2D\u65B7\uFF0C\u8CC7\u6599\u904E\u671F'
    WHEN o.is_overdue AND o.next_due_waiting THEN '\u903E\u6642\uFF0C\u5F8C\u7E8C\u73ED\u6B21\u7B49\u5F85\u524D\u73ED\u5B8C\u6210'
    WHEN o.is_overdue THEN '\u903E\u6642\uFF0C\u4ECD\u5728\u57F7\u884C'
    ELSE '\u5269\u9918\u5230\u7AD9'
  END AS eta_label,
  o.status AS order_status,
  CASE
    WHEN o.status = 'FAULTED' THEN '\u6545\u969C'
    WHEN o.status = 'PENDING' THEN '\u5F85\u767C'
    WHEN o.status = 'PROCESSING' AND o.report_age_ms > 30000 THEN '\u8CC7\u6599\u904E\u671F'
    WHEN COALESCE(o.delay_minutes, 0) > 0 THEN '\u5EF6\u8AA4'
    WHEN o.status = 'PROCESSING' THEN '\u6E96\u6642'
    ELSE '\u5F85\u547D'
  END AS status_label,
  CASE
    WHEN o.status = 'FAULTED' THEN '#450a0a'
    WHEN o.status = 'PENDING' THEN '#27272a'
    WHEN o.status = 'PROCESSING' AND o.report_age_ms > 30000 THEN '#27272a'
    WHEN COALESCE(o.delay_minutes, 0) > 0 THEN '#422006'
    WHEN o.status = 'PROCESSING' THEN 'rgba(0, 212, 146, 0.3)'
    ELSE '#27272a'
  END AS status_bg,
  CASE
    WHEN o.status = 'FAULTED' THEN '#f87171'
    WHEN o.status = 'PENDING' THEN '#a1a1aa'
    WHEN o.status = 'PROCESSING' AND o.report_age_ms > 30000 THEN '#a1a1aa'
    WHEN COALESCE(o.delay_minutes, 0) > 0 THEN '#fb923c'
    WHEN o.status = 'PROCESSING' THEN '#00BC7D'
    ELSE '#a1a1aa'
  END AS status_color,
  CASE
    WHEN o.status = 'FAULTED' THEN 'rgba(239,68,68,0.75)'
    WHEN o.status = 'PROCESSING' AND o.report_age_ms > 30000 THEN 'rgba(113,113,122,0.55)'
    WHEN COALESCE(o.delay_minutes, 0) > 0 THEN 'rgba(249,115,22,0.75)'
    WHEN o.status = 'PROCESSING' THEN '#009966'
    WHEN o.status = 'PENDING' THEN 'rgba(113,113,122,0.45)'
    ELSE 'rgba(113,113,122,0.35)'
  END AS card_border_color,
  /*
   * \u8D77\uFF0F\u4E2D\uFF0F\u8A16\u4E09\u7AD9\u76F4\u63A5\u53D6 payload \u7684\u7AD9\u5E8F\u3002
   *
   * \u9019\u4E09\u6B04\u539F\u672C\u662F\u7167\u65B9\u5411\u5BEB\u6B7B\u7684\u5B57\u4E32\uFF0C\u65B9\u5411\u4E00 null \u5C31\u6574\u6392\u4E00\u6A23\u3002\u771F\u6B63\u7684\u7AD9\u5E8F\u5728
   * payload->'stations' \u88E1\uFF0C\u6BCF\u4E00\u73ED\u90FD\u4E0D\u540C\uFF0C\u7167\u5B83\u53D6\u624D\u662F\u9019\u4E00\u73ED\u771F\u7684\u6703\u505C\u7684\u7AD9\u3002
   */
  COALESCE(
    (SELECT st->>'station_name' FROM jsonb_array_elements(o.current_stations) st
      ORDER BY (st->>'order')::int ASC LIMIT 1),
    NULLIF(COALESCE(o.current_origin_name, o.payload->'origin'->>'name'), ''),
    NULLIF(o.route_origin, ''),
    '\u2014'
  ) AS st_a,
  -- \u8D77\u8A16\u9EDE\u7684\u7AD9\u9EDE ID\uFF1A\u6C92\u6709\u7AD9\u5E8F\u7684\u55AE\uFF08\u9032\u51FA\u5EE0\u3001\u5F85\u547D\uFF09\u756B\u8D77\u9EDE\u2192\u7D42\u9EDE\u6642\uFF0C\u8ECA\u7AEF\u56DE\u5831\u7684\u76EE\u6A19\u7AD9\u8981\u9760\u5B83\u5C0D\u4E0A
  NULLIF(o.payload->'origin'->>'id', '') AS origin_station_id,
  NULLIF(o.payload->'destination'->>'id', '') AS destination_station_id,
  COALESCE(
    (SELECT st->>'station_name' FROM jsonb_array_elements(o.current_stations) st
      ORDER BY (st->>'order')::int ASC OFFSET 1 LIMIT 1),
    NULLIF(o.route_mid, ''),
    NULLIF(COALESCE(o.current_destination_name, o.payload->'destination'->>'name'), ''),
    '\u2014'
  ) AS st_b,
  COALESCE(
    (SELECT st->>'station_name' FROM jsonb_array_elements(o.current_stations) st
      ORDER BY (st->>'order')::int DESC LIMIT 1),
    NULLIF(COALESCE(o.current_destination_name, o.payload->'destination'->>'name'), ''),
    NULLIF(o.route_destination, ''),
    '\u2014'
  ) AS st_c,
  COALESCE(
    NULLIF(rj.route_stations, '[]'),
    -- \u5373\u6642\u8ABF\u5EA6\u5F15\u64CE\u4E0B\u7684\u8A02\u55AE\u6C92\u6709 route_id\uFF08\u90A3\u5F35\u8868\u53EA\u6709\u5169\u7B46\u820A\u7684 D/U \u8DEF\u7DDA\uFF09\uFF0C
    -- \u7AD9\u5E8F\u6539\u653E\u5728 payload\u3002\u9019\u4E00\u652F\u624D\u662F\u65B0\u73ED\u8868\u7684\u771F\u7AD9\u5E8F\uFF0C\u512A\u5148\u65BC\u4E0B\u9762\u7684\u56FA\u5B9A\u5099\u63F4\u3002
    (
      SELECT json_agg(
        json_build_object(
          'name', COALESCE(NULLIF(st->>'station_name', ''), st->>'station_id'),
          'station_id', st->>'station_id',
          -- \u9019\u4E00\u7AD9\u662F\u505C\u9760\u9084\u662F\u53EA\u662F\u7D93\u904E\u3002\u73ED\u8868\u88E1\u300C\u4E0A\u884C\u8F49N2W\u6B63\u7DDA\u8D77\u9EDE\u300D\u9019\u7A2E\u8F49\u7DDA\u9EDE\u4E5F\u7B97\u4E00\u7AD9\uFF0C
          -- \u4F46\u8ECA\u4E0D\u505C\uFF0C\u505C\u7559\u79D2\u6578\u662F 0\u3002\u5361\u7247\u8981\u4E0D\u8981\u756B\u5B83\u7531\u5143\u4EF6\u6C7A\u5B9A\uFF0C\u9019\u88E1\u53EA\u628A\u4E8B\u5BE6\u5E36\u4E0A\u53BB\u3002
          'role', st->>'role',
          'dwell_seconds', COALESCE(FLOOR((st->>'dwell_seconds')::numeric)::int, 0),
          'actions', '[]'::json
        ) ORDER BY (st->>'order')::int
      )::text
      FROM jsonb_array_elements(
        CASE
          WHEN jsonb_typeof(o.current_stations) = 'array' THEN o.current_stations
          ELSE '[]'::jsonb
        END
      ) st
    ),
    '[]'
  ) AS route_stations,
  COALESCE(o.payload->'leg_eta_max', '{}'::jsonb)::text AS leg_eta_max,
  0 AS trip_leg_hint,
  /*
   * \u8ECA\u5B50\u73FE\u5728\u8DD1\u5728\u7B2C\u5E7E\u6BB5\uFF080 = \u7B2C\u4E00\u7AD9\u5230\u7B2C\u4E8C\u7AD9\uFF09\u3002
   *
   * \u539F\u672C\u662F\u62FF current_leg \u7684\u76EE\u6A19\u7AD9\u53BB\u8DDF route_mid \u6BD4\uFF0C\u5C0D\u5230\u5C31 0\u3001\u5C0D\u4E0D\u5230\u5C31 1\u2014\u2014route_mid
   * \u4F86\u81EA route_id\uFF0C\u800C\u9019\u88E1\u6BCF\u4E00\u7B46 route_id \u90FD\u662F null\uFF0C\u6240\u4EE5\u6C38\u9060\u662F 1\u3002\u73ED\u6B21\u7684\u7AD9\u6578\u53C8\u4E0D\u662F\u56FA\u5B9A
   * \u4E09\u7AD9\uFF08\u5BE6\u6E2C 2 \u5230 5 \u7AD9\u90FD\u6709\uFF09\uFF0C\u53EA\u6709 0/1 \u5169\u7A2E\u503C\u4E5F\u4E0D\u5920\u7528\u3002
   *
   * \u6539\u6210\u53BB payload \u7684\u7AD9\u5E8F\u88E1\u627E\u76EE\u6A19\u7AD9\u6392\u7B2C\u5E7E\uFF0C\u6E1B\u4E00\u5C31\u662F\u6BB5\u865F\u3002
   */
  CASE
    WHEN o.status = 'PENDING' THEN 0
    ELSE COALESCE(
      (
        SELECT GREATEST((st->>'order')::int - 2, 0)
        FROM jsonb_array_elements(
          CASE WHEN jsonb_typeof(o.current_stations) = 'array' THEN o.current_stations ELSE '[]'::jsonb END
        ) st
        WHERE st->>'station_id' = o.payload->'current_leg'->>'target_station_id'
        LIMIT 1
      ),
      (o.payload->>'segment_index')::int,
      0
    )
  END AS segment_index,
  /*
   * \u9019\u4E00\u6BB5\u9084\u5269\u5E7E %\uFF1A\u8DDF\u73ED\u6B21\u5361 MQTT \u7684\u7B97\u6CD5\u540C\u4E00\u5957\u2014\u2014\u300C\u5230\u76EE\u6A19\u7AD9\u8DDD\u96E2\uFF0F\u9019\u4E00\u6BB5\u89C0\u6E2C\u5230\u7684\u6700\u5927\u8DDD\u96E2\u300D
   * \uFF08payload.leg_distance_max_m\uFF0C\u5F8C\u7AEF\u5F9E\u9019\u4E00\u6BB5\u7B2C\u4E00\u5247\u56DE\u5831\u8A18\u4E0B\uFF09\u3002\u8DDD\u96E2\u662F\u5BE6\u969B\u4F4D\u7F6E\uFF1BETA \u6703\u96A8\u901F\u5EA6\u3001
   * \u505C\u7B49\u8207\u500D\u901F\u6539\u8B8A\uFF0C\u800C\u4E14\u5206\u6BCD\uFF08\u6392\u73ED\u71DF\u904B\u79D2\u6578\uFF09\u8DDF\u8ECA\u7AEF ETA\uFF08\u500D\u901F\u4E0B\u7684\u5BE6\u969B\u79D2\u6578\uFF09\u57FA\u6E96\u4E0D\u540C\uFF0C\u4E0D\u80FD\u62FF\u4F86\u7576\u9032\u5EA6\u3002
   * \u9084\u6C92\u6709\u8DDD\u96E2\u5206\u6BCD\u6642\u662F NULL\uFF08\u672A\u77E5\uFF09\uFF0C\u756B\u9762\u4FDD\u7559\u6700\u5F8C\u6709\u6548\u4F4D\u7F6E\uFF0C\u4E0D\u8DF3\u56DE\u8D77\u9EDE\u4E5F\u4E0D\u8DF3\u5230\u7D42\u9EDE\u3002
   */
  CASE
    WHEN o.status = 'PENDING' THEN 100
    WHEN jsonb_typeof(o.payload->'current_leg') = 'object'
      AND COALESCE((o.payload->'current_leg'->>'distance_to_target_m')::numeric, -1) = 0
      AND COALESCE((o.payload->'current_leg'->>'eta_seconds')::numeric, -1) <= 0
    THEN 0
    WHEN COALESCE((o.payload->'leg_distance_max_m'->>(o.payload->'current_leg'->>'target_station_id'))::numeric, 0) > 0
      AND (o.payload->'current_leg'->>'distance_to_target_m') IS NOT NULL
    THEN LEAST(100, GREATEST(0, ROUND(
      (o.payload->'current_leg'->>'distance_to_target_m')::numeric
      / (o.payload->'leg_distance_max_m'->>(o.payload->'current_leg'->>'target_station_id'))::numeric
      * 100
    )))::int
    ELSE NULL
  END AS segment_remain_pct,
  o.payload->'current_leg'->>'target_station_id' AS current_target_station_id,
  (o.payload->'current_leg'->>'distance_to_target_m')::numeric AS current_distance_m,
  COALESCE(o.payload->'leg_distance_max_m', '{}'::jsonb)::text AS leg_distance_max_m,
  /*
   * \u4E0B\u4E00\u7AD9\u3002
   *
   * \u539F\u672C\u6574\u6BB5\u90FD\u9760 route_id \u53BB operation_route_stations \u6488\u7AD9\u540D\uFF0Croute_id \u662F null \u5C31
   * \u6574\u6392\u986F\u793A\u540C\u4E00\u500B\u56FA\u5B9A\u5B57\u4E32\uFF08\u5BE6\u6E2C\u6BCF\u5F35\u5361\u90FD\u5BEB\u300CN2W\u4E0B\u884C\u300D\uFF09\u3002\u771F\u6B63\u7684\u4E0B\u4E00\u7AD9\u5728
   * payload->'current_leg'->>'target_station_id'\uFF0C\u7AD9\u540D\u5728 payload->'stations' \u88E1\u3002
   * \u9084\u6C92\u767C\u8ECA\u7684\u5C31\u986F\u793A\u8D77\u7AD9\uFF0C\u5176\u9918\u9000\u56DE\u7D42\u9EDE\u7AD9\u540D\u3002
   */
  COALESCE(
    (
      SELECT COALESCE(NULLIF(TRIM(rs.station_display_name), ''), rs.station_id)
      FROM operation_route_stations rs
      WHERE rs.route_id = o.route_id
        AND rs.station_id = NULLIF(TRIM(o.next_station), '')
      LIMIT 1
    ),
    (
      /*
       * \u300C\u4E0B\u4E00\u7AD9\u300D\u8981\u8AAA\u7684\u662F\u4E0B\u4E00\u500B\u6703\u505C\u7684\u7AD9\u3002
       *
       * \u8ECA\u7AEF\u56DE\u5831\u7684\u76EE\u6A19\u7AD9\u53EF\u80FD\u662F\u8F49\u7DDA\u9EDE\uFF08\u300C\u4E0A\u884C\u8F49N2W\u6B63\u7DDA\u8D77\u9EDE\u300D\uFF0C\u505C\u7559 0 \u79D2\uFF09\uFF0C\u90A3\u662F\u8DEF\u5F91\u4E0A\u7684
       * \u4E00\u500B\u9EDE\uFF0C\u4E0D\u662F\u4E00\u7AD9\u3002\u5F9E\u76EE\u6A19\u7AD9\u5F80\u5F8C\u627E\u7B2C\u4E00\u500B\u771F\u7684\u6703\u505C\u7684\u7AD9\u2014\u2014\u8D77\u7AD9\u3001\u7D42\u9EDE\u7AD9\uFF0C\u6216\u505C\u7559
       * \u79D2\u6578\u5927\u65BC 0 \u7684\u4E2D\u9593\u7AD9\u3002
       */
      SELECT st->>'station_name'
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(o.current_stations) = 'array' THEN o.current_stations ELSE '[]'::jsonb END
      ) st
      WHERE (st->>'order')::int >= COALESCE(
        (
          SELECT (target->>'order')::int
          FROM jsonb_array_elements(
            CASE WHEN jsonb_typeof(o.current_stations) = 'array' THEN o.current_stations ELSE '[]'::jsonb END
          ) target
          WHERE target->>'station_id' = COALESCE(
            NULLIF(TRIM(o.next_station), ''),
            o.payload->'current_leg'->>'target_station_id'
          )
          LIMIT 1
        ),
        1
      )
      AND (
        st->>'role' IN ('origin', 'terminal')
        OR COALESCE((st->>'dwell_seconds')::numeric, 0) > 0
      )
      ORDER BY (st->>'order')::int
      LIMIT 1
    ),
    CASE WHEN o.status = 'PENDING' THEN COALESCE(o.current_origin_name, o.payload->'origin'->>'name') END,
    COALESCE(o.current_destination_name, o.payload->'destination'->>'name'),
    '\u2014'
  ) AS next_station,
  CASE
    WHEN o.status = 'PENDING' AND o.trip_start_minutes IS NOT NULL THEN
      LPAD((
        GREATEST(
          0,
          o.trip_start_minutes
            - (EXTRACT(HOUR FROM NOW())::int * 60 + EXTRACT(MINUTE FROM NOW())::int)
        ) / 60
      )::int::text, 2, '0')
      || ':'
      || LPAD((
        GREATEST(
          0,
          o.trip_start_minutes
            - (EXTRACT(HOUR FROM NOW())::int * 60 + EXTRACT(MINUTE FROM NOW())::int)
        ) % 60
      )::int::text, 2, '0')
    ELSE COALESCE(
      LPAD((FLOOR(GREATEST(0, COALESCE((o.payload->'current_leg'->>'eta_seconds')::numeric, 0))) / 60)::int::text, 2, '0')
      || ':'
      || LPAD((FLOOR(GREATEST(0, COALESCE((o.payload->'current_leg'->>'eta_seconds')::numeric, 0)))::int % 60)::text, 2, '0'),
      NULLIF(TRIM(o.eta_remain), ''),
      '\u2014'
    )
  END AS eta_remain,
  CASE WHEN COALESCE(o.delay_minutes, 0) > 0 THEN CONCAT('+', o.delay_minutes, '\u5206') ELSE '' END AS eta_delay,
  CASE
    WHEN o.trip_start_minutes IS NOT NULL THEN
      LPAD(((o.trip_start_minutes / 60) % 24)::int::text, 2, '0') || ':' ||
      LPAD((o.trip_start_minutes % 60)::int::text, 2, '0')
    ELSE to_char(to_timestamp(COALESCE(o.planned_start, o.created_at) / 1000.0), 'HH24:MI')
  END AS depart_time,
  -- \u5BE6\u969B\u767C\u8ECA\uFF08\u8ECA\u7AEF\u56DE\u5831\u958B\u59CB\u7684\u6642\u523B\uFF09\uFF1B\u73ED\u8868\u90E8\u7F72\u7BA1\u7406\u300C\u5BE6\u969B\u767C\u8ECA\u6642\u9593\u300D\u6B04\u5BEB\u6210\u300C\u9810\u8A08 \u2192 \u5BE6\u969B\u300D\uFF08deploy.html\uFF09
  to_char(
    timezone(current_setting('TimeZone'), to_timestamp(NULLIF(COALESCE(o.payload->>'op_started_at', o.payload->>'actual_started_at'), '')::numeric / 1000.0)),
    'HH24:MI'
  ) AS actual_depart_time,
  -- \u5230\u7AD9\u6642\u9593\u3002\u539F\u672C\u662F\u300C\u958B\u8ECA\u6642\u9593 + 6 \u5206\u300D\u7684\u5047\u503C\uFF0C\u4F46\u6BCF\u4E00\u7B46\u90FD\u6709 planned_end\uFF0C\u7167\u5B83\u5BEB\u3002
  to_char(
    timezone(
      current_setting('TimeZone'),
      to_timestamp(COALESCE(o.planned_end, (o.payload->'destination'->>'arrive_at')::bigint, o.created_at + 360000) / 1000.0)
    ),
    'HH24:MI'
  ) AS end_time,
  COALESCE(FLOOR((o.payload->>'route_progress')::numeric)::int, CASE WHEN o.status = 'PENDING' THEN 0 ELSE 18 END) AS route_progress,
  (o.status = 'FAULTED') AS is_alert,
  COALESCE(o.delay_minutes, 0) AS delay_minutes,
  COALESCE(
    NULLIF(TRIM(o.payload->>'operation_action'), ''),
    (SELECT CASE
      WHEN EXISTS (
        SELECT 1 FROM order_action_states a
        WHERE a.order_id = o.order_id
          AND a.action_type = 'STATION_DEPARTURE'
          AND a.action_status = 'IN_PROGRESS'
      ) THEN 'exit'
      WHEN EXISTS (
        SELECT 1 FROM order_action_states a
        WHERE a.order_id = o.order_id
          AND a.action_type = 'PLATFORM_DOCKING'
          AND a.action_status = 'IN_PROGRESS'
      ) THEN 'enter'
      ELSE NULL
    END),
    CASE
      WHEN o.status = 'FAULTED' THEN 'alert'
      WHEN COALESCE(o.delay_minutes, 0) > 0 THEN 'dispatch'
      WHEN o.status = 'PENDING' THEN 'music'
      ELSE ''
    END
  ) AS operation_action,
  CASE
    WHEN o.status = 'PENDING' THEN '#52525b'
    WHEN o.status = 'FAULTED' THEN '#ef4444'
    WHEN COALESCE(o.delay_minutes, 0) > 0 THEN '#fb923c'
    ELSE '#51A2FF'
  END AS icon_bg_color,
  -- \u5361\u7247\u6A23\u677F\u4F9D line_kind \u9078\uFF1A\u9019\u4EFD\u540D\u518A\u7684\u6BCF\u4E00\u5F35\uFF08\u6B63\u7DDA\u3001\u904E\u6E21\u3001\u4EBA\u5DE5\u6E2C\u8A66\uFF09\u90FD\u7528\u6B63\u7DDA\u5361\uFF0C\u904E\u6E21\u9760 direction_label \u986F\u793A\u300C\u904E\u6E21\u300D\u3002
  -- \u5BEB\u6210 'transition' \u6703\u5C0D\u4E0D\u4E0A\u4EFB\u4F55\u6A23\u677F\u689D\u4EF6\uFF0C\u843D\u5230\u9810\u8A2D\u7684\u6574\u5099\u5361\u3002\u696D\u52D9\u5206\u985E\u770B business_kind\u3002
  'mainline' AS line_kind,
  o.business_kind,
  CASE o.business_kind WHEN 'MAINLINE' THEN 300 WHEN 'TRANSITION' THEN 200 ELSE 100 END
    + COALESCE(o.priority_level, 0) AS display_priority
FROM active_orders o
LEFT JOIN route_json rj ON rj.order_id = o.order_id
WHERE o.vehicle_rank = 1
ORDER BY
  ${i("o")},
  CASE o.business_kind WHEN 'MAINLINE' THEN 0 WHEN 'TRANSITION' THEN 1 ELSE 2 END,
  o.planned_start,
  o.trip_code
LIMIT 12
`.trim(),V=`
SELECT
  CONCAT(
    '\u6B63\u7DDA\u71DF\u904B ',
    s.processing_count,
    ' / ',
    GREATEST(s.roster_count, s.processing_count, 1)
  ) AS mainline_fleet_line
FROM (
  SELECT
    COUNT(DISTINCT o.vehicle_code) FILTER (WHERE o.status = 'PROCESSING')::int AS processing_count,
    COUNT(DISTINCT o.vehicle_code) FILTER (
      WHERE o.status IN ('PENDING', 'PROCESSING', 'FAULTED') AND ${E("o")}
    )::int AS roster_count
  FROM operation_orders o
  -- \u53EA\u7B97\u8F09\u5BA2\u6B63\u7DDA\u7684\u8ECA\uFF08\u4E00\u53F0\u8ECA\u7B97\u4E00\u6B21\uFF09\uFF1B\u904E\u6E21\u3001\u5F85\u547D\u3001\u6574\u5099\u8207\u4EBA\u5DE5\u6E2C\u8A66\u55AE\u90FD\u4E0D\u7B97
  WHERE ${a("o")} = 'MAINLINE'
    AND NULLIF(TRIM(o.trip_code), '') IS NOT NULL
    -- \u8DDF\u73ED\u6B21\u5361\u540C\u4E00\u5957\u300C\u9084\u5728\u8DD1\u300D\u7684\u5B9A\u7FA9\u3002\u5C11\u4E86\u9019\u4E00\u689D\u6703\u628A\u6B77\u4F86\u6BCF\u4E00\u5929\u6C92\u6536\u4E7E\u6DE8\u7684
    -- PROCESSING \u5168\u90E8\u7B97\u9032\u53BB\uFF0C\u6A19\u984C\u5217\u6703\u5BEB\u6210\u300C\u6B63\u7DDA\u71DF\u904B 208 / 415\u300D\u3002
    AND COALESCE(o.planned_end, o.planned_start + 600000)
        >= operating_now_ms() - 60000
    AND (
      o.status <> 'PENDING'
      OR o.planned_start BETWEEN
        operating_now_ms() - 60000
        AND operating_now_ms() + 90000
    )
) s
`.trim(),K=`
SELECT
  o.order_id AS shift_key,
  o.vehicle_code,
  o.trip_code,
  o.vehicle_code AS trip_header,
  COALESCE(NULLIF(o.maint_type_label, ''), NULLIF(o.payload->>'card_label', ''), '\u6574\u5099') AS maint_type_label,
  COALESCE(o.maint_type_bg, '#422006') AS maint_type_bg,
  COALESCE(o.maint_type_color, '#FD9A00') AS maint_type_color,
  CASE o.status WHEN 'PENDING' THEN '\u5F85\u767C' WHEN 'PROCESSING' THEN '\u9032\u884C\u4E2D' WHEN 'FAULTED' THEN '\u6545\u969C' ELSE '\u5DF2\u7D50\u675F' END AS status_label,
  CASE o.status WHEN 'PROCESSING' THEN 'rgba(0, 212, 146, 0.3)' WHEN 'FAULTED' THEN '#450a0a' ELSE '#27272a' END AS status_bg,
  CASE o.status WHEN 'PROCESSING' THEN '#00BC7D' WHEN 'FAULTED' THEN '#f87171' ELSE '#a1a1aa' END AS status_color,
  CASE o.status WHEN 'PROCESSING' THEN '#009966' WHEN 'FAULTED' THEN 'rgba(239,68,68,0.75)' ELSE 'rgba(113,113,122,0.45)' END AS card_border_color,
  COALESCE(NULLIF(m.segment_label, ''), '\u2014') AS st_a,
  COALESCE(NULLIF(o.maint_station, ''), NULLIF(o.maint_station, ''), '\u2014') AS st_b,
  COALESCE(NULLIF(o.maint_station, ''), NULLIF(o.maint_station, ''), '\u2014') AS st_c,
  json_build_array(
    json_build_object('name', COALESCE(NULLIF(m.segment_label, ''), '\u2014'), 'remain_pct', 0),
    json_build_object('name', COALESCE(NULLIF(o.maint_station, ''), NULLIF(o.maint_station, ''), '\u2014'), 'remain_pct', 100)
  )::text AS route_stations,
  COALESCE((o.payload->>'segment_index')::int, 0) AS segment_index,
  COALESCE((o.payload->>'segment_remain_pct')::int, CASE WHEN o.status = 'PENDING' THEN 100 ELSE 0 END) AS segment_remain_pct,
  COALESCE(NULLIF(o.next_station, ''), NULLIF(o.maint_station, ''), NULLIF(o.maint_station, ''), '\u2014') AS next_station,
  '\u6574\u5099\u7AD9\u9EDE' AS station_label,
  CASE WHEN o.status = 'PENDING' THEN '\u9810\u8A08\u958B\u59CB' ELSE '\u5B8C\u6210\u9810\u4F30' END AS eta_label,
  COALESCE(NULLIF(o.eta_remain, ''), '\u2014') AS eta_remain,
  to_char(timezone(current_setting('TimeZone'), to_timestamp(o.planned_start / 1000.0)), 'HH24:MI') AS depart_time,
  to_char(timezone(current_setting('TimeZone'), to_timestamp(o.planned_end / 1000.0)), 'HH24:MI') AS end_time,
  -- \u5BE6\u969B\u767C\u8ECA\uFF08\u8ECA\u7AEF\u56DE\u5831\u958B\u59CB\u7684\u6642\u523B\uFF09\uFF1B\u73ED\u8868\u90E8\u7F72\u7BA1\u7406\u300C\u5BE6\u969B\u767C\u8ECA\u6642\u9593\u300D\u6B04\u5BEB\u6210\u300C\u9810\u8A08 \u2192 \u5BE6\u969B\u300D\uFF08deploy.html\uFF09
  to_char(
    timezone(current_setting('TimeZone'), to_timestamp(NULLIF(COALESCE(o.payload->>'op_started_at', o.payload->>'actual_started_at'), '')::numeric / 1000.0)),
    'HH24:MI'
  ) AS actual_depart_time,
  COALESCE((o.payload->>'route_progress')::int, CASE WHEN o.status = 'PENDING' THEN 0 ELSE NULL END) AS route_progress,
  (o.status = 'FAULTED') AS is_alert,
  COALESCE(NULLIF(o.payload->>'operation_action', ''), o.payload->>'task_type', '') AS operation_action,
  COALESCE(o.icon_bg_color, '#51A2FF') AS icon_bg_color,
  'maintenance' AS line_kind
FROM (
  -- \u4E00\u53F0\u8ECA\u53EA\u5217\u4E00\u5F35\u6574\u5099\u55AE\uFF0C\u898F\u5247\u8DDF\u6B63\u7DDA\u3001\u8ECA\u8F1B\u5361\u76F8\u540C\uFF08\u57F7\u884C\u4E2D \u2192 \u6545\u969C \u2192 \u5F85\u767C\uFF09
  SELECT o.*, ROW_NUMBER() OVER (
    PARTITION BY o.vehicle_code
    ORDER BY ${i("o")}, o.priority_level DESC, o.planned_start
  ) AS vehicle_rank
  FROM operation_orders o
  WHERE ${a("o")} = 'MAINTENANCE'
    AND o.status IN ('PENDING', 'PROCESSING', 'FAULTED')
    AND ${E("o")}
    -- \u8DDF\u6B63\u7DDA\u540C\u4E00\u5957\u6709\u6548\u7BC4\u570D\uFF08\u542B\u71DF\u904B\u65E5\uFF09\uFF1B\u6574\u5099\u6C92\u6709\u7D50\u675F\u6642\u523B\u6642\u9810\u8A2D\u5360\u7528\u534A\u5C0F\u6642\uFF0C\u8DE8\u5348\u591C\u7684\u9577\u6574\u5099\u9760\u6642\u7A97\u6216\u8ECA\u7AEF\u56DE\u5831\u4FDD\u7559
    AND ${c("o",18e5)}
) o
LEFT JOIN vehicle_monitor_demo m ON m.vehicle_code = o.vehicle_code
WHERE o.vehicle_rank = 1
ORDER BY ${i("o")}, o.planned_start
LIMIT 12
`.trim();var y={id:"default-internal",name:"SyncDrive \u672C\u6A5F\u8CC7\u6599\u5EAB",type:"internal",backendUrl:"",description:"SyncDrive-T3 \u5F8C\u7AEF PostgreSQL\uFF08TimescaleDB\uFF09",createdAt:0},f={id:"default-mqtt",name:"VTMS MQTT (Socket.IO)",type:"mqtt",backendUrl:"",description:"v1/vtms/{vehicle_code}/telemetry|operation|health",mqttTopic:"v1/vtms/+/telemetry/update",createdAt:0},p=[y,f],s=null;function H(){return p}function v(t){p=t,window.dispatchEvent(new Event("syncdrive-datasources-changed"))}async function F(t){let e=await t.json().catch(()=>({}));return Array.isArray(e.message)?e.message.join("; "):e.message??`HTTP ${t.status}`}async function b(){return s||(s=(async()=>{let t=await fetch("/syncdrive-api/datasource/definitions");if(!t.ok)throw new Error(await F(t));let e=await t.json();return v(e),e})().finally(()=>{s=null}),s)}typeof window<"u"&&b().catch(()=>{});function L(t){return H().find(e=>e.id===t)??null}var U=2e3,A=128,r=new Map;function m(t=Date.now()){for(let[n,_]of r)t-_.at>=U&&r.delete(n);if(r.size<=A)return;let e=[...r.entries()].sort((n,_)=>n[1].at-_[1].at),o=e.length-A;for(let n=0;n<o;n+=1)r.delete(e[n][0])}typeof window<"u"&&(window.setInterval(()=>m(),6e4),window.addEventListener("visibilitychange",()=>{document.hidden&&m()}));function C(t){let e=t?.trim();return e?e.replace(/\/$/,"").replace("//localhost:","//127.0.0.1:"):""}function h(){return C(L("default-internal")?.backendUrl)}async function I(t,e=h()){let o=await fetch(`${e}/syncdrive-api/time-template/detail/${encodeURIComponent(t)}`);if(!o.ok)throw new Error(l.t("wizardsExt.timeTemplates.loadDetailFailed",{status:o.status}));return o.json()}var At=10,mt=10,pt=10;function Lt(t){let e=Math.max(1,Math.floor(t.scheduleRowCount)||1);return{shiftId:t.shiftId,generatedAt:new Date().toISOString(),scheduleRowCount:e,timelines:Array.from({length:e},(o,n)=>({row:n+1,blocks:[]})),servicePulses:[]}}function Ct(){return{ok:!0,errors:[],warnings:[]}}async function It(t,e){let o=await I(t,e),n=N(o.body??{});return Math.max(1,n.scheduleRowCount||1)}export{L as a,C as b,I as c,At as d,mt as e,pt as f,Lt as g,Ct as h,It as i};

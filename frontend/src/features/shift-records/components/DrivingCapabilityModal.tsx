import {
  ArrowLeft,
  ArrowRight,
  Clock,
  Info,
  Loader2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { subscribeDatasourceInvalidation } from '../../dashboard/utils/datasourceInvalidationBus';
import { fetchShiftRecordDetail, type ShiftRecordDetail } from '../api/shiftRecordsApi';
import { RunCodeRow } from './RunCodeRow';
import {
  buildDrivingCapabilityModel,
  filterEventsByLane,
  iconUrlForTimelineKind,
  type DrivingCapabilityModel,
  type TaskLaneFilter,
  type TimelineEvent,
  type TimelineEventKind,
} from '../utils/buildDrivingCapabilityModel';
import { Dialog, IconButton, SegmentedControl } from '../../../components/ui';

/** 圖例順序對齊設計稿：線型 → 常用動作 → 號誌／告警 → 整備類 */
const LEGEND_ITEMS: Array<{ kind: TimelineEventKind; channel?: 'action' | 'event' }> = [
  { kind: 'music' },
  { kind: 'enter' },
  { kind: 'exit' },
  { kind: 'door_open' },
  { kind: 'door_close' },
  { kind: 'signal', channel: 'event' },
  { kind: 'alert', channel: 'event' },
  { kind: 'dispatch' },
  { kind: 'charging' },
  { kind: 'wash' },
  { kind: 'maintenance' },
  { kind: 'repair' },
  { kind: 'parking' },
];

type DrivingCapabilityModalProps = {
  orderId: string;
  onClose: () => void;
};

const CHANNEL_FILTERS: TaskLaneFilter[] = ['all', 'action', 'event'];

/** 設計稿：刻度對齊節點、可左右滑動；約 40s 視覺間距 */
const PX_PER_MINUTE = 140;
const LANE_LABEL_W = 48;
const AXIS_H = 24;
const STATUS_H = 32;
const NODE_SIZE = 36;
const NODE_INNER = 22;
const MIN_NODE_GAP = 108;
const LINE_Y = 22;
const LANE_H = 100;
const AXIS_LABEL_MIN_GAP = 56;
const LINE_Z = 5;
const NODE_INNER_Z = 10;

function msToLeft(ms: number, model: DrivingCapabilityModel): number {
  return ((ms - model.rangeStartMs) / 60_000) * PX_PER_MINUTE;
}

function timelineWidth(model: DrivingCapabilityModel): number {
  const spanMinutes = (model.rangeEndMs - model.rangeStartMs) / 60_000;
  return Math.max(spanMinutes * PX_PER_MINUTE + 80, 880);
}

function layoutLaneLefts(events: TimelineEvent[], model: DrivingCapabilityModel): Map<string, number> {
  const sorted = [...events].sort((a, b) => a.atMs - b.atMs || a.id.localeCompare(b.id));
  const lefts = new Map<string, number>();
  let prev = Number.NEGATIVE_INFINITY;
  for (const event of sorted) {
    const natural = msToLeft(event.atMs, model);
    const left = Math.max(natural, prev + MIN_NODE_GAP);
    lefts.set(event.id, left);
    prev = left;
  }
  return lefts;
}

function formatEventTime(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

/** 整分省略秒；其餘完整（對齊設計稿 06:00 / 06:00:40） */
function formatAxisTick(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = d.getSeconds();
  if (ss === 0) return `${hh}:${mm}`;
  return `${hh}:${mm}:${String(ss).padStart(2, '0')}`;
}

type AxisTick = { key: string; ms: number; left: number };

/**
 * 設計稿時間軸：
 * 1) 起迄 + 等距填補刻度（真實時間）
 * 2) 每個動作／事件節點各一格（用碰撞佈局 left，確保看得見）
 */
function buildAxisTicks(
  model: DrivingCapabilityModel,
  eventLeftById: Map<string, number>,
): AxisTick[] {
  const span = Math.max(1, model.rangeEndMs - model.rangeStartMs);
  const stepMs =
    span > 30 * 60_000 ? 60_000 : span > 12 * 60_000 ? 40_000 : span > 5 * 60_000 ? 30_000 : 20_000;

  const candidates: AxisTick[] = [
    {
      key: 'range-start',
      ms: model.rangeStartMs,
      left: msToLeft(model.rangeStartMs, model),
    },
  ];

  const firstStep = Math.ceil(model.rangeStartMs / stepMs) * stepMs;
  for (let t = firstStep; t < model.rangeEndMs - stepMs / 4; t += stepMs) {
    if (t <= model.rangeStartMs + 5_000) continue;
    candidates.push({
      key: `interval-${t}`,
      ms: t,
      left: msToLeft(t, model),
    });
  }

  for (const event of model.events) {
    const left = eventLeftById.get(event.id);
    if (left == null) continue;
    candidates.push({
      key: `event-${event.id}`,
      ms: event.atMs,
      left,
    });
  }

  candidates.push({
    key: 'range-end',
    ms: model.rangeEndMs,
    left: msToLeft(model.rangeEndMs, model),
  });

  // 先保留節點刻度，再填區間刻度；過近則丟棄較弱者
  const sorted = [...candidates].sort((a, b) => a.left - b.left || a.ms - b.ms);
  const out: AxisTick[] = [];
  for (const tick of sorted) {
    const isEvent = tick.key.startsWith('event-');
    const last = out[out.length - 1];
    if (!last) {
      out.push(tick);
      continue;
    }
    if (tick.left - last.left >= AXIS_LABEL_MIN_GAP) {
      out.push(tick);
      continue;
    }
    // 過近：優先保留「事件節點」刻度
    if (isEvent && !last.key.startsWith('event-')) {
      out[out.length - 1] = tick;
    }
  }
  return out;
}

function nodeTone(kind: TimelineEventKind, channel: 'action' | 'event') {
  const alarm = kind === 'alert' || kind === 'signal' || channel === 'event';
  return {
    alarm,
    ring: alarm ? 'ring-zinc-400/65' : 'ring-border-theme/75',
    glow: alarm
      ? 'shadow-[0_0_0_7px_rgba(161,161,170,0.14)]'
      : 'shadow-[0_0_0_7px_rgba(43,127,255,0.18)]',
    core: alarm ? 'bg-[#52525b]' : 'bg-[#2563eb]',
  };
}

/** 圖例用完整節點（外圈光暈 + 內圓）；時軸用分層繪製讓線穿過 */
function EventIcon({
  kind,
  iconUrl,
  channel = 'action',
  size = NODE_SIZE,
  innerSize = NODE_INNER,
}: {
  kind: TimelineEventKind;
  iconUrl?: string | null;
  channel?: 'action' | 'event';
  size?: number;
  innerSize?: number;
}) {
  const src = iconUrl || iconUrlForTimelineKind(kind);
  const tone = nodeTone(kind, channel);
  return (
    <span
      className="relative flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <span
        className={`pointer-events-none absolute inset-0 rounded-full bg-transparent ring-[1.5px] ${tone.ring} ${tone.glow}`}
      />
      <span
        className={`relative flex items-center justify-center rounded-full ${tone.core}`}
        style={{ width: innerSize, height: innerSize }}
      >
        {src ? (
          <img
            src={src}
            alt=""
            className="object-contain brightness-0 invert"
            style={{ width: innerSize - 8, height: innerSize - 8 }}
          />
        ) : (
          <span className="size-1.5 rounded-full bg-white" />
        )}
      </span>
    </span>
  );
}

function NodeHalo({
  left,
  kind,
  channel,
}: {
  left: number;
  kind: TimelineEventKind;
  channel: 'action' | 'event';
}) {
  const tone = nodeTone(kind, channel);
  return (
    <span
      className={`pointer-events-none absolute -translate-x-1/2 rounded-full bg-transparent ring-[1.5px] ${tone.ring} ${tone.glow}`}
      style={{
        left,
        top: LINE_Y - NODE_SIZE / 2,
        width: NODE_SIZE,
        height: NODE_SIZE,
        zIndex: 1,
      }}
      aria-hidden
    />
  );
}

function TimelineEventNode({
  event,
  left,
  selected,
  onSelect,
}: {
  event: TimelineEvent;
  left: number;
  selected: boolean;
  onSelect: (event: TimelineEvent) => void;
}) {
  const src = event.iconUrl || iconUrlForTimelineKind(event.kind);
  const tone = nodeTone(event.kind, event.channel);

  return (
    <button
      type="button"
      className={`absolute flex -translate-x-1/2 flex-col items-center ${
        selected ? 'brightness-125' : ''
      }`}
      style={{
        left,
        top: LINE_Y - NODE_SIZE / 2,
        zIndex: NODE_INNER_Z,
      }}
      title={`${formatEventTime(event.atMs)} ${event.label}`}
      onClick={() => onSelect(event)}
    >
      {/* 內圓疊在軌道線之上；外圈由 NodeHalo 畫在線下 */}
      <span
        className="relative flex items-center justify-center"
        style={{ width: NODE_SIZE, height: NODE_SIZE }}
      >
        <span
          className={`flex items-center justify-center rounded-full ${tone.core}`}
          style={{ width: NODE_INNER, height: NODE_INNER }}
        >
          {src ? (
            <img
              src={src}
              alt=""
              className="object-contain brightness-0 invert"
              style={{ width: NODE_INNER - 8, height: NODE_INNER - 8 }}
            />
          ) : (
            <span className="size-1.5 rounded-full bg-white" />
          )}
        </span>
      </span>
      <span className="mt-2 flex w-[96px] flex-col items-center gap-0.5">
        <span className="font-mono text-caption-2 text-text-tertiary">
          {formatEventTime(event.atMs)}
        </span>
        <span className="line-clamp-2 text-center text-body-xs text-text-primary">
          {event.label}
        </span>
        {event.delayLabel ? (
          <span className="rounded bg-[#422006] px-1.5 py-0.5 text-caption-2 text-status-warning">
            {event.delayLabel}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function StatusBarRow({
  model,
  filter,
  width,
}: {
  model: DrivingCapabilityModel;
  filter: TaskLaneFilter;
  width: number;
}) {
  if (filter === 'event') return null;

  return (
    <div className="relative" style={{ width, height: STATUS_H }}>
      {model.statusSegments.map((seg, index) => {
        const left = msToLeft(seg.fromMs, model);
        const right = msToLeft(seg.toMs, model);
        const w = Math.max(12, right - left);
        const bg =
          seg.tone === 'green'
            ? 'bg-[#22C55E]'
            : seg.tone === 'blue'
              ? 'bg-[#38BDF8]'
              : 'bg-status-error';
        const isFirst = index === 0;
        const isLast = index === model.statusSegments.length - 1;
        return (
          <div
            key={seg.id}
            className={`absolute top-1 flex h-6 items-center justify-center px-2 text-body-xs font-medium text-text-primary ${bg} ${
              isFirst ? 'rounded-l-md' : ''
            } ${isLast ? 'rounded-r-md' : ''}`}
            style={{ left, width: w }}
          >
            <span className="truncate">{seg.label}</span>
          </div>
        );
      })}
    </div>
  );
}

function TaskTrackRow({
  model,
  channel,
  events,
  width,
  selectedId,
  onSelect,
  lefts: leftsProp,
}: {
  model: DrivingCapabilityModel;
  channel: 'action' | 'event';
  events: TimelineEvent[];
  width: number;
  selectedId: string | null;
  onSelect: (event: TimelineEvent) => void;
  lefts?: Map<string, number>;
}) {
  const laneEvents = events.filter((e) => e.channel === channel);
  const lefts = leftsProp ?? layoutLaneLefts(laneEvents, model);
  const dashed = channel === 'event';

  return (
    <div className="relative" style={{ width, height: LANE_H }}>
      {laneEvents.map((ev) => (
        <NodeHalo
          key={`halo-${ev.id}`}
          left={lefts.get(ev.id) ?? 0}
          kind={ev.kind}
          channel={ev.channel}
        />
      ))}

      <div
        className="pointer-events-none absolute left-0 right-0"
        style={{
          top: LINE_Y - 1,
          height: 2,
          zIndex: LINE_Z,
          ...(dashed
            ? {
                backgroundImage:
                  'repeating-linear-gradient(to right, #a1a1aa 0 6px, transparent 6px 11px)',
              }
            : { backgroundColor: '#3B82F6' }),
        }}
      />

      {laneEvents.map((ev) => (
        <TimelineEventNode
          key={ev.id}
          event={ev}
          left={lefts.get(ev.id) ?? 0}
          selected={selectedId === ev.id}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}

/** 時軸左右按鈕一次捲動的距離（deploy.html：三格 × 90px） */
const SCROLL_STEP_PX = 270;

function TimelinePanel({
  model,
  filter,
  selectedId,
  onSelect,
}: {
  model: DrivingCapabilityModel;
  filter: TaskLaneFilter;
  selectedId: string | null;
  onSelect: (event: TimelineEvent) => void;
}) {
  const events = useMemo(() => filterEventsByLane(model.events, filter), [model.events, filter]);
  const actionEvents = useMemo(
    () => events.filter((e) => e.channel === 'action'),
    [events],
  );
  const eventEvents = useMemo(
    () => events.filter((e) => e.channel === 'event'),
    [events],
  );

  const actionLefts = useMemo(
    () => layoutLaneLefts(actionEvents, model),
    [actionEvents, model],
  );
  const eventLefts = useMemo(
    () => layoutLaneLefts(eventEvents, model),
    [eventEvents, model],
  );

  const eventLeftById = useMemo(() => {
    const map = new Map<string, number>();
    for (const [id, left] of actionLefts) map.set(id, left);
    for (const [id, left] of eventLefts) map.set(id, left);
    return map;
  }, [actionLefts, eventLefts]);

  const width = useMemo(() => {
    const base = timelineWidth(model);
    let maxLeft = base;
    for (const left of eventLeftById.values()) maxLeft = Math.max(maxLeft, left + 64);
    return maxLeft;
  }, [eventLeftById, model]);

  const ticks = useMemo(
    () => buildAxisTicks(model, eventLeftById),
    [model, eventLeftById],
  );

  const showStatus = filter !== 'event';
  const showAction = filter === 'all' || filter === 'action';
  const showEvent = filter === 'all' || filter === 'event';

  const bodyH =
    (showStatus ? STATUS_H + 8 : 0)
    + (showAction ? LANE_H : 0)
    + (showEvent ? LANE_H : 0);
  const labelPadTop = AXIS_H + (showStatus ? STATUS_H + 8 : 0);
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);

  return (
    <>
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border-quaternary bg-[#0c0c0e]/80">
      <div className="flex min-h-0 flex-1">
        <div
          className="shrink-0 text-body-xs"
          style={{ width: LANE_LABEL_W, paddingTop: labelPadTop }}
        >
          {showAction ? (
            <div
              className="flex items-start justify-end border-b border-border-theme/40 pr-2 font-medium text-text-theme"
              style={{ height: LANE_H, paddingTop: LINE_Y - 8 }}
            >
              {t('shiftRecords.capabilityModal.laneAction')}
            </div>
          ) : null}
          {showEvent ? (
            <div
              className="flex items-start justify-end border-b border-dashed border-border-tertiary pr-2 text-text-primary"
              style={{ height: LANE_H, paddingTop: LINE_Y - 8 }}
            >
              {t('shiftRecords.capabilityModal.laneEvent')}
            </div>
          ) : null}
        </div>

        <div ref={scrollRef} className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden">
          <div style={{ width: width + 48, minWidth: '100%' }} className="relative px-3 pb-2 pt-3">
            {/* 時間軸刻度 + 垂直格線（貫穿狀態列／動作／事件） */}
            <div className="relative" style={{ width, height: AXIS_H + bodyH }}>
              {ticks.map((tick) => (
                <div
                  key={`grid-${tick.key}`}
                  className="pointer-events-none absolute top-0 w-px bg-zinc-700/55"
                  style={{ left: tick.left, height: AXIS_H + bodyH }}
                  aria-hidden
                />
              ))}

              <div className="relative z-[1]" style={{ height: AXIS_H }}>
                {ticks.map((tick) => (
                  <span
                    key={tick.key}
                    className="absolute -translate-x-1/2 font-mono text-caption-2 tabular-nums text-text-secondary"
                    style={{ left: tick.left }}
                  >
                    {formatAxisTick(tick.ms)}
                  </span>
                ))}
              </div>

              <div className="relative z-[1]">
                {showStatus ? (
                  <div className="mb-2">
                    <StatusBarRow model={model} filter={filter} width={width} />
                  </div>
                ) : null}

                {showAction ? (
                  <div className="rounded-md bg-zinc-900/35">
                    <TaskTrackRow
                      model={model}
                      channel="action"
                      events={events}
                      width={width}
                      selectedId={selectedId}
                      onSelect={onSelect}
                      lefts={actionLefts}
                    />
                  </div>
                ) : null}
                {showEvent ? (
                  <TaskTrackRow
                    model={model}
                    channel="event"
                    events={events}
                    width={width}
                    selectedId={selectedId}
                    onSelect={onSelect}
                    lefts={eventLefts}
                  />
                ) : null}
              </div>
            </div>
          </div>
        </div>
      </div>

    </div>
    {/* deploy.html .tl-hint：時間軸下方置中「ⓘ 時軸可以左右滑動，查看更多任務 ← →」，兩顆按鈕真的會捲動時間軸（一次 270px） */}
    <div className="flex shrink-0 items-center justify-center gap-2 text-body-m text-text-secondary">
      <Info className="size-5 shrink-0" aria-hidden />
      {t('shiftRecords.capabilityModal.scrollHint')}
      <IconButton size="small" hierarchy="subordinate" variant="standard" label={t('shiftRecords.capabilityModal.scrollBack')} icon={<ArrowLeft />} onPress={() => scrollRef.current?.scrollBy({ left: -SCROLL_STEP_PX, behavior: 'smooth' })} />
      <IconButton size="small" hierarchy="subordinate" variant="standard" label={t('shiftRecords.capabilityModal.scrollForward')} icon={<ArrowRight />} onPress={() => scrollRef.current?.scrollBy({ left: SCROLL_STEP_PX, behavior: 'smooth' })} />
    </div>
    </>
  );
}

/** deploy.html .legend .ln：主任務 20×2 主題色實線；次任務 2px 點線 text-tertiary */
function LegendLine({ dashed }: { dashed?: boolean }) {
  return dashed
    ? <span className="inline-block w-5 shrink-0 border-t-2 border-dotted border-text-tertiary" aria-hidden />
    : <span className="inline-block h-0.5 w-5 shrink-0 bg-text-theme" aria-hidden />;
}

/** 照 deploy.html .legend：sub-popup 底、主題色淡框、圓角 16、內距 16／28；每項最少 76 寬置中、字級 body-m */
function TimelineLegend() {
  const { t } = useTranslation();
  const ITEM = 'flex min-w-19 items-center justify-center gap-2 py-1 whitespace-nowrap';
  return (
    <div className="rounded-2xl bg-surface-sub-popup px-7 py-4 ring-1 ring-inset ring-border-theme-light">
      <div className="flex flex-wrap content-start gap-x-11 gap-y-3 text-body-m text-text-primary">
        <div className={ITEM}>
          <LegendLine />
          {t('shiftRecords.capabilityModal.primaryTask')}
        </div>
        <div className={ITEM}>
          <LegendLine dashed />
          {t('shiftRecords.capabilityModal.secondaryTask')}
        </div>
        {LEGEND_ITEMS.map((item) => (
          <div key={item.kind} className={ITEM}>
            <EventIcon kind={item.kind} channel={item.channel} size={20} />
            {t(`shiftRecords.capabilityModal.legend.${item.kind}`)}
          </div>
        ))}
      </div>
    </div>
  );
}

/** 「S2W站 ➔ N2W站」拆成兩站，中間放箭頭圖示；拆不開（例如暫停卡只有類型）就原樣顯示 */
function RouteEndpoints({ label }: { label: string }) {
  const parts = label.split(/\s*[➔→]\s*/).filter(Boolean);
  if (parts.length !== 2) return <span className="truncate px-1 text-body-l-bold">{label}</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-1 px-1 text-body-l-bold">
      <span className="truncate">{parts[0]}</span>
      <ArrowRight className="size-5 shrink-0 text-text-tertiary" aria-hidden />
      <span className="truncate">{parts[1]}</span>
    </span>
  );
}

export function DrivingCapabilityModal({ orderId, onClose }: DrivingCapabilityModalProps) {
  const { t, i18n } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TaskLaneFilter>('all');
  const [rawDetail, setRawDetail] = useState<ShiftRecordDetail | null>(null);
  const [selected, setSelected] = useState<TimelineEvent | null>(null);
  const [runCode, setRunCode] = useState<string | null>(null);

  const model = useMemo(
    () => (rawDetail ? buildDrivingCapabilityModel(rawDetail, t, i18n.language) : null),
    [rawDetail, t, i18n.language],
  );

  const filterLabels: Record<TaskLaneFilter, string> = {
    all: t('shiftRecords.capabilityModal.filterAll'),
    action: t('shiftRecords.capabilityModal.filterAction'),
    event: t('shiftRecords.capabilityModal.filterEvent'),
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const detail = await fetchShiftRecordDetail(orderId);
      setRawDetail(detail);
      setRunCode(typeof detail.run_code === 'string' && detail.run_code ? detail.run_code : null);
      setSelected(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setRawDetail(null);
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    return subscribeDatasourceInvalidation((payload) => {
      if (payload.tags.some((t) => t === 'table:operation_orders' || t.includes('operation'))) {
        void load();
      }
    });
  }, [load]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    // 尺寸照 deploy.html（dlgDetail）：寬 1200、高度依內容，視窗太小時保留四邊 24（Dialog 規格）。
    // Figma 原稿是固定 1200×900；2026-12-11 使用者指定以 deploy.html 為準（雙環境比對 D07-1）
    <Dialog padded={false} title={t('shiftRecords.capabilityModal.title')} onClose={onClose} widthClassName="w-full max-w-300" heightClassName="max-h-[calc(100dvh-48px)]">
        <div className="shrink-0 px-5 pt-3 pb-1">
          {model ? (
            // 照 deploy.html 運行紀錄標頭（.rl-head）：左欄「班次代號」在上、「起站 → 訖站」在下；
            // 右欄「時段｜總時長」在上、「班次唯一碼｜值 複製」在下（雙環境比對 D07-2）
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
              <div className="flex min-w-0 flex-col items-start gap-0.5 text-text-primary">
                <span className="inline-flex h-6 items-center rounded-lg bg-link-tonal px-1.5 font-mono text-body-m-bold text-text-primary">
                  {model.tripCode}
                </span>
                {/* 設計稿 deploy.html（rl-path）：起站 → 訖站，用大一級粗體、箭頭是圖示（雙環境比對 D07-2） */}
                <RouteEndpoints label={model.routeEndpoints} />
              </div>
              <div className="ml-auto flex min-w-0 shrink-0 flex-col items-end gap-1">
                <div className="inline-flex shrink-0 items-stretch gap-1 text-body-m text-text-secondary">
                  <Clock className="size-5 shrink-0 self-center" aria-hidden />
                  <span className="self-center font-mono tabular-nums">{model.timeRangeLabel}</span>
                  <span aria-hidden className="mx-1 w-px shrink-0 bg-border-quaternary" />
                  <span>
                    {model.durationSeconds < 60
                      ? t('shiftRecords.capabilityModal.durationSeconds', { seconds: model.durationSeconds })
                      : t('shiftRecords.capabilityModal.durationMinutes', {
                        minutes: model.durationMinutes,
                      })}
                  </span>
                </div>
                {runCode ? <RunCodeRow code={runCode} /> : null}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-5 pt-3 pb-5">
          {loading ? (
            <div className="flex flex-1 items-center justify-center gap-2 py-16 text-text-quaternary">
              <Loader2 className="size-5 animate-spin" />
              {t('common.loading')}
            </div>
          ) : null}

          {error ? (
            <div className="rounded-lg border border-border-danger-light bg-status-error-light px-4 py-3 text-body-s text-status-error-emphasis">
              {error}
            </div>
          ) : null}

          {model && !loading ? (
            <>
              <SegmentedControl
                label={t('shiftRecords.capabilityModal.title')}
                // 設計稿：切換列撐滿整寬，三個選項等寬
                className="w-full bg-surface-secondary *:flex-1"
                value={filter}
                onChange={setFilter}
                options={CHANNEL_FILTERS.map((value) => ({ id: value, label: filterLabels[value] }))}
              />

              <TimelinePanel
                model={model}
                filter={filter}
                selectedId={selected?.id ?? null}
                onSelect={setSelected}
              />

              <div className="shrink-0">
                <TimelineLegend />
              </div>
            </>
          ) : null}
        </div>
      </Dialog>
  );
}

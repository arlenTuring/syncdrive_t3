import { AlertTriangle, CalendarClock, RefreshCw, Settings } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SiteDateTimeInput } from '../../components/SiteDateTimeInput';
import { SiteSelect } from '../../components/SiteSelect';
import { Badge, Button, Dialog, IconButton, InputNumber, SegmentedControl, Tabs, type BadgeTone } from '../../components/ui';
import {
  DEVIATIONS,
  describeRange,
  endPhrase,
  fetchLogs,
  fetchVersions,
  fetchView,
  generateNow,
  HOURS_MAX,
  HOURS_MIN,
  laneFor,
  LANES,
  rangeClock,
  saveSettings,
  startPhrase,
  type CardKind,
  type CardLane,
  type CardState,
  type LogEntry,
  type LogKind,
  type RunCard,
  type RunScheduleSettings,
  type ScheduleVersion,
  type ScheduleView,
} from './runScheduleData';

const POLL_MS = 30_000;
const HOUR_MS = 3_600_000;
const VEHICLE_LABEL_WIDTH = 72;
const LANE_LABEL_WIDTH = 52;
const ROW_LABEL_WIDTH = VEHICLE_LABEL_WIDTH + LANE_LABEL_WIDTH;
const LANE_HEIGHT = 36;
/**
 * 時間軸縮放：每小時寬度（像素）。實際上下限跟著畫面寬度走（見 Gantt）：
 * 最小＝整段班表剛好塞滿畫面，不會縮到右邊一片空白；最大＝畫面裡至少看得到一小時。
 * 這兩個只是還沒量到畫面寬度前、以及記住的值的合理範圍。
 */
const ZOOM_MIN = 8;
const ZOOM_MAX = 4000;
const ZOOM_DEFAULT = 60;
/** 放到最大時，畫面裡至少看得到幾小時 */
const ZOOM_MIN_VISIBLE_HOURS = 1;
const ZOOM_KEY = 'vehicleRunSchedule.hourWidth';

function loadZoom(): number {
  const saved = Number(window.localStorage.getItem(ZOOM_KEY));
  return Number.isFinite(saved) && saved >= ZOOM_MIN && saved <= ZOOM_MAX ? saved : ZOOM_DEFAULT;
}

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
const monthDay = (ms: number) => {
  const date = new Date(ms);
  return `${date.getMonth() + 1}/${date.getDate()}`;
};
const dateTime = (ms: number) => `${monthDay(ms)} ${clock(ms)}`;
const span = (card: { start: number; end: number }) => `${clock(card.start)}–${clock(card.end)}`;

type Tab = 'schedule' | 'logs';

const LANE_LABEL: Record<CardLane, string> = {
  line: '正線',
  yard: '整備',
  dispatch: '調度',
};

const KIND_LABEL: Record<CardKind, string> = {
  passenger: '載客班次',
  movement: '空車移動',
  maintenance: '整備／停站',
  rotation: '輪替調車',
};

/** 卡片底色：依任務種類；輪替一律用紫色標出來 */
const KIND_STYLE: Record<CardKind, string> = {
  passenger: 'border-border-theme-light bg-surface-theme-light text-text-primary',
  movement: 'border-border-tertiary bg-surface-secondary text-text-secondary',
  maintenance: 'border-border-quaternary bg-surface-tertiary text-text-secondary',
  rotation: 'border-violet-400 bg-violet-500/30 text-text-primary',
};

const STATE_LABEL: Record<CardState, string> = {
  planned: '未下單',
  issued: '已下單',
  running: '執行中',
  done: '已完成',
  faulted: '故障',
  cancelled: '已取消',
};

const STATE_DOT: Record<CardState, string> = {
  planned: 'bg-status-inactive',
  issued: 'bg-status-info',
  running: 'bg-status-success',
  done: 'bg-text-quaternary',
  faulted: 'bg-status-error',
  cancelled: 'bg-status-warning',
};

const ROLE_LABEL: Record<string, string> = {
  in: '接替車進場',
  out: '被換車離開',
  final: '接替車進格位',
  stay: '接替車停放等下一張卡',
  rest: '被換車停放等下一張卡',
  fallback: '中止補發',
  return: '開回格位',
};

const LOG_KIND: Record<LogKind, { label: string; tone: BadgeTone }> = {
  generate: { label: '產出', tone: 'theme' },
  settings: { label: '設定', tone: 'neutral' },
  plan_change: { label: '計畫變更', tone: 'warning' },
  deviation: { label: '執行偏差', tone: 'error' },
};

const hasDeviation = (card: RunCard) => card.flags.some((flag) => DEVIATIONS.has(flag));
const hasChange = (card: RunCard) => card.flags.some((flag) => !DEVIATIONS.has(flag));

function SettingsDialog(props: { settings: RunScheduleSettings; onClose: () => void; onSave: (settings: RunScheduleSettings) => Promise<void> }) {
  const [draft, setDraft] = useState(props.settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (next: Partial<RunScheduleSettings>) => setDraft((current) => ({ ...current, ...next }));
  const span = 24 + draft.beforeHours + draft.afterHours;
  const valid = span >= 1;
  const start = startPhrase(draft.beforeHours);
  const end = endPhrase(draft.afterHours);
  // 用「今天產出、明天為當日」舉例，讓使用者看到實際落在幾點
  const example = useMemo(() => {
    const today = new Date();
    const target = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    return { today, ...rangeClock(draft, target) };
  }, [draft]);
  const save = () => {
    setSaving(true);
    setError(null);
    props.onSave(draft).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : '儲存失敗');
      setSaving(false);
    });
  };
  return (
    <Dialog
      padded={false}
      busy={saving}
      title="班表設定"
      onClose={props.onClose}
      widthClassName="w-[min(520px,96vw)]"
      footer={(
        <>
          {error ? <span className="mr-auto text-body-xs text-status-error-emphasis">{error}</span> : null}
          <Button hierarchy="subordinate" variant="outlined" onPress={props.onClose}>取消</Button>
          <Button disabled={!valid || saving} onPress={save}>儲存</Button>
        </>
      )}
    >
      <div className="flex flex-col gap-5 px-6 pb-5 text-body-s text-text-secondary">
        <div className="flex flex-col gap-2">
          每日更新時間
          <span className="flex items-center gap-2">
            每天
            <SiteDateTimeInput
              type="time"
              aria-label="每日更新時間"
              value={draft.generateAt}
              onChange={(event) => patch({ generateAt: event.target.value || draft.generateAt })}
              className="h-10 w-36 rounded-xl bg-surface-secondary px-3 text-body-s text-text-primary outline-none focus:ring-1 focus:ring-border-theme"
            />
            產出下一個營運日（當日）的班表
          </span>
        </div>
        <div className="flex flex-col gap-2">
          開始時間
          <span className="flex items-center gap-2">
            <span className="w-14 text-text-primary">{start.prefix}</span>
            <InputNumber
              ariaLabel="開始時間（小時）"
              min={HOURS_MIN}
              max={HOURS_MAX}
              value={draft.beforeHours}
              onChange={(next) => patch({ beforeHours: next ?? 0 })}
              fluid={false}
              className="w-32"
            />
            小時
          </span>
          <span className="text-body-xs text-text-quaternary">
            {draft.beforeHours >= 0 ? `從當日 00:00 往前 ${start.amount} 小時開始；改成負數就是當日 00:00 之後才開始` : `從當日 00:00 之後 ${start.amount} 小時開始；改成正數就是當日 00:00 往前`}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          結束時間
          <span className="flex items-center gap-2">
            <span className="w-14 text-text-primary">{end.prefix}</span>
            <InputNumber
              ariaLabel="結束時間（小時）"
              min={HOURS_MIN}
              max={HOURS_MAX}
              value={draft.afterHours}
              onChange={(next) => patch({ afterHours: next ?? 0 })}
              fluid={false}
              className="w-32"
            />
            小時
          </span>
          <span className="text-body-xs text-text-quaternary">
            {draft.afterHours >= 0 ? `到隔日 00:00 往後 ${end.amount} 小時結束；改成負數就是隔日 00:00 之前結束` : `到隔日 00:00 之前 ${end.amount} 小時結束；改成正數就是隔日 00:00 往後`}
          </span>
        </div>
        <div className="rounded-lg bg-surface-secondary px-4 py-3 text-body-xs text-text-tertiary">
          {valid ? (
            <>
              例：{monthDay(example.today.getTime())} {draft.generateAt} 產出，涵蓋 {dateTime(example.start.getTime())} 到 {dateTime(example.end.getTime())}（共 {span} 小時）
            </>
          ) : (
            <span className="text-status-warning">班表至少要涵蓋 1 小時</span>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function CardDialog({ card, onClose }: { card: RunCard; onClose: () => void }) {
  const rows: Array<[string, string]> = [
    ['車輛', card.vehicle],
    ['種類', card.rotationRole ? `${KIND_LABEL.rotation}（${ROLE_LABEL[card.rotationRole] ?? card.rotationRole}）` : KIND_LABEL[card.kind]],
    ['區間', [card.from, card.to].filter(Boolean).join(' → ') || '—'],
    ['計畫時間', `${dateTime(card.start)} – ${clock(card.end)}`],
    [
      '產出時',
      card.published
        ? `${card.published.vehicle}｜${dateTime(card.published.start)} – ${clock(card.published.end)}`
        : '產出後才加入',
    ],
    ['狀態', STATE_LABEL[card.state]],
    [
      '現場',
      card.actual
        ? `${card.actual.vehicle}｜開始 ${card.actual.started_at ? dateTime(card.actual.started_at) : '—'}｜結束 ${card.actual.ended_at ? dateTime(card.actual.ended_at) : '—'}`
        : '尚未下單',
    ],
    ['所屬營運日', card.planDay],
    ['訂單編號', card.actual?.order_id ?? card.id],
  ];
  return (
    <Dialog title={`${card.tripCode}${card.badge ? `（${card.badge}）` : ''}`} onClose={onClose} widthClassName="w-[min(520px,96vw)]">
      <div className="flex flex-col gap-3 text-body-s">
        {card.flag_labels.length ? (
          <div className="flex flex-wrap gap-1.5">
            {card.flags.map((flag, index) => (
              <Badge key={flag} tone={DEVIATIONS.has(flag) ? 'error' : 'warning'}>{card.flag_labels[index]}</Badge>
            ))}
          </div>
        ) : null}
        <dl className="grid grid-cols-[96px_1fr] gap-x-3 gap-y-2">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-text-quaternary">{label}</dt>
              <dd className="tabular-nums text-text-primary">{value}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Dialog>
  );
}

/** 同一列重疊的卡（例如被取消的舊卡與新卡）分到不同的小列 */
function laneOf(cards: readonly RunCard[]): { lanes: number; lane: Map<string, number> } {
  const ends: number[] = [];
  const lane = new Map<string, number>();
  for (const card of [...cards].sort((a, b) => a.start - b.start)) {
    let index = ends.findIndex((end) => end <= card.start);
    if (index < 0) {
      index = ends.length;
      ends.push(card.end);
    } else {
      ends[index] = card.end;
    }
    lane.set(card.id, index);
  }
  return { lanes: Math.max(ends.length, 1), lane };
}

/** 卡上寫做什麼：載客寫車次，其他寫任務（待命、充電、機動、輪替回場…），不寫格位區的名稱 */
function cardText(card: RunCard): string {
  if (card.kind === 'passenger') return card.tripCode;
  return card.label || card.badge || card.tripCode;
}

function CardBlock(props: { card: RunCard; x: (at: number) => number; width: number; top: number; onOpen: (card: RunCard) => void }) {
  const { card } = props;
  const left = Math.max(0, props.x(card.start));
  const right = Math.min(props.width, props.x(card.end));
  const cardWidth = Math.max(right - left, 3);
  const deviation = hasDeviation(card);
  const change = hasChange(card);
  const removed = card.flags.includes('removed');
  const title = [
    `${card.vehicle} ${card.tripCode}\u3000${card.label}${card.kind === 'maintenance' && card.badge ? `（${card.badge}區）` : ''}`,
    `${span(card)}\u3000${[card.from, card.to].filter(Boolean).join(' → ')}`,
    card.rotationRole ? `輪替：${ROLE_LABEL[card.rotationRole] ?? card.rotationRole}` : KIND_LABEL[card.kind],
    STATE_LABEL[card.state],
    card.flag_labels.length ? `異狀：${card.flag_labels.join('、')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  return (
    // 時間軸上的卡片只有 28 高，比按鈕元件矮：保留自製可點區塊，顏色只用 token
    <button
      type="button"
      title={title}
      onClick={() => props.onOpen(card)}
      className={[
        'absolute flex items-center gap-1 overflow-hidden rounded-md border px-1.5 text-left transition hover:brightness-125',
        KIND_STYLE[card.kind],
        change && !deviation ? 'border-dashed border-status-warning' : '',
        deviation ? 'ring-2 ring-status-error' : '',
        removed ? 'opacity-50 line-through' : '',
        card.state === 'done' ? 'opacity-70' : '',
      ].join(' ')}
      style={{ left, width: cardWidth, top: props.top, height: LANE_HEIGHT - 8 }}
    >
      {cardWidth > 14 ? <span className={`size-1.5 shrink-0 rounded-full ${STATE_DOT[card.state]}`} aria-hidden /> : null}
      {cardWidth > 48 ? <span className="truncate text-caption-1">{cardText(card)}</span> : null}
      {cardWidth > 120 ? <span className="shrink-0 text-caption-2 tabular-nums text-text-tertiary">{span(card)}</span> : null}
      {deviation && cardWidth > 30 ? <AlertTriangle className="ml-auto size-3 shrink-0 text-status-error-emphasis" aria-hidden /> : null}
    </button>
  );
}

function Gantt(props: { view: ScheduleView; onOpen: (card: RunCard) => void }) {
  const { view } = props;
  const [zoom, setZoom] = useState(loadZoom);
  const [viewport, setViewport] = useState(0);
  const pendingScroll = useRef<number | null>(null);
  const axisRef = useRef<HTMLDivElement>(null);
  const schedule = view.schedule!;
  const start = schedule.window_start;
  const end = schedule.window_end;
  const hours = Math.ceil((end - start) / HOUR_MS);
  // 縮放上下限：整段剛好塞滿畫面 ～ 畫面裡至少看得到 ZOOM_MIN_VISIBLE_HOURS 小時
  const minZoom = viewport > 0 ? viewport / hours : ZOOM_MIN;
  const maxZoom = Math.max(minZoom, viewport > 0 ? viewport / ZOOM_MIN_VISIBLE_HOURS : ZOOM_MAX);
  const hourWidth = Math.max(minZoom, Math.min(maxZoom, zoom));
  const zoomRef = useRef({ hourWidth, minZoom, maxZoom });
  useLayoutEffect(() => {
    zoomRef.current = { hourWidth, minZoom, maxZoom };
  }, [hourWidth, minZoom, maxZoom]);
  const width = hours * hourWidth;
  const x = (at: number) => ((at - start) / HOUR_MS) * hourWidth;
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrolledFor = useRef<string | null>(null);

  const byVehicle = new Map<string, RunCard[]>();
  for (const card of view.cards) byVehicle.set(card.vehicle, [...(byVehicle.get(card.vehicle) ?? []), card]);
  const vehicles = view.vehicles;
  const nowX = view.now >= start && view.now <= end ? x(view.now) : null;

  // 第一次打開時捲到現在時刻附近
  useEffect(() => {
    if (!scrollRef.current || scrolledFor.current === schedule.id) return;
    scrolledFor.current = schedule.id;
    if (nowX != null) scrollRef.current.scrollLeft = Math.max(0, nowX - hourWidth * 2);
  }, [schedule.id, nowX, hourWidth]);

  /*
   * 縮放：觸控板雙指捏合（瀏覽器送 ctrlKey 的 wheel）、⌘／Ctrl＋滾輪，或在時間軸刻度上直接滾動。
   * 以游標所在的時刻為中心縮放；其他情況的滾輪照常捲動。
   */
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const measure = () => setViewport(Math.max(0, element.clientWidth - ROW_LABEL_WIDTH));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      const overAxis = axisRef.current?.contains(event.target as Node) ?? false;
      if (!event.ctrlKey && !event.metaKey && !overAxis) return;
      event.preventDefault();
      const raw = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const delta = Math.max(-40, Math.min(40, raw));
      const { hourWidth: current, minZoom: low, maxZoom: high } = zoomRef.current;
      const next = Math.max(low, Math.min(high, current * Math.exp(-delta * 0.01)));
      if (next === current) return;
      const pointer = Math.max(0, event.clientX - element.getBoundingClientRect().left - ROW_LABEL_WIDTH);
      // 同一個畫面更新前可能連來好幾個事件：用還沒套上的捲動位置接著算
      const hoursAtPointer = ((pendingScroll.current ?? element.scrollLeft) + pointer) / current;
      pendingScroll.current = hoursAtPointer * next - pointer;
      zoomRef.current = { ...zoomRef.current, hourWidth: next };
      setZoom(next);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);

  useLayoutEffect(() => {
    if (pendingScroll.current != null && scrollRef.current) scrollRef.current.scrollLeft = Math.max(0, pendingScroll.current);
    pendingScroll.current = null;
    const timer = window.setTimeout(() => window.localStorage.setItem(ZOOM_KEY, String(Math.round(hourWidth))), 300);
    return () => window.clearTimeout(timer);
  }, [hourWidth]);

  const ticks = Array.from({ length: hours + 1 }, (_, index) => start + index * HOUR_MS);
  const step = hourWidth >= 80 ? 1 : hourWidth >= 40 ? 2 : hourWidth >= 20 ? 4 : 6;

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto rounded-lg border border-border-quaternary bg-surface-primary">
      {/* 最後一格刻度字會超出右邊：裁掉，免得縮到最小時還能往右多捲一小段（clip 不影響 sticky） */}
      <div className="relative overflow-x-clip" style={{ width: width + ROW_LABEL_WIDTH }}>
        <div className="sticky top-0 z-20 flex border-b border-border-quaternary bg-surface-primary">
          <div className="sticky left-0 z-30 shrink-0 border-r border-border-quaternary bg-surface-primary px-3 py-2 text-caption-1 text-text-quaternary" style={{ width: ROW_LABEL_WIDTH }}>
            車輛
          </div>
          <div ref={axisRef} className="relative h-10 cursor-ew-resize" style={{ width }} title="在刻度上滾動可縮放">
            {ticks.map((tick, index) => {
              const midnight = new Date(tick).getHours() === 0;
              if (index % step !== 0 && !midnight) return null;
              return (
                <div key={tick} className="absolute top-0 h-full" style={{ left: x(tick) }}>
                  <div className={`h-full border-l ${midnight ? 'border-border-secondary' : 'border-border-quaternary'}`} />
                  <span className={`absolute left-1 top-1 whitespace-nowrap text-caption-2 ${midnight ? 'text-text-primary' : 'text-text-quaternary'}`}>
                    {midnight ? `${monthDay(tick)} 00:00` : clock(tick)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
        {vehicles.map((code) => {
          const cards = byVehicle.get(code) ?? [];
          const issues = cards.some(hasDeviation);
          const lanes = LANES.map((laneId) => {
            const laneCards = cards.filter((card) => laneFor(card) === laneId);
            const { lanes: stacks, lane } = laneOf(laneCards);
            return { id: laneId, cards: laneCards, lane, height: stacks * LANE_HEIGHT + 8 };
          });
          return (
            <div key={code} className="flex border-b border-border-tertiary last:border-b-0">
              <div
                className="sticky left-0 z-10 flex shrink-0 border-r border-border-quaternary bg-surface-primary"
                style={{ width: ROW_LABEL_WIDTH }}
              >
                <div className="flex shrink-0 items-center gap-1.5 px-3 text-body-s-bold text-text-primary" style={{ width: VEHICLE_LABEL_WIDTH }}>
                  {code}
                  {issues ? <AlertTriangle className="size-3.5 text-status-error-emphasis" aria-label="有執行偏差" /> : null}
                </div>
                <div className="flex flex-col" style={{ width: LANE_LABEL_WIDTH }}>
                  {lanes.map((laneRow) => (
                    <div
                      key={laneRow.id}
                      className="flex items-center border-b border-border-quaternary px-2 text-caption-1 text-text-tertiary last:border-b-0"
                      style={{ height: laneRow.height }}
                    >
                      {LANE_LABEL[laneRow.id]}
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex flex-col" style={{ width }}>
                {lanes.map((laneRow) => (
                  <div key={laneRow.id} className="relative border-b border-border-quaternary last:border-b-0" style={{ width, height: laneRow.height }}>
                    {ticks.map((tick) =>
                      new Date(tick).getHours() === 0 ? (
                        <div key={tick} className="absolute top-0 h-full border-l border-border-tertiary" style={{ left: x(tick) }} />
                      ) : null,
                    )}
                    {laneRow.cards.map((card) => (
                      <CardBlock key={card.id} card={card} x={x} width={width} top={4 + (laneRow.lane.get(card.id) ?? 0) * LANE_HEIGHT} onOpen={props.onOpen} />
                    ))}
                    {nowX != null ? <div className="pointer-events-none absolute top-0 h-full w-px bg-status-error" style={{ left: nowX }} /> : null}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-xs text-text-tertiary">
      {(Object.keys(KIND_LABEL) as CardKind[]).map((kind) => (
        <span key={kind} className="inline-flex items-center gap-1.5">
          <span className={`h-3 w-5 rounded border ${KIND_STYLE[kind]}`} aria-hidden />
          {KIND_LABEL[kind]}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-5 rounded border border-dashed border-status-warning" aria-hidden />
        計畫變更
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-5 rounded ring-2 ring-status-error" aria-hidden />
        執行偏差（要通知）
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-px bg-status-error" aria-hidden />
        現在
      </span>
    </div>
  );
}

function LogsTab({ logs, kind, onKind }: { logs: LogEntry[]; kind: LogKind | 'all'; onKind: (kind: LogKind | 'all') => void }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <SegmentedControl
        className="w-fit"
        label="紀錄種類"
        value={kind}
        onChange={onKind}
        options={[
          { id: 'all', label: '全部' },
          ...(Object.keys(LOG_KIND) as LogKind[]).map((id) => ({ id, label: LOG_KIND[id].label })),
        ]}
      />
      <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border-quaternary bg-surface-primary">
        <table className="w-full text-body-s">
          <thead className="sticky top-0 bg-surface-primary text-left text-caption-1 text-text-quaternary">
            <tr className="border-b border-border-quaternary">
              <th className="py-2 pl-4 pr-3 font-normal">時間</th>
              <th className="py-2 pr-3 font-normal">種類</th>
              <th className="py-2 pr-3 font-normal">內容</th>
              <th className="py-2 pr-3 font-normal">班表</th>
              <th className="py-2 pr-3 font-normal">操作者</th>
              <th className="py-2 pr-4 font-normal">通知</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-text-quaternary">尚無紀錄</td>
              </tr>
            ) : null}
            {logs.map((log) => (
              <tr key={log.id} className="border-b border-border-quaternary last:border-b-0">
                <td className="whitespace-nowrap py-2 pl-4 pr-3 tabular-nums text-text-secondary">{dateTime(log.at)}</td>
                <td className="py-2 pr-3">
                  <Badge tone={LOG_KIND[log.kind].tone}>{LOG_KIND[log.kind].label}</Badge>
                </td>
                <td className="py-2 pr-3 text-text-primary">{log.title}</td>
                <td className="whitespace-nowrap py-2 pr-3 tabular-nums text-text-tertiary">{log.operating_day ?? '—'}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-text-tertiary">{log.actor ?? '系統'}</td>
                <td className="whitespace-nowrap py-2 pr-4 text-body-xs">
                  {log.notify ? (
                    <span className={log.notified_at ? 'text-text-quaternary' : 'text-status-warning'}>{log.notified_at ? '已通知' : '待通知'}</span>
                  ) : (
                    <span className="text-text-quaternary">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}


export function VehicleRunSchedulePage() {
  const [view, setView] = useState<ScheduleView | null>(null);
  const [versions, setVersions] = useState<ScheduleVersion[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [tab, setTab] = useState<Tab>('schedule');
  const [logKind, setLogKind] = useState<LogKind | 'all'>('all');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openCard, setOpenCard] = useState<RunCard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [nextView, nextVersions, nextLogs] = await Promise.all([
      fetchView(selected || undefined),
      fetchVersions(),
      fetchLogs(logKind === 'all' ? undefined : logKind),
    ]);
    setView(nextView);
    setVersions(nextVersions);
    setLogs(nextLogs);
    setError(null);
  }, [selected, logKind]);

  useEffect(() => {
    const refresh = () => void load().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : '讀取失敗'));
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const run = (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    void action()
      .then(load)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : '操作失敗'))
      .finally(() => setBusy(false));
  };

  if (!view) {
    return <div className="flex flex-1 items-center justify-center text-body-s text-text-quaternary">{error ?? '載入中'}</div>;
  }

  const schedule = view.schedule;
  const deviationsCount = view.counts?.deviations ?? 0;
  const unsent = logs.filter((log) => log.notify && !log.notified_at).length;
  const versionOptions = [
    { value: '', label: '此刻在用的班表' },
    ...versions.map((version) => ({
      value: version.id,
      label: `${version.operating_day.slice(5).replace('-', '/')} 班表｜${version.trigger === 'auto' ? '自動' : '立刻產生'} ${dateTime(version.generated_at)}`,
    })),
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col text-text-primary">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-quaternary px-6">
        <Tabs
          label="車輛運行班表"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'schedule', label: '運行班表', badge: deviationsCount || undefined },
            { id: 'logs', label: '更新紀錄', badge: unsent || undefined },
          ]}
        />
        <span className="ml-auto inline-flex items-center gap-2 text-body-s-bold text-text-primary">
          <CalendarClock className="size-4 text-text-theme" aria-hidden />
          每天 {view.settings.generateAt} 更新
        </span>
        <span className="text-body-xs text-text-tertiary">{describeRange(view.settings)}｜下次更新 {dateTime(view.next_generate_at)}</span>
        <span className="flex items-center gap-2 py-1">
          <Button hierarchy="superior" variant="tonal" disabled={busy} onPress={() => run(async () => { await generateNow(); setSelected(''); })} leadingIcon={<RefreshCw />}>
            立刻產生
          </Button>
          <IconButton size="small" hierarchy="subordinate" variant="tonal" onPress={() => setSettingsOpen(true)} title="班表設定" label="班表設定" icon={<Settings />} />
        </span>
      </div>
      {error ? (
        <div className="border-b border-border-danger-light bg-status-error-light px-6 py-2 text-body-xs text-status-error-emphasis">{error}</div>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-6">
        {tab === 'schedule' ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <SiteSelect
                size="sm"
                aria-label="班表版本"
                value={selected}
                onChange={(event) => setSelected(event.target.value)}
                options={versionOptions}
                panelWidth={340}
                className="w-80"
              />
              <span className="ml-auto text-body-xs text-text-quaternary">縮放：雙指捏合、⌘／Ctrl＋滾輪，或在時間刻度上滾動</span>
            </div>
            <Legend />
            {schedule ? (
              <Gantt view={view} onOpen={setOpenCard} />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-border-quaternary text-body-s text-text-quaternary">
                還沒有產出過班表
                <span className="text-body-xs">每天 {view.settings.generateAt} 會自動產出，也可以按「立刻產生」</span>
              </div>
            )}
          </>
        ) : (
          <LogsTab logs={logs} kind={logKind} onKind={setLogKind} />
        )}
      </div>
      {settingsOpen ? (
        <SettingsDialog
          settings={view.settings}
          onClose={() => setSettingsOpen(false)}
          onSave={async (next) => {
            await saveSettings(next);
            setSettingsOpen(false);
            await load();
          }}
        />
      ) : null}
      {openCard ? <CardDialog card={openCard} onClose={() => setOpenCard(null)} /> : null}
    </div>
  );
}

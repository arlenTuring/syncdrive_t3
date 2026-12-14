import { AlertTriangle, CalendarClock, RefreshCw, Settings } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import '../../i18n';
import { SiteDateTimeInput } from '../../components/SiteDateTimeInput';
import { SiteSelect } from '../../components/SiteSelect';
import { wallClock } from '../../lib/systemTime';
import { useVehicleOnline, VehicleCommBanner, type VehicleOnlineMap } from '../vehicle-realtime/vehicleConnection';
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
  translateRunCardName,
  translateRunLogActor,
  translateRunLogTitle,
  type CardKind,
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
const ZOOM_MIN = 8;
const ZOOM_MAX = 4000;
const ZOOM_DEFAULT = 60;
const ZOOM_MIN_VISIBLE_HOURS = 1;
const ZOOM_KEY = 'vehicleRunSchedule.hourWidth';

function loadZoom(): number {
  const saved = Number(window.localStorage.getItem(ZOOM_KEY));
  return Number.isFinite(saved) && saved >= ZOOM_MIN && saved <= ZOOM_MAX ? saved : ZOOM_DEFAULT;
}

const pad2 = (value: number) => String(value).padStart(2, '0');
const hourMinute = (date: Date) => `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
const monthDayOf = (date: Date) => `${date.getMonth() + 1}/${date.getDate()}`;
const clock = (ms: number) => hourMinute(wallClock(ms));
const monthDay = (ms: number) => monthDayOf(wallClock(ms));
const dateTime = (ms: number) => `${monthDay(ms)} ${clock(ms)}`;
const span = (card: { start: number; end: number }) => `${clock(card.start)}–${clock(card.end)}`;

type Tab = 'schedule' | 'logs';

const CARD_KINDS: readonly CardKind[] = ['passenger', 'movement', 'maintenance', 'rotation'];
const LOG_KINDS: readonly LogKind[] = ['generate', 'settings', 'plan_change', 'deviation'];

const KIND_STYLE: Record<CardKind, string> = {
  passenger: 'border-border-theme-light bg-surface-theme-light text-text-primary',
  movement: 'border-border-tertiary bg-surface-secondary text-text-secondary',
  maintenance: 'border-border-quaternary bg-surface-tertiary text-text-secondary',
  rotation: 'border-violet-400 bg-violet-500/30 text-text-primary',
};

const STATE_DOT: Record<CardState, string> = {
  planned: 'bg-status-inactive',
  issued: 'bg-status-info',
  running: 'bg-status-success',
  done: 'bg-text-quaternary',
  faulted: 'bg-status-error',
  cancelled: 'bg-status-warning',
};

const LOG_TONE: Record<LogKind, BadgeTone> = {
  generate: 'theme',
  settings: 'neutral',
  plan_change: 'warning',
  deviation: 'error',
};

function roleText(role: string, t: TFunction): string {
  const key = `vehicleRunSchedule.roles.${role}`;
  const tr = t(key);
  return tr === key ? role : tr;
}

function flagText(flag: string, fallback: string | undefined, t: TFunction): string {
  const key = `vehicleRunSchedule.flags.${flag}`;
  const tr = t(key);
  return tr === key ? fallback ?? flag : tr;
}

const hasDeviation = (card: RunCard) => card.flags.some((flag) => DEVIATIONS.has(flag));
const hasChange = (card: RunCard) => card.flags.some((flag) => !DEVIATIONS.has(flag));

function SettingsDialog(props: { settings: RunScheduleSettings; onClose: () => void; onSave: (settings: RunScheduleSettings) => Promise<void> }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(props.settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const patch = (next: Partial<RunScheduleSettings>) => setDraft((current) => ({ ...current, ...next }));
  const spanHours = 24 + draft.beforeHours + draft.afterHours;
  const valid = spanHours >= 1;
  const start = startPhrase(draft.beforeHours, t);
  const end = endPhrase(draft.afterHours, t);
  const example = useMemo(() => {
    const today = wallClock(Date.now());
    const target = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
    return { today, ...rangeClock(draft, target) };
  }, [draft]);
  const save = () => {
    setSaving(true);
    setError(null);
    props.onSave(draft).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : t('vehicleRunSchedule.saveFailed'));
      setSaving(false);
    });
  };
  return (
    <Dialog
      padded={false}
      busy={saving}
      title={t('vehicleRunSchedule.settingsDialog.title')}
      onClose={props.onClose}
      widthClassName="w-[min(520px,96vw)]"
      footer={(
        <>
          {error ? <span className="mr-auto text-body-xs text-status-error-emphasis">{error}</span> : null}
          <Button hierarchy="subordinate" variant="outlined" onPress={props.onClose}>{t('common.cancel')}</Button>
          <Button disabled={!valid || saving} onPress={save}>{t('common.save')}</Button>
        </>
      )}
    >
      <div className="flex flex-col gap-5 px-6 pb-5 text-body-s text-text-secondary">
        <div className="flex flex-col gap-2">
          {t('vehicleRunSchedule.settingsDialog.dailyUpdateLabel')}
          <span className="flex items-center gap-2">
            {t('vehicleRunSchedule.settingsDialog.everyDayPrefix')}
            <SiteDateTimeInput
              type="time"
              aria-label={t('vehicleRunSchedule.settingsDialog.dailyUpdateLabel')}
              value={draft.generateAt}
              onChange={(event) => patch({ generateAt: event.target.value || draft.generateAt })}
              className="h-10 w-36 rounded-xl bg-surface-secondary px-3 text-body-s text-text-primary outline-none focus:ring-1 focus:ring-border-theme"
            />
            {t('vehicleRunSchedule.settingsDialog.produceNextDaySuffix')}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          {t('vehicleRunSchedule.settingsDialog.startTimeLabel')}
          <span className="flex items-center gap-2">
            <span className="w-16 text-text-primary">{start.prefix}</span>
            <InputNumber
              ariaLabel={t('vehicleRunSchedule.settingsDialog.startHoursAria')}
              min={HOURS_MIN}
              max={HOURS_MAX}
              value={draft.beforeHours}
              onChange={(next) => patch({ beforeHours: next ?? 0 })}
              fluid={false}
              className="w-32"
            />
            {t('vehicleRunSchedule.settingsDialog.hoursUnit')}
          </span>
          <span className="text-body-xs text-text-quaternary">
            {draft.beforeHours >= 0
              ? t('vehicleRunSchedule.settingsDialog.startPositiveHint', { hours: start.amount })
              : t('vehicleRunSchedule.settingsDialog.startNegativeHint', { hours: start.amount })}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          {t('vehicleRunSchedule.settingsDialog.endTimeLabel')}
          <span className="flex items-center gap-2">
            <span className="w-16 text-text-primary">{end.prefix}</span>
            <InputNumber
              ariaLabel={t('vehicleRunSchedule.settingsDialog.endHoursAria')}
              min={HOURS_MIN}
              max={HOURS_MAX}
              value={draft.afterHours}
              onChange={(next) => patch({ afterHours: next ?? 0 })}
              fluid={false}
              className="w-32"
            />
            {t('vehicleRunSchedule.settingsDialog.hoursUnit')}
          </span>
          <span className="text-body-xs text-text-quaternary">
            {draft.afterHours >= 0
              ? t('vehicleRunSchedule.settingsDialog.endPositiveHint', { hours: end.amount })
              : t('vehicleRunSchedule.settingsDialog.endNegativeHint', { hours: end.amount })}
          </span>
        </div>
        <div className="rounded-lg bg-surface-secondary px-4 py-3 text-body-xs text-text-tertiary">
          {valid ? (
            t('vehicleRunSchedule.settingsDialog.exampleSummary', {
              today: monthDayOf(example.today),
              time: draft.generateAt,
              startDay: monthDayOf(example.start),
              startTime: hourMinute(example.start),
              endDay: monthDayOf(example.end),
              endTime: hourMinute(example.end),
              span: spanHours,
            })
          ) : (
            <span className="text-status-warning">{t('vehicleRunSchedule.settingsDialog.minSpanWarning')}</span>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function CardDialog({ card, onClose }: { card: RunCard; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const badgeLabel = card.badge ? translateRunCardName(card.badge, t, i18n.language) : '';
  const rows: Array<[string, string]> = [
    [t('vehicleRunSchedule.cardDialog.vehicle'), card.vehicle],
    [
      t('vehicleRunSchedule.cardDialog.kind'),
      card.rotationRole
        ? t('vehicleRunSchedule.cardDialog.kindWithRole', {
            kind: t('vehicleRunSchedule.kinds.rotation'),
            role: roleText(card.rotationRole, t),
          })
        : t(`vehicleRunSchedule.kinds.${card.kind}`),
    ],
    [t('vehicleRunSchedule.cardDialog.section'), [card.from, card.to].filter(Boolean).join(' → ') || '—'],
    [t('vehicleRunSchedule.cardDialog.plannedTime'), `${dateTime(card.start)} – ${clock(card.end)}`],
    [
      t('vehicleRunSchedule.cardDialog.atPublish'),
      card.published
        ? t('vehicleRunSchedule.cardDialog.publishedFormat', {
            vehicle: card.published.vehicle,
            start: dateTime(card.published.start),
            end: clock(card.published.end),
          })
        : t('vehicleRunSchedule.cardDialog.addedAfterPublish'),
    ],
    [t('vehicleRunSchedule.cardDialog.state'), t(`vehicleRunSchedule.states.${card.state}`)],
    [
      t('vehicleRunSchedule.cardDialog.fieldActual'),
      card.actual
        ? t('vehicleRunSchedule.cardDialog.actualFormat', {
            vehicle: card.actual.vehicle,
            start: card.actual.started_at ? dateTime(card.actual.started_at) : '—',
            end: card.actual.ended_at ? dateTime(card.actual.ended_at) : '—',
          })
        : t('vehicleRunSchedule.cardDialog.notIssuedYet'),
    ],
    [t('vehicleRunSchedule.cardDialog.operatingDay'), card.planDay],
    [t('vehicleRunSchedule.cardDialog.orderId'), card.actual?.order_id ?? card.id],
  ];
  return (
    <Dialog
      title={badgeLabel ? t('vehicleRunSchedule.cardDialog.titleWithBadge', { tripCode: card.tripCode, badge: badgeLabel }) : card.tripCode}
      onClose={onClose}
      widthClassName="w-[min(520px,96vw)]"
    >
      <div className="flex flex-col gap-3 text-body-s">
        {card.flags.length ? (
          <div className="flex flex-wrap gap-1.5">
            {card.flags.map((flag, index) => (
              <Badge key={flag} tone={DEVIATIONS.has(flag) ? 'error' : 'warning'}>
                {flagText(flag, card.flag_labels[index], t)}
              </Badge>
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

function cardText(card: RunCard, t: TFunction, language: string): string {
  if (card.kind === 'passenger') return card.tripCode;
  const raw = card.label || card.badge || '';
  return raw ? translateRunCardName(raw, t, language) : card.tripCode;
}

function CardBlock(props: { card: RunCard; x: (at: number) => number; width: number; top: number; onOpen: (card: RunCard) => void }) {
  const { t, i18n } = useTranslation();
  const { card } = props;
  const left = Math.max(0, props.x(card.start));
  const right = Math.min(props.width, props.x(card.end));
  const cardWidth = Math.max(right - left, 3);
  const deviation = hasDeviation(card);
  const change = hasChange(card);
  const removed = card.flags.includes('removed');
  const displayLabel = translateRunCardName(card.label, t, i18n.language);
  const displayBadge = card.badge ? translateRunCardName(card.badge, t, i18n.language) : '';
  const localizedFlags = card.flags.map((flag, idx) => flagText(flag, card.flag_labels[idx], t));
  const title = [
    `${card.vehicle} ${card.tripCode}  ${displayLabel}${card.kind === 'maintenance' && displayBadge ? t('vehicleRunSchedule.gantt.tooltipZoneSuffix', { badge: displayBadge }) : ''}`,
    `${span(card)}  ${[card.from, card.to].filter(Boolean).join(' → ')}`,
    card.rotationRole
      ? t('vehicleRunSchedule.gantt.tooltipRotation', { role: roleText(card.rotationRole, t) })
      : t(`vehicleRunSchedule.kinds.${card.kind}`),
    t(`vehicleRunSchedule.states.${card.state}`),
    localizedFlags.length ? t('vehicleRunSchedule.gantt.tooltipFlags', { flags: localizedFlags.join(t('common.listSeparator')) }) : '',
  ]
    .filter(Boolean)
    .join('\n');
  return (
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
      {cardWidth > 48 ? <span className="truncate text-caption-1">{cardText(card, t, i18n.language)}</span> : null}
      {cardWidth > 120 ? <span className="shrink-0 text-caption-2 tabular-nums text-text-tertiary">{span(card)}</span> : null}
      {deviation && cardWidth > 30 ? <AlertTriangle className="ml-auto size-3 shrink-0 text-status-error-emphasis" aria-hidden /> : null}
    </button>
  );
}

function Gantt(props: { view: ScheduleView; online: VehicleOnlineMap | null; onOpen: (card: RunCard) => void }) {
  const { t } = useTranslation();
  const { view } = props;
  const [zoom, setZoom] = useState(loadZoom);
  const [viewport, setViewport] = useState(0);
  const pendingScroll = useRef<number | null>(null);
  const axisRef = useRef<HTMLDivElement>(null);
  const schedule = view.schedule!;
  const start = schedule.window_start;
  const end = schedule.window_end;
  const hours = Math.ceil((end - start) / HOUR_MS);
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

  useEffect(() => {
    if (!scrollRef.current || scrolledFor.current === schedule.id) return;
    scrolledFor.current = schedule.id;
    if (nowX != null) scrollRef.current.scrollLeft = Math.max(0, nowX - hourWidth * 2);
  }, [schedule.id, nowX, hourWidth]);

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
      <div className="relative overflow-x-clip" style={{ width: width + ROW_LABEL_WIDTH }}>
        <div className="sticky top-0 z-20 flex border-b border-border-quaternary bg-surface-primary">
          <div className="sticky left-0 z-30 shrink-0 border-r border-border-quaternary bg-surface-primary px-3 py-2 text-caption-1 text-text-quaternary" style={{ width: ROW_LABEL_WIDTH }}>
            {t('vehicleRunSchedule.gantt.vehicleHeader')}
          </div>
          <div ref={axisRef} className="relative h-10 cursor-ew-resize" style={{ width }} title={t('vehicleRunSchedule.gantt.axisZoomTitle')}>
            {ticks.map((tick, index) => {
              const midnight = wallClock(tick).getHours() === 0;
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
                <div className="flex shrink-0 flex-col justify-center gap-0.5 px-3" style={{ width: VEHICLE_LABEL_WIDTH }}>
                  <div className="flex items-center gap-1.5 text-body-s-bold text-text-primary">
                    {code}
                    {issues ? <AlertTriangle className="size-3.5 text-status-error-emphasis" aria-label={t('vehicleRunSchedule.gantt.hasDeviationAria')} /> : null}
                  </div>
                  {props.online?.get(code) === false ? <span className="text-caption-1 text-status-warning-emphasis">{t('common.commLost')}</span> : null}
                </div>
                <div className="flex flex-col" style={{ width: LANE_LABEL_WIDTH }}>
                  {lanes.map((laneRow) => (
                    <div
                      key={laneRow.id}
                      className="flex items-center border-b border-border-quaternary px-2 text-caption-1 text-text-tertiary last:border-b-0"
                      style={{ height: laneRow.height }}
                    >
                      {t(`vehicleRunSchedule.lanes.${laneRow.id}`)}
                    </div>
                  ))}
                </div>
              </div>
              <div className="flex flex-col" style={{ width }}>
                {lanes.map((laneRow) => (
                  <div key={laneRow.id} className="relative border-b border-border-quaternary last:border-b-0" style={{ width, height: laneRow.height }}>
                    {ticks.map((tick) =>
                      wallClock(tick).getHours() === 0 ? (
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
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-body-xs text-text-tertiary">
      {CARD_KINDS.map((kind) => (
        <span key={kind} className="inline-flex items-center gap-1.5">
          <span className={`h-3 w-5 rounded border ${KIND_STYLE[kind]}`} aria-hidden />
          {t(`vehicleRunSchedule.kinds.${kind}`)}
        </span>
      ))}
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-5 rounded border border-dashed border-status-warning" aria-hidden />
        {t('vehicleRunSchedule.legend.planChange')}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-5 rounded ring-2 ring-status-error" aria-hidden />
        {t('vehicleRunSchedule.legend.deviationNotify')}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-3 w-px bg-status-error" aria-hidden />
        {t('vehicleRunSchedule.legend.now')}
      </span>
    </div>
  );
}

function LogsTab({ logs, kind, onKind }: { logs: LogEntry[]; kind: LogKind | 'all'; onKind: (kind: LogKind | 'all') => void }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <SegmentedControl
        className="w-fit"
        label={t('vehicleRunSchedule.logsTab.filterLabel')}
        value={kind}
        onChange={onKind}
        options={[
          { id: 'all', label: t('vehicleRunSchedule.logKinds.all') },
          ...LOG_KINDS.map((id) => ({ id, label: t(`vehicleRunSchedule.logKinds.${id}`) })),
        ]}
      />
      <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border-quaternary bg-surface-primary">
        <table className="w-full text-body-s">
          <thead className="sticky top-0 bg-surface-primary text-left text-caption-1 text-text-quaternary">
            <tr className="border-b border-border-quaternary">
              <th className="py-2 pl-4 pr-3 font-normal">{t('vehicleRunSchedule.logsTab.colTime')}</th>
              <th className="py-2 pr-3 font-normal">{t('vehicleRunSchedule.logsTab.colKind')}</th>
              <th className="py-2 pr-3 font-normal">{t('vehicleRunSchedule.logsTab.colContent')}</th>
              <th className="py-2 pr-3 font-normal">{t('vehicleRunSchedule.logsTab.colSchedule')}</th>
              <th className="py-2 pr-3 font-normal">{t('vehicleRunSchedule.logsTab.colActor')}</th>
              <th className="py-2 pr-4 font-normal">{t('vehicleRunSchedule.logsTab.colNotify')}</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 text-center text-text-quaternary">{t('vehicleRunSchedule.logsTab.empty')}</td>
              </tr>
            ) : null}
            {logs.map((log) => (
              <tr key={log.id} className="border-b border-border-quaternary last:border-b-0">
                <td className="whitespace-nowrap py-2 pl-4 pr-3 tabular-nums text-text-secondary">{dateTime(log.at)}</td>
                <td className="py-2 pr-3">
                  <Badge tone={LOG_TONE[log.kind]}>{t(`vehicleRunSchedule.logKinds.${log.kind}`)}</Badge>
                </td>
                <td className="py-2 pr-3 text-text-primary">{translateRunLogTitle(log, t, i18n.language)}</td>
                <td className="whitespace-nowrap py-2 pr-3 tabular-nums text-text-tertiary">{log.operating_day ?? '—'}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-text-tertiary">{translateRunLogActor(log.actor, t, i18n.language)}</td>
                <td className="whitespace-nowrap py-2 pr-4 text-body-xs">
                  {log.notify ? (
                    <span className={log.notified_at ? 'text-text-quaternary' : 'text-status-warning'}>
                      {log.notified_at ? t('vehicleRunSchedule.logsTab.notified') : t('vehicleRunSchedule.logsTab.pendingNotify')}
                    </span>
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
  const { t } = useTranslation();
  const [view, setView] = useState<ScheduleView | null>(null);
  const [versions, setVersions] = useState<ScheduleVersion[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [selected, setSelected] = useState<string>('');
  const [tab, setTab] = useState<Tab>('schedule');
  const online = useVehicleOnline();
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
    const refresh = () => void load().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : t('vehicleRunSchedule.loadFailed')));
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [load, t]);

  const run = (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    void action()
      .then(load)
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : t('vehicleRunSchedule.actionFailed')))
      .finally(() => setBusy(false));
  };

  if (!view) {
    return <div className="flex flex-1 items-center justify-center text-body-s text-text-quaternary">{error ?? t('vehicleRunSchedule.loading')}</div>;
  }

  const schedule = view.schedule;
  const deviationsCount = view.counts?.deviations ?? 0;
  const unsent = logs.filter((log) => log.notify && !log.notified_at).length;
  const versionOptions = [
    {
      value: '',
      label: schedule || versions.length ? t('vehicleRunSchedule.header.currentInUse') : t('vehicleRunSchedule.header.noneGenerated'),
    },
    ...versions.map((version) => ({
      value: version.id,
      label: t('vehicleRunSchedule.header.versionItem', {
        day: version.operating_day.slice(5).replace('-', '/'),
        trigger: version.trigger === 'auto' ? t('vehicleRunSchedule.header.triggerAuto') : t('vehicleRunSchedule.header.triggerManual'),
        time: dateTime(version.generated_at),
      }),
    })),
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col text-text-primary">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-quaternary px-6">
        <Tabs
          label={t('vehicleRunSchedule.tabsLabel')}
          value={tab}
          onChange={setTab}
          items={[
            { id: 'schedule', label: t('vehicleRunSchedule.tabSchedule'), badge: deviationsCount || undefined },
            { id: 'logs', label: t('vehicleRunSchedule.tabLogs'), badge: unsent || undefined },
          ]}
        />
        <span className="ml-auto inline-flex items-center gap-2 text-body-s-bold text-text-primary">
          <CalendarClock className="size-4 text-text-theme" aria-hidden />
          {t('vehicleRunSchedule.header.dailyUpdateAt', { time: view.settings.generateAt })}
        </span>
        <span className="text-body-xs text-text-tertiary">
          {t('vehicleRunSchedule.header.nextUpdate', {
            range: describeRange(view.settings, t),
            next: dateTime(view.next_generate_at),
          })}
        </span>
        <span className="flex items-center gap-2 py-1">
          <Button hierarchy="superior" variant="tonal" disabled={busy} onPress={() => run(async () => { await generateNow(); setSelected(''); })} leadingIcon={<RefreshCw />}>
            {t('vehicleRunSchedule.header.generateNow')}
          </Button>
          <IconButton
            size="small"
            hierarchy="subordinate"
            variant="tonal"
            onPress={() => setSettingsOpen(true)}
            title={t('vehicleRunSchedule.header.settingsTitle')}
            label={t('vehicleRunSchedule.header.settingsTitle')}
            icon={<Settings />}
          />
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
                aria-label={t('vehicleRunSchedule.header.versionAria')}
                value={selected}
                onChange={(event) => setSelected(event.target.value)}
                options={versionOptions}
                panelWidth={340}
                className="w-80"
              />
              <span className="ml-auto text-body-xs text-text-quaternary">{t('vehicleRunSchedule.header.zoomHint')}</span>
            </div>
            <Legend />
            <VehicleCommBanner online={online} />
            {schedule && view.cards.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-border-quaternary text-body-s text-text-quaternary">
                {t('vehicleRunSchedule.emptyNoTrips.title')}
                <span className="text-body-xs">{t('vehicleRunSchedule.emptyNoTrips.hint')}</span>
              </div>
            ) : schedule ? (
              <Gantt view={view} online={online} onOpen={setOpenCard} />
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-border-quaternary text-body-s text-text-quaternary">
                {t('vehicleRunSchedule.emptyNotGenerated.title')}
                <span className="text-body-xs">{t('vehicleRunSchedule.emptyNotGenerated.hint', { time: view.settings.generateAt })}</span>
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

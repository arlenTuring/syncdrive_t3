import { CalendarClock, Download, RefreshCw, Settings, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import '../../i18n';
import { SiteDateTimeInput } from '../../components/SiteDateTimeInput';
import { SiteMultiSelect } from '../../components/SiteMultiSelect';
import { downloadBlob } from '../../lib/downloadCsv';
import { exportFilenameTimestamp } from '../../lib/exportFilename';
import { wallClock } from '../../lib/systemTime';
import { useVehicleOnline, VehicleCommBanner } from '../vehicle-realtime/vehicleConnection';
import { Badge, Button, Checkbox, Dialog, Field, IconButton, InputNumber, SegmentedControl, Tabs, type BadgeTone } from '../../components/ui';
import {
  DEVIATIONS,
  endPhrase,
  fetchLogs,
  fetchView,
  generateNow,
  HOURS_MAX,
  HOURS_MIN,
  LANES,
  rangeClock,
  saveSettings,
  startPhrase,
  translateRunCardName,
  translateRunLogActor,
  translateRunLogTitle,
  type CardLane,
  type LogEntry,
  type LogKind,
  type RunCard,
  type RunScheduleSettings,
  type ScheduleView,
} from './runScheduleData';
import { timetableXlsx } from './timetableXlsx';
import { arrivalsOf, hourGrid, hourLabel, LANE_BOX } from './vehicleArrivals';
import { VehicleTimetable } from './VehicleTimetable';

const POLL_MS = 30_000;
const pad2 = (value: number) => String(value).padStart(2, '0');
const hourMinute = (date: Date) => `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
const monthDayOf = (date: Date) => `${date.getMonth() + 1}/${date.getDate()}`;
const clock = (ms: number) => hourMinute(wallClock(ms));
const monthDay = (ms: number) => monthDayOf(wallClock(ms));
const ymd = (ms: number) => {
  const date = wallClock(ms);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
};
const dateTime = (ms: number) => `${monthDay(ms)} ${clock(ms)}`;
const span = (card: { start: number; end: number }) => `${clock(card.start)}–${clock(card.end)}`;

type Tab = 'schedule' | 'logs';

const toggleLane = (lanes: readonly CardLane[], lane: CardLane, on: boolean) => LANES.filter((id) => (id === lane ? on : lanes.includes(id)));

const LOG_KINDS: readonly LogKind[] = ['generate', 'settings', 'plan_change', 'deviation'];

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

/** 班表詳情抽屜：開在清單右邊，不蓋住清單，可以直接點下一格 */
function CardDrawer({ card, onClose }: { card: RunCard; onClose: () => void }) {
  const { t } = useTranslation();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  // 跟營運日不同天的時間要帶日期，否則跨夜的班次會看錯天
  const time = (ms: number) => (ymd(ms) === card.planDay ? clock(ms) : dateTime(ms));
  const kind = t(`vehicleRunSchedule.kinds.${card.kind}`);
  const rows: Array<[string, string]> = [
    ['vehicle', card.vehicle],
    ['kind', card.rotationRole ? t('vehicleRunSchedule.cardDrawer.kindWithRole', { kind, role: roleText(card.rotationRole, t) }) : kind],
    ['route', [card.from, card.to].filter(Boolean).join(' → ') || '-'],
    ['operatingDay', card.planDay],
    ['plannedTime', `${time(card.start)} - ${time(card.end)}`],
    ['startedAt', card.actual?.started_at ? time(card.actual.started_at) : '-'],
    ['endedAt', card.actual?.ended_at ? time(card.actual.ended_at) : '-'],
  ];
  return (
    <aside aria-label={t('vehicleRunSchedule.cardDrawer.title')} className="flex w-[360px] max-w-[45%] shrink-0 flex-col gap-5 overflow-y-auto rounded-lg bg-surface-gray p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-body-m-bold text-text-primary">{t('vehicleRunSchedule.cardDrawer.title')}</h2>
        <IconButton size="small" hierarchy="subordinate" variant="standard" label={t('common.close')} icon={<X />} onPress={onClose} />
      </div>
      {card.flags.length ? (
        <div className="flex flex-wrap gap-1.5">
          {card.flags.map((flag, index) => (
            <Badge key={flag} tone={DEVIATIONS.has(flag) ? 'error' : 'warning'}>
              {flagText(flag, card.flag_labels[index], t)}
            </Badge>
          ))}
        </div>
      ) : null}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3 text-body-s">
        {rows.map(([key, value]) => (
          <div key={key} className="contents">
            <dt className="text-text-tertiary">{t(`vehicleRunSchedule.cardDrawer.${key}`)}</dt>
            <dd className="text-right tabular-nums text-text-primary">{value}</dd>
          </div>
        ))}
        <dt className="text-text-tertiary">{t('vehicleRunSchedule.cardDrawer.state')}</dt>
        <dd className={`text-right ${card.state === 'faulted' || card.state === 'cancelled' ? 'text-status-error-emphasis' : 'text-text-theme'}`}>
          {t(`vehicleRunSchedule.states.${card.state}`)}
        </dd>
      </dl>
    </aside>
  );
}

function DownloadDialog(props: {
  vehicles: readonly string[];
  initialLanes: readonly CardLane[];
  onClose: () => void;
  onDownload: (lanes: readonly CardLane[], vehicles: readonly string[]) => void;
}) {
  const { t } = useTranslation();
  const [lanes, setLanes] = useState(props.initialLanes);
  const [vehicles, setVehicles] = useState<string[]>([...props.vehicles]);
  const typeLabel = t('vehicleRunSchedule.downloadDialog.types');
  const vehicleLabel = t('vehicleRunSchedule.downloadDialog.vehicles');
  return (
    <Dialog
      title={t('vehicleRunSchedule.list.download')}
      onClose={props.onClose}
      widthClassName="w-[min(400px,96vw)]"
      footer={(
        <>
          <Button hierarchy="subordinate" variant="standard" onPress={props.onClose}>{t('common.cancel')}</Button>
          <Button disabled={!lanes.length || !vehicles.length} onPress={() => props.onDownload(lanes, vehicles)}>{t('common.download')}</Button>
        </>
      )}
    >
      <Field label={typeLabel} required>
        <div role="group" aria-label={typeLabel} className="grid grid-cols-3 gap-2">
          {LANES.map((lane) => (
            <Checkbox
              key={lane}
              checked={lanes.includes(lane)}
              onCheckedChange={(on) => setLanes(toggleLane(lanes, lane, on))}
              className="rounded-lg bg-surface-gray px-2 py-1.5"
              labelClassName="flex-1 text-body-s text-text-primary"
              label={t(`vehicleRunSchedule.lanes.${lane}`)}
            />
          ))}
        </div>
      </Field>
      <Field label={vehicleLabel} required>
        <SiteMultiSelect
          ariaLabel={vehicleLabel}
          values={vehicles}
          onChange={setVehicles}
          options={props.vehicles.map((code) => ({ value: code, label: code }))}
          selectAllLabel={t('vehicleRunSchedule.downloadDialog.selectAll')}
          allLabel={t('vehicleRunSchedule.downloadDialog.pickVehicles')}
          triggerLabel={vehicles.length === props.vehicles.length ? t('vehicleRunSchedule.downloadDialog.allVehicles', { count: vehicles.length }) : undefined}
        />
      </Field>
    </Dialog>
  );
}

function cardTitle(card: RunCard, t: TFunction, language: string): string {
  const displayLabel = translateRunCardName(card.label, t, language);
  const displayBadge = card.badge ? translateRunCardName(card.badge, t, language) : '';
  const localizedFlags = card.flags.map((flag, idx) => flagText(flag, card.flag_labels[idx], t));
  return [
    `${card.vehicle} ${card.tripCode}  ${displayLabel}${card.kind === 'maintenance' && displayBadge ? t('vehicleRunSchedule.list.tooltipZoneSuffix', { badge: displayBadge }) : ''}`,
    `${span(card)}  ${[card.from, card.to].filter(Boolean).join(' → ')}`,
    card.rotationRole
      ? t('vehicleRunSchedule.list.tooltipRotation', { role: roleText(card.rotationRole, t) })
      : t(`vehicleRunSchedule.kinds.${card.kind}`),
    t(`vehicleRunSchedule.states.${card.state}`),
    localizedFlags.length ? t('vehicleRunSchedule.list.tooltipFlags', { flags: localizedFlags.join(t('common.listSeparator')) }) : '',
  ]
    .filter(Boolean)
    .join('\n');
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
  const { t, i18n } = useTranslation();
  const [view, setView] = useState<ScheduleView | null>(null);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [tab, setTab] = useState<Tab>('schedule');
  const [lanes, setLanes] = useState<readonly CardLane[]>(LANES);
  const online = useVehicleOnline();
  const [logKind, setLogKind] = useState<LogKind | 'all'>('all');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [openCardId, setOpenCardId] = useState<string | null>(null);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [nextView, nextLogs] = await Promise.all([
      fetchView(),
      fetchLogs(logKind === 'all' ? undefined : logKind),
    ]);
    setView(nextView);
    setLogs(nextLogs);
    setError(null);
  }, [logKind]);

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

  const schedule = view?.schedule ?? null;
  const cards = view?.cards;
  // 只記編號：每 30 秒重讀時，抽屜的狀態與實際時間跟著更新
  const openCard = useMemo(() => cards?.find(({ id }) => id === openCardId) ?? null, [cards, openCardId]);
  const openDetail = useCallback((card: RunCard) => setOpenCardId(card.id), []);
  const closeDetail = useCallback(() => setOpenCardId(null), []);
  const arrivals = useMemo(() => {
    const byVehicle = new Map<string, RunCard[]>();
    for (const card of cards ?? []) {
      const own = byVehicle.get(card.vehicle);
      if (own) own.push(card);
      else byVehicle.set(card.vehicle, [card]);
    }
    return [...byVehicle].flatMap(([, own]) => arrivalsOf(own)).filter(({ at }) => schedule && at >= schedule.window_start && at < schedule.window_end);
  }, [cards, schedule]);
  const shown = useMemo(() => arrivals.filter(({ lane }) => lanes.includes(lane)), [arrivals, lanes]);
  const describe = useCallback((card: RunCard) => {
    const arrived = card.actual?.ended_at;
    return cardTitle(card, t, i18n.language) + (arrived ? `\n${t('vehicleRunSchedule.list.arrivedAt', { time: clock(arrived) })}` : '');
  }, [t, i18n.language]);

  if (!view) {
    return <div className="flex flex-1 items-center justify-center text-body-s text-text-quaternary">{error ?? t('vehicleRunSchedule.loading')}</div>;
  }

  const deviationsCount = view.counts?.deviations ?? 0;
  const unsent = logs.filter((log) => log.notify && !log.notified_at).length;
  const download = (pickedLanes: readonly CardLane[], vehicles: readonly string[]) => {
    if (!schedule) return;
    const { window_start: start, window_end: end } = schedule;
    const grid = hourGrid(vehicles, arrivals.filter(({ lane }) => pickedLanes.includes(lane)), start, end);
    const hours = Array.from({ length: Math.ceil((end - start) / 3_600_000) }, (_, hour) => {
      const label = hourLabel(start, hour);
      return label.date ? `${label.hour}  ${label.date}` : label.hour;
    });
    const bytes = timetableXlsx({ grid, hours, vehicleHeader: t('vehicleRunSchedule.list.vehicleHeader'), minuteOf: (ms) => pad2(wallClock(ms).getMinutes()) });
    downloadBlob(
      `${t('vehicleRunSchedule.tabsLabel')}_${schedule.operating_day}_${exportFilenameTimestamp()}.xlsx`,
      new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    );
    setDownloadOpen(false);
  };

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
          {t('vehicleRunSchedule.header.nextUpdate', { next: dateTime(view.next_generate_at) })}
        </span>
        <span className="flex items-center gap-2 py-1">
          <Button hierarchy="superior" variant="tonal" disabled={busy} onPress={() => run(generateNow)} leadingIcon={<RefreshCw />}>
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
              {schedule ? (
                <Button hierarchy="subordinate" variant="tonal" title={t('vehicleRunSchedule.header.settingsTitle')} onPress={() => setSettingsOpen(true)} leadingIcon={<CalendarClock />}>
                  <span className="tabular-nums">{`${dateTime(schedule.window_start)} – ${dateTime(schedule.window_end)}`}</span>
                </Button>
              ) : null}
              <span role="group" aria-label={t('vehicleRunSchedule.list.categories')} className="flex items-center gap-4 pl-2">
                <span className="text-body-xs text-text-tertiary" aria-hidden>{t('vehicleRunSchedule.list.categories')}</span>
                {LANES.map((lane) => (
                  <Checkbox
                    key={lane}
                    size="small"
                    checked={lanes.includes(lane)}
                    onCheckedChange={(on) => setLanes(toggleLane(lanes, lane, on))}
                    className={LANE_BOX[lane]}
                    labelClassName={`text-body-s-bold tabular-nums ${lanes.includes(lane) ? 'text-text-primary' : 'text-text-quaternary'}`}
                    label={`${t(`vehicleRunSchedule.lanes.${lane}`)} ${arrivals.filter((item) => item.lane === lane).length.toLocaleString()}`}
                  />
                ))}
              </span>
              <Button className="ml-auto" variant="tonal" disabled={!arrivals.length} onPress={() => setDownloadOpen(true)} leadingIcon={<Download />}>
                {t('vehicleRunSchedule.list.download')}
              </Button>
            </div>
            <VehicleCommBanner online={online} />
            {schedule && view.cards.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-border-quaternary text-body-s text-text-quaternary">
                {t('vehicleRunSchedule.emptyNoTrips.title')}
                <span className="text-body-xs">{t('vehicleRunSchedule.emptyNoTrips.hint')}</span>
              </div>
            ) : schedule ? (
              <div className="flex min-h-0 flex-1 gap-3">
                <VehicleTimetable
                  key={schedule.id}
                  start={schedule.window_start}
                  end={schedule.window_end}
                  now={view.now}
                  vehicles={view.vehicles}
                  arrivals={shown}
                  online={online}
                  selected={openCard}
                  describe={describe}
                  onOpen={openDetail}
                />
                {openCard ? <CardDrawer card={openCard} onClose={closeDetail} /> : null}
              </div>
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
      {downloadOpen ? (
        <DownloadDialog vehicles={view.vehicles} initialLanes={lanes.length ? lanes : LANES} onClose={() => setDownloadOpen(false)} onDownload={download} />
      ) : null}
    </div>
  );
}

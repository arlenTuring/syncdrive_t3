import { AlertTriangle, ArrowRight, Check, Circle, CircleDot, Eye, EyeOff, FileText, Rocket, Settings, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import '../../i18n';
import { SiteDateTimeInput } from '../../components/SiteDateTimeInput';
import { SiteMultiSelect } from '../../components/SiteMultiSelect';
import { SiteSelect } from '../../components/SiteSelect';
import {
  confirmItem,
  deployRules,
  fetchRecords,
  fetchToday,
  fetchVehicles,
  generateReport,
  setVehicleHold,
  skipItem,
  translateRotationActor,
  translateRotationBackendText,
  type CarView,
  type ChangeKind,
  type FleetCar,
  type HoldState,
  type ItemStatus,
  type RotationItem,
  type RotationMode,
  type RotationRecord,
  type RotationRules,
  type RotationToday,
  type ShuntChange,
  type ShuntOrder,
  type StepStatus,
} from './rotationData';
import { Button, Dialog, IconButton, InputNumber, SegmentedControl } from '../../components/ui';

const clock = (ms: number, locale: string) =>
  new Date(ms).toLocaleTimeString(locale, { hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
const dateTime = (ms: number, locale: string) => `${new Date(ms).toLocaleDateString(locale)} ${clock(ms, locale)}`;
const km = (value: number, locale: string) => value.toLocaleString(locale);
const POLL_MS = 15_000;

const HOLD_STATES: readonly HoldState[] = ['available', 'reserved', 'overhaul'];
const ROTATION_MODES: readonly RotationMode[] = ['confirm', 'auto'];

const CHANGE_CLASS: Record<ChangeKind, string> = {
  add: 'bg-status-success-light text-status-success',
  cancel: 'bg-status-error-light text-status-error-emphasis',
  reassign: 'bg-surface-theme text-text-theme',
};

const STATUS_CLASS: Record<ItemStatus, string> = {
  pending: 'bg-status-warning-light text-status-warning',
  confirmed: 'bg-surface-theme text-text-theme',
  skipped: 'bg-link-standard-hover text-text-tertiary',
  done: 'bg-status-success-light text-status-success',
  aborted: 'bg-status-error-light text-status-error-emphasis',
  failed: 'bg-status-error-light text-status-error-emphasis',
};

const PANEL = 'rounded-lg border border-border-quaternary bg-surface-primary';
const FIELD =
  'h-8 rounded-md border border-border-quaternary bg-surface-popup px-2 text-body-s text-text-primary outline-none focus:border-border-theme';

const DIALOG_FIELD =
  'h-10 w-36 rounded-xl bg-surface-secondary px-3 text-body-s text-text-primary outline-none focus:ring-1 focus:ring-border-theme';

type Tab = 'today' | 'fleet' | 'records';

const rowLabel = (row: number, t: TFunction) => t('vehicleRotation.rowLabel', { row });

function RulesDialog(props: {
  rules: RotationRules;
  rowOptions: RotationToday['row_options'];
  onClose: () => void;
  onDeploy: (rules: RotationRules) => Promise<void>;
}) {
  const { t } = useTranslation();
  const { onClose } = props;
  const [draft, setDraft] = useState(props.rules);
  const patch = (next: Partial<RotationRules>) => setDraft((current) => ({ ...current, ...next }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = draft.intervalKm >= 1 && draft.takeoverRows.length > 0;
  const noShift = props.rowOptions == null;
  const choiceLabel = (row: number) => {
    const base = rowLabel(row, t);
    return props.rowOptions && !props.rowOptions.includes(row)
      ? t('vehicleRotation.rowMissingInShift', { label: base })
      : base;
  };
  const rows = [...new Set([...(props.rowOptions ?? []), ...draft.takeoverRows])].sort((a, b) => a - b);
  const deploy = () => {
    setSaving(true);
    setError(null);
    props.onDeploy(draft).catch((reason: unknown) => {
      setError(reason instanceof Error ? reason.message : t('vehicleRotation.rulesDialog.deployFailed'));
      setSaving(false);
    });
  };

  return (
    <Dialog
      padded={false}
      busy={saving}
      title={t('vehicleRotation.rulesDialog.title')}
      onClose={() => onClose()}
      widthClassName="w-[min(520px,96vw)]"
      heightClassName="max-h-[90vh]"
      footer={(
        <>
          {error ? <span className="mr-auto text-body-xs text-status-error-emphasis">{error}</span> : null}
          <Button hierarchy="subordinate" variant="outlined" onPress={onClose}>{t('common.cancel')}</Button>
          <Button disabled={!valid || saving} onPress={deploy} leadingIcon={<Rocket />}>{t('vehicleRotation.rulesDialog.deploy')}</Button>
        </>
      )}
    >
      <div className="flex flex-col gap-5 overflow-y-auto px-6 pb-5 text-body-s text-text-secondary">
        <label className="flex flex-col gap-2">
          {t('vehicleRotation.rulesDialog.intervalLabel')}
          <span className="flex items-center gap-2">
            <InputNumber
              ariaLabel={t('vehicleRotation.rulesDialog.intervalLabel')}
              min={1}
              value={draft.intervalKm}
              onChange={(next) => patch({ intervalKm: next ?? 1 })}
              fluid={false}
              className="w-40"
            />
            {t('vehicleRotation.rulesDialog.kmUnit')}
          </span>
        </label>
        <div className="flex flex-col gap-2">
          {t('vehicleRotation.rulesDialog.takeoverRowsLabel')}
          <span className="text-body-xs text-text-quaternary">{t('vehicleRotation.rulesDialog.takeoverRowsHint')}</span>
          {noShift ? (
            <span className="text-body-xs text-status-warning">{t('vehicleRotation.rulesDialog.noActiveShift')}</span>
          ) : (
            <SiteMultiSelect
              values={draft.takeoverRows.map(String)}
              options={rows.map((row) => ({ value: String(row), label: choiceLabel(row) }))}
              onChange={(values) => patch({ takeoverRows: values.map(Number).sort((a, b) => a - b) })}
              ariaLabel={t('vehicleRotation.rulesDialog.takeoverRowsLabel')}
              allLabel={t('vehicleRotation.rulesDialog.addRowPlaceholder')}
              triggerLabel={
                draft.takeoverRows.length
                  ? t('vehicleRotation.rulesDialog.selectedRowsCount', { count: draft.takeoverRows.length })
                  : t('vehicleRotation.rulesDialog.addRowPlaceholder')
              }
              filterPlaceholder={t('vehicleRotation.rulesDialog.filterRowsPlaceholder')}
              hideAllOption
              className="w-full"
            />
          )}
          {draft.takeoverRows.length ? (
            <span className="flex flex-wrap gap-1.5">
              {draft.takeoverRows.map((row) => (
                <span key={row} className="inline-flex items-center gap-1 rounded bg-surface-secondary py-1 pl-2.5 pr-1.5 text-body-s text-text-primary">
                  {choiceLabel(row)}
                  <IconButton
                    size="small"
                    hierarchy="subordinate"
                    variant="standard"
                    label={t('vehicleRotation.rulesDialog.removeRowAria', { label: rowLabel(row, t) })}
                    onPress={() => patch({ takeoverRows: draft.takeoverRows.filter((item) => item !== row) })}
                    icon={<X />}
                  />
                </span>
              ))}
            </span>
          ) : (
            <span className="text-body-xs text-status-warning">{t('vehicleRotation.rulesDialog.minOneRowWarning')}</span>
          )}
        </div>
        <div className="flex flex-col gap-2">
          {t('vehicleRotation.rulesDialog.windowLabel')}
          <span className="flex items-center gap-2">
            <SiteDateTimeInput
              type="time"
              aria-label={t('vehicleRotation.rulesDialog.windowStartAria')}
              value={draft.windowStart}
              onChange={(event) => patch({ windowStart: event.target.value || draft.windowStart })}
              className={DIALOG_FIELD}
            />
            {t('vehicleRotation.rulesDialog.to')}
            <SiteDateTimeInput
              type="time"
              aria-label={t('vehicleRotation.rulesDialog.windowEndAria')}
              value={draft.windowEnd}
              onChange={(event) => patch({ windowEnd: event.target.value || draft.windowEnd })}
              className={DIALOG_FIELD}
            />
          </span>
        </div>
        <div className="flex flex-col gap-2">
          {t('vehicleRotation.rulesDialog.modeLabel')}
          <SegmentedControl
            className="w-fit"
            label={t('vehicleRotation.rulesDialog.modeLabel')}
            value={draft.mode}
            onChange={(mode) => patch({ mode })}
            options={ROTATION_MODES.map((mode) => ({ id: mode, label: t(`vehicleRotation.mode.${mode}`) }))}
          />
        </div>
        {draft.mode === 'confirm' ? (
          <div className="flex flex-col gap-2">
            {t('vehicleRotation.rulesDialog.reportByLabel')}
            <span className="flex items-center gap-2">
              {t('vehicleRotation.rulesDialog.dailyPrefix')}
              <SiteDateTimeInput
                type="time"
                aria-label={t('vehicleRotation.rulesDialog.reportByLabel')}
                value={draft.reportBy}
                onChange={(event) => patch({ reportBy: event.target.value || draft.reportBy })}
                className={DIALOG_FIELD}
              />
              {t('vehicleRotation.rulesDialog.beforeSuffix')}
            </span>
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

function AutomationBar(props: { rules: RotationRules; deployedAt: number | null; onOpen: () => void }) {
  const { t, i18n } = useTranslation();
  const { rules } = props;
  const summary = [
    t('vehicleRotation.automationBar.everyKm', { km: km(rules.intervalKm, i18n.language) }),
    rules.takeoverRows.length
      ? t('vehicleRotation.automationBar.takeoverSummary', {
          rows: rules.takeoverRows.map((row) => rowLabel(row, t)).join(t('common.listSeparator')),
        })
      : t('vehicleRotation.automationBar.noTakeoverSelected'),
    t('vehicleRotation.automationBar.windowSummary', { start: rules.windowStart, end: rules.windowEnd }),
    rules.mode === 'confirm'
      ? t('vehicleRotation.automationBar.reportBySummary', { time: rules.reportBy })
      : t('vehicleRotation.automationBar.autoExecuteSummary'),
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border-quaternary px-6 py-3">
      <span className="inline-flex items-center gap-2 text-body-s-bold text-text-primary">
        <span className={`size-2 rounded-full ${props.deployedAt ? 'bg-status-success' : 'bg-status-inactive'}`} aria-hidden />
        {t(`vehicleRotation.mode.${rules.mode}`)}
      </span>
      <span className="text-body-xs text-text-tertiary">{summary.join(t('vehicleRotation.automationBar.sep'))}</span>
      <span className="text-body-xs text-text-quaternary">
        {props.deployedAt
          ? t('vehicleRotation.automationBar.deployedAt', { time: dateTime(props.deployedAt, i18n.language) })
          : t('vehicleRotation.automationBar.notDeployed')}
      </span>
      <span className="ml-auto flex items-center gap-2">
        <IconButton
          size="small"
          hierarchy="subordinate"
          variant="tonal"
          onPress={props.onOpen}
          title={t('vehicleRotation.rulesDialog.title')}
          label={t('vehicleRotation.rulesDialog.title')}
          icon={<Settings />}
        />
      </span>
    </div>
  );
}

function BigStat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="min-w-0">
      <div className="text-body-xs text-text-quaternary">{label}</div>
      <div className="mt-1 truncate text-headline-3 text-text-primary">
        {value}
        {unit ? <span className="ml-1 text-body-s font-normal text-text-tertiary">{unit}</span> : null}
      </div>
    </div>
  );
}

function TakeoverStatus({ car, now }: { car: CarView; now: number }) {
  const { t, i18n } = useTranslation();
  return (
    <div className="rounded-lg border border-link-theme-filled/40 bg-link-theme-filled/5 px-5 py-4">
      <div className="flex items-baseline gap-3">
        <span className="text-body-xs text-text-tertiary">{t('vehicleRotation.takeoverStatus.title')}</span>
        <span className="text-headline-4 text-text-theme">{car.code}</span>
        <span className="text-body-s text-text-secondary">{t(`vehicleRotation.hold.${car.hold}`)}</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-4 md:grid-cols-5">
        <BigStat
          label={t('vehicleRotation.takeoverStatus.battery')}
          value={car.battery_pct == null ? t('vehicleRotation.takeoverStatus.noData') : String(Math.round(car.battery_pct))}
          unit={car.battery_pct == null ? undefined : '%'}
        />
        <BigStat label={t('vehicleRotation.takeoverStatus.currentMileage')} value={km(car.current_km, i18n.language)} unit="km" />
        <BigStat label={t('vehicleRotation.takeoverStatus.slot')} value={car.location ?? t('vehicleRotation.takeoverStatus.unknown')} />
        <BigStat
          label={t('vehicleRotation.takeoverStatus.opState')}
          value={translateRotationBackendText(car.state, t, i18n.language)}
        />
        <BigStat
          label={t('vehicleRotation.takeoverStatus.rested')}
          value={car.rest_since == null ? t('vehicleRotation.takeoverStatus.noData') : ((now - car.rest_since) / 3_600_000).toFixed(1)}
          unit={car.rest_since == null ? undefined : t('vehicleRotation.takeoverStatus.hoursUnit')}
        />
      </div>
    </div>
  );
}

function ChangeRow({ change }: { change: ShuntChange }) {
  const { t, i18n } = useTranslation();
  return (
    <tr className="border-b border-border-quaternary last:border-b-0">
      <td className="py-2 pl-4 pr-3 tabular-nums text-text-secondary">{clock(change.at, i18n.language)}</td>
      <td className="py-2 pr-3">
        <span className={`rounded px-1.5 py-0.5 text-body-xs ${CHANGE_CLASS[change.kind]}`}>
          {t(`vehicleRotation.change.${change.kind}`)}
        </span>
      </td>
      <td className="py-2 pr-3 text-body-xs text-text-quaternary">{t(`vehicleRotation.task.${change.taskKind}`)}</td>
      <td className="py-2 pr-3 tabular-nums text-text-secondary">
        {change.tripCode
          ? translateRotationBackendText(change.tripCode, t, i18n.language)
          : t('vehicleRotation.shuntChanges.shuntMove')}
      </td>
      <td className="py-2 pr-3 text-text-secondary">
        {translateRotationBackendText(change.route, t, i18n.language)}
        {change.estimated ? <span className="ml-2 text-body-xs text-status-warning">{t('vehicleRotation.shuntChanges.estimatedTime')}</span> : null}
      </td>
      <td className="py-2 pr-4">
        <span className="inline-flex items-center gap-1.5 tabular-nums text-body-s">
          <span className={change.after ? 'text-text-quaternary' : 'text-status-error-emphasis line-through'}>
            {change.before ?? t('vehicleRotation.shuntChanges.none')}
          </span>
          <ArrowRight className="size-3.5 text-text-disabled" aria-hidden />
          <span className={change.after ? 'text-text-primary' : 'text-text-quaternary'}>
            {change.after ?? t('vehicleRotation.shuntChanges.notRun')}
          </span>
        </span>
      </td>
    </tr>
  );
}

function ShuntChanges({ order }: { order: ShuntOrder }) {
  const { t, i18n } = useTranslation();
  const [showContext, setShowContext] = useState(false);
  const { counts } = order;
  return (
    <div className="rounded-lg border border-border-quaternary">
      <p className="border-b border-border-quaternary px-4 py-2 text-body-xs text-text-tertiary">
        {t('vehicleRotation.shuntChanges.summary', {
          reassign: counts.reassign,
          passenger: counts.passenger,
          add: counts.add,
          cancel: counts.cancel,
          unaffected: counts.unaffected,
        })}
      </p>
      <div className="max-h-[320px] overflow-auto">
        <table className="t3-table w-full min-w-[720px] border-collapse text-body-s">
          <thead className="sticky top-0 bg-surface-primary">
            <tr className="border-b border-border-quaternary text-left text-body-xs text-text-quaternary">
              <th className="py-2 pl-4 pr-3 font-medium">{t('vehicleRotation.shuntChanges.colTime')}</th>
              <th className="py-2 pr-3 font-medium">{t('vehicleRotation.shuntChanges.colChange')}</th>
              <th className="py-2 pr-3 font-medium">{t('vehicleRotation.shuntChanges.colType')}</th>
              <th className="py-2 pr-3 font-medium">{t('vehicleRotation.shuntChanges.colTrip')}</th>
              <th className="py-2 pr-3 font-medium">{t('vehicleRotation.shuntChanges.colRoute')}</th>
              <th className="py-2 pr-4 font-medium">{t('vehicleRotation.shuntChanges.colVehicle')}</th>
            </tr>
          </thead>
          <tbody>
            {order.changes.map((change) => (
              <ChangeRow key={change.key} change={change} />
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-border-quaternary">
        <Button hierarchy="subordinate" variant="standard" className="w-full" onPress={() => setShowContext((value) => !value)}>
          {showContext ? <EyeOff className="size-3.5" aria-hidden /> : <Eye className="size-3.5" aria-hidden />}
          {showContext
            ? t('vehicleRotation.shuntChanges.hideContext', { count: order.context.length })
            : t('vehicleRotation.shuntChanges.showContext', { count: order.context.length })}
        </Button>
        {showContext ? (
          <ul className="max-h-[200px] overflow-auto px-4 pb-3 tabular-nums text-body-xs text-text-disabled">
            {order.context.map((task) => (
              <li key={task.trip_code} className="flex gap-3 py-0.5">
                <span>{clock(task.depart_at, i18n.language)}</span>
                <span className="w-24">{task.trip_code}</span>
                <span className="w-14">{task.vehicle_code}</span>
                <span>
                  {task.origin} → {task.destination}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

const STEP_CLASS: Partial<Record<StepStatus, { key: string; className: string }>> = {
  running: { key: 'stepRunning', className: 'text-text-theme' },
  done: { key: 'stepDone', className: 'text-status-success' },
  fault: { key: 'stepFault', className: 'text-status-error-emphasis' },
  warn: { key: 'stepWarn', className: 'text-status-warning' },
};

const RECOVERY_CLASS: Record<string, { key: string; className: string }> = {
  running: { key: 'recoveryRunning', className: 'text-status-warning' },
  done: { key: 'recoveryDone', className: 'text-status-success' },
  incomplete: { key: 'recoveryIncomplete', className: 'text-status-error-emphasis' },
};

function legStatusText(leg: { phase: string; order_status: string | null; result: string | null }, t: TFunction): string {
  if (leg.result === 'done') return t('vehicleRotation.monitor.legDone');
  if (leg.result === 'failed') return t('vehicleRotation.monitor.legFailed');
  if (leg.phase === 'queued') return t('vehicleRotation.monitor.legQueued');
  if (leg.order_status === 'PROCESSING') return t('vehicleRotation.monitor.legProcessing');
  if (leg.order_status === 'PENDING') return t('vehicleRotation.monitor.legPending');
  return t('vehicleRotation.monitor.legIssued');
}

function StepIcon({ status }: { status: StepStatus }) {
  if (status === 'done') return <Check className="size-4 text-status-success" aria-hidden />;
  if (status === 'fault') return <AlertTriangle className="size-4 text-status-error-emphasis" aria-hidden />;
  if (status === 'running') return <CircleDot className="size-4 text-text-theme" aria-hidden />;
  if (status === 'warn') return <AlertTriangle className="size-4 text-status-warning" aria-hidden />;
  return <Circle className="size-4 text-text-disabled" aria-hidden />;
}

function MonitorPanel({ item }: { item: RotationItem }) {
  const { t, i18n } = useTranslation();
  const recoveryMeta = item.recovery ? RECOVERY_CLASS[item.recovery.state] : undefined;
  return (
    <div className="rounded-lg border border-border-quaternary px-4 py-3">
      <ol className="grid gap-3 md:grid-cols-4">
        {item.steps.map((step) => {
          const word = STEP_CLASS[step.status];
          return (
            <li key={step.key} className="flex min-w-0 gap-2">
              <span className="mt-0.5 shrink-0"><StepIcon status={step.status} /></span>
              <span className="min-w-0">
                <span className={`block text-body-s ${step.status === 'fault' ? 'text-status-error-emphasis' : step.status === 'waiting' ? 'text-text-quaternary' : 'text-text-primary'}`}>
                  {translateRotationBackendText(step.label, t, i18n.language)}
                  {word ? <span className={`ml-2 text-body-xs ${word.className}`}>{t(`vehicleRotation.monitor.${word.key}`)}</span> : null}
                </span>
                <span className="block text-body-xs text-text-quaternary">
                  {step.at == null ? '' : `${step.timeKind === 'planned' ? t('vehicleRotation.monitor.plannedPrefix') : ''}${clock(step.at, i18n.language)} `}
                  {step.timeKind === 'planned' || step.timeKind === 'none' ? (step.status === 'done' ? '' : t('vehicleRotation.monitor.unreported')) : ''}
                  {translateRotationBackendText(step.detail, t, i18n.language)}
                </span>
              </span>
            </li>
          );
        })}
      </ol>
      {item.fault ? (
        <p className={`mt-3 border-t border-border-quaternary pt-3 text-body-s ${item.status === 'aborted' || item.status === 'failed' ? 'text-status-error-emphasis' : 'text-status-warning'}`}>
          {translateRotationBackendText(item.fault, t, i18n.language)}
        </p>
      ) : null}
      {item.recovery ? (
        <div className="mt-3 border-t border-border-quaternary pt-3 text-body-s">
          <p className={recoveryMeta?.className ?? 'text-text-secondary'}>
            {recoveryMeta ? t(`vehicleRotation.monitor.${recoveryMeta.key}`) : item.recovery.state}
          </p>
          {item.recovery.legs.length ? (
            <ul className="mt-1.5 space-y-1 text-body-xs text-text-tertiary">
              {item.recovery.legs.map((leg) => {
                const action = leg.role === 'return'
                  ? t('vehicleRotation.monitor.legReturn')
                  : t('vehicleRotation.monitor.legReissue', { trip: leg.trip_code });
                const failure = leg.failure
                  ? t('vehicleRotation.monitor.legFailureWrap', {
                      failure: translateRotationBackendText(leg.failure, t, i18n.language),
                    })
                  : '';
                return (
                  <li key={`${leg.trip_code}-${leg.vehicle}`}>
                    {t('vehicleRotation.monitor.legLine', {
                      vehicle: leg.vehicle,
                      action,
                      status: legStatusText(leg, t),
                      failure,
                    })}
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function ReportCard(props: { item: RotationItem; now: number; busy: boolean; onConfirm: () => void; onSkip: () => void }) {
  const { t, i18n } = useTranslation();
  const { item } = props;
  const { order } = item;
  const { window } = order;
  const isHandling = Boolean(item.fault && item.status === 'confirmed');
  const statusLabel = isHandling ? t('vehicleRotation.status.handling') : t(`vehicleRotation.status.${item.status}`);
  const statusClass = isHandling ? 'bg-status-warning-light text-status-warning' : STATUS_CLASS[item.status];
  return (
    <section className={PANEL}>
      <div className="flex flex-wrap items-center gap-3 border-b border-border-quaternary px-5 py-3">
        <h2 className="inline-flex items-center gap-2 text-body-m-bold text-text-primary">
          {order.outgoing}
          <ArrowRight className="size-4 text-text-quaternary" aria-hidden />
          {order.incoming}
        </h2>
        <span className={`rounded px-2 py-0.5 text-body-xs ${statusClass}`}>{statusLabel}</span>
        <span className="text-body-s text-text-tertiary">
          {t('vehicleRotation.monitor.windowSummary', {
            row: window.row,
            zone: translateRotationBackendText(window.zone, t, i18n.language),
            location: translateRotationBackendText(window.location, t, i18n.language),
            time: clock(window.takeoverDepartAt, i18n.language),
            day: item.effective_day,
          })}
        </span>
        {item.status === 'pending' ? (
          <span className="ml-auto flex gap-2">
            <Button hierarchy="subordinate" variant="outlined" disabled={props.busy} onPress={props.onSkip}>
              {t('vehicleRotation.monitor.skipToday')}
            </Button>
            <Button disabled={props.busy} onPress={props.onConfirm}>
              {t('vehicleRotation.monitor.confirmRotation')}
            </Button>
          </span>
        ) : null}
      </div>
      {item.status === 'skipped' ? null : (
        <div className="flex flex-col gap-3 p-4">
          {item.incoming_status && item.status === 'pending' ? <TakeoverStatus car={item.incoming_status} now={props.now} /> : null}
          {item.status === 'pending' ? null : <MonitorPanel item={item} />}
          <ShuntChanges order={order} />
        </div>
      )}
    </section>
  );
}

function TodayTab(props: {
  today: RotationToday;
  busy: boolean;
  onConfirm: (id: string) => void;
  onSkip: (id: string) => void;
  onGenerate: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { today } = props;
  const nothing = today.items.length === 0 && today.blocked.length === 0;
  return (
    <div className="flex flex-col gap-4">
      {nothing ? (
        <div className={`${PANEL} flex flex-col items-center gap-3 px-4 py-12 text-body-s text-text-quaternary`}>
          {today.report_generated_at == null
            ? t('vehicleRotation.todayTab.reportPending', { time: today.rules.reportBy })
            : t('vehicleRotation.todayTab.noRotationNeeded')}
          {today.report_generated_at == null ? (
            <Button hierarchy="subordinate" variant="outlined" leadingIcon={<FileText />} disabled={props.busy} onPress={props.onGenerate}>
              {t('vehicleRotation.todayTab.generateNow')}
            </Button>
          ) : null}
        </div>
      ) : null}
      {today.blocked.length ? (
        <section className={PANEL}>
          <h2 className="border-b border-border-quaternary px-5 py-3 text-body-m-bold text-status-warning">
            {t('vehicleRotation.todayTab.blockedTitle')}
          </h2>
          {today.blocked.map((item) => (
            <p key={item.code} className="flex gap-4 border-b border-border-quaternary px-5 py-2.5 text-body-s last:border-b-0">
              <span className="w-16 font-medium text-text-primary">{item.code}</span>
              <span className="text-text-tertiary">
                {t('vehicleRotation.todayTab.blockedLine', {
                  reason: translateRotationBackendText(item.reason, t, i18n.language),
                })}
              </span>
            </p>
          ))}
        </section>
      ) : null}
      {today.items.map((item) => (
        <ReportCard
          key={item.id}
          item={item}
          now={today.now}
          busy={props.busy}
          onConfirm={() => props.onConfirm(item.id)}
          onSkip={() => props.onSkip(item.id)}
        />
      ))}
    </div>
  );
}

function FleetTab(props: { cars: FleetCar[]; onHold: (code: string, hold: HoldState) => void }) {
  const { t, i18n } = useTranslation();
  return (
    <section className={`${PANEL} overflow-x-auto`}>
      <table className="t3-table w-full min-w-[920px] border-collapse text-body-s">
        <thead>
          <tr className="border-b border-border-quaternary text-left text-body-xs text-text-quaternary">
            <th className="py-2.5 pl-5 pr-3 font-medium">{t('vehicleRotation.fleetTab.colVehicle')}</th>
            <th className="py-2.5 pr-3 font-medium">{t('vehicleRotation.fleetTab.colDuty')}</th>
            <th className="py-2.5 pr-3 font-medium">{t('vehicleRotation.fleetTab.colState')}</th>
            <th className="py-2.5 pr-3 font-medium">{t('vehicleRotation.fleetTab.colLocation')}</th>
            <th className="py-2.5 pr-3 text-right font-medium">{t('vehicleRotation.fleetTab.colCurrentKm')}</th>
            <th className="py-2.5 pr-3 text-right font-medium">{t('vehicleRotation.fleetTab.colLastRotationKm')}</th>
            <th className="py-2.5 pr-3 text-right font-medium">{t('vehicleRotation.fleetTab.colRemainKm')}</th>
            <th className="py-2.5 pr-3 text-right font-medium">{t('vehicleRotation.fleetTab.colBattery')}</th>
            <th className="py-2.5 pr-3 font-medium">{t('vehicleRotation.fleetTab.colEligibility')}</th>
            <th className="py-2.5 pr-5 font-medium">{t('vehicleRotation.fleetTab.colSetting')}</th>
          </tr>
        </thead>
        <tbody>
          {props.cars.map((car) => {
            const remain = Math.round(car.next_rotation_km - car.current_km);
            return (
              <tr key={car.code} className="border-b border-border-quaternary last:border-b-0">
                <td className="py-2 pl-5 pr-3 font-medium text-text-primary">{car.code}</td>
                <td className="py-2 pr-3 tabular-nums text-text-tertiary">
                  {rowLabel(car.row, t)}
                  {car.takeover_row ? <span className="ml-1.5 text-body-xs text-text-theme">{t('vehicleRotation.fleetTab.eligible')}</span> : null}
                </td>
                <td className="py-2 pr-3 text-text-secondary">{translateRotationBackendText(car.state, t, i18n.language)}</td>
                <td className="py-2 pr-3 tabular-nums text-text-secondary">{car.location ?? t('vehicleRotation.takeoverStatus.unknown')}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-text-secondary">{km(car.current_km, i18n.language)}</td>
                <td className="py-2 pr-3 text-right tabular-nums text-text-quaternary">{km(car.last_rotation_km, i18n.language)}</td>
                <td className={`py-2 pr-3 text-right tabular-nums ${remain <= 0 && car.on_line ? 'text-status-warning' : 'text-text-secondary'}`}>
                  {remain === 0
                    ? t('vehicleRotation.fleetTab.reached')
                    : remain < 0
                      ? t('vehicleRotation.fleetTab.exceeded', { km: km(-remain, i18n.language) })
                      : km(remain, i18n.language)}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums text-text-secondary">
                  {car.battery_pct == null ? t('vehicleRotation.takeoverStatus.noData') : `${Math.round(car.battery_pct)}%`}
                </td>
                <td className={`py-2 pr-3 text-body-xs ${car.blockers.length ? 'text-text-quaternary' : 'text-status-success'}`}>
                  {car.blockers.length
                    ? car.blockers
                        .map((blocker) => translateRotationBackendText(blocker, t, i18n.language))
                        .join(t('common.listSeparator'))
                    : t('vehicleRotation.fleetTab.eligible')}
                </td>
                <td className="py-2 pr-5">
                  <SiteSelect
                    value={car.hold}
                    aria-label={t('vehicleRotation.fleetTab.vehicleSettingAria', { code: car.code })}
                    onChange={(event) => props.onHold(car.code, event.target.value as HoldState)}
                    options={HOLD_STATES.map((hold) => ({ value: hold, label: t(`vehicleRotation.hold.${hold}`) }))}
                    panelWidth={140}
                    className={`${FIELD} w-[108px] text-body-xs`}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

const RESULT_META: Record<RotationRecord['result'], { key: string; className: string }> = {
  done: { key: 'resultDone', className: 'text-status-success' },
  aborted: { key: 'resultAborted', className: 'text-status-error-emphasis' },
  skipped: { key: 'resultSkipped', className: 'text-text-quaternary' },
};

function RecordsTab({ records }: { records: RotationRecord[] }) {
  const { t, i18n } = useTranslation();
  return (
    <section className={`${PANEL} overflow-x-auto`}>
      <table className="t3-table w-full min-w-[720px] border-collapse text-body-s">
        <thead>
          <tr className="border-b border-border-quaternary text-left text-body-xs text-text-quaternary">
            <th className="py-2.5 pl-5 pr-3 font-medium">{t('vehicleRotation.recordsTab.colTime')}</th>
            <th className="py-2.5 pr-3 font-medium">{t('vehicleRotation.recordsTab.colOutgoing')}</th>
            <th className="py-2.5 pr-3 font-medium">{t('vehicleRotation.recordsTab.colIncoming')}</th>
            <th className="py-2.5 pr-3 font-medium">{t('vehicleRotation.recordsTab.colLocation')}</th>
            <th className="py-2.5 pr-3 font-medium">{t('vehicleRotation.recordsTab.colResult')}</th>
            <th className="py-2.5 pr-5 font-medium">{t('vehicleRotation.recordsTab.colBy')}</th>
          </tr>
        </thead>
        <tbody>
          {records.length === 0 ? (
            <tr>
              <td colSpan={6} className="py-12 text-center text-text-quaternary">
                {t('vehicleRotation.recordsTab.empty')}
              </td>
            </tr>
          ) : null}
          {records.map((record) => {
            const meta = RESULT_META[record.result];
            const tooltip = [
              record.fault ? translateRotationBackendText(record.fault, t, i18n.language) : '',
              ...(record.history ?? []).map(
                (entry) => `${dateTime(entry.at, i18n.language)} ${translateRotationBackendText(entry.text, t, i18n.language)}`,
              ),
            ]
              .filter(Boolean)
              .join('\n');
            return (
              <tr key={record.id} className="border-b border-border-quaternary last:border-b-0">
                <td className="py-2 pl-5 pr-3 tabular-nums text-text-secondary">
                  {record.at == null ? record.operating_day : dateTime(record.at, i18n.language)}
                </td>
                <td className="py-2 pr-3 text-text-secondary">{record.outgoing}</td>
                <td className="py-2 pr-3 text-text-secondary">{record.incoming}</td>
                <td className="py-2 pr-3 tabular-nums text-text-tertiary">
                  {translateRotationBackendText(record.location, t, i18n.language)}
                </td>
                <td
                  className={`py-2 pr-3 ${record.result === 'aborted' && record.recovery_state === 'incomplete' ? 'text-status-error-emphasis' : meta.className}`}
                  title={tooltip || undefined}
                >
                  {t(`vehicleRotation.recordsTab.${meta.key}`)}
                  {record.result === 'aborted' && record.recovery_state === 'incomplete'
                    ? t('vehicleRotation.recordsTab.incompleteSuffix')
                    : ''}
                  {record.result === 'done' && record.fault ? t('vehicleRotation.recordsTab.standbyInPlaceSuffix') : ''}
                </td>
                <td className="py-2 pr-5 text-text-tertiary">{translateRotationActor(record.by, t, i18n.language)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function VehicleRotationPage() {
  const { t } = useTranslation();
  const [today, setToday] = useState<RotationToday | null>(null);
  const [cars, setCars] = useState<FleetCar[]>([]);
  const [records, setRecords] = useState<RotationRecord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('today');
  const [rulesOpen, setRulesOpen] = useState(false);

  const load = useCallback(async () => {
    const [nextToday, nextCars, nextRecords] = await Promise.all([fetchToday(), fetchVehicles(), fetchRecords()]);
    setToday(nextToday);
    setCars(nextCars.items);
    setRecords(nextRecords.items);
    setError(null);
  }, []);

  useEffect(() => {
    const refresh = () => {
      void load().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : t('vehicleRotation.loadFailed')));
    };
    refresh();
    const timer = setInterval(refresh, POLL_MS);
    return () => clearInterval(timer);
  }, [load, t]);

  const run = (action: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    void action()
      .then(load)
      .catch((reason: unknown) => setActionError(reason instanceof Error ? reason.message : t('vehicleRotation.actionFailed')))
      .finally(() => setBusy(false));
  };

  if (!today) {
    return (
      <div className="flex flex-1 items-center justify-center text-body-s text-text-quaternary">
        {error ?? t('vehicleRotation.loading')}
      </div>
    );
  }

  const pending = today.items.filter((item) => item.status === 'pending').length;
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'today', label: t('vehicleRotation.tabs.today'), count: pending || undefined },
    { id: 'fleet', label: t('vehicleRotation.tabs.fleet') },
    { id: 'records', label: t('vehicleRotation.tabs.records') },
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto text-text-primary">
      <AutomationBar rules={today.rules} deployedAt={today.deployed_at} onOpen={() => setRulesOpen(true)} />
      {actionError ?? error ? (
        <div className="border-b border-border-danger-light bg-status-error-light px-6 py-2 text-body-xs text-status-error-emphasis">{actionError ?? error}</div>
      ) : null}
      <div role="tablist" aria-label={t('vehicleRotation.ariaLabel')} className="flex gap-1 border-b border-border-quaternary px-6">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`border-b-2 px-5 py-3 text-body-s transition ${tab === item.id ? 'border-border-theme text-text-theme' : 'border-transparent text-text-tertiary hover:text-text-primary'}`}
          >
            {item.label}
            {item.count ? <span className="ml-2 rounded-full bg-surface-secondary px-2 py-0.5 text-body-xs">{item.count}</span> : null}
          </button>
        ))}
      </div>
      <div className="p-6">
        {tab === 'today' ? (
          <TodayTab
            today={today}
            busy={busy}
            onConfirm={(id) => run(() => confirmItem(id))}
            onSkip={(id) => run(() => skipItem(id))}
            onGenerate={() => run(generateReport)}
          />
        ) : null}
        {tab === 'fleet' ? <FleetTab cars={cars} onHold={(code, hold) => run(() => setVehicleHold(code, hold))} /> : null}
        {tab === 'records' ? <RecordsTab records={records} /> : null}
      </div>
      {rulesOpen ? (
        <RulesDialog
          rules={today.rules}
          rowOptions={today.row_options ?? null}
          onClose={() => setRulesOpen(false)}
          onDeploy={async (rules) => {
            await deployRules(rules);
            setRulesOpen(false);
            await load();
          }}
        />
      ) : null}
    </div>
  );
}

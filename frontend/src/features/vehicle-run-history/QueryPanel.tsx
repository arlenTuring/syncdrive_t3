import { SiteDateTimeInput } from '../../components/SiteDateTimeInput';
import { SiteSelect } from '../../components/SiteSelect';
import { Clock3, Hash, Search } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { gapReasonLabel } from "../replay-core/replayLabels";
import { epochToZonedInput, formatDateTime, formatDuration, REPLAY_TIME_ZONE } from "../replay-core/time";
import {
  fetchInvestigableVehicles,
  resolveRange,
  resolveShift,
  type Coverage,
  type RangeResolution,
  type ShiftResolution,
  type VehicleOption,
} from "./api";
import { appliedVehicle, checkRangeDraft, draftDiffers, type RangeDraft, type Resolved } from "./queryConditions";
import { VehiclePicker } from "./VehiclePicker";
import { Button, cn, fieldClass, SegmentedControl } from '../../components/ui';

export type { Resolved } from "./queryConditions";

const TIME_ZONES = [REPLAY_TIME_ZONE, "UTC"] as const;

const RUN_ORDER_STATUS_KEYS = new Set(["PENDING", "PROCESSING", "END", "FAULTED", "CANCELLED"]);
const RANGE_BASIS_KEYS = new Set([
  "actual_start",
  "first_operation_report",
  "actual_end",
  "last_operation_report",
  "now_running",
]);

const SHIFT_TONE: Record<string, string> = {
  complete: "border-status-success-light bg-status-success-light text-status-success",
  running: "border-border-theme-light bg-surface-theme text-text-theme",
  partial: "border-status-warning-light bg-status-warning-light text-status-warning",
  not_started: "border-border-quaternary bg-surface-secondary text-text-secondary",
  no_history: "border-status-warning-light bg-status-warning-light text-status-warning",
  no_vehicle: "border-status-warning-light bg-status-warning-light text-status-warning",
  multi_vehicle: "border-border-theme-light bg-surface-theme text-text-theme",
  not_found: "border-border-danger-light bg-status-error-light text-status-error-emphasis",
  ambiguous: "border-status-warning-light bg-status-warning-light text-status-warning",
};

/**
 * 播放條件：調查載具＋時間區間，或班次唯一碼（解析出那次執行實際的車）。
 *
 * 表單是「待查詢條件」；送出成功的結果才是「已套用條件」（resolved），播放、地圖、面板只看後者。
 * 改了表單但還沒重新查詢時，播放中的結果不受影響。送出新查詢時取消上一個還沒回來的，
 * 舊回應不會蓋掉新的。
 */
export function QueryPanel({
  resolved,
  onResolved,
}: {
  resolved: Resolved | null;
  onResolved: (value: Resolved | null) => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<"range" | "shift">("range");
  const [draft, setDraft] = useState<RangeDraft>(() => ({
    vehicleId: null,
    from: epochToZonedInput(Date.now() - 60 * 60_000),
    to: epochToZonedInput(Date.now()),
    timeZone: REPLAY_TIME_ZONE,
  }));
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [vehicles, setVehicles] = useState<{ items: VehicleOption[]; error: string | null; loading: boolean }>({ items: [], error: null, loading: true });
  const controllerRef = useRef<AbortController | null>(null);
  const sequence = useRef(0);

  useEffect(() => () => controllerRef.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    void fetchInvestigableVehicles(controller.signal)
      .then((body) => setVehicles({ items: body.items, error: null, loading: false }))
      .catch((reason: Error) => {
        if (!controller.signal.aborted) setVehicles({ items: [], error: reason.message, loading: false });
      });
    return () => controller.abort();
  }, []);

  const run = async (request: (signal: AbortSignal) => Promise<Resolved>) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const value = await request(controller.signal);
      if (controller.signal.aborted) return;
      onResolved(value);
    } catch (reason) {
      if (controller.signal.aborted) return;
      setError(reason instanceof Error ? reason.message : t("vehicleRunHistory.query.queryFailed"));
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setLoading(false);
      }
    }
  };

  const rangeCheck = checkRangeDraft(draft);
  const submitRange = (event: React.FormEvent) => {
    event.preventDefault();
    if (!rangeCheck.ok) return setError(rangeCheck.error);
    const id = `range:${rangeCheck.vehicleId}:${++sequence.current}`;
    const input = { vehicleId: rangeCheck.vehicleId, from: rangeCheck.fromIso, to: rangeCheck.toIso, tz: draft.timeZone };
    void run(async (signal) => ({ id, kind: "range", value: await resolveRange(input, signal) }));
  };

  const runShift = (value: string, vehicleId: string | null) => {
    const id = `shift:${vehicleId ?? "-"}:${++sequence.current}`;
    void run(async (signal) => ({ id, kind: "shift", value: await resolveShift(value, vehicleId, signal) }));
  };
  const submitShift = (event: React.FormEvent) => {
    event.preventDefault();
    const value = code.trim();
    if (!value) return setError(t("vehicleRunHistory.query.enterShiftCode"));
    runShift(value, null);
  };

  const applied = appliedVehicle(resolved);
  const pending = mode === "range" && resolved != null && draftDiffers(draft, resolved);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-4 text-body-s">
      <AppliedConditions resolved={resolved} />
      <SegmentedControl
        className="mb-4 grid w-full grid-cols-2"
        label={t("vehicleRunHistory.query.modeLabel")}
        value={mode}
        onChange={(id) => {
          setMode(id);
          setError(null);
        }}
        options={(
          [
            ["range", t("vehicleRunHistory.query.modeRange"), Clock3],
            ["shift", t("vehicleRunHistory.query.modeShift"), Hash],
          ] as const
        ).map(([id, label, Icon]) => ({
          id,
          label: (
            <span className="flex items-center justify-center gap-1.5">
              <Icon className="size-4" />
              {label}
            </span>
          ),
        }))}
      />

      {mode === "range" ? (
        <form onSubmit={submitRange} className="space-y-3" noValidate aria-label={t("vehicleRunHistory.query.pendingFormAria")}>
          <VehiclePicker
            options={vehicles.items}
            value={draft.vehicleId}
            onChange={(vehicleId) => setDraft((current) => ({ ...current, vehicleId }))}
            loading={vehicles.loading}
            error={vehicles.error}
          />
          <label className="block">
            <span className="mb-1 block text-text-tertiary">{t("vehicleRunHistory.query.timeZone")}</span>
            <SiteSelect
              value={draft.timeZone}
              onChange={(event) => setDraft((current) => ({ ...current, timeZone: event.target.value }))}
              aria-label={t("vehicleRunHistory.query.timeZone")}
              size="md"
              className="w-full"
            >
              {TIME_ZONES.map((zone) => (
                <option key={zone} value={zone}>
                  {zone === REPLAY_TIME_ZONE ? t("vehicleRunHistory.query.taipeiTzOption", { zone }) : "UTC"}
                </option>
              ))}
            </SiteSelect>
          </label>
          <label className="block">
            <span className="mb-1 block text-text-tertiary">{t("vehicleRunHistory.query.start")}</span>
            <SiteDateTimeInput
              type="datetime-local"
              step={1}
              value={draft.from}
              onChange={(event) => setDraft((current) => ({ ...current, from: event.target.value }))}
              required
              size="md"
              className="w-full font-mono"
            />
          </label>
          <label className="block">
            <span className="mb-1 flex items-center justify-between text-text-tertiary">
              <span>{t("vehicleRunHistory.query.end")}</span>
              <Button
                variant="outlined"
                onPress={() => setDraft((current) => ({ ...current, to: epochToZonedInput(Date.now(), current.timeZone) }))}
              >
                {t("vehicleRunHistory.query.now")}
              </Button>
            </span>
            <SiteDateTimeInput
              type="datetime-local"
              step={1}
              value={draft.to}
              onChange={(event) => setDraft((current) => ({ ...current, to: event.target.value }))}
              required
              size="md"
              className="w-full font-mono"
            />
          </label>
          <p className="text-body-xs text-text-quaternary">
            {t("vehicleRunHistory.query.rangeHint", { tz: draft.timeZone })}
          </p>
          {!rangeCheck.ok ? <p className="text-body-xs text-status-warning">{rangeCheck.error}</p> : null}
          {pending && applied ? (
            <p className="rounded-lg border border-border-theme-light bg-surface-theme px-3 py-2 text-body-xs text-text-theme" role="status">
              {t("vehicleRunHistory.query.pendingBanner", { name: applied.display_name })}
            </p>
          ) : null}
          <SubmitButton loading={loading} disabled={!rangeCheck.ok} />
        </form>
      ) : (
        <form onSubmit={submitShift} className="space-y-3" noValidate aria-label={t("vehicleRunHistory.query.pendingFormAria")}>
          <label className="block">
            <span className="mb-1 block text-text-tertiary">{t("vehicleRunHistory.query.shiftCodeLabel")}</span>
            <input
              type="text"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder={t("vehicleRunHistory.query.shiftCodePlaceholder")}
              spellCheck={false}
              className={cn(fieldClass(), "font-mono")}
            />
          </label>
          <p className="text-body-xs text-text-quaternary">
            {t("vehicleRunHistory.query.shiftCodeHint")}
          </p>
          <SubmitButton loading={loading} disabled={!code.trim()} />
        </form>
      )}

      {error ? (
        <p role="alert" className="mt-3 rounded-lg border border-border-danger-light bg-status-error-light px-3 py-2 text-status-error-emphasis">
          {error}
        </p>
      ) : null}

      {resolved ? (
        <div className="mt-5 border-t border-border-quaternary pt-4">
          {resolved.kind === "range" ? (
            <RangeSummary value={resolved.value} />
          ) : (
            <ShiftSummary
              value={resolved.value}
              onPick={(picked) => {
                setCode(picked);
                runShift(picked, null);
              }}
              onPickVehicle={(vehicleId) => runShift(resolved.value.code, vehicleId)}
            />
          )}
        </div>
      ) : null}
    </div>
  );
}

/** 已套用條件：本次調查對象與範圍（播放、地圖、面板都只看這一份） */
function AppliedConditions({ resolved }: { resolved: Resolved | null }) {
  const { t } = useTranslation();
  const vehicle = appliedVehicle(resolved);
  const window_ = resolved?.value.window ?? null;
  if (!resolved || !vehicle || !window_) return null;
  return (
    <section aria-label={t("vehicleRunHistory.query.appliedAria")} className="mb-4 rounded-lg border border-status-warning-light bg-status-warning-light px-3 py-2">
      <p className="text-body-xs text-status-warning">{t("vehicleRunHistory.query.appliedAria")}</p>
      <p className="mt-0.5 text-text-primary" data-testid="applied-vehicle">
        {t("vehicleRunHistory.query.appliedVehicleLine", { name: vehicle.display_name })}
        {vehicle.display_name !== vehicle.vehicle_code ? <span className="ml-1.5 font-mono text-body-xs text-text-tertiary">{vehicle.vehicle_code}</span> : null}
        {!vehicle.is_active ? <span className="ml-1.5 rounded bg-link-standard-hover px-1 text-caption-2">{t("vehicleRunHistory.picker.deactivated")}</span> : null}
      </p>
      <p className="font-mono text-body-xs text-text-secondary">
        {formatDateTime(window_.from_real)}～{formatDateTime(window_.to_real)}
      </p>
    </section>
  );
}

function SubmitButton({ loading, disabled }: { loading: boolean; disabled: boolean }) {
  const { t } = useTranslation();
  return (
    <Button type="submit" block disabled={disabled} leadingIcon={<Search />}>
      {loading ? t("vehicleRunHistory.query.querying") : t("vehicleRunHistory.query.submit")}
    </Button>
  );
}

function RangeSummary({ value }: { value: RangeResolution }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-3">
      <h3 className="text-text-primary">{t("vehicleRunHistory.query.resultTitle")}</h3>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body-xs">
        <dt className="text-text-quaternary">{t("vehicleRunHistory.query.replayWindow")}</dt>
        <dd className="font-mono text-text-primary">
          {formatDateTime(value.window.from_real)}～{formatDateTime(value.window.to_real)}
        </dd>
        {value.window.ongoing ? (
          <>
            <dt className="text-text-quaternary">{t("vehicleRunHistory.query.noteLabel")}</dt>
            <dd className="text-status-warning">
              {t("vehicleRunHistory.query.ongoingNote", { time: formatDateTime(value.window.to_real) })}
            </dd>
          </>
        ) : null}
        <dt className="text-text-quaternary">{t("vehicleRunHistory.query.timeZone")}</dt>
        <dd>{value.timezone}</dd>
      </dl>
      <VehicleRecordsSummary name={value.vehicle.display_name} records={value.vehicle_records} />
      <CoverageSummary coverage={value.coverage} />
      {value.clock_runs.length > 1 ? (
        <p className="rounded-lg border border-status-warning-light bg-status-warning-light px-3 py-2 text-body-xs text-status-warning">
          {t("vehicleRunHistory.query.clockRunsWarn", { count: value.clock_runs.length })}
        </p>
      ) : null}
    </div>
  );
}

function ShiftSummary({
  value,
  onPick,
  onPickVehicle,
}: {
  value: ShiftResolution;
  onPick: (code: string) => void;
  onPickVehicle: (vehicleId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const stateLabel = i18n.language.startsWith("en")
    ? t(`vehicleRunHistory.shiftState.${value.state}`, { defaultValue: value.state_label })
    : value.state_label;
  const resolveBasis = (raw: string | null | undefined) => {
    if (!raw) return "—";
    return RANGE_BASIS_KEYS.has(raw) ? t(`vehicleRunHistory.rangeBasis.${raw}`) : raw;
  };
  return (
    <div className="space-y-3">
      <div className={`rounded-lg border px-3 py-2 ${SHIFT_TONE[value.state] ?? "border-border-quaternary"}`} role="status">
        {stateLabel}
      </div>
      {value.state === "multi_vehicle" && value.vehicle_candidates?.length ? (
        <ul className="space-y-1.5" aria-label={t("vehicleRunHistory.query.pickVehicleAria")}>
          {value.vehicle_candidates.map((candidate) => (
            <li key={candidate.vehicle_code}>
              <button
                type="button"
                disabled={!candidate.vehicle}
                onClick={() => candidate.vehicle && onPickVehicle(candidate.vehicle.id)}
                className="w-full rounded-lg border border-border-quaternary px-3 py-2 text-left hover:border-status-warning disabled:opacity-50"
              >
                <span className="text-text-primary">{candidate.vehicle?.display_name ?? t("vehicleRunHistory.query.unregisteredVehicle")}</span>
                <span className="ml-1.5 font-mono text-body-xs text-text-tertiary">{candidate.vehicle_code}</span>
                <span className="block text-body-xs text-text-quaternary">
                  {t("vehicleRunHistory.query.candidateRecords", { count: candidate.records })}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {value.vehicle && value.vehicle_records ? <VehicleRecordsSummary name={value.vehicle.display_name} records={value.vehicle_records} /> : null}
      {value.state === "ambiguous" && value.candidates?.length ? (
        <ul className="space-y-1.5">
          {value.candidates.map((candidate) => (
            <li key={candidate.code}>
              <button
                type="button"
                onClick={() => onPick(candidate.code)}
                className="w-full rounded-lg border border-border-quaternary px-3 py-2 text-left hover:border-border-theme"
              >
                <span className="block font-mono text-body-xs break-all text-text-primary">{candidate.code}</span>
                <span className="text-body-xs text-text-tertiary">
                  {candidate.trip_code ?? "—"}・{candidate.vehicle_code ?? "—"}・{RUN_ORDER_STATUS_KEYS.has(candidate.status) ? t(`vehicleRunHistory.orderStatus.${candidate.status}`) : candidate.status}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {value.state !== "not_found" && value.state !== "ambiguous" ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-body-xs">
          <dt className="text-text-quaternary">{t("vehicleRunHistory.query.shiftCodeLabel")}</dt>
          <dd className="font-mono break-all text-text-primary">{value.code}</dd>
          <dt className="text-text-quaternary">{t("vehicleRunHistory.query.operatingDay")}</dt>
          <dd>{value.operating_day ?? "—"}</dd>
          <dt className="text-text-quaternary">{t("vehicleRunHistory.query.investigatedVehicle")}</dt>
          <dd>
            {value.vehicle ? (
              <>
                {value.vehicle.display_name}
                {value.vehicle.display_name !== value.vehicle.vehicle_code ? <span className="ml-1.5 font-mono text-text-quaternary">{value.vehicle.vehicle_code}</span> : null}
              </>
            ) : (
              t("vehicleRunHistory.query.notFixedShort")
            )}
          </dd>
          <dt className="text-text-quaternary">{t("vehicleRunHistory.query.tripCode")}</dt>
          <dd className="font-mono">{value.trip_code ?? "—"}</dd>
          <dt className="text-text-quaternary">{t("vehicleRunHistory.query.orderStatus")}</dt>
          <dd title={value.status ?? undefined}>
            {value.status
              ? (RUN_ORDER_STATUS_KEYS.has(value.status) ? t(`vehicleRunHistory.orderStatus.${value.status}`) : value.status)
              : "—"}
          </dd>
          <dt className="text-text-quaternary">{t("vehicleRunHistory.query.actualWindow")}</dt>
          <dd className="font-mono">
            {value.window ? (
              <>
                {formatDateTime(value.window.from_real)}～{formatDateTime(value.window.to_real)}
                <span className="block text-text-quaternary">
                  {t("vehicleRunHistory.query.windowDurationParen", {
                    duration: formatDuration(value.window.to_real - value.window.from_real),
                  })}
                </span>
              </>
            ) : (
              t("vehicleRunHistory.query.noActualWindow")
            )}
          </dd>
          {value.range_basis ? (
            <>
              <dt className="text-text-quaternary">{t("vehicleRunHistory.query.rangeBasisLabel")}</dt>
              <dd>
                {t("vehicleRunHistory.query.basisStart", { basis: resolveBasis(value.range_basis.from) })}
                <br />
                {t("vehicleRunHistory.query.basisEnd", { basis: resolveBasis(value.range_basis.to) })}
              </dd>
            </>
          ) : null}
          {value.record_source === "history" ? (
            <>
              <dt className="text-text-quaternary">{t("vehicleRunHistory.query.dataSource")}</dt>
              <dd className="text-status-warning">{t("vehicleRunHistory.query.historyOrderSource")}</dd>
            </>
          ) : null}
        </dl>
      ) : null}
      {value.coverage ? <CoverageSummary coverage={value.coverage} /> : null}
    </div>
  );
}

function VehicleRecordsSummary({ name, records }: { name: string; records: { count: number; first_real: number | null; last_real: number | null; last_before_real: number | null } }) {
  const { t } = useTranslation();
  return (
    <div className="text-body-xs">
      <h4 className="mb-1 text-text-tertiary">{t("vehicleRunHistory.query.vehicleRecordsTitle")}</h4>
      {records.count > 0 ? (
        <p className="text-text-secondary">
          {t("vehicleRunHistory.query.vehicleRecordsFound", {
            name,
            count: records.count,
            from: formatDateTime(records.first_real!),
            to: formatDateTime(records.last_real!),
          })}
        </p>
      ) : (
        <p className="text-status-warning">
          {t("vehicleRunHistory.query.vehicleRecordsEmpty", { name })}
          {records.last_before_real != null
            ? t("vehicleRunHistory.query.vehicleRecordsLastBefore", {
                time: formatDateTime(records.last_before_real),
              })
            : ""}
        </p>
      )}
    </div>
  );
}

function CoverageSummary({ coverage }: { coverage: Coverage }) {
  const { t } = useTranslation();
  const label =
    coverage.state === "complete"
      ? t("vehicleRunHistory.query.coverageComplete")
      : coverage.state === "partial"
        ? t("vehicleRunHistory.query.coveragePartial")
        : t("vehicleRunHistory.query.coverageNone");
  return (
    <div className="text-body-xs">
      <h4 className="mb-1 text-text-tertiary">
        {t("vehicleRunHistory.query.coverageHeading")}<span className={coverage.state === "complete" ? "text-status-success" : "text-status-warning"}>{label}</span>
      </h4>
      {coverage.gaps.length ? (
        <ul className="space-y-1">
          {coverage.gaps.map((gap, index) => (
            <li key={index} className={`rounded px-2 py-1 ${gap.reason === "not_recorded" ? "bg-surface-secondary" : "bg-status-error-light text-status-error-emphasis"}`}>
              {gapReasonLabel(gap.reason)}：{formatDateTime(gap.from_real)}～{formatDateTime(gap.to_real)}
              {gap.count ? t("vehicleRunHistory.query.gapLostParen", { count: gap.count }) : ""}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-text-quaternary">{t("vehicleRunHistory.query.noGaps")}</p>
      )}
      <p className="mt-1 text-text-disabled">
        {t("vehicleRunHistory.query.keepaliveNote", { seconds: Math.round(coverage.health_keepalive_ms / 1000) })}
      </p>
    </div>
  );
}

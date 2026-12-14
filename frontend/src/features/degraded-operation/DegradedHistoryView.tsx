import { ArrowLeft, ChevronLeft, Clock3, MessageSquareText } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import "../../i18n";
import { PlaybackControls } from "../replay-core/PlaybackControls";
import { useReplayPlayer, type ReplaySource } from "../replay-core/useReplayPlayer";
import { VehicleDataPanel } from "../replay-core/VehicleDataPanel";
import {
  fetchDegradedHistory,
  fetchDegradedHistoryDetail,
  fetchReplayFrames,
  fetchReplayMap,
  fetchReplayMeta,
  fetchReplayNeighbor,
  fetchReplaySnapshot,
  type HistoryDetail,
  type HistoryItem,
  type ParameterChange,
  type ReplayMeta,
} from "./api";
import { ImpactMetrics } from "./DegradedIcons";
import { translateDegradedBackendText } from "./degradedLifecycle";
import { MapViewport } from "./MapViewport";
import { ReplayMapLayer } from "../replay-core/ReplayMapLayer";
import { replayVehicleModelNotice } from "../replay-core/vehicleModelNotice";
import {
  gapAt,
  parametersAt,
  timelineGaps,
  typicalTelemetryInterval,
  visibleVehicles,
} from "./replayState";
import { Button } from '../../components/ui';

const PAGE_SIZE = 20;
const KNOWN_ACTIONS = new Set([
  "immediate_submitted",
  "schedule_submitted",
  "schedule_due",
  "parameters_adjusted",
  "schedule_cancelled",
  "degraded_restored",
]);
const KNOWN_GAP_REASONS = new Set([
  "write_failed",
  "backpressure",
  "backend_restart",
  "mqtt_disconnected",
  "retention_cleanup",
  "clock_run_changed",
  "clock_unsynced",
  "frame_limit",
  "not_recorded",
]);

export function DegradedHistoryView({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panel, setPanel] = useState<"list" | "detail">("list");
  const [detail, setDetail] = useState<{ id: string; value: HistoryDetail | null; error: string | null } | null>(null);
  const [meta, setMeta] = useState<{ id: string; value: ReplayMeta | null; error: string | null } | null>(null);

  useEffect(() => {
    if (!selectedId) return undefined;
    const controller = new AbortController();
    void fetchDegradedHistoryDetail(selectedId, controller.signal)
      .then((value) => setDetail({ id: selectedId, value, error: null }))
      .catch((reason: Error) => {
        if (!controller.signal.aborted) setDetail({ id: selectedId, value: null, error: reason.message });
      });
    void fetchReplayMeta(selectedId, controller.signal)
      .then((value) => setMeta({ id: selectedId, value, error: null }))
      .catch((reason: Error) => {
        if (!controller.signal.aborted) setMeta({ id: selectedId, value: null, error: reason.message });
      });
    return () => controller.abort();
  }, [selectedId]);

  const currentDetail = detail?.id === selectedId ? detail : null;
  const currentMeta = meta?.id === selectedId ? meta : null;

  return (
    <div className="grid h-full min-h-0 grid-cols-1 xl:grid-cols-[minmax(0,1.7fr)_minmax(360px,1fr)]">
      <section className="relative flex min-h-[420px] min-w-0 flex-col border-b border-border-quaternary p-4 xl:min-h-0 xl:border-r xl:border-b-0">
        <Button variant="outlined" className="absolute top-4 left-4 z-20" leadingIcon={<ChevronLeft />} onPress={onBack}>
          {t("degradedOp.backToLive")}
        </Button>
        <ReplayStage
          key={selectedId ?? "none"}
          selectedId={selectedId}
          meta={currentMeta}
          detail={currentDetail?.value ?? null}
        />
      </section>
      <aside className="flex min-h-[520px] min-w-0 flex-col bg-surface-primary p-4 xl:min-h-0">
        {panel === "detail" && selectedId ? (
          <HistoryDetailPanel
            detail={currentDetail}
            onBack={() => setPanel("list")}
          />
        ) : (
          <HistoryList
            selectedId={selectedId}
            onSelect={(id) => {
              setSelectedId(id);
              setPanel("detail");
            }}
          />
        )}
      </aside>
    </div>
  );
}

function HistoryList({
  selectedId,
  onSelect,
}: {
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [settled, setSettled] = useState<{ key: string; error: string | null } | null>(null);
  const requestKey = `${page}:${retry}`;
  const loading = settled?.key !== requestKey;
  const error = settled?.key === requestKey ? settled.error : null;

  useEffect(() => {
    const controller = new AbortController();
    void fetchDegradedHistory({ page, pageSize: PAGE_SIZE }, controller.signal)
      .then((body) => {
        setItems((current) => {
          const seen = new Set(current.map((item) => item.execution_id));
          return page === 1 ? body.items : [...current, ...body.items.filter((item) => !seen.has(item.execution_id))];
        });
        setTotal(body.total);
        setSettled({ key: requestKey, error: null });
      })
      .catch((reason: Error) => {
        if (!controller.signal.aborted) setSettled({ key: requestKey, error: reason.message });
      });
    return () => controller.abort();
  }, [page, requestKey]);

  const hasMore = total != null && items.length < total;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h2 className="mb-4 text-headline-5">{t("degradedOp.historyButton")}</h2>
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {error && items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-status-error-emphasis">
            {t("degradedOp.history.loadFailed", { error: translateDegradedBackendText(error, t, i18n.language) })}
            <Button hierarchy="subordinate" variant="text" onPress={() => setRetry((value) => value + 1)}>{t("common.retry")}</Button>
          </div>
        ) : !loading && items.length === 0 ? (
          <div className="flex h-full items-center justify-center text-text-quaternary">{t("degradedOp.history.empty")}</div>
        ) : (
          <ol className="relative space-y-3 border-l border-border-quaternary pl-6">
            {items.map((item) => {
              const note = replayNote(item, t, i18n.language);
              return (
                <li key={item.execution_id} className="relative">
                  <span className="absolute top-1/2 -left-[29px] size-2.5 -translate-y-1/2 rounded-full bg-status-inactive" />
                  <button
                    type="button"
                    onClick={() => onSelect(item.execution_id)}
                    className={`w-full rounded-xl border bg-surface-popup p-4 text-left hover:border-border-theme ${
                      item.execution_id === selectedId ? "border-border-theme" : "border-border-quaternary"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <span className={`text-body-s ${levelText(item.level)}`}>{t("degradedOp.levelN", { level: item.level })}</span>
                        <p className="truncate text-body-m">{item.name}</p>
                        <p className="mt-1 text-body-s text-text-tertiary">{historyRange(item, t)}</p>
                        {note ? (
                          <p className="mt-1 text-body-xs text-status-warning">{note}</p>
                        ) : null}
                      </div>
                      <StatusBadge status={item.execution_status} />
                    </div>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        {error && items.length > 0 ? <p className="mt-3 text-body-s text-status-error-emphasis">{translateDegradedBackendText(error, t, i18n.language)}</p> : null}
        {loading ? <p className="py-4 text-center text-body-s text-text-quaternary">{t("common.loading")}</p> : null}
        {hasMore && !loading ? (
          <Button hierarchy="subordinate" variant="outlined" className="mt-3 w-full" onPress={() => setPage((value) => value + 1)}>
            {t("degradedOp.history.loadMore", { shown: items.length, total })}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function HistoryDetailPanel({
  detail,
  onBack,
}: {
  detail: { value: HistoryDetail | null; error: string | null } | null;
  onBack: () => void;
}) {
  const { t, i18n } = useTranslation();
  const value = detail?.value ?? null;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Button hierarchy="subordinate" variant="text" className="mb-4 self-start" leadingIcon={<ArrowLeft />} onPress={onBack}>
        {t("degradedOp.history.detailTitle")}
      </Button>
      {detail?.error ? (
        <div className="text-status-error-emphasis">
          {t("degradedOp.history.detailLoadFailed", { error: translateDegradedBackendText(detail.error, t, i18n.language) })}
        </div>
      ) : !value ? (
        <div className="text-text-quaternary">{t("common.loading")}</div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto pr-1">
          <span className="text-body-s text-text-tertiary">{t("degradedOp.planNameLabel")}</span>
          <div className="flex items-start gap-3">
            <h3 className="min-w-0 flex-1 text-headline-5 break-words">{value.name}</h3>
            <span className={`shrink-0 rounded px-3 py-1 text-body-xs ${levelBadge(value.level)}`}>
              {t("degradedOp.levelN", { level: value.level })}
            </span>
          </div>
          <p className="mt-3 flex items-center gap-2 text-text-secondary">
            <Clock3 className="size-4 text-text-tertiary" />
            {durationLabel(value, t)}
          </p>
          <p className="mt-2 flex items-start gap-2 text-text-secondary">
            <MessageSquareText className="mt-0.5 size-4 shrink-0 text-text-tertiary" />
            <span className="whitespace-pre-wrap">{value.description || t("degradedOp.noDescription")}</span>
          </p>
          <ImpactMetrics speedLimitKmh={value.speed_limit_kmh} className="mt-4" />
          <p className="mt-1 text-right text-body-xs text-text-quaternary">{t("degradedOp.history.finalParamsNote")}</p>
          <h4 className="mt-5 border-t border-border-quaternary pt-4 text-body-m">{t("degradedOp.history.paramHistoryTitle")}</h4>
          {value.parameter_changes.length === 0 ? (
            <p className="mt-3 text-body-s text-text-quaternary">{t("degradedOp.history.noParamChanges")}</p>
          ) : (
            <ol className="mt-3 space-y-3">
              {[...value.parameter_changes].reverse().map((change) => (
                <ParameterChangeRow key={change.event_id} change={change} />
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

function ParameterChangeRow({ change }: { change: ParameterChange }) {
  const { t } = useTranslation();
  const effective = change.effective_at_operating;
  const changedLevel = change.previous_level != null && change.previous_level !== change.level;
  const changedSpeed =
    change.previous_speed_limit_kmh != null && change.previous_speed_limit_kmh !== change.speed_limit_kmh;
  const actionLabel = KNOWN_ACTIONS.has(change.action)
    ? t(`degradedOp.history.actions.${change.action}`)
    : change.action;
  return (
    <li className="border-l-2 border-border-tertiary pl-3">
      <div className="text-headline-5">{effective != null ? formatClockSeconds(effective) : "—"}</div>
      <div className="text-body-s text-text-secondary">
        {actionLabel}
        {change.action === "degraded_restored" && change.speed_limit_kmh != null ? (
          <span className="text-text-tertiary">
            {t("degradedOp.history.beforeRestoreSummary", { speed: change.speed_limit_kmh, level: change.level })}
          </span>
        ) : change.action !== "schedule_cancelled" && change.speed_limit_kmh != null ? (
          <>
            {t("degradedOp.history.paramChangeSpeedPrefix")}
            {changedSpeed ? `${change.previous_speed_limit_kmh} → ` : ""}
            <b className="font-normal text-text-primary">{change.speed_limit_kmh}</b>
            {t("degradedOp.history.paramChangeLevelSep")}
            {changedLevel ? `${t("degradedOp.levelN", { level: change.previous_level })} → ` : ""}
            <b className="font-normal text-text-primary">{t("degradedOp.levelN", { level: change.level })}</b>
          </>
        ) : null}
      </div>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-body-xs text-text-quaternary">
        <dt>{t("degradedOp.history.operatedLabel")}</dt>
        <dd>
          {formatDateTimeSeconds(change.operated_at_real)}{t("degradedOp.history.realTimeTag")} · {change.operator_id}
        </dd>
        <dt>{t("degradedOp.history.effectiveLabel")}</dt>
        <dd>
          {effective != null
            ? `${formatDateTimeSeconds(effective)}${t("degradedOp.history.operatingTimeTag")}`
            : t("degradedOp.history.notEffective")}
        </dd>
        <dt>{t("degradedOp.history.commandLabel")}</dt>
        <dd>
          {change.control.dispatched_at_real != null
            ? t("degradedOp.history.dispatchedAt", { time: formatDateTimeSeconds(change.control.dispatched_at_real) })
            : t("degradedOp.history.notDispatchedShort")}
        </dd>
      </dl>
    </li>
  );
}

function degradedSource(executionId: string, meta: ReplayMeta): ReplaySource | null {
  const window_ = meta.window;
  const replayable =
    !!window_ &&
    (meta.availability.state === "complete" ||
      meta.availability.state === "partial" ||
      meta.availability.state === "recording");
  if (!replayable || !window_) return null;
  return {
    key: executionId,
    window: { from: window_.from_operating, to: window_.to_operating, ongoing: window_.ongoing },
    snapshot: async (cursor, signal) => {
      const body = await fetchReplaySnapshot(executionId, cursor, signal);
      return { frames: body.frames, reference: body.reference };
    },
    frames: async ({ after, to }, signal) => {
      const before = after.t < window_.from_operating;
      const page = await fetchReplayFrames(
        executionId,
        {
          from: before ? window_.from_operating : after.t,
          to,
          afterSeq: before ? undefined : (after.seq ?? MAX_SEQ),
        },
        signal,
      );
      return {
        frames: page.frames,
        coveredTo: page.covered_to,
        next: page.next ? { t: page.next.from, seq: page.next.after_seq } : null,
      };
    },
    neighbor: async (cursor, dir, signal) => (await fetchReplayNeighbor(executionId, cursor, dir, signal)).frame,
  };
}

const MAX_SEQ = "9223372036854775807";

function ReplayStage({
  selectedId,
  meta,
  detail,
}: {
  selectedId: string | null;
  meta: { value: ReplayMeta | null; error: string | null } | null;
  detail: HistoryDetail | null;
}) {
  const { t, i18n } = useTranslation();
  const value = meta?.value ?? null;
  const source = useMemo(() => (selectedId && value ? degradedSource(selectedId, value) : null), [selectedId, value]);
  const player = useReplayPlayer(source);
  const gaps = useMemo(() => timelineGaps(value?.coverage?.gaps ?? []), [value?.coverage?.gaps]);
  const [selectedVehicle, setSelectedVehicle] = useState<string | null>(null);
  const at = player.cursor?.t ?? null;
  const visible = useMemo(
    () =>
      player.state && at != null
        ? visibleVehicles(player.state, at, gaps, value?.stale_after_ms ?? 5_000)
        : { vehicles: [], hidden: [] },
    [gaps, at, player.state, value?.stale_after_ms],
  );
  const interval = useMemo(() => typicalTelemetryInterval(player.frames), [player.frames]);
  const tweenMs = interval ? Math.min(2_000, Math.max(0, interval / player.speed)) : 1_000;
  const params = detail && at != null ? parametersAt(detail.parameter_changes, at) : null;
  const inGap = at != null ? gapAt(gaps, at) : null;

  let body: React.ReactNode;
  if (!selectedId) {
    body = <StageMessage>{t("degradedOp.history.selectRecordPrompt")}</StageMessage>;
  } else if (meta?.error) {
    body = (
      <StageMessage tone="error">
        {t("degradedOp.history.replayMetaFailed", {
          error: translateDegradedBackendText(meta.error, t, i18n.language),
        })}
      </StageMessage>
    );
  } else if (!value) {
    body = <StageMessage>{t("degradedOp.history.loadingReplayMeta")}</StageMessage>;
  } else if (value.availability.state === "not_started") {
    body = <StageMessage>{t("degradedOp.history.replayNotStarted")}</StageMessage>;
  } else if (value.availability.state === "none") {
    body = <StageMessage>{t("degradedOp.history.replayNone")}</StageMessage>;
  } else {
    body = (
      <MapViewport storageKey="history">
        <ReplayMapLayer
          mapKey={`degraded:${selectedId}`}
          loadMap={(signal) => fetchReplayMap(selectedId, signal)}
          mapId={value.map?.map_id ?? null}
          vehicleModel={value.vehicle_model}
          state={player.state}
          vehicles={visible.vehicles}
          jumped={player.jumped || !player.playing}
          tweenMs={tweenMs}
          selectedVehicle={selectedVehicle}
          onSelectVehicle={setSelectedVehicle}
        />
      </MapViewport>
    );
  }

  const canPlay = !!source;
  const modelNotice = replayVehicleModelNotice(value?.vehicle_model ?? null);
  const gapReasonLabel = inGap
    ? KNOWN_GAP_REASONS.has(inGap.reason)
      ? t(`degradedOp.history.gapReasons.${inGap.reason}`)
      : inGap.reason
    : "";

  return (
    <>
      <div className="relative mt-12 min-h-0 flex-1 overflow-hidden rounded-2xl border border-border-quaternary bg-surface-sub-background">
        {body}
        {canPlay ? (
          <div className="pointer-events-none absolute top-3 left-3 z-10 flex max-w-[70%] flex-col gap-2 text-body-xs">
            {params ? (
              <span className="self-start rounded-lg bg-black-50 px-3 py-1.5 text-text-primary">
                {t("degradedOp.history.replayParamsBadge", {
                  level: params.level,
                  speed: params.speedLimitKmh,
                })}
              </span>
            ) : null}
            {value?.availability.state === "partial" ? (
              <span className="self-start rounded-lg bg-status-warning-light px-3 py-1.5 text-status-warning">
                {t("degradedOp.history.dataIncomplete", {
                  reason: translateDegradedBackendText(value.availability.reason, t, i18n.language),
                })}
              </span>
            ) : null}
            {modelNotice ? (
              <span className="self-start rounded-lg bg-status-warning-light px-3 py-1.5 text-status-warning">
                {modelNotice}
              </span>
            ) : null}
            {inGap ? (
              <span className="self-start rounded-lg bg-status-error-light px-3 py-1.5 text-status-error-emphasis">
                {t("degradedOp.history.dataGapBanner", { reason: gapReasonLabel })}
              </span>
            ) : null}
            {visible.hidden.length > 0 ? (
              <span className="self-start rounded-lg bg-surface-secondary px-3 py-1.5 text-text-secondary">
                {t("degradedOp.history.hiddenVehiclesBanner", {
                  items: visible.hidden
                    .map((item) =>
                      item.reason === "gap"
                        ? t("degradedOp.history.hiddenReasonGap", { code: item.code })
                        : t("degradedOp.history.hiddenReasonStale", { code: item.code }),
                    )
                    .join(t("common.listSeparator")),
                })}
              </span>
            ) : null}
            {player.error ? (
              <span className="self-start rounded-lg bg-status-error-light px-3 py-1.5 text-status-error-emphasis">
                {translateDegradedBackendText(player.error, t, i18n.language)}
              </span>
            ) : null}
          </div>
        ) : null}
        {canPlay && selectedVehicle ? (
          <div className="absolute top-3 right-3 bottom-3 z-20 flex w-[min(380px,85%)] flex-col overflow-hidden rounded-xl border border-border-quaternary bg-surface-popup shadow-2xl">
            <VehicleDataPanel
              vehicleCode={selectedVehicle}
              vehicles={visible.vehicles.map((vehicle) => vehicle.code)}
              state={player.state}
              cursor={player.cursor}
              staleAfterMs={value?.stale_after_ms ?? 5_000}
              hidden={visible.hidden}
              onSelect={setSelectedVehicle}
              onClose={() => setSelectedVehicle(null)}
            />
          </div>
        ) : null}
      </div>
      <PlaybackControls
        heading={t("degradedOp.history.playbackHeading")}
        subtitle={detail?.name ?? null}
        window_={source?.window ?? null}
        player={player}
        gaps={gaps}
        timelineLabel={t("degradedOp.history.operatingTimeLabel")}
        emptyMessage={t("degradedOp.history.playbackEmpty")}
      />
    </>
  );
}

function StageMessage({ children, tone }: { children: React.ReactNode; tone?: "error" }) {
  return (
    <div className={`flex h-full items-center justify-center px-6 text-center ${tone === "error" ? "text-status-error-emphasis" : "text-text-tertiary"}`}>
      {children}
    </div>
  );
}

const EXEC_STATUS_CLASS: Record<HistoryItem["execution_status"], string> = {
  ended: "bg-status-success-light text-status-success",
  cancelled: "bg-link-standard-hover text-text-secondary",
  active: "bg-status-error-light text-status-error-emphasis",
  activating: "bg-status-error-light text-status-error-emphasis",
  restoring: "bg-status-warning-light text-status-warning",
  scheduled: "bg-status-warning-light text-status-warning",
  failed: "bg-status-error-light text-status-error-emphasis",
};

function StatusBadge({ status }: { status: HistoryItem["execution_status"] }) {
  const { t } = useTranslation();
  const className = EXEC_STATUS_CLASS[status] ?? "bg-link-standard-hover";
  const key = `degradedOp.history.execStatus.${status}`;
  const tr = t(key);
  return <span className={`shrink-0 rounded-md px-3 py-1 text-body-s ${className}`}>{tr === key ? status : tr}</span>;
}

function replayNote(item: HistoryItem, t: TFunction, language: string): string | null {
  switch (item.replay.state) {
    case "none":
      return t("degradedOp.history.noHistoryShort");
    case "partial":
      return t("degradedOp.history.dataIncomplete", {
        reason: translateDegradedBackendText(item.replay.reason, t, language),
      });
    default:
      return null;
  }
}

function historyRange(item: HistoryItem, t: TFunction): string {
  if (item.started_at_operating == null) {
    return item.scheduled_for_operating != null
      ? t("degradedOp.history.notStartedScheduled", { time: formatDateTime(item.scheduled_for_operating) })
      : t("degradedOp.history.notStarted");
  }
  const end = item.ended_at_operating != null ? formatClock(item.ended_at_operating) : t("degradedOp.history.ongoing");
  return `${formatDateTime(item.started_at_operating)}${t("degradedOp.history.rangeSep")}${end}`;
}

function durationLabel(item: HistoryItem, t: TFunction): string {
  if (item.started_at_operating == null) return t("degradedOp.history.neverStarted");
  if (item.ended_at_operating == null) return t("degradedOp.history.ongoing");
  const minutes = Math.max(0, Math.round((item.ended_at_operating - item.started_at_operating) / 60_000));
  if (minutes < 60) return t("degradedOp.history.durationMinutes", { minutes });
  return t("degradedOp.history.durationHoursMinutes", {
    hours: Math.floor(minutes / 60),
    minutes: minutes % 60,
  });
}

function levelText(level: number) {
  return level === 1 ? "text-status-error" : "text-status-warning";
}
function levelBadge(level: number) {
  return level === 1 ? "bg-status-error-light" : "bg-status-warning-light";
}

const pad = (value: number) => String(value).padStart(2, "0");
function formatDateTime(epoch: number) {
  const date = new Date(epoch);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function formatDateTimeSeconds(epoch: number) {
  const date = new Date(epoch);
  return `${formatDateTime(epoch)}:${pad(date.getSeconds())}`;
}
function formatClock(epoch: number) {
  const date = new Date(epoch);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
function formatClockSeconds(epoch: number) {
  const date = new Date(epoch);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

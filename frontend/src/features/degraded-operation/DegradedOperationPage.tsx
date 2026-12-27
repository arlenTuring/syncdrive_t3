import {
  AlertTriangle,
  FileClock,
  Gauge,
  Hourglass,
  Pencil,
  RefreshCw,
  Settings2,
  SlidersHorizontal,
  TimerReset,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import "../../i18n";
import { MapPlatformLayer } from "../dashboard/elements/MapPlatformLayer";
import { VehicleFleetMqttProvider } from "../dashboard/context/VehicleFleetMqttContext";
import { useMapVehicleModel } from "../vehicle-editor/model/useMapVehicleModel";
import { DegradedHistoryView } from "./DegradedHistoryView";
import { ImpactMetrics } from "./DegradedIcons";
import { degradedSidePanel, translateDegradedBackendText } from "./degradedLifecycle";
import { MapViewport } from "./MapViewport";
import {
  AdjustExecutionDialog,
  ExecutionContentDialog,
  RestoreExecutionDialog,
} from "./ActiveExecutionDialogs";
import {
  adjustDegradedExecution,
  cancelDegradedSchedule,
  executeDegradedOperation,
  fetchActiveMapId,
  fetchDegradedOperationPlans,
  fetchDegradedOperationStatus,
  recordDegradedInteraction,
  restoreDegradedExecution,
  saveDegradedDraft,
  updateDegradedExecutionContent,
  type DegradedOperationPlan,
  type ExecutionSchedule,
  type OperationStatus,
} from "./api";
import { DegradedPlanDialog } from "./DegradedPlanDialog";
import { PlanExecutionDialog } from "./PlanExecutionDialog";
import { PlanManagementView } from "./PlanManagementView";
import { Button, IconButton } from '../../components/ui';
import { useAuth } from '../access-control/AuthContext';

type LoadState<T> = { loading: boolean; value: T | null; error: string | null };
const loading = <T,>(): LoadState<T> => ({
  loading: true,
  value: null,
  error: null,
});

export function DegradedOperationPage() {
  const { t, i18n } = useTranslation();
  const canExecute = useAuth().can("operations.degraded.execute");
  const [plans, setPlans] =
    useState<LoadState<{ items: DegradedOperationPlan[]; total: number }>>(
      loading,
    );
  const [status, setStatus] = useState<LoadState<OperationStatus>>(loading);
  const [mapId, setMapId] = useState<LoadState<string>>(loading);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState<"live" | "manage" | "history">("live");
  const canStart = canExecute && status.value?.start_enabled === true;
  const [customOpen, setCustomOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] =
    useState<DegradedOperationPlan | null>(null);
  const [activeDialog, setActiveDialog] = useState<
    "adjust" | "content" | "restore" | null
  >(null);

  const reloadPlans = useCallback(() => {
    void fetchDegradedOperationPlans({ pageSize: 100 })
      .then((value) => setPlans({ loading: false, value, error: null }))
      .catch((error: Error) =>
        setPlans({ loading: false, value: null, error: error.message }),
      );
  }, []);
  const reloadStatus = useCallback(() => {
    void fetchDegradedOperationStatus()
      .then((value) => setStatus({ loading: false, value, error: null }))
      .catch((error: Error) =>
        setStatus({ loading: false, value: null, error: error.message }),
      );
  }, []);
  const reload = useCallback(() => {
    reloadPlans();
    reloadStatus();
  }, [reloadPlans, reloadStatus]);

  useEffect(() => {
    reload();
    void fetchActiveMapId()
      .then((value) => setMapId({ loading: false, value, error: null }))
      .catch((error: Error) =>
        setMapId({ loading: false, value: null, error: error.message }),
      );
  }, [reload]);
  useEffect(() => {
    if (view !== "live") return undefined;
    reloadStatus();
    const timer = window.setInterval(reloadStatus, 1_000);
    return () => window.clearInterval(timer);
  }, [reloadStatus, view]);

  const submit = async (
    plan: Pick<
      DegradedOperationPlan,
      "id" | "name" | "description" | "level" | "speed_limit_kmh"
    > | null,
    input: {
      name: string;
      description: string;
      level: number;
      speed_limit_kmh: number;
    },
    schedule: ExecutionSchedule,
  ) => {
    const result = await executeDegradedOperation({
      ...input,
      source_plan_id: plan?.id,
      ...schedule,
    });
    await saveDegradedDraft(
      plan ? "plan-execution" : "custom-execution",
      { ...input, ...schedule, source_plan_id: plan?.id },
      "submitted",
    ).catch(() => undefined);
    setSelectedPlan(null);
    setCustomOpen(false);
    setNotice(result.message);
    reloadStatus();
  };
  const side = degradedSidePanel(status, t);
  const active = side.kind === "impact" ? side.execution : null;
  const pending = status.value?.pending;
  const degraded = !!active;
  const unknown = side.kind === "error";
  const modeLabel = status.loading
    ? t("degradedOp.modeLoading")
    : unknown
      ? t("degradedOp.modeUnknown")
      : degraded
        ? t("degradedOp.modeDegraded", { level: active.level })
        : pending
          ? t("degradedOp.modePending")
          : t("degradedOp.modeNormal");
  const duration = active?.started_at_operating
    ? formatDuration(
        Math.max(
          0,
          (status.value?.operating_now ?? Number(active.started_at_operating)) -
            Number(active.started_at_operating),
        ),
      )
    : "00:00:00";

  if (view === "history")
    return <DegradedHistoryView onBack={() => setView("live")} />;

  if (view === "manage")
    return (
      <PlanManagementView
        onBack={() => {
          setView("live");
          reloadPlans();
        }}
        onChanged={reloadPlans}
      />
    );

  return (
    <div
      className={`grid h-full min-h-0 grid-cols-1 xl:grid-cols-[minmax(0,1.7fr)_minmax(360px,1fr)] ${degraded ? "shadow-[inset_0_0_60px_rgba(220,38,38,.45)]" : ""}`}
    >
      <section className="flex min-h-[420px] min-w-0 flex-col border-b border-border-quaternary xl:min-h-0 xl:border-r xl:border-b-0">
        <div
          className={`flex min-h-16 shrink-0 items-center justify-between gap-4 border-l-4 px-5 ${degraded ? "border-status-error bg-gradient-to-r from-red-950 to-black" : "border-status-success bg-gradient-to-r from-emerald-950/80 to-black"}`}
        >
          <span className="text-body-s text-text-secondary">{t("degradedOp.currentOperatingMode")}</span>
          <span
            className={`text-headline-4 ${degraded ? "text-status-error-emphasis" : pending ? "text-status-warning" : unknown ? "text-text-tertiary" : "text-status-success"}`}
          >
            {modeLabel}
          </span>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-5 py-4">
          {!degraded ? (
            <>
              <Button hierarchy="subordinate" variant="tonal" leadingIcon={<FileClock />} onPress={() => setView("history")}>{t("degradedOp.historyButton")}</Button>
              {canExecute ? (
                <Button
                  hierarchy="danger"
                  leadingIcon={<AlertTriangle />}
                  disabled={!canStart}
                  onPress={() => {
                    setCustomOpen(true);
                    void recordDegradedInteraction("dialog_opened", {
                      draft_key: "custom-execution",
                    });
                  }}
                >
                  {t("degradedOp.executeButton")}
                </Button>
              ) : null}
            </>
          ) : (
            <>
              {canExecute ? <Button hierarchy="danger" variant="outlined" className="ml-auto" onPress={() => setActiveDialog("adjust")}>{t("degradedOp.switchPlanButton")}</Button> : null}
              {canExecute ? <Button hierarchy="danger" onPress={() => setActiveDialog("restore")}>{t("degradedOp.restoreButton")}</Button> : null}
            </>
          )}
        </div>
        {pending ? (
          <div className="mx-5 mb-3 flex items-center gap-3 rounded-xl border border-status-warning-light bg-status-warning-light px-4 py-3 text-body-s text-status-warning">
            <TimerReset className="size-5" />
            <span>
              {t("degradedOp.pendingBanner", {
                name: pending.name,
                time: formatClock(Number(pending.scheduled_for_operating), i18n.language),
              })}
            </span>
            <Button
              hierarchy="subordinate"
              variant="text"
              className="ml-auto"
              onPress={() =>
                void cancelDegradedSchedule(
                  pending.execution_id,
                  pending.version,
                )
                  .then((result) => {
                    setNotice(result.message);
                    reloadStatus();
                  })
                  .catch((error: Error) => setNotice(error.message))
              }
            >
              {t("degradedOp.cancelSchedule")}
            </Button>
          </div>
        ) : null}
        {notice ? (
          <div
            role="status"
            className="mx-5 mb-3 flex items-center justify-between rounded-lg border border-status-warning-light bg-status-warning-light px-3 py-2 text-body-xs text-status-warning"
          >
            <span>{translateDegradedBackendText(notice, t, i18n.language)}</span>
            <Button hierarchy="subordinate" variant="tonal" onPress={() => setNotice(null)}>{t("common.close")}</Button>
          </div>
        ) : null}
        <div className="min-h-0 flex-1 p-5 pt-1">
          <div className="h-full min-h-[260px] overflow-hidden rounded-2xl border border-border-quaternary bg-surface-sub-background">
            {mapId.loading ? (
              <div className="flex h-full items-center justify-center text-text-quaternary">
                {t("degradedOp.loadingMap")}
              </div>
            ) : mapId.error || !mapId.value ? (
              <div className="flex h-full items-center justify-center text-status-error-emphasis">
                {mapId.error ? translateDegradedBackendText(mapId.error, t, i18n.language) : t("degradedOp.noActiveMap")}
              </div>
            ) : (
              <LiveMap mapId={mapId.value} />
            )}
          </div>
        </div>
      </section>
      <aside
        className={`flex min-h-[520px] min-w-0 flex-col p-4 xl:min-h-0 ${degraded ? "bg-status-error-light" : "bg-surface-primary"}`}
      >
        <div className="mb-3 flex items-center justify-between">
          <h2>{t("degradedOp.infoHeading")}</h2>
          <IconButton size="small" hierarchy="subordinate" variant="standard" onPress={reload} label={t("degradedOp.reload")} icon={<RefreshCw />} />
        </div>
        {side.kind === "impact" ? (
          <ActiveSummary
            active={side.execution}
            duration={duration}
            onAdjust={canExecute ? () => setActiveDialog("adjust") : undefined}
            onContent={canExecute ? () => setActiveDialog("content") : undefined}
          />
        ) : side.kind === "loading" ? (
          <div className="mt-4 flex flex-1 items-center justify-center rounded-xl border border-border-quaternary text-text-quaternary">
            {t("degradedOp.loadingStatus")}
          </div>
        ) : side.kind === "error" ? (
          <div className="mt-4 flex flex-1 flex-col items-center justify-center gap-3 rounded-xl border border-border-danger-light px-6 text-center text-status-error-emphasis">
            <AlertTriangle className="size-6" />
            {t("degradedOp.modeUnknownWithReason", {
              message: translateDegradedBackendText(side.message, t, i18n.language),
            })}
            <Button hierarchy="subordinate" variant="text" onPress={reload}>{t("degradedOp.reread")}</Button>
          </div>
        ) : (
          <PlanCards
            plans={plans}
            onManage={() => setView("manage")}
            closed={status.value?.start_enabled === false}
            onSelect={
              canStart
                ? (plan) => {
                    setSelectedPlan(plan);
                    void recordDegradedInteraction("plan_selected", {
                      plan_id: plan.id,
                    });
                    void recordDegradedInteraction("dialog_opened", {
                      plan_id: plan.id,
                    });
                  }
                : undefined
            }
            onRetry={reloadPlans}
          />
        )}
      </aside>
      {selectedPlan ? (
        <PlanExecutionDialog
          plan={selectedPlan}
          onClose={() => {
            void recordDegradedInteraction("dialog_cancelled", {
              plan_id: selectedPlan.id,
            });
            setSelectedPlan(null);
          }}
          onSubmit={(schedule) => submit(selectedPlan, selectedPlan, schedule)}
        />
      ) : null}
      {customOpen ? (
        <DegradedPlanDialog
          kind="execute"
          onClose={() => {
            void recordDegradedInteraction("dialog_cancelled", {
              draft_key: "custom-execution",
            });
            setCustomOpen(false);
          }}
          onSubmit={(input, schedule) => submit(null, input, schedule!)}
        />
      ) : null}
      {active && activeDialog === "adjust" ? (
        <AdjustExecutionDialog
          execution={active}
          onClose={() => setActiveDialog(null)}
          onSubmit={async (level, speed) => {
            const result = await adjustDegradedExecution(active.execution_id, {
              level,
              speed_limit_kmh: speed,
              version: active.version,
            });
            setActiveDialog(null);
            setNotice(result.message);
            reloadStatus();
          }}
        />
      ) : null}
      {active && activeDialog === "content" ? (
        <ExecutionContentDialog
          execution={active}
          onClose={() => setActiveDialog(null)}
          onSubmit={async (name, description) => {
            const result = await updateDegradedExecutionContent(
              active.execution_id,
              { name, description, version: active.version },
            );
            setActiveDialog(null);
            setNotice(result.message);
            reloadStatus();
          }}
        />
      ) : null}
      {active && activeDialog === "restore" ? (
        <RestoreExecutionDialog
          execution={active}
          onClose={() => setActiveDialog(null)}
          onSubmit={async (checks) => {
            const result = await restoreDegradedExecution(active.execution_id, {
              ...checks,
              version: active.version,
            });
            setActiveDialog(null);
            setNotice(result.message);
            reloadStatus();
          }}
        />
      ) : null}
    </div>
  );
}

function PlanCards({
  plans,
  closed,
  onManage,
  onSelect,
  onRetry,
}: {
  plans: LoadState<{ items: DegradedOperationPlan[]; total: number }>;
  closed: boolean;
  onManage: () => void;
  onSelect?: (plan: DegradedOperationPlan) => void;
  onRetry: () => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <div className="mt-4 flex min-h-0 flex-1 flex-col rounded-xl bg-surface-secondary p-4">
      <div className="flex items-center gap-3 border-b border-border-quaternary pb-3">
        <h3 className="mr-auto text-body-s">{t("degradedOp.planListTitle")}</h3>
        <span className="text-body-s">{t("degradedOp.planTotal", { total: plans.value?.total ?? "—" })}</span>
        <Button leadingIcon={<Settings2 />} onPress={onManage}>{t("degradedOp.planManageButton")}</Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto pt-3">
        {plans.loading ? (
          <div className="flex h-full items-center justify-center text-text-quaternary">
            {t("degradedOp.loadingPlans")}
          </div>
        ) : plans.error ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-status-error-emphasis">
            {t("degradedOp.plansLoadFailed", { error: translateDegradedBackendText(plans.error, t, i18n.language) })}
            <Button hierarchy="subordinate" variant="text" onPress={onRetry} type="submit">{t("common.retry")}</Button>
          </div>
        ) : !plans.value?.items.length ? (
          <div className="flex h-full items-center justify-center text-text-tertiary">
            {t("degradedOp.noPlans")}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 min-[470px]:grid-cols-2">
            {plans.value.items.map((plan) => (
              <button
                key={plan.id}
                type="button"
                onClick={() => onSelect?.(plan)}
                disabled={!onSelect}
                className="min-w-0 rounded-2xl border border-border-quaternary bg-surface-popup p-3 text-left enabled:hover:border-border-theme"
              >
                <span
                  className={`-ml-3 rounded-r px-4 py-1 text-body-xs ${plan.level === 1 ? "bg-status-error-light" : "bg-status-warning-light"}`}
                >
                  {t("degradedOp.levelN", { level: plan.level })}
                </span>
                <p className="min-h-12 break-words py-2">{plan.name}</p>
                <div className="flex border-t border-border-tertiary py-2">
                  <Gauge className="mr-2 size-4" />
                  {t("degradedOp.speedLimit")}
                  <span className="ml-auto">{t("degradedOp.speedKmh", { speed: plan.speed_limit_kmh })}</span>
                </div>
                <p className="rounded-full bg-link-standard-hover py-1 text-center text-body-xs text-text-tertiary">
                  {closed ? t("degradedOp.startClosed") : t("degradedOp.clickToConfigure")}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function ActiveSummary({
  active,
  duration,
  onAdjust,
  onContent,
}: {
  active: NonNullable<OperationStatus["active_execution"]>;
  duration: string;
  onAdjust?: () => void;
  onContent?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="mt-1 min-h-0 flex-1 overflow-y-auto rounded-xl bg-surface-secondary p-4">
      <h3 className="border-b border-border-quaternary pb-3">{t("degradedOp.impactTitle")}</h3>
      <div className="my-5 flex items-center justify-center gap-2 text-headline-4 text-text-secondary">
        <Hourglass className="size-5 text-text-tertiary" />
        {t("degradedOp.duration", { duration })}
      </div>
      {onAdjust ? <Button className="mb-3 w-full" leadingIcon={<SlidersHorizontal />} onPress={onAdjust}>{t("degradedOp.adjustParamsButton")}</Button> : null}
      <ImpactMetrics speedLimitKmh={active.speed_limit_kmh} />
      <ControlStatusNote active={active} />
      {onContent ? <Button hierarchy="subordinate" variant="outlined" className="my-4 w-full" leadingIcon={<Pencil />} onPress={onContent}>{t("degradedOp.editContentButton")}</Button> : null}
      <div className="rounded-xl bg-surface-popup p-4">
        <span className="text-body-s text-text-tertiary">{t("degradedOp.planNameLabel")}</span>
        <h4 className="text-headline-5">{active.name}</h4>
        <span className="float-right rounded bg-status-warning-light px-3 py-1 text-body-xs">
          {t("degradedOp.levelN", { level: active.level })}
        </span>
        <p className="mt-4 whitespace-pre-wrap text-body-s text-text-secondary">
          {active.description || t("degradedOp.noDescription")}
        </p>
      </div>
    </div>
  );
}

function LiveMap({ mapId }: { mapId: string }) {
  const { t } = useTranslation();
  const model = useMapVehicleModel(mapId);
  const notice = vehicleModelNotice(model, t);
  return (
    <VehicleFleetMqttProvider>
      <div className="relative h-full w-full">
        <MapViewport storageKey="live">
          <MapPlatformLayer mapId={mapId} vehicleTemplate={model.template} />
        </MapViewport>
        {notice ? (
          <span className="pointer-events-none absolute top-3 left-3 z-10 rounded-lg bg-status-warning-light px-3 py-1.5 text-body-xs text-status-warning">
            {notice}
          </span>
        ) : null}
      </div>
    </VehicleFleetMqttProvider>
  );
}

function vehicleModelNotice(model: ReturnType<typeof useMapVehicleModel>, t: TFunction): string | null {
  const resolution = model.resolution;
  if (model.status === "error" && !resolution) return t("degradedOp.modelLoadFailed", { error: model.error });
  if (!resolution) return null;
  if (resolution.missingDefinitionKey)
    return t("degradedOp.modelMissing", { key: resolution.missingDefinitionKey });
  if (resolution.source === "none") return t("degradedOp.modelUnset");
  return null;
}

function formatDuration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [
    Math.floor(seconds / 3600),
    Math.floor((seconds % 3600) / 60),
    seconds % 60,
  ]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}
function formatClock(epoch: number, locale: string) {
  return Number.isFinite(epoch)
    ? new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(epoch)
    : "—";
}

function ControlStatusNote({ active }: { active: { control_status: string; speed_limit_kmh: number; command_tracking: unknown[] } }) {
  const { t } = useTranslation();
  const last = [...(active.command_tracking ?? [])].reverse()[0] as
    | { vehicles?: string[]; failed_vehicles?: string[]; reason?: string }
    | undefined;
  const count = last?.vehicles?.length ?? 0;
  const ok = active.control_status === "applied";
  const text = ok
    ? t("degradedOp.controlApplied", { count, speed: active.speed_limit_kmh })
    : active.control_status === "partial"
      ? t("degradedOp.controlPartial", {
          vehicles: (last?.failed_vehicles ?? []).join(t("common.listSeparator")),
        })
      : active.control_status === "dispatching"
        ? t("degradedOp.controlDispatching")
        : last?.reason === "no_active_vehicles"
          ? t("degradedOp.controlNoActiveVehicles")
          : active.control_status === "failed"
            ? t("degradedOp.controlFailed")
            : t("degradedOp.controlNotDispatched");
  return (
    <p
      className={`mt-3 rounded-lg border p-3 text-body-xs ${
        ok
          ? "border-status-success-light bg-status-success-light text-status-success"
          : "border-status-warning-light bg-status-warning-light text-status-warning"
      }`}
    >
      {text}
    </p>
  );
}

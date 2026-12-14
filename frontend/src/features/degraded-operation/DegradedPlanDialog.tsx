import { Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "../../i18n";
import {
  saveDegradedDraft,
  type DegradedOperationPlanInput,
  type ExecutionSchedule,
} from "./api";
import {
  DegradedPlanForm,
  emptyPlanDraft,
  planDraftPayload,
  type PlanDraft,
} from "./DegradedPlanForm";
import { useVehicleMaxSpeedKmh } from "../system-foundation/api/vehicleSpeedLimits";
import {
  ExecutionScheduleFields,
  immediateSchedule,
} from "./ExecutionScheduleFields";
import { Button, Dialog, IconButton } from '../../components/ui';

type Kind = "create" | "edit" | "execute";
type Props = {
  kind: Kind;
  initial?: PlanDraft;
  onClose: () => void;
  onSubmit: (
    input: DegradedOperationPlanInput,
    schedule?: ExecutionSchedule,
  ) => Promise<void>;
};

export function DegradedPlanDialog({
  kind,
  initial,
  onClose,
  onSubmit,
}: Props) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState<PlanDraft>(
    () => initial ?? emptyPlanDraft(),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tipOpen, setTipOpen] = useState(false);
  const [schedule, setSchedule] =
    useState<ExecutionSchedule>(immediateSchedule);
  const returnFocus = useRef(document.activeElement as HTMLElement | null);
  const maxSpeedKmh = useVehicleMaxSpeedKmh();
  const payload = planDraftPayload(draft, maxSpeedKmh);
  const title =
    kind === "create"
      ? t("degradedOp.titleCreate")
      : kind === "edit"
        ? t("degradedOp.titleEdit")
        : t("degradedOp.titleExecute");

  useEffect(() => () => returnFocus.current?.focus(), []);
  useEffect(() => {
    if (kind !== "execute") return;
    const timer = window.setTimeout(
      () =>
        void saveDegradedDraft("custom-execution", { draft, schedule }).catch(
          () => undefined,
        ),
      500,
    );
    return () => window.clearTimeout(timer);
  }, [draft, kind, schedule]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!payload || saving) return;
    setSaving(true);
    setError(null);
    if (
      kind === "execute" &&
      schedule.schedule_mode === "scheduled" &&
      !schedule.scheduled_time
    ) {
      setSaving(false);
      setError(t("degradedOp.selectValidExecTime"));
      return;
    }
    try {
      await onSubmit(payload, kind === "execute" ? schedule : undefined);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("degradedOp.actionFailed"));
      setSaving(false);
    }
  };

  return (
    <Dialog
      padded={false}
      busy={saving}
      onClose={() => onClose()}
      widthClassName="w-full max-w-[680px]"
      title={(
        <span className="inline-flex items-center gap-2">
          {title}
          {kind === "execute" ? (
            <span className="group relative">
              <IconButton
                size="small"
                hierarchy="subordinate"
                variant="standard"
                label={t("degradedOp.executeInfoAria")}
                aria-describedby="degraded-tooltip"
                onPress={() => setTipOpen((open) => !open)}
                icon={<Info />}
              />
              <span
                id="degraded-tooltip"
                role="tooltip"
                className={`${tipOpen ? "block" : "hidden group-hover:block group-focus-within:block"} absolute left-0 top-7 z-10 w-72 rounded-lg border border-border-tertiary bg-surface-primary p-3 text-body-xs text-text-primary shadow-xl`}
              >
                {t("degradedOp.executeTooltip")}
              </span>
            </span>
          ) : null}
        </span>
      )}
    >
      <form
        onSubmit={submit}
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 pb-5">
          <section
            className={
              kind === "execute"
                ? "rounded-2xl border border-border-quaternary p-4"
                : ""
            }
          >
            {kind === "execute" ? (
              <h3 className="mb-4 text-headline-5 text-text-primary">{t("degradedOp.settingsSection")}</h3>
            ) : null}
            <DegradedPlanForm
              value={draft}
              onChange={setDraft}
              disabled={saving}
            />
          </section>
          {kind === "execute" ? (
            <ExecutionScheduleFields
              value={schedule}
              onChange={setSchedule}
              disabled={saving}
            />
          ) : null}
          {kind === "execute" ? (
            <section className="rounded-2xl border border-border-quaternary p-4">
              <h3 className="mb-4 text-headline-5 text-text-primary">{t("degradedOp.impactEstimateSection")}</h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-surface-secondary p-3 text-center text-text-tertiary">
                  <span className="block text-body-s">{t("degradedOp.affectedTrips")}</span>
                  <b className="text-headline-4 font-normal text-text-primary">—</b>
                </div>
                <div className="rounded-xl bg-surface-secondary p-3 text-center text-text-tertiary">
                  <span className="block text-body-s">{t("degradedOp.capacityLoss")}</span>
                  <b className="text-headline-4 font-normal text-text-primary">— %</b>
                </div>
              </div>
              <p className="mt-2 text-center text-body-xs text-text-quaternary">
                {t("degradedOp.impactEstimateUnavailable")}
              </p>
            </section>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-border-danger-light bg-status-error-light px-3 py-2 text-body-s text-status-error-emphasis"
            >
              {error}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 justify-end gap-3 border-t border-border-quaternary px-6 py-4">
          <Button hierarchy="subordinate" variant="tonal" disabled={saving} onPress={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            hierarchy={kind === "execute" ? "danger" : "superior"}
            disabled={
              !payload ||
              saving ||
              (kind === "execute" &&
                schedule.schedule_mode === "scheduled" &&
                !schedule.scheduled_time)
            }
          >
            {saving
              ? t("degradedOp.processing")
              : kind === "create"
                ? t("degradedOp.add")
                : kind === "edit"
                  ? t("common.save")
                  : t("degradedOp.executeButton")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

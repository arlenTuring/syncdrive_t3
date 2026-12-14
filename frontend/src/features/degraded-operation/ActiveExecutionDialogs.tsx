import { Gauge } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import "../../i18n";
import { saveDegradedDraft, type ExecutionResponse } from "./api";
import { DegradedIcon } from "./DegradedIcons";
import {
  DegradedPlanForm,
  draftFromPlan,
  planDraftPayload,
} from "./DegradedPlanForm";
import { useVehicleMaxSpeedKmh } from "../system-foundation/api/vehicleSpeedLimits";
import { Button, Checkbox, Dialog } from '../../components/ui';

function Frame({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <Dialog padded={false} title={title} onClose={onClose} widthClassName="w-full max-w-[650px]">
      {children}
    </Dialog>
  );
}

export function AdjustExecutionDialog({
  execution,
  onClose,
  onSubmit,
}: {
  execution: ExecutionResponse;
  onClose: () => void;
  onSubmit: (level: number, speed: number) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() =>
    draftFromPlan({
      id: "",
      name: execution.name,
      description: execution.description,
      level: execution.level,
      speed_limit_kmh: execution.speed_limit_kmh,
      version: 1,
      created_at: "",
      updated_at: "",
    }),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const maxSpeedKmh = useVehicleMaxSpeedKmh();
  const payload = planDraftPayload(draft, maxSpeedKmh);
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        void saveDegradedDraft("active-parameters", {
          execution_id: execution.execution_id,
          draft,
        }).catch(() => undefined),
      500,
    );
    return () => window.clearTimeout(timer);
  }, [draft, execution.execution_id]);
  return (
    <Frame title={t("degradedOp.adjustParamsTitle")} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!payload) return;
          setSaving(true);
          void onSubmit(payload.level, payload.speed_limit_kmh).catch(
            (reason) => {
              setError(reason instanceof Error ? reason.message : t("degradedOp.saveFailed"));
              setSaving(false);
            },
          );
        }}
      >
        <div className="space-y-5 px-6 pb-6">
          <DegradedPlanForm
            value={draft}
            onChange={setDraft}
            disabled={saving}
            showIdentity={false}
          />
          <section className="rounded-2xl border border-border-quaternary p-4">
            <h3 className="mb-3">{t("degradedOp.impactEstimateSection")}</h3>
            <div className="grid grid-cols-2 gap-3 text-center text-text-tertiary">
              <div className="rounded-xl bg-surface-secondary p-3">
                {t("degradedOp.affectedTrips")}<b className="block text-text-primary">—</b>
              </div>
              <div className="rounded-xl bg-surface-secondary p-3">
                {t("degradedOp.capacityLoss")}<b className="block text-text-primary">— %</b>
              </div>
            </div>
          </section>
          {error ? <p className="text-body-s text-status-error-emphasis">{error}</p> : null}
        </div>
        <footer className="flex justify-end gap-3 border-t border-border-quaternary px-6 py-4">
          <Button hierarchy="subordinate" variant="tonal" onPress={onClose}>{t("common.cancel")}</Button>
          <Button type="submit" disabled={!payload || saving}>{t("common.save")}</Button>
        </footer>
      </form>
    </Frame>
  );
}

export function ExecutionContentDialog({
  execution,
  onClose,
  onSubmit,
}: {
  execution: ExecutionResponse;
  onClose: () => void;
  onSubmit: (name: string, description: string) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(execution.name);
  const [description, setDescription] = useState(execution.description);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const valid = Boolean(name.trim());
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        void saveDegradedDraft("active-content", {
          execution_id: execution.execution_id,
          name,
          description,
        }).catch(() => undefined),
      500,
    );
    return () => window.clearTimeout(timer);
  }, [description, execution.execution_id, name]);
  const input =
    "w-full rounded-xl bg-surface-secondary px-4 py-3 outline-none focus:ring-1 focus:ring-border-theme";
  return (
    <Frame title={t("degradedOp.contentTitle")} onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          setSaving(true);
          void onSubmit(name.trim(), description.trim()).catch((reason) => {
            setError(reason instanceof Error ? reason.message : t("degradedOp.saveFailed"));
            setSaving(false);
          });
        }}
      >
        <div className="space-y-4 px-6 pb-6">
          <label className="block">
            <span className="mb-1 block">
              <b className="text-status-error-emphasis">*</b>{t("degradedOp.planNameLabel")}
            </span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={input}
            />
          </label>
          <label className="block">
            <span className="mb-1 block">{t("degradedOp.planDescLabel")}</span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className={`${input} min-h-28`}
            />
          </label>
          <div className="border-t border-border-quaternary pt-4">
            <div className="flex items-center justify-center gap-3 rounded-xl bg-surface-secondary p-5">
              <DegradedIcon name="speed" className="size-8" />
              <div className="text-left">
                <span className="block text-body-s text-text-tertiary">{t("degradedOp.speedLimit")}</span>
                <b className="text-headline-2 font-normal text-text-primary">
                  {execution.speed_limit_kmh}
                </b>
                <small className="ml-1.5 text-text-tertiary">km/h</small>
              </div>
            </div>
          </div>
          {error ? <p className="text-body-s text-status-error-emphasis">{error}</p> : null}
        </div>
        <footer className="flex justify-end gap-3 border-t border-border-quaternary px-6 py-4">
          <Button hierarchy="subordinate" variant="tonal" onPress={onClose}>{t("common.cancel")}</Button>
          <Button disabled={!valid || saving} type="submit">{t("common.save")}</Button>
        </footer>
      </form>
    </Frame>
  );
}

export function RestoreExecutionDialog({
  execution,
  onClose,
  onSubmit,
}: {
  execution: ExecutionResponse;
  onClose: () => void;
  onSubmit: (checks: {
    personnel_and_vehicles_cleared: boolean;
    alarms_cleared: boolean;
  }) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [first, setFirst] = useState(false);
  const [second, setSecond] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Frame title={t("degradedOp.restoreButton")} onClose={onClose}>
      <div className="space-y-5 px-6 pb-6">
        <section>
          <h3 className="mb-3 border-b border-border-quaternary pb-3 text-headline-5">
            {t("degradedOp.restoreDefaultParams")}
          </h3>
          <div className="rounded-xl bg-surface-secondary p-5 text-center text-text-tertiary">
            <Gauge className="mr-2 inline size-5 text-text-theme" />
            {t("degradedOp.expectedSpeedLimit")}{" "}
            <b className="ml-2 text-headline-2 font-normal text-text-primary">
              {execution.restore_speed_limit_kmh ?? "—"}
            </b>{" "}
            km/h
          </div>
        </section>
        <fieldset className="space-y-3">
          <legend className="mb-3 w-full border-b border-border-quaternary pb-3 text-headline-5">
            {t("degradedOp.safetyChecklist")}
          </legend>
          <label className="flex gap-3">
            <Checkbox checked={first} onCheckedChange={(checked) => setFirst(checked)} />
            {t("degradedOp.checkCleared")}
          </label>
          <label className="flex gap-3">
            <Checkbox checked={second} onCheckedChange={(checked) => setSecond(checked)} />
            {t("degradedOp.checkAlarms")}
          </label>
        </fieldset>
        {error ? <p className="text-body-s text-status-error-emphasis">{error}</p> : null}
      </div>
      <footer className="flex justify-end gap-3 border-t border-border-quaternary px-6 py-4">
        <Button hierarchy="subordinate" variant="tonal" onPress={onClose}>{t("common.cancel")}</Button>
        <Button
          disabled={!first || !second || saving}
          onPress={() => {
            setSaving(true);
            void onSubmit({
              personnel_and_vehicles_cleared: first,
              alarms_cleared: second,
            }).catch((reason) => {
              setError(reason instanceof Error ? reason.message : t("degradedOp.restoreFailed"));
              setSaving(false);
            });
          }}
        >
          {t("degradedOp.restoreSubmit")}
        </Button>
      </footer>
    </Frame>
  );
}

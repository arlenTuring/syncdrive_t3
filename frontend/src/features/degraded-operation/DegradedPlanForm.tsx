import { useTranslation } from "react-i18next";
import "../../i18n";
import { SiteSelect } from '../../components/SiteSelect';
/* eslint-disable react-refresh/only-export-components -- draft helpers are the form's shared validation contract */
import type { DegradedOperationPlan, DegradedOperationPlanInput } from "./api";
import { Button, Radio, InputNumber, cn, fieldClass } from '../../components/ui';
import {
  DEFAULT_VEHICLE_MAX_SPEED_KMH,
  useVehicleMaxSpeedKmh,
} from '../system-foundation/api/vehicleSpeedLimits';

export type PlanDraft = {
  name: string;
  description: string;
  level: 1 | 2 | 3;
  speedMode: "stopped" | "custom";
  customSpeed: string;
};

export const emptyPlanDraft = (): PlanDraft => ({
  name: "",
  description: "",
  level: 3,
  speedMode: "stopped",
  customSpeed: "20",
});

export const draftFromPlan = (plan: DegradedOperationPlan): PlanDraft => ({
  name: plan.name,
  description: plan.description,
  level: plan.level as 1 | 2 | 3,
  speedMode: plan.speed_limit_kmh === 0 ? "stopped" : "custom",
  customSpeed: plan.speed_limit_kmh === 0 ? "20" : String(plan.speed_limit_kmh),
});

export function planDraftPayload(
  draft: PlanDraft,
  maxSpeedKmh = DEFAULT_VEHICLE_MAX_SPEED_KMH,
): DegradedOperationPlanInput | null {
  const name = draft.name.trim();
  const speed = draft.speedMode === "stopped" ? 0 : Number(draft.customSpeed);
  if (
    !name ||
    ![1, 2, 3].includes(draft.level) ||
    !Number.isFinite(speed) ||
    (draft.speedMode === "custom" && (speed <= 0 || speed > maxSpeedKmh))
  )
    return null;
  return {
    name,
    description: draft.description.trim(),
    level: draft.level,
    speed_limit_kmh: speed,
  };
}

type Props = {
  value: PlanDraft;
  onChange: (value: PlanDraft) => void;
  disabled?: boolean;
  showIdentity?: boolean;
};

const inputClass =
  cn(fieldClass({ size: 'md', fullWidth: true }));

export function DegradedPlanForm({
  value,
  onChange,
  disabled,
  showIdentity = true,
}: Props) {
  const { t } = useTranslation();
  const patch = (next: Partial<PlanDraft>) => onChange({ ...value, ...next });
  const maxSpeedKmh = useVehicleMaxSpeedKmh();
  return (
    <div className="space-y-4">
      {showIdentity ? (
        <>
          <label className="block text-body-s text-text-secondary">
            <span className="mb-1.5 block">
              <b className="text-status-error-emphasis">*</b>{t("degradedOp.planNameLabel")}
            </span>
            <input
              autoFocus
              maxLength={200}
              disabled={disabled}
              value={value.name}
              onChange={(event) => patch({ name: event.target.value })}
              className={inputClass}
              placeholder={t("degradedOp.pleaseEnter")}
            />
          </label>
          <label className="block text-body-s text-text-secondary">
            <span className="mb-1.5 block">{t("degradedOp.planDescLabel")}</span>
            <textarea
              disabled={disabled}
              value={value.description}
              onChange={(event) => patch({ description: event.target.value })}
              className={`${inputClass} min-h-24 resize-y`}
              placeholder={t("degradedOp.pleaseEnter")}
            />
          </label>
        </>
      ) : null}
      <label className="block text-body-s text-text-secondary">
        <span className="mb-1.5 block">
          <b className="text-status-error-emphasis">*</b>{t("degradedOp.planLevelLabel")}
        </span>
        <SiteSelect
          disabled={disabled}
          value={value.level}
          onChange={(event) =>
            patch({ level: Number(event.target.value) as 1 | 2 | 3 })
          }
          className={inputClass}
        >
          <option value={1}>{t("degradedOp.levelN", { level: 1 })}</option>
          <option value={2}>{t("degradedOp.levelN", { level: 2 })}</option>
          <option value={3}>{t("degradedOp.levelN", { level: 3 })}</option>
        </SiteSelect>
      </label>
      <fieldset disabled={disabled} className="space-y-3">
        <legend className="mb-1.5 text-body-s text-text-secondary">
          <b className="text-status-error-emphasis">*</b>{t("degradedOp.speedLimit")}
        </legend>
        <div className="flex flex-wrap gap-5 text-body-s text-text-primary">
          <label className="flex cursor-pointer items-center gap-2">
            <Radio name="speed-mode" checked={value.speedMode === "stopped"} onChange={() => patch({ speedMode: "stopped" })} />
            {t("degradedOp.stopped")}
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <Radio name="speed-mode" checked={value.speedMode === "custom"} onChange={() => patch({ speedMode: "custom" })} />
            {t("degradedOp.custom")}
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {[10, 20, 30, 40].filter((speed) => speed <= maxSpeedKmh).map((speed) => (
            <Button hierarchy="subordinate" variant="outlined" className="min-w-16" key={speed} onPress={() =>
                patch({ speedMode: "custom", customSpeed: String(speed) })
              }>{speed}</Button>
          ))}
        </div>
        <InputNumber
          ariaLabel={t("degradedOp.speedValueAria")}
          min={0}
          max={maxSpeedKmh}
          step={0.1}
          unit="km/h"
          disabled={disabled || value.speedMode === "stopped"}
          value={value.speedMode === "stopped" ? 0 : value.customSpeed.trim() === "" ? null : Number(value.customSpeed)}
          onChange={(next) => patch({ customSpeed: next == null ? "" : String(next) })}
        />
        {value.speedMode === "custom" &&
        (!Number.isFinite(Number(value.customSpeed)) ||
          Number(value.customSpeed) <= 0 ||
          Number(value.customSpeed) > maxSpeedKmh) ? (
          <p className="text-body-xs text-status-error-emphasis">
            {t("degradedOp.customSpeedHint", { max: maxSpeedKmh })}
          </p>
        ) : null}
      </fieldset>
    </div>
  );
}

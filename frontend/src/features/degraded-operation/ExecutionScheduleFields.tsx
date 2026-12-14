import { Clock, Clock3 } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "../../i18n";
import { AnchoredPopover } from "../../lib/AnchoredPopover";
import { TimePickerPanel } from "../time-templates/components/TimeOfDayPicker";
import type { ExecutionSchedule } from "./api";
import { Button } from '../../components/ui';

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function parseHm(value: string | undefined): { hour: number; minute: number } | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec((value ?? "").trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour <= 23 && minute <= 59 ? { hour, minute } : null;
}

function ScheduledTimeField({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [hour, setHour] = useState(0);
  const [minute, setMinute] = useState(0);
  const openPanel = () => {
    const parsed = parseHm(value);
    setHour(parsed?.hour ?? 0);
    setMinute(parsed?.minute ?? 0);
    setOpen(true);
  };
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("degradedOp.scheduledStartAria")}
        onClick={() => (open ? setOpen(false) : openPanel())}
        className={`flex w-full items-center rounded-xl bg-surface-secondary px-4 py-3 text-left tabular-nums outline-none focus:ring-1 focus:ring-border-theme disabled:opacity-50 ${
          open ? "ring-1 ring-border-theme" : ""
        } ${value ? "text-text-primary" : "text-text-tertiary"}`}
      >
        {value || "--:--"}
        <Clock className="ml-auto size-4 text-text-tertiary" aria-hidden />
      </button>
      <AnchoredPopover
        open={open}
        anchorRef={triggerRef}
        onClose={() => setOpen(false)}
        align="start"
        offset={8}
        role="dialog"
        ariaLabel={t("degradedOp.selectScheduledTimeAria")}
      >
        <TimePickerPanel
          hour={hour}
          minute={minute}
          second={0}
          showSeconds={false}
          onHourChange={setHour}
          onMinuteChange={setMinute}
          onConfirm={() => {
            onChange(`${pad2(hour)}:${pad2(minute)}`);
            setOpen(false);
            triggerRef.current?.focus();
          }}
        />
      </AnchoredPopover>
    </>
  );
}

export const immediateSchedule = (): ExecutionSchedule => ({
  schedule_mode: "immediate",
  time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Taipei",
});

export function ExecutionScheduleFields({
  value,
  onChange,
  disabled,
}: {
  value: ExecutionSchedule;
  onChange: (value: ExecutionSchedule) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const scheduled = value.schedule_mode === "scheduled";
  return (
    <section className="rounded-2xl border border-border-quaternary p-4 text-body-s text-text-primary">
      <div className="flex flex-wrap items-center gap-3">
        <Clock3 className="size-5 text-text-tertiary" />
        <span>{t("degradedOp.execTimeLabel")}</span>
        {!scheduled ? <span className="text-body-m">{t("degradedOp.immediateExec")}</span> : null}
        <Button
          variant="text"
          className="ml-auto"
          disabled={disabled}
          onPress={() =>
            onChange(
              scheduled
                ? immediateSchedule()
                : { ...value, schedule_mode: "scheduled", scheduled_time: "" },
            )
          }
        >
          {scheduled ? t("degradedOp.cancelAdjustSchedule") : t("degradedOp.adjustExecTime")}
        </Button>
      </div>
      {scheduled ? (
        <div className="mt-4 block">
          <ScheduledTimeField
            value={value.scheduled_time ?? ""}
            onChange={(scheduled_time) => onChange({ ...value, scheduled_time })}
            disabled={disabled}
          />
          <span className="mt-2 block text-body-xs text-text-quaternary">
            {t("degradedOp.operatingClockHint")}
          </span>
        </div>
      ) : null}
    </section>
  );
}

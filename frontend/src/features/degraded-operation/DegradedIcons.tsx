import { useTranslation } from "react-i18next";
import "../../i18n";

const ICONS = {
  speed: "speed_limit.svg",
  capacity: "capacity-loss.svg",
  shifts: "affect-shifts.svg",
} as const;

export type DegradedIconName = keyof typeof ICONS;

export function degradedIconUrl(name: DegradedIconName): string {
  return `/dowgrade-operation-icons/${ICONS[name]}`;
}

export function DegradedIcon({
  name,
  className = "size-6",
}: {
  name: DegradedIconName;
  className?: string;
}) {
  return (
    <img
      src={degradedIconUrl(name)}
      alt=""
      aria-hidden
      draggable={false}
      className={`shrink-0 object-contain ${className}`}
    />
  );
}

export function ImpactMetrics({
  speedLimitKmh,
  className = "",
}: {
  speedLimitKmh: number | null;
  className?: string;
}) {
  const { t } = useTranslation();
  const cell = (
    icon: DegradedIconName,
    label: string,
    value: string,
    unit?: string,
  ) => (
    <div className="flex min-w-0 items-start gap-2">
      <DegradedIcon name={icon} className="mt-0.5 size-6" />
      <div className="min-w-0">
        <span className="block text-body-s text-text-tertiary">{label}</span>
        <b className="text-headline-3 font-normal text-text-primary">{value}</b>
        {unit ? <small className="ml-1 text-body-xs text-text-tertiary">{unit}</small> : null}
      </div>
    </div>
  );
  return (
    <div
      className={`grid grid-cols-3 gap-2 rounded-xl bg-surface-secondary p-4 ${className}`}
    >
      {cell(
        "speed",
        t("degradedOp.speedLimit"),
        speedLimitKmh == null ? "—" : String(speedLimitKmh),
        "km/h",
      )}
      {cell("capacity", t("degradedOp.capacityLoss"), "—", "%")}
      {cell("shifts", t("degradedOp.affectedTrips"), "—")}
    </div>
  );
}

import i18n from "../../i18n";
import type { ReplayVehicleModelSnapshot } from "./ReplayMapLayer";

/** 回放的車輛外觀不是當時完整快照時，要在畫面上說清楚 */
export function replayVehicleModelNotice(
  vehicleModel: ReplayVehicleModelSnapshot | null,
): string | null {
  if (!vehicleModel) return i18n.t("replayCore.modelNotice.noSnapshot");
  if (vehicleModel.missingDefinitionKey)
    return i18n.t("replayCore.modelNotice.missingDef", { key: vehicleModel.missingDefinitionKey });
  if (vehicleModel.source === "none") return i18n.t("replayCore.modelNotice.noneConfigured");
  return null;
}

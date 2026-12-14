import i18n from "../../i18n";
import { enFleetMap } from "../../i18n/locales/sections/fleetMap.en";
import { zhFleetMap } from "../../i18n/locales/sections/fleetMap.zh";

function activeReplayCore() {
  return i18n.language?.startsWith("en") ? enFleetMap.replayCore : zhFleetMap.replayCore;
}

export function gapReasonLabel(reason: string): string {
  const key = `replayCore.gapReason.${reason}`;
  if (i18n.exists(key)) return i18n.t(key);
  const table = activeReplayCore().gapReason as Record<string, string>;
  return table[reason] ?? reason;
}

export function streamLabel(stream: string): string {
  const key = `replayCore.stream.${stream}`;
  if (i18n.exists(key)) return i18n.t(key);
  const table = activeReplayCore().stream as Record<string, string>;
  return table[stream] ?? stream;
}

export function sourceLabel(source: string): string {
  const key = `replayCore.source.${source}`;
  if (i18n.exists(key)) return i18n.t(key);
  const table = activeReplayCore().source as Record<string, string>;
  return table[source] ?? source;
}

function makeDynamicRecord(
  keysSource: Record<string, string>,
  lookup: (key: string) => string | undefined,
): Record<string, string> {
  const target: Record<string, string> = {};
  for (const k of Object.keys(keysSource)) target[k] = "";
  return new Proxy(target, {
    get(_t, prop) {
      if (typeof prop !== "string") return undefined;
      return prop in keysSource ? lookup(prop) : undefined;
    },
  });
}

/** Dynamic locale-aware lookup maps (evaluated on property read, never at module load) */
export const GAP_REASON: Record<string, string> = makeDynamicRecord(
  zhFleetMap.replayCore.gapReason,
  gapReasonLabel,
);

export const STREAM_LABEL: Record<string, string> = makeDynamicRecord(
  zhFleetMap.replayCore.stream,
  streamLabel,
);

export const SOURCE_LABEL: Record<string, string> = makeDynamicRecord(
  zhFleetMap.replayCore.source,
  sourceLabel,
);

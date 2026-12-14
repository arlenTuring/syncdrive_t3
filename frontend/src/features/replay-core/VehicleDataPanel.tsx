import { SiteSelect } from '../../components/SiteSelect';
import { ChevronRight, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ReplayCursor } from "./cursor";
import { categoryLabel } from "./fieldLabels";
import type { HiddenVehicle, ReplayState } from "./replayState";
import { formatClockMs, formatDateTime } from "./time";
import {
  buildPanelSections,
  countLeaves,
  filterNodes,
  streamStatuses,
  type FieldNode,
} from "./vehiclePanelModel";
import { IconButton, fieldClass, cn } from '../../components/ui';

export type RelatedRecords = {
  events: Array<Record<string, unknown> & { at: number | null }>;
  commands: Array<Record<string, unknown> & { sent_at: number | null; acked_at: number | null; is_acked: boolean }>;
};

/**
 * 選取車輛的資料面板（一般運行紀錄、歷史降級共用）。
 *
 * 顯示游標當下這台車每個串流最後保存的那一筆，全部欄位攤開分類；巢狀物件可展開、陣列逐項列出，
 * 對照不到中文的欄位照原始路徑顯示。缺少、null、空值、0、false 分開呈現。只讀保存的歷史資料。
 */
export function VehicleDataPanel({
  vehicleCode,
  vehicles,
  investigated,
  state,
  cursor,
  staleAfterMs,
  healthKeepaliveMs,
  hidden,
  onSelect,
  onClose,
  loadRelated,
  timelineLabel,
}: {
  vehicleCode: string;
  /**
   * 兩種用法：
   * - 給 onSelect＋vehicles：可以在面板上切車（歷史降級播放器）
   * - 給 investigated：固定調查載具，唯讀顯示，面板上沒有任何切車的方式（運行管理紀錄）
   */
  vehicles?: readonly string[];
  investigated?: { displayName: string; vehicleCode: string };
  state: ReplayState | null;
  cursor: ReplayCursor | null;
  staleAfterMs: number;
  healthKeepaliveMs?: number;
  hidden: readonly HiddenVehicle[];
  onSelect?: (code: string) => void;
  onClose?: () => void;
  /** 截至游標的事件與指令紀錄（有權限的頁面才提供） */
  loadRelated?: (vehicle: string, to: number, signal: AbortSignal) => Promise<RelatedRecords>;
  timelineLabel?: string;
}) {
  const { t, i18n } = useTranslation();
  const effectiveTimelineLabel = timelineLabel ?? t("replayCore.panel.defaultTimelineLabel");
  const [query, setQuery] = useState("");
  const cursorT = cursor?.t ?? null;
  const hiddenReason = hidden.find((item) => item.code === vehicleCode)?.reason ?? null;
  const statuses = useMemo(
    () => streamStatuses(state, vehicleCode, cursorT, staleAfterMs, { healthKeepaliveMs, hiddenReason }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute labels on locale switch
    [cursorT, healthKeepaliveMs, hiddenReason, i18n.language, staleAfterMs, state, vehicleCode],
  );
  const sections = useMemo(
    () => buildPanelSections(state, vehicleCode),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recompute field/enum labels on locale switch
    [i18n.language, state, vehicleCode],
  );
  const filtered = useMemo(
    () => sections.map((section) => ({ ...section, nodes: filterNodes(section.nodes, query) })),
    [query, sections],
  );
  const related = useRelated(loadRelated, vehicleCode, cursorT);
  const options = useMemo(
    () => [...new Set([vehicleCode, ...(vehicles ?? []), ...hidden.map((item) => item.code)])].sort(),
    [hidden, vehicleCode, vehicles],
  );
  const searching = query.trim() !== "";

  return (
    <div className="flex min-h-0 flex-1 flex-col text-body-s" aria-label={t("replayCore.panel.ariaLabel", { code: vehicleCode })}>
      <div className="flex items-center gap-2 border-b border-border-quaternary px-3 py-2">
        {onSelect && !investigated ? (
          <>
            <label className="sr-only" htmlFor="replay-vehicle-select">
              {t("replayCore.panel.selectVehicle")}
            </label>
            <SiteSelect
              id="replay-vehicle-select"
              value={vehicleCode}
              onChange={(event) => onSelect(event.target.value)}
              size="sm"
              className="min-w-0 flex-1 font-mono"
            >
              {options.map((code) => (
                <option key={code} value={code}>
                  {code}
                  {hidden.some((item) => item.code === code) ? t("replayCore.panel.hiddenOnMapSuffix") : ""}
                </option>
              ))}
            </SiteSelect>
          </>
        ) : (
          <p className="min-w-0 flex-1 truncate" data-testid="investigated-vehicle">
            <span className="text-text-tertiary">{t("replayCore.panel.investigatedPrefix")}</span>
            <span className="text-text-primary">{investigated?.displayName ?? vehicleCode}</span>
            {investigated && investigated.displayName !== investigated.vehicleCode ? (
              <span className="ml-1.5 font-mono text-body-xs text-text-quaternary">{investigated.vehicleCode}</span>
            ) : null}
          </p>
        )}
        {onClose ? (
          <IconButton label={t("replayCore.panel.closeAria")} size="small" hierarchy="subordinate" variant="standard" icon={<X />} onPress={onClose} />
        ) : null}
      </div>
      <div className="relative border-b border-border-quaternary px-3 py-2">
        <Search className="pointer-events-none absolute top-1/2 left-5 size-4 -translate-y-1/2 text-text-quaternary" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("replayCore.panel.searchPlaceholder")}
          aria-label={t("replayCore.panel.searchAria")}
          className={cn(fieldClass({ size: 'md', fullWidth: true }), 'pr-2 pl-8')}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        <section aria-label={t("replayCore.panel.streamTimesAria")} className="mb-3 space-y-1.5">
          {statuses.map((status) => (
            <div
              key={status.stream}
              className={`rounded-lg border px-2.5 py-1.5 text-body-xs ${
                !status.frame ? "border-border-quaternary text-text-quaternary" : status.stale ? "border-status-warning-light bg-status-warning-light" : "border-border-quaternary"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="font-medium text-text-primary">{status.label}</span>
                {status.frame ? (
                  status.stale ? (
                    <span className="rounded bg-status-warning-light px-1.5 text-status-warning">{t("replayCore.panel.stale")}</span>
                  ) : (
                    <span className="rounded bg-status-success-light px-1.5 text-status-success">{t("replayCore.panel.valid")}</span>
                  )
                ) : (
                  <span className="rounded bg-surface-secondary px-1.5">{t("replayCore.panel.noData")}</span>
                )}
                {status.ageMs != null ? <span className="ml-auto text-text-quaternary">{t("replayCore.panel.secondsAgo", { sec: (status.ageMs / 1000).toFixed(1) })}</span> : null}
              </div>
              {status.frame ? (
                <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 text-text-tertiary">
                  <dt>{t("replayCore.panel.receivedAt")}</dt>
                  <dd className="font-mono">{formatDateTime(status.frame.received_at)}.{String(status.frame.received_at % 1000).padStart(3, "0")}</dd>
                  <dt>{t("replayCore.panel.vehicleTime")}</dt>
                  <dd className="font-mono">
                    {status.frame.vehicle_ts != null ? `${formatClockMs(status.frame.vehicle_ts)}` : t("replayCore.panel.missingTimestamp")}
                  </dd>
                  <dt>{t("replayCore.panel.operatingTime")}</dt>
                  <dd className="font-mono">{status.frame.operating_at != null ? formatClockMs(status.frame.operating_at) : "—"}</dd>
                  <dt>{t("replayCore.panel.seq")}</dt>
                  <dd className="font-mono">{status.frame.seq}</dd>
                </dl>
              ) : null}
              {status.stream === "health" && status.frame && healthKeepaliveMs ? (
                <p className="mt-1 text-text-quaternary">{t("replayCore.panel.healthKeepaliveNote", { seconds: Math.round(healthKeepaliveMs / 1000) })}</p>
              ) : null}
              {status.note ? <p className={`mt-1 ${status.stale ? "text-status-warning" : "text-text-quaternary"}`}>{status.note}</p> : null}
            </div>
          ))}
          <p className="text-body-xs text-text-disabled">{t("replayCore.panel.timelineNote", { label: effectiveTimelineLabel })}</p>
        </section>
        {filtered.map((section) => {
          const relatedHere = section.category === "events" && related ? related : null;
          const count = countLeaves(section.nodes);
          if (searching && count === 0) return null;
          return (
            <details key={section.category} open className="group mb-2 rounded-lg border border-border-quaternary">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-2 select-none">
                <ChevronRight className="size-4 text-text-quaternary transition group-open:rotate-90" />
                <span className="text-text-primary">{categoryLabel(section.category)}</span>
                <span className="ml-auto text-body-xs text-text-quaternary">{t("replayCore.panel.fieldCount", { count })}</span>
              </summary>
              <div className="border-t border-border-quaternary px-2 py-1.5">
                {section.nodes.length === 0 && !relatedHere ? (
                  <p className="px-1 py-1 text-body-xs text-text-quaternary">{t("replayCore.panel.emptyCategory")}</p>
                ) : (
                  <ul className="space-y-0.5">
                    {section.nodes.map((node) => (
                      <FieldItem key={node.id} node={node} depth={0} expand={searching} />
                    ))}
                  </ul>
                )}
                {section.category === "events" ? <RelatedList state={related} vehicle={vehicleCode} cursorT={cursorT} enabled={!!loadRelated} /> : null}
              </div>
            </details>
          );
        })}
      </div>
    </div>
  );
}

function FieldItem({ node, depth, expand }: { node: FieldNode; depth: number; expand: boolean }) {
  const { t } = useTranslation();
  const name = (
    <span className="min-w-0">
      {node.label ? (
        <span className="text-text-primary">{node.label}</span>
      ) : (
        <span className="rounded bg-surface-secondary px-1 text-body-xs text-status-warning">{t("replayCore.panel.noLabelBadge")}</span>
      )}
      <span className="ml-1.5 font-mono text-body-xs break-all text-text-quaternary">{node.path}</span>
    </span>
  );
  if (node.children.length) {
    return (
      <li>
        <details open={expand || depth < 1} className="group/field">
          <summary className="flex cursor-pointer list-none items-start gap-1 rounded px-1 py-0.5 hover:bg-link-standard">
            <ChevronRight className="mt-0.5 size-3.5 shrink-0 text-text-quaternary transition group-open/field:rotate-90" />
            {name}
            <span className="ml-auto shrink-0 pl-2 text-body-xs text-text-quaternary">
              {node.kind === "array"
                ? t("replayCore.panel.arrayCount", { count: node.children.length })
                : t("replayCore.panel.objectCount", { count: node.children.length })}
            </span>
          </summary>
          <ul className="ml-3 border-l border-border-quaternary pl-2">
            {node.children.map((child) => (
              <FieldItem key={child.id} node={child} depth={depth + 1} expand={expand} />
            ))}
          </ul>
        </details>
      </li>
    );
  }
  return (
    <li className="flex items-start gap-2 rounded px-1 py-0.5 pl-5 hover:bg-link-standard">
      {name}
      <span className="ml-auto shrink-0 pl-2 text-right">
        <FieldValue node={node} />
      </span>
    </li>
  );
}

function FieldValue({ node }: { node: FieldNode }) {
  const { t } = useTranslation();
  switch (node.kind) {
    case "missing":
      return <span className="text-status-warning">{t("replayCore.panel.missingValue")}</span>;
    case "null":
      return <span className="font-mono text-text-tertiary">{t("replayCore.panel.nullValue")}</span>;
    case "empty-string":
      return <span className="font-mono text-text-tertiary">{t("replayCore.panel.emptyString")}</span>;
    case "empty-array":
      return <span className="font-mono text-text-tertiary">{t("replayCore.panel.emptyArray")}</span>;
    case "empty-object":
      return <span className="font-mono text-text-tertiary">{t("replayCore.panel.emptyObject")}</span>;
    case "boolean":
      return (
        <span className="font-mono text-text-primary">
          {String(node.value)}
          <span className="text-text-quaternary">{t("replayCore.panel.enumParen", { text: node.value ? t("replayCore.panel.boolTrue") : t("replayCore.panel.boolFalse") })}</span>
        </span>
      );
    case "number": {
      const value = node.value as number;
      if (node.unit === "Unix ms")
        return (
          <span className="font-mono text-text-primary">
            {value}
            <span className="block text-body-xs text-text-quaternary">{formatDateTime(value)}.{String(value % 1000).padStart(3, "0")}</span>
          </span>
        );
      return (
        <span className="font-mono text-text-primary">
          {value}
          {node.unit ? <span className="ml-1 text-text-quaternary">{node.unit}</span> : null}
        </span>
      );
    }
    default:
      return (
        <span className="font-mono break-all text-text-primary">
          {String(node.value)}
          {node.valueText ? <span className="ml-1 text-text-quaternary">{t("replayCore.panel.enumParen", { text: node.valueText })}</span> : null}
          {node.unit ? <span className="ml-1 text-text-quaternary">{node.unit}</span> : null}
        </span>
      );
  }
}

type RelatedState = { key: string; value: RelatedRecords | null; error: string | null } | null;

/** 截至游標的事件與指令：游標停下 400ms 後才查，換車或移動游標時取消前一個請求 */
function useRelated(
  loadRelated: ((vehicle: string, to: number, signal: AbortSignal) => Promise<RelatedRecords>) | undefined,
  vehicle: string,
  cursorT: number | null,
): RelatedState {
  const [result, setResult] = useState<RelatedState>(null);
  const key = `${vehicle}|${cursorT == null ? "" : Math.floor(cursorT / 1000)}`;
  useEffect(() => {
    if (!loadRelated || cursorT == null) return undefined;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void loadRelated(vehicle, cursorT, controller.signal)
        .then((value) => setResult({ key, value, error: null }))
        .catch((reason: Error) => {
          if (!controller.signal.aborted) setResult({ key, value: null, error: reason.message });
        });
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 以秒為單位重查，避免播放時每一幀都打 API
  }, [key, loadRelated]);
  return result?.key.startsWith(`${vehicle}|`) ? result : null;
}

function RelatedList({
  state,
  vehicle,
  cursorT,
  enabled,
}: {
  state: RelatedState;
  vehicle: string;
  cursorT: number | null;
  enabled: boolean;
}) {
  const { t } = useTranslation();
  if (!enabled) {
    return <p className="mt-1 px-1 text-body-xs text-text-quaternary">{t("replayCore.panel.relatedEmbeddedOnly")}</p>;
  }
  if (!state) return <p className="mt-1 px-1 text-body-xs text-text-quaternary">{t("replayCore.panel.relatedLoading", { vehicle })}</p>;
  if (state.error) return <p className="mt-1 px-1 text-body-xs text-status-error-emphasis">{t("replayCore.panel.relatedLoadFailed", { error: state.error })}</p>;
  const events = (state.value?.events ?? []).filter((item) => cursorT == null || (item.at ?? 0) <= cursorT);
  const commands = (state.value?.commands ?? []).filter((item) => cursorT == null || (item.sent_at ?? 0) <= cursorT);
  return (
    <div className="mt-2 space-y-2 border-t border-border-quaternary pt-2 text-body-xs">
      <div>
        <h4 className="mb-1 text-text-secondary">{t("replayCore.panel.eventsHeading")}</h4>
        {events.length === 0 ? (
          <p className="text-text-quaternary">{t("replayCore.panel.eventsEmpty")}</p>
        ) : (
          <ul className="space-y-1">
            {events.map((item, index) => (
              <li key={String(item.event_id ?? index)} className="rounded bg-surface-primary px-2 py-1">
                <span className="font-mono text-text-tertiary">{item.at != null ? formatClockMs(item.at) : "—"}</span>{" "}
                <span className="text-text-primary">{String(item.event_code ?? "")}</span>{" "}
                <span className="text-text-quaternary">{String(item.severity ?? "")}</span>
                {item.display_message ? <p className="text-text-tertiary">{String(item.display_message)}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div>
        <h4 className="mb-1 text-text-secondary">{t("replayCore.panel.commandsHeading")}</h4>
        {commands.length === 0 ? (
          <p className="text-text-quaternary">{t("replayCore.panel.commandsEmpty")}</p>
        ) : (
          <ul className="space-y-1">
            {commands.map((item, index) => {
              // 回應時刻晚於游標的：游標當下還沒回應（游標往回移時，舊的查詢結果也照這個規則顯示）
              const acked = item.is_acked && item.acked_at != null && cursorT != null && item.acked_at <= cursorT;
              return (
                <li key={String(item.command_id ?? index)} className="rounded bg-surface-primary px-2 py-1">
                  <span className="font-mono text-text-tertiary">{item.sent_at != null ? formatClockMs(item.sent_at) : "—"}</span>{" "}
                  <span className="text-text-primary">{String(item.action ?? "")}</span>{" "}
                  <span className={acked ? "text-status-success" : "text-status-warning"}>
                    {acked ? t("replayCore.panel.commandAcked", { time: formatClockMs(item.acked_at!) }) : t("replayCore.panel.commandUnacked")}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

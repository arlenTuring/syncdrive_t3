import { AlertTriangle, PanelRightOpen, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { fetchActiveMapId } from "../degraded-operation/api";
import { MapViewport } from "../degraded-operation/MapViewport";
import { fetchPublishedMapDocument } from "../map-editor/api/mapLibraryApi";
import { investigatedPositionReason, mergeDisplayState } from "../replay-core/investigation";
import { PlaybackControls } from "../replay-core/PlaybackControls";
import { gapReasonLabel } from "../replay-core/replayLabels";
import { ReplayMapLayer, type ReplayVehicleModelSnapshot } from "../replay-core/ReplayMapLayer";
import { gapAt, typicalTelemetryInterval, visibleVehicles, type TimelineGap } from "../replay-core/replayState";
import { formatDateTime } from "../replay-core/time";
import { useBackgroundState, type BackgroundSource } from "../replay-core/useBackgroundState";
import { useReplayPlayer } from "../replay-core/useReplayPlayer";
import { VehicleDataPanel } from "../replay-core/VehicleDataPanel";
import { fetchHistoryMap, fetchVehicleRelated, type Coverage, type InvestigatedVehicle, type VehicleRecords } from "./api";
import { historySource, type Window } from "./historySource";
import { QueryPanel } from "./QueryPanel";
import { appliedVehicle, type Resolved } from "./queryConditions";
import { Button, IconButton, Tabs } from '../../components/ui';

/**
 * 載具管理模組 → 運行管理紀錄：固定一台調查載具，回放它在指定期間（或某次班次執行）的歷史。
 *
 * - 調查載具只來自「已套用的查詢條件」：面板、逐幀序列、高亮都以它為準；換車只能重新查詢。
 * - 逐幀只走調查載具自己的紀錄（後端依車篩選後分頁），其他車再怎麼更新都不增加幀數。
 * - 地圖保留背景車隊：以調查游標另外重建，不讀游標之後的資料，也不進入調查序列。
 * - 整頁唯讀：不改營運時鐘、不送 MQTT、不寫訂單、不注入即時 Hub；沒錄到的標「未錄製」。
 */
export function RunHistoryPage() {
  const { t } = useTranslation();
  const [resolved, setResolved] = useState<Resolved | null>(null);
  const [tab, setTab] = useState<"query" | "vehicle">("query");
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [panelSlot, setPanelSlot] = useState<HTMLDivElement | null>(null);
  const investigated = appliedVehicle(resolved);

  const onResolved = useCallback((value: Resolved | null) => setResolved(value), []);

  return (
    <div className="relative grid h-full min-h-0 grid-cols-1 xl:grid-cols-[minmax(0,1.7fr)_minmax(380px,1fr)]">
      <section className="relative flex min-h-[420px] min-w-0 flex-col p-4 xl:min-h-0 xl:border-r xl:border-border-quaternary">
        <Button
          hierarchy="subordinate"
          variant="tonal"
          className="absolute top-4 right-4 z-20 xl:hidden"
          leadingIcon={<PanelRightOpen />}
          onPress={() => setDrawerOpen(true)}
        >
          {t("vehicleRunHistory.drawerToggle")}
        </Button>
        {/* 以查詢 id（含調查載具）為 key：換一次查詢就整個重建，舊播放、請求、緩衝、游標一起丟掉 */}
        <ReplayStage key={resolved?.id ?? "none"} resolved={resolved} panelSlot={panelSlot} />
      </section>
      {/* 右側：窄螢幕時是抽屜；查詢表單不隨查詢重建（待查詢條件保留） */}
      <aside
        className={`fixed inset-y-0 right-0 z-40 flex w-[min(420px,92vw)] flex-col border-l border-border-quaternary bg-surface-primary shadow-2xl transition-transform xl:static xl:z-auto xl:min-h-0 xl:w-auto xl:translate-x-0 xl:shadow-none ${
          drawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
        aria-label={t("vehicleRunHistory.asideAria")}
      >
        <div className="flex shrink-0 items-center border-b border-border-quaternary px-3">
          <Tabs
            idBase="run-history"
            panelPerTab
            className="-mb-px"
            value={tab}
            onChange={setTab}
            items={(
              [
                ["query", t("vehicleRunHistory.tabQuery")],
                ["vehicle", t("vehicleRunHistory.tabVehicle")],
              ] as const
            ).map(([id, label]) => ({
              id,
              label: (
                <>
                  {label}
                  {id === "vehicle" && investigated ? <span className="ml-1.5 text-body-xs text-status-warning">{investigated.display_name}</span> : null}
                </>
              ),
            }))}
          />
          <IconButton label={t("vehicleRunHistory.collapse")} size="small" hierarchy="subordinate" variant="standard" className="ml-auto xl:hidden" icon={<X />} onPress={() => setDrawerOpen(false)} />
        </div>
        <div role="tabpanel" id="run-history-panel-query" aria-labelledby="run-history-tab-query" className={`min-h-0 flex-1 flex-col ${tab === "query" ? "flex" : "hidden"}`}>
          <QueryPanel resolved={resolved} onResolved={onResolved} />
        </div>
        <div role="tabpanel" id="run-history-panel-vehicle" aria-labelledby="run-history-tab-vehicle" ref={setPanelSlot} className={`min-h-0 flex-1 flex-col ${tab === "vehicle" ? "flex" : "hidden"}`} />
      </aside>
    </div>
  );
}

function replayWindow(resolved: Resolved | null): Window | null {
  if (!resolved) return null;
  const window_ = resolved.value.window;
  if (!window_) return null;
  return { from: window_.from_real, to: window_.to_real, ongoing: window_.ongoing };
}

function coverageOf(resolved: Resolved | null): Coverage | null {
  if (!resolved) return null;
  return resolved.kind === "range" ? resolved.value.coverage : (resolved.value.coverage ?? null);
}

function recordsOf(resolved: Resolved | null): VehicleRecords | null {
  if (!resolved) return null;
  return resolved.kind === "range" ? resolved.value.vehicle_records : (resolved.value.vehicle_records ?? null);
}

const ONE = new Set<string>();

/** 也給事件回放共用（固定一台載具、固定時間窗） */
export function ReplayStage({
  resolved,
  panelSlot,
  onClock,
}: {
  resolved: Resolved | null;
  panelSlot: HTMLElement | null;
  /** 選用：回報回放時間游標（事件回放的影像用同一時間軸對齊） */
  onClock?: (clock: { t: number | null; playing: boolean; speed: number }) => void;
}) {
  const { t, i18n } = useTranslation();
  const vehicle = appliedVehicle(resolved);
  const window_ = useMemo(() => replayWindow(resolved), [resolved]);
  const coverage = coverageOf(resolved);
  const records = recordsOf(resolved);
  // 實際車輛幀是最終依據。即使舊資料缺少錄製區段 metadata，也不能擋掉資料庫裡確實存在的幀。
  const nothingRecorded = coverage?.state === "none" && (records == null || records.count === 0);
  // 調查載具在範圍內沒有任何紀錄：沒有可逐幀的資料，不建立播放器，不拿其他車的資料充數
  const noVehicleRecords = records != null && records.count === 0;
  const playable = !!resolved && !!vehicle && !!window_ && !nothingRecorded && !noVehicleRecords;
  const source = useMemo(
    () => (playable ? historySource(resolved!.id, vehicle!, "vehicle", window_!) : null),
    [playable, resolved, vehicle, window_],
  );
  const backgroundSource = useMemo<BackgroundSource | null>(
    () => (playable ? historySource(resolved!.id, vehicle!, "background", window_!) : null),
    [playable, resolved, vehicle, window_],
  );
  const player = useReplayPlayer(source);
  const cursorT = player.cursor?.t ?? null;
  useEffect(() => {
    onClock?.({ t: cursorT, playing: player.playing, speed: player.speed });
  }, [onClock, cursorT, player.playing, player.speed]);
  const background = useBackgroundState(backgroundSource, player.cursor);
  const gaps = useMemo<TimelineGap[]>(
    () => (coverage?.gaps ?? []).map((gap) => ({ from: gap.from_real, to: gap.to_real, reason: gap.reason, count: gap.count })),
    [coverage],
  );
  const staleAfterMs = resolved?.value.stale_after_ms ?? 5_000;
  const at = player.cursor?.t ?? null;
  const code = vehicle?.vehicle_code ?? "";
  const only = useMemo(() => (code ? new Set([code]) : ONE), [code]);
  // 時間軸就是後端收到時間：過期一律跟游標比，不跟「其他資料收到得多晚」比
  const investigatedVisible = useMemo(
    () => (player.state && at != null ? visibleVehicles(player.state, at, gaps, staleAfterMs, { referenceAt: at, only }) : { vehicles: [], hidden: [] }),
    [at, gaps, only, player.state, staleAfterMs],
  );
  const backgroundVisible = useMemo(
    () => (background.state && at != null ? visibleVehicles(background.state, at, gaps, staleAfterMs, { referenceAt: at, exclude: only }) : { vehicles: [], hidden: [] }),
    [at, background.state, gaps, only, staleAfterMs],
  );
  const displayState = useMemo(() => mergeDisplayState(player.state, background.state, code), [background.state, code, player.state]);
  const mapVehicles = useMemo(
    () => [...backgroundVisible.vehicles, ...investigatedVisible.vehicles],
    [backgroundVisible.vehicles, investigatedVisible.vehicles],
  );
  const interval = useMemo(() => typicalTelemetryInterval(player.frames), [player.frames]);
  const tweenMs = interval ? Math.min(2_000, Math.max(0, interval / player.speed)) : 1_000;
  const inGap = at != null ? gapAt(gaps, at) : null;
  const position = investigatedPositionReason(
    player.state,
    code,
    investigatedVisible.vehicles.length > 0,
    investigatedVisible.hidden[0]?.reason ?? null,
  );

  // 當時的地圖與車輛模型：游標當下最後一筆版本紀錄（背景跟著游標；還沒載入時用起點快照附的參照）
  const mapFrame = displayState?.byKey.get("map|active") ?? null;
  const modelFrame = displayState?.byKey.get("model|active") ?? null;
  const mapHash = typeof mapFrame?.payload.map_hash === "string" ? mapFrame.payload.map_hash : null;
  const mapId = typeof mapFrame?.payload.map_id === "string" ? mapFrame.payload.map_id : null;
  const vehicleModel = (modelFrame?.payload.snapshot ?? null) as ReplayVehicleModelSnapshot | null;
  const loadMap = useCallback(
    async (signal: AbortSignal) => {
      if (mapHash) return fetchHistoryMap(mapHash, signal);
      // 沒有錄到當時的地圖版本：暫用目前啟用的地圖，畫面上標示
      const activeId = await fetchActiveMapId();
      const document = await fetchPublishedMapDocument(activeId);
      if (!document) throw new Error(t("vehicleRunHistory.noMapError"));
      return { map_id: activeId, document };
    },
    [mapHash, t],
  );
  const vehicleId = vehicle?.id ?? null;
  const loadRelated = useCallback(
    (_code: string, to: number, signal: AbortSignal) =>
      fetchVehicleRelated({ vehicleId: vehicleId!, from: window_?.from ?? to, to }, signal),
    [vehicleId, window_?.from],
  );

  const shiftStateText =
    resolved?.kind === "shift"
      ? (i18n.language.startsWith("en")
          ? t(`vehicleRunHistory.shiftState.${resolved.value.state}`, { defaultValue: resolved.value.state_label })
          : resolved.value.state_label)
      : null;

  let body: React.ReactNode;
  if (!resolved) {
    body = <StageMessage>{t("vehicleRunHistory.stageIdle")}</StageMessage>;
  } else if (!vehicle) {
    body = <StageMessage tone="warn">{shiftStateText ?? t("vehicleRunHistory.vehicleNotFixed")}</StageMessage>;
  } else if (!window_) {
    body = <StageMessage tone="warn">{shiftStateText ?? t("vehicleRunHistory.noReplayRange")}</StageMessage>;
  } else if (nothingRecorded) {
    body = <StageMessage tone="warn">{t("vehicleRunHistory.nothingRecorded")}</StageMessage>;
  } else if (noVehicleRecords) {
    body = (
      <StageMessage tone="warn">
        {t("vehicleRunHistory.noVehicleRecords", { name: vehicle.display_name, code: vehicle.vehicle_code })}
        {records?.last_before_real != null
          ? t("vehicleRunHistory.lastBeforeSentence", { time: formatDateTime(records.last_before_real) })
          : ""}
      </StageMessage>
    );
  } else if (!player.state) {
    body = (
      <StageMessage>
        {player.error
          ? t("vehicleRunHistory.loadFailedPrefix", { error: player.error })
          : t("vehicleRunHistory.loadingInitial")}
      </StageMessage>
    );
  } else {
    body = (
      <MapViewport storageKey="run-history">
        {/* 沒有點選：點地圖上的任何車都不會換調查對象 */}
        <ReplayMapLayer
          mapKey={mapHash ?? "active-fallback"}
          loadMap={loadMap}
          mapId={mapId}
          vehicleModel={vehicleModel}
          state={displayState}
          vehicles={mapVehicles}
          jumped={player.jumped || !player.playing}
          tweenMs={tweenMs}
          selectedVehicle={code}
          highlight="investigated"
        />
      </MapViewport>
    );
  }

  const panel = vehicle ? (
    <VehicleDataPanel
      vehicleCode={code}
      investigated={{ displayName: vehicle.display_name, vehicleCode: code }}
      state={player.state}
      cursor={player.cursor}
      staleAfterMs={staleAfterMs}
      healthKeepaliveMs={coverage?.health_keepalive_ms}
      hidden={investigatedVisible.hidden}
      loadRelated={source ? loadRelated : undefined}
      timelineLabel={t("vehicleRunHistory.timelineReceivedAt")}
    />
  ) : (
    <div className="flex flex-1 items-center justify-center px-6 text-center text-body-s text-text-quaternary">
      {t("vehicleRunHistory.panelIdle")}
    </div>
  );

  const shift = resolved?.kind === "shift" ? resolved.value : null;
  return (
    <>
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl border border-border-quaternary bg-surface-sub-background max-xl:mt-10">
        {body}
        {source && vehicle ? (
          <div className="pointer-events-none absolute top-3 left-3 z-10 text-body-xs">
            <span
              className="inline-block rounded-lg border border-status-warning bg-black-50 px-3 py-1.5 text-status-warning"
              data-testid="stage-investigated"
              title={
                position.state === "missing"
                  ? t("vehicleRunHistory.missingPosTitle", { reason: position.reason })
                  : undefined
              }
            >
              {t("vehicleRunHistory.investigatedPrefix")}<VehicleName vehicle={vehicle} />
              {position.state === "missing" ? (
                <span className="ml-2 text-status-error-emphasis">
                  {t("vehicleRunHistory.missingPosInline", { reason: position.reason })}
                </span>
              ) : null}
            </span>
          </div>
        ) : null}
        {source && inGap ? (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div
              className={`rounded-2xl px-6 py-4 text-center ${inGap.reason === "not_recorded" ? "bg-surface-primary text-text-primary" : "bg-status-error-light text-status-error-emphasis"}`}
            >
              <div className="flex items-center justify-center gap-2 text-headline-5">
                <AlertTriangle className="size-5" />
                {inGap.reason === "not_recorded"
                  ? t("vehicleRunHistory.notRecordedTitle")
                  : t("vehicleRunHistory.dataGapTitle", { reason: gapReasonLabel(inGap.reason) })}
              </div>
              <p className="mt-1 text-body-xs opacity-80">
                {inGap.from != null ? formatDateTime(inGap.from) : "—"}～{inGap.to != null ? formatDateTime(inGap.to) : "—"}
                {inGap.count ? t("vehicleRunHistory.gapLostCount", { count: inGap.count }) : ""}
                {t("vehicleRunHistory.gapNoInterpolate")}
              </p>
            </div>
          </div>
        ) : null}
      </div>
      <PlaybackControls
        heading={
          vehicle
            ? t("vehicleRunHistory.playbackHeadingWithVehicle", { name: vehicle.display_name })
            : t("vehicleRunHistory.playbackHeading")
        }
        subtitle={shift ? `${shift.trip_code ?? ""}`.trim() || null : null}
        window_={source?.window ?? null}
        player={player}
        gaps={gaps}
        timelineLabel={t("vehicleRunHistory.playbackTimelineLabel")}
        emptyMessage={t("vehicleRunHistory.playbackEmpty")}
      />
      {panelSlot ? createPortal(panel, panelSlot) : null}
    </>
  );
}

/** 名稱與通訊代號相同時只寫一次 */
function VehicleName({ vehicle }: { vehicle: InvestigatedVehicle }) {
  return (
    <>
      {vehicle.display_name}
      {vehicle.display_name !== vehicle.vehicle_code ? <span className="ml-1.5 font-mono opacity-70">{vehicle.vehicle_code}</span> : null}
    </>
  );
}

function StageMessage({ children, tone }: { children: React.ReactNode; tone?: "warn" }) {
  return (
    <div className={`flex h-full items-center justify-center px-6 text-center ${tone === "warn" ? "text-status-warning" : "text-text-tertiary"}`}>
      {children}
    </div>
  );
}

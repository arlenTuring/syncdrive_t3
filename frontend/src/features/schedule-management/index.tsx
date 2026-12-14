import {
  lazy,
  Suspense,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import "../../components/ensureAuthLogsI18n";
import {
  AlertTriangle,
  ClipboardList,
  DoorOpen,
  FileText,
  LayoutDashboard,
  List,
  Map,
  Pentagon,
  Route,
  Repeat,
  GanttChart,
  Send,
  Settings2,
  Wrench,
  Activity,
  ShieldCheck,
  UserRoundCog,
  Volume2,
  ListChecks,
} from "lucide-react";
import { ViewErrorBoundary } from "../../components/ViewErrorBoundary";
import {
  OPEN_VIDEO_HISTORY_EVENT,
  OPEN_VIDEO_RESOURCES_EVENT,
  takeHistoryRequest,
  type HistoryRequest,
} from "../video/history-link";
import { OPEN_SCHEDULED_ORDERS_EVENT } from "../scheduled-orders/open-link";
import { isEventsView, isLogsView } from "./types";
import { useAuth } from "../access-control/AuthContext";
import type { ShellView } from "./types";
import {
  OPEN_VEHICLE_MODELS_EVENT,
  type OpenVehicleModelsDetail,
} from "../../lib/vehicleModelNavigation";
import {
  SIDEBAR_MODULE_GROUPS,
  VIEW_PERMISSIONS,
  permissionSatisfied,
} from "./types";
import { ScheduleModuleSidebar } from "./components/ScheduleModuleSidebar";
import { ShellWorkspaceFrame } from "./components/ShellWorkspaceFrame";
import { AttachModuleDashboardDialog } from "./components/AttachModuleDashboardDialog";
import { useAdminModePreference } from "./utils/adminModePreference";
import { readLastView, writeLastView } from "./utils/lastViewPreference";
import {
  createModuleDashboardPageId,
  moduleDashboardViewId,
  parseModuleDashboardViewId,
  refreshDashboardPlanesCache,
  translateBuiltinModulePageLabel,
  useModuleDashboardPages,
  type ModuleDashboardPage,
} from "./utils/moduleDashboardPages";

const MapEditorApp = lazy(() => import("../map-editor"));
const ShiftRecordsApp = lazy(() => import("../shift-records"));
const TimeTemplatesApp = lazy(() => import("../time-templates"));
const MaintenanceTasksApp = lazy(() => import("../maintenance-tasks"));
const ShiftListApp = lazy(() => import("../shift-list"));
const ShiftDeploymentApp = lazy(() => import("../shift-deployment"));
const DegradedOperationApp = lazy(() => import("../degraded-operation"));
const DispatchSchedulingApp = lazy(() => import("../dispatch-scheduling"));
const VehicleRotationApp = lazy(() => import("../vehicle-rotation"));
const VehicleRunScheduleApp = lazy(() => import("../vehicle-run-schedule"));
const ScheduledOrdersApp = lazy(() => import("../scheduled-orders"));
const OrderRecordsPage = lazy(() => import("../order-records"));
const PsdControlApp = lazy(() => import("../psd-control"));
const VirtualFenceManagementApp = lazy(
  () => import("../virtual-fence-management"),
);
const SystemFoundationApp = lazy(() => import("../system-foundation"));
const AccountManagementPage = lazy(() =>
  import("../access-control/AccountManagementPage").then((module) => ({
    default: module.AccountManagementPage,
  })),
);
const RoleManagementPage = lazy(() =>
  import("../access-control/RoleManagementPage").then((module) => ({
    default: module.RoleManagementPage,
  })),
);
const VehicleRealtimePage = lazy(() =>
  import("../vehicle-realtime/VehicleRealtimePage").then((module) => ({
    default: module.VehicleRealtimePage,
  })),
);
const VehicleRegistryPage = lazy(() =>
  import("../vehicle-registry/VehicleRegistryPage").then((module) => ({
    default: module.VehicleRegistryPage,
  })),
);
const RunHistoryPage = lazy(() =>
  import("../vehicle-run-history/RunHistoryPage").then((module) => ({
    default: module.RunHistoryPage,
  })),
);
const MediaContentPage = lazy(
  () => import("../media-content/MediaContentPage"),
);
const MediaGroupsPage = lazy(() => import("../media-groups/MediaGroupsPage"));
const MediaSchedulesPage = lazy(() =>
  import("../media-schedules/MediaSchedulesPage").then((module) => ({
    default: module.MediaSchedulesPage,
  })),
);
const EventManagementPage = lazy(() =>
  import("../event-management/EventManagementPage").then((module) => ({
    default: module.EventManagementPage,
  })),
);
const HistoryEventsPage = lazy(() =>
  import("../event-management/HistoryEventsPage").then((module) => ({
    default: module.HistoryEventsPage,
  })),
);
const VideoMonitorPage = lazy(() =>
  import("../video/VideoMonitorPage").then((module) => ({
    default: module.VideoMonitorPage,
  })),
);
const VideoResourcesPage = lazy(() =>
  import("../video/VideoResourcesPage").then((module) => ({
    default: module.VideoResourcesPage,
  })),
);
const VideoHistoryPage = lazy(() =>
  import("../video/VideoHistoryPage").then((module) => ({
    default: module.VideoHistoryPage,
  })),
);
const LogPage = lazy(() =>
  import("../log-management/LogPage").then((module) => ({
    default: module.LogPage,
  })),
);
const ModuleDashboardRuntimeView = lazy(() =>
  import("./components/ModuleDashboardRuntimeView").then((module) => ({
    default: module.ModuleDashboardRuntimeView,
  })),
);

function PageLoading() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      className="flex min-h-0 flex-1 items-center justify-center text-body-s text-text-quaternary"
    >
      {t("authAccess.shell.pageLoading")}
    </div>
  );
}

type ScheduleManagementAppProps = {
  /** @deprecated 首頁即 VTMS；保留參數以相容舊呼叫 */
  onBackToHome?: () => void;
  initialView?: ShellView;
};

function useWorkspaceChrome(
  view: string,
  modulePages: ModuleDashboardPage[],
): {
  title: string;
  icon: ReactNode;
} {
  const { t, i18n } = useTranslation();

  return useMemo(() => {
    const mdpId = parseModuleDashboardViewId(view);
    if (mdpId) {
      const page = modulePages.find((item) => item.id === mdpId);
      const moduleKey =
        SIDEBAR_MODULE_GROUPS.find((group) => group.id === page?.moduleId)
          ?.label ?? null;
      const moduleLabel = moduleKey ? t(moduleKey) : t("common.module");
      const pageLabel = page?.label
        ? translateBuiltinModulePageLabel(page.label, i18n.language)
        : "";
      return {
        title: pageLabel ? `${moduleLabel} · ${pageLabel}` : moduleLabel,
        icon: <LayoutDashboard aria-hidden />,
      };
    }
    if (view === "shift-deployment") {
      return {
        title: t("nav.items.shift-deployment"),
        icon: <Activity aria-hidden />,
      };
    }
    if (view === "degraded-operation") {
      return {
        title: t("nav.items.degraded-operation"),
        icon: <AlertTriangle aria-hidden />,
      };
    }
    if (view === "dispatch-scheduling") {
      return {
        title: t("nav.items.dispatch-scheduling"),
        icon: <Send aria-hidden />,
      };
    }
    if (view === "vehicle-rotation") {
      return {
        title: t("nav.items.vehicle-rotation"),
        icon: <Repeat aria-hidden />,
      };
    }
    if (view === "vehicle-run-schedule") {
      return {
        title: t("nav.items.vehicle-run-schedule"),
        icon: <GanttChart aria-hidden />,
      };
    }
    if (view === "scheduled-orders") {
      return {
        title: t("nav.items.scheduled-orders"),
        icon: <ListChecks aria-hidden />,
      };
    }
    if (view === "order-records") {
      return {
        title: t("nav.items.order-records"),
        icon: <ListChecks aria-hidden />,
      };
    }
    if (view === "psd-control") {
      return {
        title: t("nav.items.psd-control"),
        icon: <DoorOpen aria-hidden />,
      };
    }
    if (view === "virtual-fence") {
      return {
        title: t("nav.items.virtual-fence"),
        icon: <Pentagon aria-hidden />,
      };
    }
    if (view === "dashboard") {
      return {
        title: t("nav.items.dashboard"),
        icon: <LayoutDashboard aria-hidden />,
      };
    }
    if (view === "map") {
      return {
        title: t("nav.items.map"),
        icon: <Map aria-hidden />,
      };
    }
    if (view === "vehicle-realtime") {
      return {
        title: t("nav.items.vehicle-realtime"),
        icon: <Route aria-hidden />,
      };
    }
    if (view === "vehicle-run-history") {
      return {
        title: t("nav.items.vehicle-run-history"),
        icon: <Route aria-hidden />,
      };
    }
    if (view === "vehicle-registry") {
      return {
        title: t("nav.items.vehicle-registry"),
        icon: <Route aria-hidden />,
      };
    }
    if (view === "media-content") {
      return {
        title: t("nav.items.media-content"),
        icon: <Volume2 aria-hidden />,
      };
    }
    if (view === "media-groups") {
      return {
        title: t("nav.items.media-groups"),
        icon: <Volume2 aria-hidden />,
      };
    }
    if (view === "media-schedule") {
      return {
        title: t("nav.items.media-schedule"),
        icon: <Volume2 aria-hidden />,
      };
    }
    if (isEventsView(view) || isLogsView(view)) {
      return {
        title: t(`nav.items.${view}`),
        icon: <ClipboardList aria-hidden />,
      };
    }
    if (view === "system-foundation") {
      return {
        title: t("nav.modules.system"),
        icon: <Settings2 aria-hidden />,
      };
    }
    if (view === "account-management") {
      return {
        title: t("nav.items.account-management"),
        icon: <UserRoundCog aria-hidden />,
      };
    }
    if (view === "role-management") {
      return {
        title: t("nav.items.role-management"),
        icon: <ShieldCheck aria-hidden />,
      };
    }
    if (view === "time-templates") {
      return {
        title: t("nav.items.time-templates"),
        icon: <FileText aria-hidden />,
      };
    }
    if (view === "shift-list") {
      return {
        title: t("nav.items.shift-list"),
        icon: <List aria-hidden />,
      };
    }
    if (view === "maintenance-tasks") {
      return {
        title: t("nav.items.maintenance-tasks"),
        icon: <Wrench aria-hidden />,
      };
    }
    return {
      title: t("nav.items.shift-records"),
      icon: <ClipboardList aria-hidden />,
    };
  }, [view, modulePages, t, i18n.language]);
}

export default function ScheduleManagementApp({
  initialView = "shift-records",
}: ScheduleManagementAppProps) {
  const auth = useAuth();
  const { user } = auth;
  // 重新整理後回到同一頁；沒有記錄或這個帳號看不到那一頁時才用預設頁
  const [reentry, setReentry] = useState(0);
  const [view, setView] = useState<string>(() => {
    const stored = readLastView();
    if (!stored) return initialView;
    const required = parseModuleDashboardViewId(stored)
      ? "dashboard.dashboard.view"
      : VIEW_PERMISSIONS[stored as ShellView];
    return !required || permissionSatisfied(required, auth.can)
      ? stored
      : initialView;
  });
  useEffect(() => {
    writeLastView(view);
  }, [view]);
  const [videoHistoryRequest, setVideoHistoryRequest] = useState<{
    request: HistoryRequest | null;
    nonce: number;
  }>(() => ({
    request: view === "video-history" ? takeHistoryRequest() : null,
    nonce: 0,
  }));
  const [mapMounted, setMapMounted] = useState(view === "map");
  const [adminModePreference] = useAdminModePreference();
  // 管理模式是瀏覽器偏好；沒有儀表板編輯權限的帳號（例如廠商）在同一台電腦登入也不顯示編輯入口
  const adminMode =
    adminModePreference && auth.can("dashboard.dashboard.edit");
  const [modulePages, setModulePages] = useModuleDashboardPages();
  const [attachModuleId, setAttachModuleId] = useState<string | null>(null);
  const [accountRoleFilter, setAccountRoleFilter] = useState<string | null>(
    null,
  );

  // 模組頁面對應以後端為準（useModuleDashboardPages）。版面要一起拉：只補對應的話，
  // 乾淨的瀏覽器點進子頁會看到「找不到儀表板平面」——對應查得到、版面還在後端沒進
  // 本機快取。
  useEffect(() => {
    void refreshDashboardPlanesCache();
  }, []);

  useEffect(() => {
    // 圖資首次開啟後保留掛載狀態，切頁不重建大型編輯器。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (view === "map") setMapMounted(true);
  }, [view]);

  // 儀表板「前往圖資管理編輯」：切到圖資資料管理並打開車輛模型（圖資頁可能還沒掛載，所以經 prop 傳過去）
  const [vehicleModelsRequest, setVehicleModelsRequest] = useState<
    (OpenVehicleModelsDetail & { nonce: number }) | null
  >(null);
  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail =
        (event as CustomEvent<OpenVehicleModelsDetail>).detail ?? {};
      setVehicleModelsRequest({ ...detail, nonce: Date.now() });
      setView("map");
    };
    window.addEventListener(OPEN_VEHICLE_MODELS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_VEHICLE_MODELS_EVENT, onOpen);
  }, []);

  // 跨頁導覽由 shell 單點接收。歷史條件只交給獨立頁預填，不在這裡查詢。
  useEffect(() => {
    const openResources = () => setView("video-resources");
    const openHistory = () => {
      setVideoHistoryRequest({ request: takeHistoryRequest(), nonce: Date.now() });
      setView("video-history");
    };
    const openScheduledOrders = () => setView("scheduled-orders");
    window.addEventListener(OPEN_VIDEO_RESOURCES_EVENT, openResources);
    window.addEventListener(OPEN_VIDEO_HISTORY_EVENT, openHistory);
    window.addEventListener(OPEN_SCHEDULED_ORDERS_EVENT, openScheduledOrders);
    return () => {
      window.removeEventListener(OPEN_VIDEO_RESOURCES_EVENT, openResources);
      window.removeEventListener(OPEN_VIDEO_HISTORY_EVENT, openHistory);
      window.removeEventListener(OPEN_SCHEDULED_ORDERS_EVENT, openScheduledOrders);
    };
  }, []);

  const chrome = useWorkspaceChrome(view, modulePages);
  const { t, i18n } = useTranslation();
  const activeModulePage = useMemo(() => {
    const id = parseModuleDashboardViewId(view);
    if (!id) return null;
    return modulePages.find((page) => page.id === id) ?? null;
  }, [view, modulePages]);

  const attachModuleLabel = (() => {
    const key = SIDEBAR_MODULE_GROUPS.find(
      (group) => group.id === attachModuleId,
    )?.label;
    return key ? t(key) : t("common.module");
  })();

  const frameProps = {
    onOpenSystemFoundation: () => {
      if (auth.require("system.health.view")) setView("system-foundation");
    },
  };
  const requiredPermission = parseModuleDashboardViewId(view)
    ? "dashboard.dashboard.view"
    : VIEW_PERMISSIONS[view as ShellView];
  const viewAllowed =
    !requiredPermission || permissionSatisfied(requiredPermission, auth.can);

  // 側欄沒有任何內建頁面可看的帳號（例如只開數據監控的廠商），預設頁會落在沒權限的
  // 「班次運行紀錄」；改開它看得到的第一個儀表板頁面（數據監控模組優先）。
  const fallbackDashboardView = useMemo(() => {
    if (!auth.can("dashboard.dashboard.view")) return null;
    const page =
      modulePages.find((item) => item.moduleId === "monitor") ?? modulePages[0];
    return page ? moduleDashboardViewId(page.id) : null;
  }, [auth, modulePages]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (!viewAllowed && fallbackDashboardView) setView(fallbackDashboardView);
  }, [viewAllowed, fallbackDashboardView]);

  const scheduleContent = (
    <>
      {view === "shift-records" && <ShiftRecordsApp key={reentry} embedded />}
      {view === "time-templates" && <TimeTemplatesApp key={reentry} embedded />}
      {view === "shift-list" && <ShiftListApp key={reentry} embedded />}
      {view === "maintenance-tasks" && <MaintenanceTasksApp key={reentry} embedded />}
    </>
  );

  return (
    <div className="flex h-full min-h-0 w-full bg-surface-sub-background">
      <ScheduleModuleSidebar
        activeView={view}
        onViewChange={(next) => {
          const required = parseModuleDashboardViewId(next)
            ? "dashboard.dashboard.view"
            : VIEW_PERMISSIONS[next as ShellView];
          if (
            !required ||
            permissionSatisfied(required, auth.can) ||
            auth.require(required.split("|")[0])
          ) {
            // 在子畫面（預覽、編輯）時再點一次同一個側欄項目＝回到該頁清單（BUG-024）
            if (next === view) setReentry((n) => n + 1);
            setView(next);
          }
        }}
        adminMode={adminMode}
        moduleDashboardPages={modulePages}
        onAddModuleDashboard={setAttachModuleId}
        onRenameModuleDashboard={(pageId, label) => {
          setModulePages((prev) =>
            prev.map((page) =>
              page.id === pageId ? { ...page, label } : page,
            ),
          );
        }}
        onRemoveModuleDashboard={(pageId) => {
          setModulePages((prev) => prev.filter((page) => page.id !== pageId));
          if (view === moduleDashboardViewId(pageId)) {
            setView("shift-records");
          }
        }}
        permissions={user?.permissions ?? []}
      />
      <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {!viewAllowed ? (
          <div className="flex flex-1 items-center justify-center text-text-tertiary">
            {t("authAccess.insufficientPermissions")}
          </div>
        ) : null}
        {viewAllowed ? (
          <Suspense fallback={<PageLoading />}>
            {activeModulePage ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ModuleDashboardRuntimeView
                  planeId={activeModulePage.planeId}
                  pageLabel={translateBuiltinModulePageLabel(
                    activeModulePage.label,
                    i18n.language,
                  )}
                />
              </ShellWorkspaceFrame>
            ) : null}

            {view === "shift-deployment" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.shift-deployment"),
                  })}
                >
                  <ShiftDeploymentApp />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "degraded-operation" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                flush
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.degraded-operation"),
                  })}
                >
                  <DegradedOperationApp />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "dispatch-scheduling" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.dispatch-scheduling"),
                  })}
                >
                  <DispatchSchedulingApp />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "vehicle-rotation" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.vehicle-rotation"),
                  })}
                >
                  <VehicleRotationApp />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "vehicle-run-schedule" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.vehicle-run-schedule"),
                  })}
                >
                  <VehicleRunScheduleApp />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "scheduled-orders" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.scheduled-orders"),
                  })}
                >
                  <ScheduledOrdersApp />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "order-records" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.order-records"),
                  })}
                >
                  <OrderRecordsPage />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "psd-control" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.psd-control"),
                  })}
                >
                  <PsdControlApp />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "virtual-fence" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.virtual-fence"),
                  })}
                >
                  <VirtualFenceManagementApp />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "system-foundation" || view === "dashboard" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                flush
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.modules.system"),
                  })}
                >
                  <SystemFoundationApp
                    initialTab={view === "dashboard" ? "advanced" : "health"}
                    initialAdvancedSection="dashboard"
                  />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "shift-records" ||
            view === "time-templates" ||
            view === "shift-list" ||
            view === "maintenance-tasks" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                {scheduleContent}
              </ShellWorkspaceFrame>
            ) : null}

            {view === "account-management" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.account-management"),
                  })}
                >
                  <AccountManagementPage
                    onOpenRoles={() => setView("role-management")}
                    roleId={accountRoleFilter}
                    onClearRoleFilter={() => setAccountRoleFilter(null)}
                  />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "role-management" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.role-management"),
                  })}
                >
                  <RoleManagementPage
                    onOpenAccounts={(roleId) => {
                      setAccountRoleFilter(roleId);
                      setView("account-management");
                    }}
                  />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "vehicle-realtime" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.vehicle-realtime"),
                  })}
                >
                  <VehicleRealtimePage />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "vehicle-run-history" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.vehicle-run-history"),
                  })}
                >
                  <RunHistoryPage />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "vehicle-registry" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.vehicle-registry"),
                  })}
                >
                  <VehicleRegistryPage />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "media-content" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.media-content"),
                  })}
                >
                  <MediaContentPage />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "media-groups" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.media-groups"),
                  })}
                >
                  <MediaGroupsPage />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {view === "media-schedule" ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", {
                    title: t("nav.items.media-schedule"),
                  })}
                >
                  <MediaSchedulesPage />
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {isEventsView(view) || isLogsView(view) ? (
              <ShellWorkspaceFrame
                title={chrome.title}
                titleIcon={chrome.icon}
                {...frameProps}
              >
                <ViewErrorBoundary
                  title={t("shell.loadFailed", { title: chrome.title })}
                >
                  {view === "event-list" ? <EventManagementPage /> : null}
                  {view === "event-history" ? <HistoryEventsPage /> : null}
                  {view === "video-monitor" ? <VideoMonitorPage /> : null}
                  {view === "video-resources" ? <VideoResourcesPage /> : null}
                  {view === "video-history" ? (
                    <VideoHistoryPage
                      key={videoHistoryRequest.nonce}
                      request={videoHistoryRequest.request}
                    />
                  ) : null}
                  {view === "log-system" ? (
                    <LogPage key="system" category="system" />
                  ) : null}
                  {view === "log-permissions" ? (
                    <LogPage key="permissions" category="permissions" />
                  ) : null}
                  {view === "log-operations" ? (
                    <LogPage key="operations" category="operations" />
                  ) : null}
                  {view === "log-authentication" ? (
                    <LogPage key="authentication" category="authentication" />
                  ) : null}
                </ViewErrorBoundary>
              </ShellWorkspaceFrame>
            ) : null}

            {mapMounted ? (
              <div
                className={`absolute inset-0 z-20 flex min-h-0 flex-col ${
                  view === "map" ? "" : "pointer-events-none hidden"
                }`}
              >
                <ShellWorkspaceFrame
                  title={t("nav.items.map")}
                  titleIcon={
                    <Map className="size-4 text-text-theme" aria-hidden />
                  }
                  flush
                  {...frameProps}
                >
                  <ViewErrorBoundary
                    title={t("shell.loadFailed", { title: t("nav.items.map") })}
                  >
                    <MapEditorApp
                      workspace="map"
                      vehicleModelsRequest={vehicleModelsRequest}
                    />
                  </ViewErrorBoundary>
                </ShellWorkspaceFrame>
              </div>
            ) : null}
          </Suspense>
        ) : null}
      </main>

      {attachModuleId ? (
        <AttachModuleDashboardDialog
          moduleLabel={attachModuleLabel}
          onCancel={() => setAttachModuleId(null)}
          onConfirm={({ planeId, label }) => {
            const page: ModuleDashboardPage = {
              id: createModuleDashboardPageId(),
              moduleId: attachModuleId,
              label,
              planeId,
              createdAt: Date.now(),
            };
            setModulePages((prev) => [...prev, page]);
            setAttachModuleId(null);
            setView(moduleDashboardViewId(page.id));
          }}
        />
      ) : null}
    </div>
  );
}

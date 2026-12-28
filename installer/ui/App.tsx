import {
  Badge,
  Button,
  buttonAttributes,
  Checkbox,
  Dialog,
  headerCheckState,
  SegmentedControl,
  Switch,
  TextInput,
} from '@ui';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Activity,
  Copy,
  FolderOpen,
  Globe,
  Loader2,
  Package,
  RefreshCw,
  RotateCcw,
  Server,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  buildSyncPreviewSummary,
  createDefaultSelectionState,
  isSelectableSyncItem,
  resolveSelectionWithDependencies,
  toggleCategorySelection,
  toggleItemSelection,
  type ResolvedSelectionState,
} from '../core/selection-resolver';
import type { SystemDiffSummary } from '../core/target-analyzer';
import type {
  ApplyResult,
  BundleSummary,
  DataDiff,
  ProgressEvent,
  ReleaseRepoIndex,
  SchemaDiff,
  SyncDiffItem,
  TargetState,
  UpdateResult,
} from '../core/types';
import type { InstallerSessionState, RemoteUploadStatus } from '../server/ui-server';
import {
  buildLogDownloadUrl,
  cancelActiveJob,
  fetchRemoteUploadStatus,
  fetchSessionState,
  locateDroppedBundle,
  requestInstallerShutdown,
  retryRemoteUpload,
  selfUpdateUpdater,
  streamAnalyzeBundle,
  fetchLastOnlineCheck,
  fetchSimulatorStatus,
  streamAnalyzeTarget,
  streamApplyData,
  streamCompareSchema,
  streamDiffData,
  streamReapplyMigrations,
  streamReconnectCurrentJob,
  streamRefreshRepo,
  streamSelectRepoVersion,
  streamStartupScan,
  streamStartUpdate,
  submitRemoteToken,
  switchTargetMode,
  trustRemoteHostFingerprint,
  waitForUpdaterRestart,
  EMBEDDED,
  type StreamErrorResult,
} from './api/client';
import type { OnlineCheckResult } from '../core/online-check';
import type { SimulatorStatus } from '../core/simulator';
import { AnalysisPanel, type AnalysisStageRow } from './components/AnalysisPanel';
import { FileBrowserDialog, formatBytes } from './components/FileBrowserDialog';
import { InstallerNav, type InstallerPage } from './components/InstallerNav';
import { DangerPage, type DangerKind } from './pages/DangerPage';
import { GuidePage } from './pages/GuidePage';
import { HostDashboard } from './pages/HostDashboard';
import { PageHeader } from './pages/shared';
import { SimulatorPage, SimulatorStatusBadge } from './pages/SimulatorPage';
import { SystemCheckPage } from './pages/SystemCheckPage';
import { StepBar, type StepBarItem, type WizardStepNumber } from './components/StepBar';
import { i18n, type InstallerLocale } from './i18n';

interface StageBlueprint {
  id: string;
  labelKey: string;
}

const BUNDLE_STAGES: StageBlueprint[] = [
  { id: 'manifest', labelKey: 'stages.manifest' },
  { id: 'signature', labelKey: 'stages.signature' },
  { id: 'files', labelKey: 'stages.files' },
  { id: 'schema', labelKey: 'stages.schema' },
  { id: 'data', labelKey: 'stages.data' },
];

const TARGET_LOCAL_STAGES: StageBlueprint[] = [
  { id: 'version', labelKey: 'stages.version' },
  { id: 'images', labelKey: 'stages.images' },
  { id: 'migrations', labelKey: 'stages.migrations' },
  { id: 'schema', labelKey: 'stages.schema' },
  { id: 'disk', labelKey: 'stages.disk' },
  { id: 'vehicles', labelKey: 'stages.vehicles' },
];

const TARGET_REMOTE_STAGES: StageBlueprint[] = [
  { id: 'connect', labelKey: 'stages.connect' },
  ...TARGET_LOCAL_STAGES,
];

const STARTUP_LOCAL_STAGES: StageBlueprint[] = [
  ...TARGET_LOCAL_STAGES,
  { id: 'repo', labelKey: 'stages.repo' },
  { id: 'repo_meta', labelKey: 'stages.repo_meta' },
];

const SELF_UPDATE_STAGES: StageBlueprint[] = [{ id: 'self_update', labelKey: 'stages.self_update' }];

const STARTUP_REMOTE_STAGES: StageBlueprint[] = [
  ...TARGET_REMOTE_STAGES,
  { id: 'repo', labelKey: 'stages.repo' },
  { id: 'repo_meta', labelKey: 'stages.repo_meta' },
];

const REPO_SELECT_STAGES: StageBlueprint[] = [{ id: 'repo_meta', labelKey: 'stages.repo_meta' }];

const REPO_REFRESH_STAGES: StageBlueprint[] = [
  { id: 'repo', labelKey: 'stages.repo' },
  { id: 'repo_meta', labelKey: 'stages.repo_meta' },
];

const UPDATE_FRESH_STAGES: StageBlueprint[] = [
  { id: 'download', labelKey: 'stages.download' },
  { id: 'runtime', labelKey: 'stages.runtime' },
  { id: 'images', labelKey: 'stages.update_images' },
  { id: 'files', labelKey: 'stages.update_files' },
  { id: 'migration', labelKey: 'stages.migration' },
  { id: 'start', labelKey: 'stages.start' },
  { id: 'healthcheck', labelKey: 'stages.healthcheck' },
  { id: 'agent', labelKey: 'stages.agent' },
];

const UPDATE_UPGRADE_STAGES: StageBlueprint[] = [
  { id: 'download', labelKey: 'stages.download' },
  { id: 'images', labelKey: 'stages.update_images' },
  { id: 'stop', labelKey: 'stages.stop' },
  { id: 'backup', labelKey: 'stages.backup' },
  { id: 'files', labelKey: 'stages.update_files' },
  { id: 'migration', labelKey: 'stages.migration' },
  { id: 'start', labelKey: 'stages.start' },
  { id: 'healthcheck', labelKey: 'stages.healthcheck' },
  { id: 'agent', labelKey: 'stages.agent' },
];

const SCHEMA_STAGES: StageBlueprint[] = [
  { id: 'current', labelKey: 'stages.current' },
  { id: 'tables', labelKey: 'stages.tables' },
  { id: 'columns', labelKey: 'stages.columns' },
  { id: 'indexes', labelKey: 'stages.indexes' },
  { id: 'hypertables', labelKey: 'stages.hypertables' },
  { id: 'migrations', labelKey: 'stages.schema_migrations' },
];

const DATA_DIFF_STAGES: StageBlueprint[] = [
  { id: 'target_data', labelKey: 'stages.target_data' },
  { id: 'compare', labelKey: 'stages.compare' },
  { id: 'relations', labelKey: 'stages.relations' },
];

const DATA_APPLY_STAGES: StageBlueprint[] = [
  { id: 'backup', labelKey: 'stages.sync_backup' },
  { id: 'write', labelKey: 'stages.write' },
  { id: 'files', labelKey: 'stages.copy_files' },
  { id: 'reload', labelKey: 'stages.reload' },
  { id: 'verify', labelKey: 'stages.verify' },
];

interface RunningPanelState {
  titleKey: string;
  blueprints: StageBlueprint[];
  activeStageId: string;
  completedStageIds: string[];
  detailByStage: Record<string, string>;
  percent: number | null;
  cancellable: boolean;
  failedStageId: string | null;
  errorResult: StreamErrorResult | null;
  retryAction?: () => void;
}

function shortImageId(id: string | null): string {
  if (!id) return '—';
  const hex = id.replace(/^sha256:/i, '');
  return hex.slice(0, 12);
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatFieldVal(val: unknown): string {
  if (val === null || val === undefined) return '—';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

/** loggedIn：已用共用密碼登入，伺服端會拿它當更新倉庫與遠端主機密碼，畫面不再要密碼 */
export function App({ loggedIn = false }: { loggedIn?: boolean }) {
  const { t } = useTranslation();
  const [locale, setLocale] = useState<InstallerLocale>(i18n.language === 'en-US' ? 'en-US' : 'zh-TW');
  const [localSupported, setLocalSupported] = useState(true);

  const [activeStep, setActiveStep] = useState<WizardStepNumber>(1);
  const [viewingStep, setViewingStep] = useState<WizardStepNumber>(1);

  const [advancedMode, setAdvancedMode] = useState(false);
  const [sourceMode, setSourceMode] = useState<'repo' | 'offline'>('repo');
  const [repoUrl, setRepoUrl] = useState('https://34.80.212.207:9443/v1/repo');
  const [repoIndex, setRepoIndex] = useState<ReleaseRepoIndex | null>(null);
  const [remoteRepoReachable, setRemoteRepoReachable] = useState(false);
  const [remoteRepoAuthRequired, setRemoteRepoAuthRequired] = useState(false);
  const [repoToken, setRepoToken] = useState('');
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);

  const [bundlePath, setBundlePath] = useState('');
  const [bundleSummary, setBundleSummary] = useState<BundleSummary | null>(null);
  const [fileBrowserOpen, setFileBrowserOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const [targetMode, setTargetMode] = useState<'local' | 'remote'>('local');
  const [remoteIp, setRemoteIp] = useState('34.80.212.207');
  const [remotePort, setRemotePort] = useState('9443');
  const [remoteToken, setRemoteToken] = useState('');
  const [targetConnectError, setTargetConnectError] = useState<string | null>(null);
  const [tofuPrompt, setTofuPrompt] = useState<{
    host: string;
    port: number;
    hostname: string;
    fingerprint256: string;
  } | null>(null);
  const [remoteUpload, setRemoteUpload] = useState<RemoteUploadStatus>({
    status: 'idle',
    uploadedBytes: 0,
    totalBytes: 0,
  });

  const [localTargetState, setLocalTargetState] = useState<TargetState | null>(null);
  const [localSystemDiff, setLocalSystemDiff] = useState<SystemDiffSummary | null>(null);
  const [remoteTargetState, setRemoteTargetState] = useState<TargetState | null>(null);
  const [remoteSystemDiff, setRemoteSystemDiff] = useState<SystemDiffSummary | null>(null);

  const targetState = targetMode === 'local' ? localTargetState : remoteTargetState;
  const systemDiff = targetMode === 'local' ? localSystemDiff : remoteSystemDiff;
  const [expandPendingMigs, setExpandPendingMigs] = useState(false);
  const [expandPreSchemaDiff, setExpandPreSchemaDiff] = useState(false);

  const [vehicleConfirmOpen, setVehicleConfirmOpen] = useState(false);
  const [vehicleConfirmInput, setVehicleConfirmInput] = useState('');
  const [updateResult, setUpdateResult] = useState<UpdateResult | null>(null);
  const [updateRollbackError, setUpdateRollbackError] = useState<StreamErrorResult | null>(null);
  const [updateAuthError, setUpdateAuthError] = useState<string | null>(null);

  const [schemaDiff, setSchemaDiff] = useState<SchemaDiff | null>(null);

  const [dataDiff, setDataDiff] = useState<DataDiff | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('shifts');
  const [selectionState, setSelectionState] = useState<ResolvedSelectionState>({
    explicitIds: [],
    autoLinkedIds: [],
    effectiveIds: [],
  });
  const [showIdentical, setShowIdentical] = useState(false);
  const [expandedItemIds, setExpandedItemIds] = useState<Set<string>>(new Set());
  const [previewOpen, setPreviewOpen] = useState(false);
  const [syncError, setSyncError] = useState<StreamErrorResult | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);

  const [copiedToken, setCopiedToken] = useState(false);
  // 網址 #simulator 這類可以直接開某一頁（重新整理後留在原頁）
  const [page, setPage] = useState<InstallerPage>(() => (window.location.hash.slice(1) as InstallerPage) || 'install');
  useEffect(() => window.history.replaceState(null, '', `#${page}`), [page]);
  // 內嵌在主系統時由主系統的頁籤換頁（改網址的 #）
  useEffect(() => {
    const onHash = () => setPage((window.location.hash.slice(1) as InstallerPage) || 'install');
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const [checkAutoRun, setCheckAutoRun] = useState(false);
  const [lastCheck, setLastCheck] = useState<OnlineCheckResult | null>(null);
  const [simStatus, setSimStatus] = useState<
    (SimulatorStatus & { publicHost: string; systemInstalled: boolean }) | null
  >(null);
  const refreshSimulator = useCallback(() => {
    void fetchSimulatorStatus().then(setSimStatus).catch(() => undefined);
  }, []);
  useEffect(() => {
    refreshSimulator();
    void fetchLastOnlineCheck().then(setLastCheck).catch(() => undefined);
  }, [refreshSimulator]);
  // 換頁就重讀：裝好、刪掉之後導覽列與刪除頁要跟著變
  useEffect(() => {
    refreshSimulator();
  }, [page, refreshSimulator]);
  const handleDangerDone = useCallback(
    (kind: DangerKind) => {
      refreshSimulator();
      if (kind === 'system') {
        setLastCheck(null);
        setLocalTargetState(null);
      }
    },
    [refreshSimulator],
  );
  const [panel, setPanel] = useState<RunningPanelState | null>(null);
  const autoBootstrappedRef = useRef(false);
  /** 登入後先跑開機檢查；全部通過才進主畫面，出問題可按略過 */
  const [bootDone, setBootDone] = useState(false);
  const [bootCheck, setBootCheck] = useState<InstallerSessionState['bootCheck']>(null);
  const [entered, setEntered] = useState(false);

  const isReadOnlyHistoryView =
    Boolean(updateResult) && viewingStep <= 3 && viewingStep < activeStep && activeStep < 6;
  const isCriticalJobRunning = Boolean(panel && !panel.cancellable && !panel.errorResult);

  useEffect(() => {
    if (!isCriticalJobRunning) return undefined;
    const handler = (ev: BeforeUnloadEvent) => {
      ev.preventDefault();
      ev.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isCriticalJobRunning]);

  const startPanel = useCallback(
    (
      titleKey: string,
      blueprints: StageBlueprint[],
      cancellable: boolean,
      retryAction?: () => void,
    ) => {
      setPanel({
        titleKey,
        blueprints,
        activeStageId: blueprints[0]?.id ?? 'init',
        completedStageIds: [],
        detailByStage: {},
        percent: 0,
        cancellable,
        failedStageId: null,
        errorResult: null,
        retryAction,
      });
    },
    [],
  );

  const handleProgressEvent = useCallback((ev: ProgressEvent) => {
    setPanel((prev) => {
      if (!prev) return prev;
      const idx = prev.blueprints.findIndex((b) => b.id === ev.stage);
      const completed =
        idx > 0 ? prev.blueprints.slice(0, idx).map((b) => b.id) : prev.completedStageIds;
      const activeStageId = idx >= 0 ? ev.stage : prev.activeStageId;
      let percent: number | null = prev.percent;
      const n = prev.blueprints.length;
      if (idx >= 0 && n > 0) {
        // 後端有兩種回報：done/total 是「整個工作第幾階段」或「這一階段內第幾筆」；一律夾在本階段區間內，數字只進不退
        const lo = (idx / n) * 100;
        const hi = ((idx + 1) / n) * 100;
        let cand = lo;
        if (typeof ev.done === 'number' && typeof ev.total === 'number' && ev.total > 0) {
          cand = ev.total === n ? (ev.done / ev.total) * 100 : lo + (ev.done / ev.total) * (hi - lo);
        }
        percent = Math.max(prev.percent ?? 0, Math.min(hi, Math.max(lo, cand)));
      } else if (n === 0 && typeof ev.done === 'number' && typeof ev.total === 'number' && ev.total > 0) {
        // 有階段清單時，不在清單裡的子步驟（例：等待健康檢查）不改百分比，免得跳到 100%
        percent = (ev.done / ev.total) * 100;
      }
      return {
        ...prev,
        activeStageId,
        completedStageIds: Array.from(new Set([...prev.completedStageIds, ...completed])),
        detailByStage: ev.detail
          ? { ...prev.detailByStage, [activeStageId]: ev.detail }
          : prev.detailByStage,
        percent,
      };
    });
  }, []);

  const failPanel = useCallback((error: StreamErrorResult) => {
    if (error.code === 'CANCELLED') {
      setPanel(null);
      return;
    }
    setPanel((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        failedStageId: prev.activeStageId,
        errorResult: error,
      };
    });
  }, []);

  const handleStartupScan = useCallback(
    async (opts?: {
      mode?: 'local' | 'remote';
      host?: string;
      port?: number;
      token?: string;
      repoUrl?: string;
      selectedVersion?: string;
    }) => {
      setTargetConnectError(null);
      const effectiveMode = opts?.mode ?? targetMode;
      const stages = effectiveMode === 'remote' ? STARTUP_REMOTE_STAGES : STARTUP_LOCAL_STAGES;
      startPanel('analysis.startupScanning', stages, true, () => {
        void handleStartupScan(opts);
      });
      const res = await streamStartupScan(
        {
          mode: effectiveMode,
          host: (opts?.host ?? remoteIp).trim(),
          port: opts?.port ?? (Number(remotePort) || 9443),
          token: opts?.token ?? remoteToken,
          repoUrl: (opts?.repoUrl ?? repoUrl).trim(),
          selectedVersion: opts?.selectedVersion ?? selectedVersion ?? undefined,
          sourceMode,
        },
        handleProgressEvent,
      );
      if (res.ok) {
        setPanel(null);
        if (effectiveMode === 'local') {
          setLocalTargetState(res.data.targetState);
          setLocalSystemDiff(res.data.systemDiff);
        } else {
          setRemoteTargetState(res.data.targetState);
          setRemoteSystemDiff(res.data.systemDiff);
        }
        setRepoIndex(res.data.repoIndex);
        setRemoteRepoReachable(res.data.remoteReachable);
        setRemoteRepoAuthRequired(Boolean(res.data.remoteAuthRequired));
        if (res.data.selectedVersion) {
          setSelectedVersion(res.data.selectedVersion);
        }
        if (res.data.bundleSummary) {
          setBundleSummary(res.data.bundleSummary);
        }
        if (res.data.localBundlePath) {
          setBundlePath(res.data.localBundlePath);
        }
        if (effectiveMode === 'remote') {
          try {
            setRemoteUpload(await fetchRemoteUploadStatus());
          } catch {}
        }
      } else if (res.error.code === 'TOFU_TRUST_REQUIRED') {
        setPanel(null);
        const ex = res.error.extra ?? {};
        setTofuPrompt({
          host: String(ex.host ?? remoteIp.trim()),
          port: Number(ex.port ?? remotePort) || 9443,
          hostname: String(ex.hostname ?? remoteIp.trim()),
          fingerprint256: String(ex.fingerprint256 ?? ''),
        });
      } else if (
        res.error.code === 'CERT_FINGERPRINT_MISMATCH' ||
        res.error.code === 'AUTH_INVALID' ||
        res.error.code === 'AUTH_LOCKED' ||
        res.error.code === 'CONNECT_FAILED' ||
        res.error.code === 'AGENT_BUSY'
      ) {
        setPanel(null);
        setTargetConnectError(res.error.message);
      } else {
        failPanel(res.error);
      }
    },
    [
      failPanel,
      handleProgressEvent,
      remoteIp,
      remotePort,
      remoteToken,
      repoUrl,
      selectedVersion,
      sourceMode,
      startPanel,
      targetMode,
    ],
  );

  const handleRefreshRepo = useCallback(
    async (customRepoUrl?: string) => {
      const urlToUse = (customRepoUrl ?? repoUrl).trim();
      startPanel('analysis.selectingRepoVersion', REPO_REFRESH_STAGES, true, () => {
        void handleRefreshRepo(customRepoUrl);
      });
      const res = await streamRefreshRepo(
        {
          repoUrl: urlToUse,
          repoToken: repoToken || undefined,
          selectedVersion: selectedVersion ?? undefined,
        },
        handleProgressEvent,
      );
      if (res.ok) {
        setPanel(null);
        setRepoIndex(res.data.repoIndex);
        setRemoteRepoReachable(res.data.remoteReachable);
        setRemoteRepoAuthRequired(Boolean(res.data.remoteAuthRequired));
        if (res.data.selectedVersion) {
          setSelectedVersion(res.data.selectedVersion);
        }
        if (res.data.bundleSummary) {
          setBundleSummary(res.data.bundleSummary);
        }
        if (res.data.localBundlePath !== undefined) {
          setBundlePath(res.data.localBundlePath ?? '');
        }
        const refreshed = await fetchSessionState().catch(() => null);
        if (refreshed?.localSnapshot) {
          setLocalTargetState(refreshed.localSnapshot.targetState);
          setLocalSystemDiff(refreshed.localSnapshot.systemDiff);
        }
        if (refreshed?.remoteSnapshot) {
          setRemoteTargetState(refreshed.remoteSnapshot.targetState);
          setRemoteSystemDiff(refreshed.remoteSnapshot.systemDiff);
        }
      } else {
        failPanel(res.error);
      }
    },
    [
      repoToken,failPanel, handleProgressEvent, repoUrl, selectedVersion, startPanel],
  );

  const handleSelectRepoVersion = useCallback(
    async (ver: string) => {
      setSelectedVersion(ver);
      setSourceMode('repo');
      startPanel('analysis.selectingRepoVersion', REPO_SELECT_STAGES, true, () => {
        void handleSelectRepoVersion(ver);
      });
      const res = await streamSelectRepoVersion(ver, handleProgressEvent);
      if (res.ok) {
        setPanel(null);
        setSelectedVersion(res.data.selectedVersion);
        setBundleSummary(res.data.bundleSummary);
        setBundlePath(res.data.localBundlePath ?? '');
        const refreshed = await fetchSessionState().catch(() => null);
        if (refreshed?.localSnapshot) {
          setLocalTargetState(refreshed.localSnapshot.targetState);
          setLocalSystemDiff(refreshed.localSnapshot.systemDiff);
        }
        if (refreshed?.remoteSnapshot) {
          setRemoteTargetState(refreshed.remoteSnapshot.targetState);
          setRemoteSystemDiff(refreshed.remoteSnapshot.systemDiff);
        }
      } else {
        failPanel(res.error);
      }
    },
    [failPanel, handleProgressEvent, startPanel],
  );

  const handleAnalyzeBundle = useCallback(
    async (pathToLoad: string) => {
      setSourceMode('offline');
      setBundlePath(pathToLoad);
      setBundleSummary(null);
      startPanel('analysis.analyzingBundle', BUNDLE_STAGES, true, () => {
        void handleAnalyzeBundle(pathToLoad);
      });
      const res = await streamAnalyzeBundle(pathToLoad, handleProgressEvent);
      if (res.ok) {
        setPanel(null);
        setBundleSummary(res.data);
        const refreshed = await fetchSessionState().catch(() => null);
        if (refreshed?.localSnapshot) {
          setLocalTargetState(refreshed.localSnapshot.targetState);
          setLocalSystemDiff(refreshed.localSnapshot.systemDiff);
        }
        if (refreshed?.remoteSnapshot) {
          setRemoteTargetState(refreshed.remoteSnapshot.targetState);
          setRemoteSystemDiff(refreshed.remoteSnapshot.systemDiff);
        }
      } else {
        failPanel(res.error);
      }
    },
    [failPanel, handleProgressEvent, startPanel],
  );

  const handleAnalyzeTarget = useCallback(
    async (overrideMode?: 'local' | 'remote') => {
      const modeToUse = overrideMode ?? targetMode;
      if (!bundleSummary && sourceMode === 'repo') {
        await handleStartupScan({ mode: modeToUse });
        return;
      }
      setTargetConnectError(null);
      const stages = modeToUse === 'remote' ? TARGET_REMOTE_STAGES : TARGET_LOCAL_STAGES;
      startPanel('analysis.analyzingTarget', stages, true, () => {
        void handleAnalyzeTarget(modeToUse);
      });
      const res = await streamAnalyzeTarget(
        {
          mode: modeToUse,
          host: remoteIp.trim(),
          port: Number(remotePort) || 9443,
          token: remoteToken,
        },
        handleProgressEvent,
      );
      if (res.ok) {
        setPanel(null);
        if (modeToUse === 'local') {
          setLocalTargetState(res.data.targetState);
          setLocalSystemDiff(res.data.systemDiff);
        } else {
          setRemoteTargetState(res.data.targetState);
          setRemoteSystemDiff(res.data.systemDiff);
        }
        if (modeToUse === 'remote') {
          try {
            setRemoteUpload(await fetchRemoteUploadStatus());
          } catch {}
        }
      } else if (res.error.code === 'TOFU_TRUST_REQUIRED') {
        setPanel(null);
        const ex = res.error.extra ?? {};
        setTofuPrompt({
          host: String(ex.host ?? remoteIp.trim()),
          port: Number(ex.port ?? remotePort) || 9443,
          hostname: String(ex.hostname ?? remoteIp.trim()),
          fingerprint256: String(ex.fingerprint256 ?? ''),
        });
      } else if (
        res.error.code === 'CERT_FINGERPRINT_MISMATCH' ||
        res.error.code === 'AUTH_INVALID' ||
        res.error.code === 'AUTH_LOCKED' ||
        res.error.code === 'CONNECT_FAILED' ||
        res.error.code === 'AGENT_BUSY'
      ) {
        setPanel(null);
        setTargetConnectError(res.error.message);
      } else {
        failPanel(res.error);
      }
    },
    [
      bundleSummary,
      failPanel,
      handleProgressEvent,
      handleStartupScan,
      remoteIp,
      remotePort,
      remoteToken,
      sourceMode,
      startPanel,
      targetMode,
    ],
  );

  useEffect(() => {
    if (targetMode !== 'remote' || activeStep < 2 || activeStep >= 4) return undefined;
    if (remoteUpload.status === 'ready' || !bundlePath) return undefined;
    const timer = window.setInterval(() => {
      void fetchRemoteUploadStatus()
        .then((st) => setRemoteUpload(st))
        .catch(() => {});
    }, 800);
    return () => window.clearInterval(timer);
  }, [activeStep, bundlePath, remoteUpload.status, targetMode]);

  const executeUpdateJob = useCallback(
    async (confirmText?: string) => {
      setUpdateRollbackError(null);
      setUpdateAuthError(null);
      const stages = targetState?.installed ? UPDATE_UPGRADE_STAGES : UPDATE_FRESH_STAGES;
      startPanel(targetState?.installed ? 'analysis.updatingSystem' : 'analysis.installingSystem', stages, false, () => {
        void executeUpdateJob(confirmText);
      });
      const res = await streamStartUpdate(
        confirmText,
        handleProgressEvent,
        remoteToken.trim() || undefined,
      );
      if (res.ok) {
        setPanel(null);
        setUpdateResult(res.data);
        if (targetMode === 'local') {
          setLocalTargetState((cur) => cur && { ...cur, installed: true, appVersion: res.data.newVersion });
        }
      } else if (res.error.code === 'AUTH_INVALID' || res.error.code === 'AUTH_LOCKED') {
        setPanel(null);
        setUpdateAuthError(res.error.message);
      } else if (
        res.error.code === 'UPDATE_FAILED_ROLLED_BACK' ||
        res.error.code === 'ROLLBACK_FAILED_MANUAL_REQUIRED'
      ) {
        setPanel(null);
        setUpdateRollbackError(res.error);
      } else {
        failPanel(res.error);
      }
    },
    [failPanel, handleProgressEvent, remoteToken, startPanel, targetState?.installed],
  );

  const handleRequestStartUpdate = useCallback(() => {
    const activeVehicles = targetState?.activeVehicles ?? [];
    if (activeVehicles.length > 0) {
      setVehicleConfirmInput('');
      setVehicleConfirmOpen(true);
      return;
    }
    void executeUpdateJob();
  }, [executeUpdateJob, targetState?.activeVehicles]);

  const handleCompareSchema = useCallback(async () => {
    startPanel('analysis.comparingSchema', SCHEMA_STAGES, true, () => {
      void handleCompareSchema();
    });
    const res = await streamCompareSchema(handleProgressEvent);
    if (res.ok) {
      setPanel(null);
      setSchemaDiff(res.data);
    } else {
      failPanel(res.error);
    }
  }, [failPanel, handleProgressEvent, startPanel]);

  const handleReapplyMigrations = useCallback(async () => {
    startPanel('analysis.comparingSchema', SCHEMA_STAGES, false, () => {
      void handleReapplyMigrations();
    });
    const res = await streamReapplyMigrations(handleProgressEvent);
    if (res.ok) {
      setPanel(null);
      setSchemaDiff(res.data);
    } else {
      failPanel(res.error);
    }
  }, [failPanel, handleProgressEvent, startPanel]);

  const handleDiffData = useCallback(async () => {
    setSyncError(null);
    startPanel('analysis.diffingData', DATA_DIFF_STAGES, true, () => {
      void handleDiffData();
    });
    const res = await streamDiffData(handleProgressEvent);
    if (res.ok) {
      setPanel(null);
      setDataDiff(res.data);
      const defSel = createDefaultSelectionState(res.data);
      setSelectionState(defSel);
      const firstWithChanges =
        res.data.categories.find((c) => c.addedCount + c.updatedCount > 0)?.id ??
        res.data.categories[0]?.id ??
        'shifts';
      setSelectedCategoryId(firstWithChanges);
    } else {
      failPanel(res.error);
    }
  }, [failPanel, handleProgressEvent, startPanel]);

  const handleApplyData = useCallback(
    async (idsToApply: string[]) => {
      setPreviewOpen(false);
      setSyncError(null);
      startPanel('analysis.applyingData', DATA_APPLY_STAGES, false, () => {
        void handleApplyData(idsToApply);
      });
      const res = await streamApplyData(idsToApply, handleProgressEvent);
      if (res.ok) {
        setPanel(null);
        setApplyResult(res.data);
        setActiveStep(6);
        setViewingStep(6);
      } else if (res.error.code === 'DATA_SYNC_FAILED') {
        setPanel(null);
        setSyncError(res.error);
      } else {
        failPanel(res.error);
      }
    },
    [failPanel, handleProgressEvent, startPanel],
  );

  // 初始化載入：開啟時自動掃描目前系統狀況 + 取得更新檔倉庫版次清單並比對差異
  useEffect(() => {
    if (autoBootstrappedRef.current) return;
    autoBootstrappedRef.current = true;
    void (async () => {
      try {
        const init = await fetchSessionState();
        setLocalSupported(init.localSupported);
        const initialMode = init.localSupported ? init.session.targetMode : 'remote';
        setTargetMode(initialMode);

        const s = init.session;
        if (s.sourceMode) setSourceMode(s.sourceMode);
        if (s.repoUrl) setRepoUrl(s.repoUrl);
        if (s.repoIndex) setRepoIndex(s.repoIndex);
        if (typeof s.remoteRepoReachable === 'boolean') {
          setRemoteRepoReachable(s.remoteRepoReachable);
        }
        if (s.selectedVersion) setSelectedVersion(s.selectedVersion);
        if (s.bundlePath) setBundlePath(s.bundlePath);
        if (s.bundleSummary) setBundleSummary(s.bundleSummary);
        if (s.remoteHost) setRemoteIp(s.remoteHost);
        if (s.remotePort) setRemotePort(String(s.remotePort));
        if (init.remoteUpload) setRemoteUpload(init.remoteUpload);
        if (init.localSnapshot) {
          setLocalTargetState(init.localSnapshot.targetState);
          setLocalSystemDiff(init.localSnapshot.systemDiff);
        } else if (s.targetMode === 'local' && s.targetState) {
          setLocalTargetState(s.targetState);
          setLocalSystemDiff(s.systemDiff);
        }
        if (init.remoteSnapshot) {
          setRemoteTargetState(init.remoteSnapshot.targetState);
          setRemoteSystemDiff(init.remoteSnapshot.systemDiff);
        } else if (s.targetMode === 'remote' && s.targetState) {
          setRemoteTargetState(s.targetState);
          setRemoteSystemDiff(s.systemDiff);
        }
        if (s.updateResult) setUpdateResult(s.updateResult);
        if (s.schemaDiff) setSchemaDiff(s.schemaDiff);
        if (s.dataDiff) {
          setDataDiff(s.dataDiff);
          setSelectionState(createDefaultSelectionState(s.dataDiff));
        }
        if (s.applyResult) setApplyResult(s.applyResult);

        let restoredStep: WizardStepNumber = 1;
        if (s.applyResult) restoredStep = 6;
        else if (s.dataDiff) restoredStep = 5;
        else if (s.schemaDiff) restoredStep = 4;
        else if (s.updateResult) restoredStep = 4;
        else if (s.systemDiff && s.targetState) restoredStep = 1;

        setActiveStep(restoredStep);
        setViewingStep(restoredStep);

        const runningJob = init.currentJob.job;
        if (runningJob && runningJob.status === 'running') {
          setEntered(true);
          if (runningJob.kind === 'update' || runningJob.kind === 'remote-update') {
            setActiveStep(3);
            setViewingStep(3);
            startPanel(
              'analysis.updatingSystem',
              s.targetState?.installed ? UPDATE_UPGRADE_STAGES : UPDATE_FRESH_STAGES,
              false,
            );
            const r = await streamReconnectCurrentJob<UpdateResult>(handleProgressEvent);
            if (r.ok) {
              setPanel(null);
              setUpdateResult(r.data);
            } else {
              failPanel(r.error);
            }
          } else if (runningJob.kind === 'apply-data' || runningJob.kind === 'remote-apply-data') {
            setActiveStep(5);
            setViewingStep(5);
            startPanel('analysis.applyingData', DATA_APPLY_STAGES, false);
            const r = await streamReconnectCurrentJob<ApplyResult>(handleProgressEvent);
            if (r.ok) {
              setPanel(null);
              setApplyResult(r.data);
              setActiveStep(6);
              setViewingStep(6);
            } else {
              failPanel(r.error);
            }
          }
          return;
        }

        if (restoredStep === 4 && !s.schemaDiff) {
          void handleCompareSchema();
          return;
        }

        // 登入後只檢查一次：伺服器記得這次的結果，重新整理不再重跑
        if (s.bootCheck) {
          setBootCheck(s.bootCheck);
        } else {
          if (init.initialBundlePath && !s.bundleSummary) {
            setAdvancedMode(true);
            setSourceMode('offline');
            await handleAnalyzeBundle(init.initialBundlePath);
          }
          if (initialMode === 'local') {
            await handleStartupScan({ mode: 'local', repoUrl: s.repoUrl });
          } else if (!s.bundleSummary || !s.repoIndex) {
            await handleRefreshRepo(s.repoUrl);
          }
          const after = await fetchSessionState();
          setBootCheck(after.session.bootCheck);
          // 倉庫有新版更新器：換新、重新啟動，再重新檢查一次（內嵌時更新器就是主機上的更新代理，不在這裡換）
          if (after.session.updaterUpdate && !EMBEDDED) {
            startPanel('analysis.updatingUpdater', SELF_UPDATE_STAGES, false);
            const r = await selfUpdateUpdater();
            if (r.ok && r.updated && (await waitForUpdaterRestart())) {
              window.location.reload();
              return;
            }
            if (!r.ok) failPanel({ code: 'SELF_UPDATE_FAILED', message: r.message });
            else setPanel(null);
          }
        }
      } catch {
        // ignore initial session bootstrap error
      } finally {
        setBootDone(true);
      }
    })();
  }, [
    failPanel,
    handleAnalyzeBundle,
    handleCompareSchema,
    handleProgressEvent,
    handleRefreshRepo,
    handleStartupScan,
    startPanel,
  ]);

  const stepItems: StepBarItem[] = useMemo(() => {
    const defs: Array<{ step: WizardStepNumber; key: string }> = [
      { step: 1, key: 'steps.target' },
      { step: 2, key: 'steps.diff' },
      { step: 3, key: 'steps.update' },
      { step: 4, key: 'steps.schema' },
      { step: 5, key: 'steps.dataSync' },
      { step: 6, key: 'steps.done' },
    ];
    return defs.map((d) => ({
      step: d.step,
      label: t(d.key),
      state:
        activeStep === 6
          ? d.step === 6
            ? 'current'
            : 'done'
          : d.step < activeStep
            ? 'done'
            : d.step === activeStep
              ? 'current'
              : 'locked',
      skipped:
        (d.step === 3 && activeStep > 3 && !updateResult) ||
        (d.step === 5 &&
          activeStep === 6 &&
          (!applyResult || applyResult.addedCount + applyResult.updatedCount === 0)),
    }));
  }, [activeStep, applyResult, t, updateResult]);

  const renderedPanelRows: AnalysisStageRow[] = useMemo(() => {
    if (!panel) return [];
    const doneSet = new Set(panel.completedStageIds);
    return panel.blueprints.map((bp) => {
      let status: AnalysisStageRow['status'] = 'waiting';
      if (panel.failedStageId === bp.id) status = 'failed';
      else if (doneSet.has(bp.id)) status = 'done';
      else if (panel.activeStageId === bp.id && !panel.errorResult) status = 'active';
      return {
        id: bp.id,
        label: t(bp.labelKey),
        status,
        detail: panel.detailByStage[bp.id],
        errorReason: panel.failedStageId === bp.id ? panel.errorResult?.message : undefined,
      };
    });
  }, [panel, t]);

  const previewSummary = useMemo(() => {
    if (!dataDiff) return null;
    return buildSyncPreviewSummary(dataDiff, selectionState.effectiveIds);
  }, [dataDiff, selectionState.effectiveIds]);

  const currentCategory = useMemo(() => {
    if (!dataDiff) return null;
    return (
      dataDiff.categories.find((c) => c.id === selectedCategoryId) ?? dataDiff.categories[0] ?? null
    );
  }, [dataDiff, selectedCategoryId]);

  const visibleSyncItems = useMemo(() => {
    if (!currentCategory) return [];
    return currentCategory.items.filter((i) => showIdentical || i.status !== 'identical');
  }, [currentCategory, showIdentical]);

  const currentRepoRelease = useMemo(() => {
    if (!repoIndex || repoIndex.releases.length === 0) return null;
    if (selectedVersion) {
      return (
        repoIndex.releases.find((r) => r.appVersion === selectedVersion) ?? repoIndex.releases[0]
      );
    }
    return repoIndex.releases.find((r) => r.isLatest) ?? repoIndex.releases[0];
  }, [repoIndex, selectedVersion]);

  // §7.4：Enter 觸發目前的主要按鈕
  const triggerPrimaryActionRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key !== 'Enter') return;
      if (fileBrowserOpen || vehicleConfirmOpen || previewOpen || panel) return;
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === 'BUTTON' || tag === 'A' || tag === 'INPUT') return;
      if (triggerPrimaryActionRef.current) {
        ev.preventDefault();
        triggerPrimaryActionRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fileBrowserOpen, panel, previewOpen, vehicleConfirmOpen]);

  const handleLanguageChange = (next: string) => {
    const lng: InstallerLocale = next === 'en-US' ? 'en-US' : 'zh-TW';
    setLocale(lng);
    void i18n.changeLanguage(lng);
  };

  const handleResetSession = useCallback(async () => {
    await requestInstallerShutdown().catch(() => {});
    setLocalTargetState(null);
    setLocalSystemDiff(null);
    setRemoteTargetState(null);
    setRemoteSystemDiff(null);
    setUpdateResult(null);
    setUpdateRollbackError(null);
    setUpdateAuthError(null);
    setSchemaDiff(null);
    setDataDiff(null);
    setApplyResult(null);
    setSyncError(null);
    setActiveStep(1);
    setViewingStep(1);
    void handleStartupScan();
  }, [handleStartupScan]);

  const handleDownloadSchemaReport = () => {
    if (!schemaDiff) return;
    const blob = new Blob([JSON.stringify(schemaDiff, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'schema-diff-report.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const isRemoteUploadPending =
    targetMode === 'remote' &&
    Boolean(bundlePath) &&
    (!targetState?.installed
      ? remoteUpload.status !== 'ready'
      : remoteUpload.status === 'uploading' ||
        remoteUpload.status === 'retrying' ||
        remoteUpload.status === 'verifying');
  const isUpdateTokenRequiredButEmpty =
    Boolean(targetState?.installed) && targetMode === 'remote' && !remoteToken.trim() && !loggedIn;

  const targetUploadPercent = useMemo(() => {
    if (targetMode !== 'remote') return null;
    if (
      remoteUpload.status === 'uploading' ||
      remoteUpload.status === 'retrying' ||
      remoteUpload.status === 'verifying'
    ) {
      if (remoteUpload.totalBytes <= 0) return 0;
      const pct = (remoteUpload.uploadedBytes / remoteUpload.totalBytes) * 100;
      return remoteUpload.status === 'verifying' ? 99 : pct;
    }
    return null;
  }, [remoteUpload, targetMode]);

  const bootFailed = Boolean(panel?.errorResult || targetConnectError);
  useEffect(() => {
    if (bootDone && !entered && !panel && !targetConnectError) setEntered(true);
  }, [bootDone, entered, panel, targetConnectError]);

  // 設定目前畫面的預設主要動作（供 Enter 快捷鍵觸發）
  triggerPrimaryActionRef.current = null;
  if (!panel && !isReadOnlyHistoryView && !tofuPrompt) {
    if (viewingStep === 1 && targetState && systemDiff) {
      triggerPrimaryActionRef.current = () => {
        setActiveStep((prev) => (prev < 2 ? 2 : prev));
        setViewingStep(2);
      };
    } else if (viewingStep === 2 && systemDiff?.canProceed) {
      triggerPrimaryActionRef.current = () => {
        setActiveStep(3);
        setViewingStep(3);
      };
    } else if (
      viewingStep === 3 &&
      !updateResult &&
      !updateRollbackError &&
      !isRemoteUploadPending
    ) {
      triggerPrimaryActionRef.current = handleRequestStartUpdate;
    } else if (viewingStep === 3 && updateResult) {
      triggerPrimaryActionRef.current = () => {
        setActiveStep(4);
        setViewingStep(4);
        void handleCompareSchema();
      };
    } else if (viewingStep === 4 && schemaDiff && !schemaDiff.blocking) {
      triggerPrimaryActionRef.current = () => {
        setActiveStep(5);
        setViewingStep(5);
        void handleDiffData();
      };
    } else if (viewingStep === 5 && dataDiff && !syncError) {
      triggerPrimaryActionRef.current = () => {
        void handleApplyData(selectionState.effectiveIds);
      };
    }
  }

  if (!entered) {
    return (
      <div className="installer-login">
        <div className="installer-login-card installer-boot-card">
          {panel ? (
            <AnalysisPanel
              title={t(panel.titleKey)}
              stages={renderedPanelRows}
              percent={panel.percent}
              cancellable={false}
              hasFailed={Boolean(panel.errorResult)}
              onRetry={panel.retryAction}
              logDownloadUrl={buildLogDownloadUrl()}
            />
          ) : targetConnectError ? (
            <p className="text-body-m text-status-error-emphasis">{targetConnectError}</p>
          ) : (
            <Loader2 className="size-6 animate-spin text-text-tertiary" />
          )}
          {bootFailed ? (
            <Button
              hierarchy="subordinate"
              variant="tonal"
              onClick={() => {
                setPanel(null);
                setEntered(true);
              }}
            >
              {t('login.skip')}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className={EMBEDDED ? 'installer-shell' : 'installer-shell installer-shell--nav'}>
      {EMBEDDED ? null : <InstallerNav
        page={page}
        onSelect={(p) => {
          if (p === 'check') setCheckAutoRun(false);
          setPage(p);
        }}
        // 系統裝好並跑過系統檢查才出現。不要求零失敗：現場的電腦常沒有 SSH、沒開防火牆、外網連不進來，
        // 這些不影響模擬器；真正需要的條件由模擬器的安裝前檢查把關
        showSimulator={
          Boolean(simStatus?.installed) ||
          (Boolean(simStatus?.systemInstalled) && lastCheck !== null && lastCheck.mode !== 'absent')
        }
        locale={locale}
        onLocale={handleLanguageChange}
        version={bundleSummary?.manifest.appVersion ?? localTargetState?.appVersion ?? undefined}
        badges={simStatus?.installed ? { simulator: <SimulatorStatusBadge status={simStatus} /> } : undefined}
        bootStatus={
          bootCheck
            ? {
                tone: bootCheck.repoReachable ? 'success' : 'warning',
                label: t(
                  bootCheck.repoReachable ? 'nav.bootOk' : bootCheck.repoAuthRequired ? 'nav.bootRepoAuth' : 'nav.bootRepoDown',
                ),
                detail: [
                  new Date(bootCheck.at).toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit' }),
                  localTargetState?.installed ? t('nav.bootSystem', { v: localTargetState.appVersion }) : t('nav.bootNoSystem'),
                  repoIndex?.latestVersion ? t('nav.bootRepo', { v: repoIndex.latestVersion }) : null,
                ].filter((line): line is string => Boolean(line)),
              }
            : { tone: 'neutral', label: t('nav.bootSkipped') }
        }
      />}
      <div className="installer-main">
      {page === 'install' ? (
        <>
      <div className="px-6 pt-6">
        <div className="installer-card-wrap">
          <PageHeader
            title={t('nav.install')}
            status={
              bundleSummary ? (
                <Badge tone="info" size="md">
                  v{bundleSummary.manifest.appVersion}
                </Badge>
              ) : null
            }
            actions={
              activeStep > 1 && !panel ? (
                <Button
                  hierarchy="subordinate"
                  variant="tonal"
                  leadingIcon={<RotateCcw className="size-4" />}
                  onClick={() => void handleResetSession()}
                >
                  {t('actions.close')}
                </Button>
              ) : null
            }
          />
        </div>
      </div>

      {/* 六步橫排步驟列 */}
      <div className="px-6">
        <div className="installer-card-wrap">
          <StepBar
            items={stepItems}
            viewingStep={viewingStep}
            targetUploadPercent={targetUploadPercent}
            onSelectDoneStep={(st) => {
              if (!panel) setViewingStep(st);
            }}
          />
        </div>
      </div>

      {/* 主內容卡片 */}
      <main className="flex min-h-0 flex-1 flex-col px-6 py-6">
        <div className="installer-card flex min-h-0 flex-1 flex-col justify-between p-6">
          <div
            key={viewingStep}
            className="installer-step-enter flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto"
          >
            {panel ? (
              <AnalysisPanel
                key={panel.titleKey}
                title={t(panel.titleKey)}
                stages={renderedPanelRows}
                percent={panel.percent}
                cancellable={panel.cancellable}
                hasFailed={Boolean(panel.errorResult)}
                onCancel={() => void cancelActiveJob()}
                onRetry={panel.retryAction}
                logDownloadUrl={buildLogDownloadUrl()}
              />
            ) : (
              <>
                {/* ── 步驟一：系統掃描、目標選擇與更新倉庫版次 ── */}
                {viewingStep === 1 ? (
                  <div
                    className="flex flex-col gap-5 pb-2"
                    onDragOver={(ev) => {
                      ev.preventDefault();
                      if (!isReadOnlyHistoryView && advancedMode && sourceMode === 'offline') {
                        setDragOver(true);
                      }
                    }}
                    onDragLeave={(ev) => {
                      if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) {
                        setDragOver(false);
                      }
                    }}
                    onDrop={(ev) => {
                      ev.preventDefault();
                      setDragOver(false);
                      if (isReadOnlyHistoryView) return;
                      const file = ev.dataTransfer.files?.[0];
                      if (!file) return;
                      void (async () => {
                        const located = await locateDroppedBundle(file.name, file.size);
                        if (located) {
                          setAdvancedMode(true);
                          setSourceMode('offline');
                          await handleAnalyzeBundle(located);
                        } else {
                          setFileBrowserOpen(true);
                        }
                      })();
                    }}
                  >
                    {/* 上半部：更新目標與目前系統狀況 */}
                    <section className="flex shrink-0 flex-col gap-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-headline-4 text-text-primary">{t('step2.heading')}</h2>
                        {!isReadOnlyHistoryView && targetMode === 'local' ? (
                          <Button
                            hierarchy="subordinate"
                            variant="tonal"
                            leadingIcon={<RefreshCw className="size-4" />}
                            onClick={() => void handleAnalyzeTarget('local')}
                          >
                            {t('actions.analyzeTarget')}
                          </Button>
                        ) : null}
                      </div>

                      <div
                        className="installer-mode-grid"
                        role="radiogroup"
                        aria-label={t('step2.heading')}
                      >
                        {localSupported ? (
                          <button
                            type="button"
                            role="radio"
                            aria-checked={targetMode === 'local'}
                            disabled={isReadOnlyHistoryView}
                            className="installer-mode-card"
                            onClick={() => {
                              if (targetMode === 'local') return;
                              setTargetMode('local');
                              setTargetConnectError(null);
                              void switchTargetMode('local');
                            }}
                          >
                            <span className="installer-mode-icon" aria-hidden>
                              <Server className="size-5" />
                            </span>
                            <div className="flex min-w-0 flex-col">
                              <span className="text-headline-5">{t('step2.modeLocal')}</span>
                            </div>
                            <span className="installer-mode-radio" aria-hidden />
                          </button>
                        ) : null}

                        {EMBEDDED ? null : <button
                          type="button"
                          role="radio"
                          aria-checked={targetMode === 'remote'}
                          disabled={isReadOnlyHistoryView}
                          className="installer-mode-card"
                          onClick={() => {
                            if (targetMode === 'remote') return;
                            setTargetMode('remote');
                            setTargetConnectError(null);
                            void switchTargetMode('remote');
                          }}
                        >
                          <span className="installer-mode-icon" aria-hidden>
                            <Globe className="size-5" />
                          </span>
                          <div className="flex min-w-0 flex-col">
                            <span className="text-headline-5">{t('step2.modeRemote')}</span>
                          </div>
                          <span className="installer-mode-radio" aria-hidden />
                        </button>}
                      </div>

                      {targetMode === 'remote' ? (
                        <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_120px_minmax(0,1fr)_auto] items-end gap-4 rounded-xl border border-border-quaternary bg-surface-primary px-4 py-3">
                          <label className="flex flex-col gap-1">
                            <span className="text-body-s-bold text-text-tertiary">
                              {t('step2.ip')}
                            </span>
                            <TextInput
                              className="installer-data"
                              value={remoteIp}
                              disabled={isReadOnlyHistoryView}
                              placeholder="34.80.212.207"
                              onChange={(ev) => setRemoteIp(ev.target.value)}
                            />
                          </label>
                          <label className="flex flex-col gap-1">
                            <span className="text-body-s-bold text-text-tertiary">
                              {t('step2.port')}
                            </span>
                            <TextInput
                              className="installer-data"
                              value={remotePort}
                              disabled={isReadOnlyHistoryView}
                              onChange={(ev) => setRemotePort(ev.target.value)}
                            />
                          </label>
                          {loggedIn ? null : (
                            <label className="flex flex-col gap-1">
                              <span className="text-body-s-bold text-text-tertiary">
                                {t('step2.token')}
                              </span>
                              <TextInput
                                type="password"
                                value={remoteToken}
                                disabled={isReadOnlyHistoryView}
                                onChange={(ev) => setRemoteToken(ev.target.value)}
                              />
                            </label>
                          )}
                          <Button
                            disabled={isReadOnlyHistoryView || !remoteIp.trim()}
                            onClick={() => void handleAnalyzeTarget('remote')}
                          >
                            {t('actions.connectAndAnalyze')}
                          </Button>
                        </div>
                      ) : null}

                      {targetConnectError ? (
                        <div
                          data-testid="target-connect-error"
                          role="alert"
                          className="text-body-m-bold text-status-error-emphasis"
                        >
                          {targetConnectError}
                        </div>
                      ) : null}

                      {/* 目前系統掃描結果規格面板 */}
                      {targetState ? (
                        <div className="installer-manifest">
                          <div className="installer-manifest-head py-3">
                            <span className="installer-mode-icon" aria-hidden>
                              {targetMode === 'remote' ? (
                                <Globe className="size-5" />
                              ) : (
                                <Server className="size-5" />
                              )}
                            </span>
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <span className="text-body-m-bold text-text-primary">
                                {t('step2.currentStatusTitle')}
                              </span>
                              <span className="installer-data text-body-xs text-text-tertiary">
                                {targetMode === 'remote'
                                  ? `${remoteIp}:${remotePort} (${targetState.hostname})`
                                  : `${targetState.hostname} (${targetState.installRoot ?? '/opt/syncdrive_t3'})`}
                              </span>
                            </div>
                            <div className="ml-auto flex items-center gap-2">
                              {targetState.osInfo ? (
                                <Badge tone="neutral" size="md">
                                  {targetState.osInfo}
                                </Badge>
                              ) : null}
                              <Badge
                                tone={targetState.installed ? 'success' : targetState.incompleteInstall ? 'warning' : 'info'}
                                size="md"
                                dot
                              >
                                {targetState.installed
                                  ? t('step2.stateInstalled', {
                                      version: targetState.appVersion ?? '—',
                                    })
                                  : targetState.incompleteInstall
                                    ? t('step2.stateIncomplete')
                                    : t('step2.stateNotInstalled')}
                              </Badge>
                            </div>
                          </div>

                          <dl className="installer-spec-grid">
                            <div className="installer-spec py-3">
                              <dt className="text-body-xs text-text-tertiary">
                                {t('step2.labelInstallState')}
                              </dt>
                              <dd className="installer-data text-body-m-bold text-text-primary">
                                {targetState.installed
                                  ? `v${targetState.appVersion ?? '—'}`
                                  : t('step3.notInstalled')}
                              </dd>
                            </div>
                            <div className="installer-spec py-3">
                              <dt className="text-body-xs text-text-tertiary">
                                {t('step2.labelDbAndSchema')}
                              </dt>
                              <dd className="text-body-s text-text-primary">
                                {targetState.installed && targetState.schema
                                  ? t('step2.dbSummaryInstalled', {
                                      tables: Object.keys(targetState.schema.tables).length,
                                      migrations: targetState.appliedMigrations.length,
                                    })
                                  : t('step2.dbSummaryFresh')}
                              </dd>
                            </div>
                            <div className="installer-spec py-3">
                              <dt className="text-body-xs text-text-tertiary">
                                {t('step3.rowDisk')}
                              </dt>
                              <dd className="installer-data text-body-m-bold text-text-primary">
                                {formatBytes(targetState.diskAvailableBytes)}
                              </dd>
                            </div>
                            <div className="installer-spec py-3">
                              <dt className="text-body-xs text-text-tertiary">
                                {t('step3.rowVehicles')}
                              </dt>
                              <dd
                                className={
                                  targetState.activeVehicles.length > 0
                                    ? 'text-body-s-bold text-status-warning-emphasis'
                                    : 'text-body-s text-text-primary'
                                }
                              >
                                {targetState.activeVehicles.length > 0
                                  ? t('step3.vehiclesActive', {
                                      count: targetState.activeVehicles.length,
                                    })
                                  : t('step3.vehiclesZeroIdle')}
                              </dd>
                            </div>
                          </dl>
                        </div>
                      ) : null}
                    </section>

                    {/* 下半部：更新版本來源（GCP 系統更新倉庫 + 進階模式） */}
                    <section className="flex shrink-0 flex-col gap-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <h2 className="text-headline-4 text-text-primary">
                            {t('step1.heading')}
                          </h2>
                          {sourceMode === 'repo' ? (
                            <Badge
                              tone={
                                remoteRepoReachable
                                  ? 'success'
                                  : remoteRepoAuthRequired
                                    ? 'warning'
                                    : 'info'
                              }
                              size="md"
                              dot
                            >
                              {remoteRepoReachable
                                ? t('step1.remoteRepoConnected')
                                : remoteRepoAuthRequired
                                  ? t('step1.repoAuthRequired')
                                  : t('step1.localRepoFallback')}
                            </Badge>
                          ) : null}
                        </div>

                        <div className={EMBEDDED ? 'hidden' : 'flex items-center gap-3'}>
                          <span className="text-body-s-bold text-text-secondary">
                            {t('step1.advancedMode')}
                          </span>
                          <Switch
                            aria-label={t('step1.advancedMode')}
                            checked={advancedMode}
                            disabled={isReadOnlyHistoryView}
                            onCheckedChange={(next) => {
                              const on = Boolean(next);
                              setAdvancedMode(on);
                              if (!on && sourceMode === 'offline' && currentRepoRelease) {
                                void handleSelectRepoVersion(currentRepoRelease.appVersion);
                              }
                            }}
                          />
                        </div>
                      </div>

                      {sourceMode === 'repo' && !remoteRepoReachable && !isReadOnlyHistoryView ? (
                        <form
                          className="flex items-center gap-2"
                          onSubmit={(ev) => {
                            ev.preventDefault();
                            void handleRefreshRepo(repoUrl);
                          }}
                        >
                          {loggedIn ? null : (
                            <div className="w-80">
                              <TextInput
                                password
                                aria-label={t('step1.repoToken')}
                                placeholder={t('step1.repoToken')}
                                autoComplete="off"
                                value={repoToken}
                                onChange={(ev) => setRepoToken(ev.target.value)}
                              />
                            </div>
                          )}
                          <Button type="submit" disabled={!loggedIn && !repoToken.trim()}>
                            {t('actions.connectRepo')}
                          </Button>
                        </form>
                      ) : null}

                      {/* 進階模式展開區塊：可選擇倉庫各時期發行版次或切換離線安裝檔 (.sdpkg) */}
                      {advancedMode ? (
                        <div className="flex shrink-0 flex-col gap-4 rounded-xl border border-border-tertiary bg-surface-primary p-4">
                          <div className="flex flex-wrap items-center justify-between gap-4">
                            <SegmentedControl
                              label="Update Source"
                              value={sourceMode}
                              onChange={(val) => {
                                const nextMode = val === 'offline' ? 'offline' : 'repo';
                                setSourceMode(nextMode);
                                if (nextMode === 'repo' && currentRepoRelease) {
                                  void handleSelectRepoVersion(currentRepoRelease.appVersion);
                                }
                              }}
                              options={[
                                { id: 'repo', label: t('step1.sourceRepo') },
                                { id: 'offline', label: t('step1.sourceOffline') },
                              ]}
                            />

                            {sourceMode === 'repo' ? (
                              <div className="flex flex-1 items-center justify-end gap-2">
                                <div className="w-80">
                                  <TextInput
                                    aria-label={t('step1.repoUrlLabel')}
                                    className="installer-data"
                                    value={repoUrl}
                                    disabled={isReadOnlyHistoryView}
                                    onChange={(ev) => setRepoUrl(ev.target.value)}
                                  />
                                </div>
                                <Button
                                  hierarchy="subordinate"
                                  variant="tonal"
                                  leadingIcon={<RefreshCw className="size-4" />}
                                  disabled={isReadOnlyHistoryView}
                                  onClick={() => void handleRefreshRepo(repoUrl)}
                                >
                                  {t('actions.refreshRepo')}
                                </Button>
                              </div>
                            ) : (
                              <Button
                                hierarchy="subordinate"
                                variant="tonal"
                                leadingIcon={<FolderOpen className="size-4" />}
                                disabled={isReadOnlyHistoryView}
                                onClick={() => setFileBrowserOpen(true)}
                              >
                                {t('actions.chooseFile')}
                              </Button>
                            )}
                          </div>

                          {sourceMode === 'repo' ? (
                            repoIndex && repoIndex.releases.length > 0 ? (
                              <div className="max-h-60 shrink-0 overflow-y-auto rounded-lg border border-border-quaternary">
                                <table className="t3-table w-full">
                                  <thead>
                                    <tr>
                                      <th className="w-20">{t('step1.colSelect')}</th>
                                      <th>{t('step1.colVersion')}</th>
                                      <th>{t('step1.colBuiltAt')}</th>
                                      <th>{t('step1.colGitSha')}</th>
                                      <th>{t('step1.size')}</th>
                                      <th>{t('step1.colSyncCount')}</th>
                                      <th>{t('step1.colChannel')}</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {repoIndex.releases.map((rel) => {
                                      const isSelected =
                                        (selectedVersion ?? repoIndex.latestVersion) ===
                                        rel.appVersion;
                                      return (
                                        <tr
                                          key={rel.appVersion}
                                          data-selected={isSelected ? 'true' : undefined}
                                          className="cursor-pointer"
                                          onClick={() => {
                                            if (!isReadOnlyHistoryView && !isSelected) {
                                              void handleSelectRepoVersion(rel.appVersion);
                                            }
                                          }}
                                        >
                                          <td>
                                            <Checkbox
                                              aria-label={`v${rel.appVersion}`}
                                              checked={isSelected}
                                              disabled={isReadOnlyHistoryView}
                                              onCheckedChange={() => {
                                                if (!isReadOnlyHistoryView && !isSelected) {
                                                  void handleSelectRepoVersion(rel.appVersion);
                                                }
                                              }}
                                            />
                                          </td>
                                          <td className="installer-data text-body-m-bold text-text-primary">
                                            <div className="flex items-center gap-2">
                                              <span>v{rel.appVersion}</span>
                                              {rel.isLatest ? (
                                                <Badge tone="info">{t('step1.latestBadge')}</Badge>
                                              ) : null}
                                            </div>
                                          </td>
                                          <td className="text-body-s text-text-secondary">
                                            {formatDateTime(rel.builtAt)}
                                          </td>
                                          <td className="installer-data text-body-s text-text-tertiary">
                                            {rel.gitSha}
                                          </td>
                                          <td className="installer-data text-body-s text-text-secondary">
                                            {formatBytes(rel.totalBytes)}
                                          </td>
                                          <td className="text-body-s text-text-secondary">
                                            {t('step1.unitItems', { count: rel.syncRowCount })}
                                          </td>
                                          <td>
                                            <Badge tone={rel.localBundlePath ? 'success' : 'info'}>
                                              {rel.localBundlePath
                                                ? t('step1.localCachedReadyBadge')
                                                : t('step1.metadataReadyBadge')}
                                            </Badge>
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            ) : (
                              <div className="py-6 text-center text-body-s text-text-tertiary">
                                {t('step1.emptyRepo')}
                              </div>
                            )
                          ) : null}
                        </div>
                      ) : null}

                      {/* 目前選用之更新版次 / 更新包規格卡片 */}
                      {bundleSummary ? (
                        <div
                          className="installer-manifest"
                          data-dragover={dragOver ? 'true' : undefined}
                        >
                          <div className="installer-manifest-head py-3">
                            <span className="installer-mode-icon" aria-hidden>
                              <Package className="size-5" />
                            </span>
                            <div className="flex min-w-0 flex-col gap-0.5">
                              <div className="flex items-center gap-2">
                                <span className="installer-data text-headline-4 text-text-primary">
                                  v{bundleSummary.manifest.appVersion}
                                </span>
                                {sourceMode === 'repo' && currentRepoRelease?.isLatest ? (
                                  <Badge tone="info" size="md">
                                    {t('step1.latestBadge')}
                                  </Badge>
                                ) : (
                                  <Badge tone="neutral" size="md">
                                    {t('step1.selectedBadge')}
                                  </Badge>
                                )}
                              </div>
                              <span
                                className="installer-data truncate text-body-xs text-text-tertiary"
                                title={bundleSummary.filePath}
                              >
                                {formatDateTime(bundleSummary.manifest.builtAt)} ·{' '}
                                {bundleSummary.filePath}
                              </span>
                            </div>
                            <div className="ml-auto flex items-center gap-2">
                              {sourceMode === 'repo' ? (
                                <Badge tone="info" size="md">
                                  {bundlePath
                                    ? t('step1.localCachedReadyBadge')
                                    : t('step1.metadataReadyBadge')}
                                </Badge>
                              ) : null}
                              <Badge tone="success" size="md" dot>
                                {t('step1.verifiedBadge')}
                              </Badge>
                            </div>
                          </div>
                          <dl className="installer-spec-grid">
                            <div className="installer-spec py-3">
                              <dt className="text-body-xs text-text-tertiary">{t('step1.size')}</dt>
                              <dd className="installer-data text-body-m-bold text-text-primary">
                                {formatBytes(bundleSummary.totalBytes)}
                              </dd>
                            </div>
                            <div className="installer-spec py-3">
                              <dt className="text-body-xs text-text-tertiary">
                                {t('step1.tileMigrations')}
                              </dt>
                              <dd className="installer-data text-body-m-bold text-text-primary">
                                {t('step1.unitScripts', {
                                  count: bundleSummary.manifest.migrations.length,
                                })}
                              </dd>
                            </div>
                            <div className="installer-spec py-3">
                              <dt className="text-body-xs text-text-tertiary">
                                {t('step1.tileSyncRows')}
                              </dt>
                              <dd className="installer-data text-body-m-bold text-text-primary">
                                {t('step1.unitItems', {
                                  count: Object.values(bundleSummary.tableRowCounts ?? {}).reduce(
                                    (a, b) => a + b,
                                    0,
                                  ),
                                })}
                              </dd>
                            </div>
                            <div className="installer-spec py-3">
                              <dt className="text-body-xs text-text-tertiary">
                                {t('step1.dataSource')}
                              </dt>
                              <dd
                                className="truncate text-body-s text-text-primary"
                                title={bundleSummary.manifest.dataSource?.host}
                              >
                                {bundleSummary.manifest.dataSource
                                  ? `${bundleSummary.manifest.dataSource.host}（${formatDateTime(bundleSummary.manifest.dataSource.exportedAt)} ${t('step1.exportedAtSuffix')}）`
                                  : t('step1.noDataBundle')}
                              </dd>
                            </div>
                          </dl>
                        </div>
                      ) : (
                        <div
                          className="installer-dropzone"
                          data-dragover={dragOver ? 'true' : undefined}
                        >
                          <span className="installer-dropzone-icon" aria-hidden>
                            <Package className="size-8" />
                          </span>
                          <Button
                            leadingIcon={<FolderOpen className="size-4" />}
                            disabled={isReadOnlyHistoryView}
                            onClick={() => setFileBrowserOpen(true)}
                          >
                            {t('actions.chooseFile')}
                          </Button>
                          <span className="installer-data text-body-s text-text-quaternary">
                            .sdpkg
                          </span>
                        </div>
                      )}
                    </section>
                  </div>
                ) : null}

                {/* ── 步驟二：差異比對 (§5.4) ── */}
                {viewingStep === 2 && systemDiff ? (
                  <div className="flex flex-col gap-5">
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between">
                        <h2 className="text-headline-3 text-text-primary">{t('step3.heading')}</h2>
                        <Badge tone="info" size="md" dot>
                          {t('step3.metaDiffBadge')}
                        </Badge>
                      </div>

                      {/* 頂部狀態結論橫幅 */}
                      <div className="flex items-center gap-3 rounded-xl border border-border-quaternary bg-surface-primary px-4 py-3.5">
                        <Badge
                          tone={
                            systemDiff.isDowngrade
                              ? 'error'
                              : !systemDiff.installed
                                ? 'info'
                                : systemDiff.currentVersion === systemDiff.nextVersion
                                  ? 'success'
                                  : 'info'
                          }
                          size="md"
                          dot
                        >
                          {systemDiff.isDowngrade
                            ? t('step3.downgradeBlocked')
                            : !systemDiff.installed
                              ? t('step3.statusFresh')
                              : systemDiff.currentVersion === systemDiff.nextVersion
                                ? t('step3.statusSameVersion')
                                : t('step3.statusUpgrade')}
                        </Badge>
                        <span className="text-body-m-bold text-text-primary">
                          {systemDiff.isDowngrade
                            ? t('step3.bannerDowngrade', {
                                current: systemDiff.currentVersion ?? '',
                                next: systemDiff.nextVersion,
                              })
                            : !systemDiff.installed
                              ? t('step3.bannerFresh', {
                                  next: systemDiff.nextVersion,
                                })
                              : systemDiff.currentVersion === systemDiff.nextVersion
                                ? t('step3.bannerSameVersion', {
                                    current: systemDiff.currentVersion,
                                  })
                                : t('step3.bannerUpgrade', {
                                    current: systemDiff.currentVersion ?? '',
                                    next: systemDiff.nextVersion,
                                  })}
                        </span>
                      </div>
                    </div>

                    <table className="t3-table w-full">
                      <thead>
                        <tr>
                          <th className="w-56">{t('step3.colItem')}</th>
                          <th>{t('step3.colCurrent')}</th>
                          <th>{t('step3.colNext')}</th>
                          <th className="w-64">{t('step3.colStatus')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {/* 1. 系統版本 */}
                        <tr>
                          <td className="text-body-m-bold text-text-secondary">
                            {t('step3.rowVersion')}
                          </td>
                          <td className="text-body-m-bold text-text-primary">
                            {systemDiff.installed
                              ? `v${systemDiff.currentVersion ?? '—'}`
                              : t('step3.notInstalled')}
                          </td>
                          <td
                            className={
                              systemDiff.isDowngrade
                                ? 'text-body-m-bold text-status-error-emphasis'
                                : 'text-body-m-bold text-text-primary'
                            }
                          >
                            v{systemDiff.nextVersion}
                          </td>
                          <td>
                            <Badge
                              tone={
                                systemDiff.isDowngrade
                                  ? 'error'
                                  : !systemDiff.installed
                                    ? 'info'
                                    : systemDiff.currentVersion === systemDiff.nextVersion
                                      ? 'success'
                                      : 'info'
                              }
                            >
                              {systemDiff.isDowngrade
                                ? t('step3.downgradeBlocked')
                                : !systemDiff.installed
                                  ? t('step3.statusFresh')
                                  : systemDiff.currentVersion === systemDiff.nextVersion
                                    ? t('step3.statusSameVersion')
                                    : t('step3.statusUpgrade')}
                            </Badge>
                          </td>
                        </tr>

                        {/* 2. 後端程式 */}
                        <tr>
                          <td className="text-body-m-bold text-text-secondary">
                            {t('step3.rowBackendImage')}
                          </td>
                          <td className="text-body-m text-text-primary">
                            {!systemDiff.installed
                              ? t('step3.notInstalled')
                              : systemDiff.currentBackendImageId === 'local-service'
                                ? t('step3.localRuntimeRunning', {
                                    version: systemDiff.currentVersion ?? systemDiff.nextVersion,
                                  })
                                : systemDiff.currentBackendImageId
                                  ? t('step3.containerImagePrefix', {
                                      id: shortImageId(systemDiff.currentBackendImageId),
                                    })
                                  : t('step3.localRuntimeRunning', {
                                      version: systemDiff.currentVersion ?? systemDiff.nextVersion,
                                    })}
                          </td>
                          <td className="text-body-m text-text-primary">
                            {t('step3.bundleImagePrefix', {
                              id: shortImageId(systemDiff.nextBackendImageId),
                            })}
                          </td>
                          <td>
                            <Badge
                              tone={
                                systemDiff.installed &&
                                (systemDiff.currentBackendImageId === 'local-service' ||
                                  systemDiff.currentBackendImageId ===
                                    systemDiff.nextBackendImageId)
                                  ? 'success'
                                  : 'info'
                              }
                            >
                              {systemDiff.installed &&
                              (systemDiff.currentBackendImageId === 'local-service' ||
                                systemDiff.currentBackendImageId === systemDiff.nextBackendImageId)
                                ? t('step3.statusReady')
                                : t('step3.statusUpdateImage')}
                            </Badge>
                          </td>
                        </tr>

                        {/* 3. 前端程式 */}
                        <tr>
                          <td className="text-body-m-bold text-text-secondary">
                            {t('step3.rowWebImage')}
                          </td>
                          <td className="text-body-m text-text-primary">
                            {!systemDiff.installed
                              ? t('step3.notInstalled')
                              : systemDiff.currentWebImageId === 'local-service'
                                ? t('step3.localRuntimeRunning', {
                                    version: systemDiff.currentVersion ?? systemDiff.nextVersion,
                                  })
                                : systemDiff.currentWebImageId
                                  ? t('step3.containerImagePrefix', {
                                      id: shortImageId(systemDiff.currentWebImageId),
                                    })
                                  : t('step3.localRuntimeRunning', {
                                      version: systemDiff.currentVersion ?? systemDiff.nextVersion,
                                    })}
                          </td>
                          <td className="text-body-m text-text-primary">
                            {t('step3.bundleImagePrefix', {
                              id: shortImageId(systemDiff.nextWebImageId),
                            })}
                          </td>
                          <td>
                            <Badge
                              tone={
                                systemDiff.installed &&
                                (systemDiff.currentWebImageId === 'local-service' ||
                                  systemDiff.currentWebImageId === systemDiff.nextWebImageId)
                                  ? 'success'
                                  : 'info'
                              }
                            >
                              {systemDiff.installed &&
                              (systemDiff.currentWebImageId === 'local-service' ||
                                systemDiff.currentWebImageId === systemDiff.nextWebImageId)
                                ? t('step3.statusReady')
                                : t('step3.statusUpdateImage')}
                            </Badge>
                          </td>
                        </tr>

                        {/* 4. 資料庫 Migration */}
                        <tr>
                          <td className="text-body-m-bold text-text-secondary">
                            {t('step3.rowMigrations')}
                          </td>
                          <td className="text-body-m text-text-primary">
                            {!systemDiff.installed
                              ? t('step3.notInstalled')
                              : t('step3.appliedMigrationsSummary', {
                                  applied:
                                    systemDiff.appliedMigrationCount ??
                                    (bundleSummary?.manifest.migrations.length ?? 0) -
                                      systemDiff.pendingMigrations.length,
                                  total:
                                    systemDiff.totalMigrationCount ??
                                    bundleSummary?.manifest.migrations.length ??
                                    0,
                                })}
                          </td>
                          <td className="text-body-m text-text-primary">
                            {t('step3.bundleMigrationsTotal', {
                              total:
                                systemDiff.totalMigrationCount ??
                                bundleSummary?.manifest.migrations.length ??
                                0,
                            })}
                          </td>
                          <td>
                            <div className="flex items-center gap-2">
                              <Badge
                                tone={
                                  systemDiff.pendingMigrations.length === 0 ? 'success' : 'info'
                                }
                              >
                                {systemDiff.pendingMigrations.length > 0
                                  ? t('step3.pendingCount', {
                                      count: systemDiff.pendingMigrations.length,
                                    })
                                  : t('step3.allMigrationsApplied')}
                              </Badge>
                              {systemDiff.pendingMigrations.length > 0 ? (
                                <Button
                                  hierarchy="subordinate"
                                  variant="text"
                                  leadingIcon={
                                    expandPendingMigs ? (
                                      <ChevronDown className="size-4" />
                                    ) : (
                                      <ChevronRight className="size-4" />
                                    )
                                  }
                                  onClick={() => setExpandPendingMigs((v) => !v)}
                                >
                                  {expandPendingMigs ? t('step3.collapse') : t('step3.expand')}
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                        {expandPendingMigs && systemDiff.pendingMigrations.length > 0 ? (
                          <tr>
                            <td colSpan={4} className="bg-surface-secondary">
                              <div className="flex max-h-40 flex-col gap-1 overflow-y-auto py-1">
                                {systemDiff.pendingMigrations.map((m) => (
                                  <span key={m.id} className="text-body-s text-text-secondary">
                                    {m.id}
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ) : null}

                        {/* 5. 資料庫結構 */}
                        <tr>
                          <td className="text-body-m-bold text-text-secondary">
                            {t('step3.rowSchema')}
                          </td>
                          <td className="text-body-m text-text-primary">
                            {!systemDiff.installed
                              ? t('step3.notInstalled')
                              : t('step3.schemaTablesSummary', {
                                  current:
                                    systemDiff.currentTableCount ??
                                    Object.keys(targetState?.schema?.tables ?? {}).length,
                                })}
                          </td>
                          <td className="text-body-m text-text-primary">
                            {t('step3.bundleTablesSummary', {
                              expected:
                                systemDiff.expectedTableCount ??
                                Object.keys(bundleSummary?.schema?.tables ?? {}).length,
                            })}
                          </td>
                          <td>
                            <div className="flex items-center gap-2">
                              <Badge
                                tone={
                                  !systemDiff.installed
                                    ? 'info'
                                    : systemDiff.preUpdateSchemaDiffCount === 0
                                      ? 'success'
                                      : 'warning'
                                }
                              >
                                {!systemDiff.installed
                                  ? t('step3.statusFresh')
                                  : systemDiff.preUpdateSchemaDiffCount > 0
                                    ? t('step3.schemaDiffCount', {
                                        count: systemDiff.preUpdateSchemaDiffCount,
                                      })
                                    : t('step3.schemaConsistent')}
                              </Badge>
                              {systemDiff.preUpdateSchemaDiffCount > 0 ? (
                                <Button
                                  hierarchy="subordinate"
                                  variant="text"
                                  leadingIcon={
                                    expandPreSchemaDiff ? (
                                      <ChevronDown className="size-4" />
                                    ) : (
                                      <ChevronRight className="size-4" />
                                    )
                                  }
                                  onClick={() => setExpandPreSchemaDiff((v) => !v)}
                                >
                                  {expandPreSchemaDiff ? t('step3.collapse') : t('step3.expand')}
                                </Button>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                        {expandPreSchemaDiff && systemDiff.preUpdateSchemaItems.length > 0 ? (
                          <tr>
                            <td colSpan={4} className="bg-surface-secondary">
                              <div className="flex max-h-40 flex-col gap-1 overflow-y-auto py-1">
                                {systemDiff.preUpdateSchemaItems.map((it) => (
                                  <span
                                    key={`${it.kind}-${it.objectName}`}
                                    className="text-body-s text-text-secondary"
                                  >
                                    [{it.kind}] {it.objectName}
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ) : null}

                        {/* 6. 業務資料（班表／地圖／車輛等 — 免下載直接呈現差異筆數） */}
                        <tr>
                          <td className="text-body-m-bold text-text-secondary">
                            {t('step3.rowSyncData')}
                          </td>
                          <td className="text-body-m text-text-primary">
                            {!systemDiff.installed
                              ? t('step3.notInstalled')
                              : t('step3.currentDataSummary', {
                                  shifts: systemDiff.currentTableRowCounts?.operation_shifts ?? 0,
                                  maps: systemDiff.currentTableRowCounts?.maps ?? 0,
                                  templates: systemDiff.currentTableRowCounts?.time_templates ?? 0,
                                  routes: systemDiff.currentTableRowCounts?.operation_routes ?? 0,
                                  vehicles: systemDiff.currentTableRowCounts?.vehicles ?? 0,
                                })}
                          </td>
                          <td className="text-body-m text-text-primary">
                            {t('step3.bundleDataSummary', {
                              shifts:
                                systemDiff.bundleTableRowCounts?.operation_shifts ??
                                bundleSummary?.tableRowCounts?.operation_shifts ??
                                0,
                              maps:
                                systemDiff.bundleTableRowCounts?.maps ??
                                bundleSummary?.tableRowCounts?.maps ??
                                0,
                              templates:
                                systemDiff.bundleTableRowCounts?.time_templates ??
                                bundleSummary?.tableRowCounts?.time_templates ??
                                0,
                              routes:
                                systemDiff.bundleTableRowCounts?.operation_routes ??
                                bundleSummary?.tableRowCounts?.operation_routes ??
                                0,
                              vehicles:
                                systemDiff.bundleTableRowCounts?.vehicles ??
                                bundleSummary?.tableRowCounts?.vehicles ??
                                0,
                              total: Object.values(
                                systemDiff.bundleTableRowCounts ??
                                  bundleSummary?.tableRowCounts ??
                                  {},
                              ).reduce((a, b) => a + b, 0),
                            })}
                          </td>
                          <td>
                            {typeof systemDiff.syncDataAddedCount === 'number' &&
                            typeof systemDiff.syncDataUpdatedCount === 'number' ? (
                              systemDiff.syncDataAddedCount + systemDiff.syncDataUpdatedCount >
                              0 ? (
                                <Badge tone="info">
                                  {t('step3.syncQuickDiffSummary', {
                                    added: systemDiff.syncDataAddedCount,
                                    updated: systemDiff.syncDataUpdatedCount,
                                  })}
                                </Badge>
                              ) : (
                                <Badge tone="success">{t('step3.syncQuickIdentical')}</Badge>
                              )
                            ) : (
                              <Badge tone="info">{t('step3.chooseInStep6')}</Badge>
                            )}
                          </td>
                        </tr>

                        {/* 7. 磁碟空間 */}
                        <tr>
                          <td className="text-body-m-bold text-text-secondary">
                            {t('step3.rowDisk')}
                          </td>
                          <td
                            className={
                              systemDiff.diskInsufficient
                                ? 'text-body-m-bold text-status-error-emphasis'
                                : systemDiff.diskLowWarning
                                  ? 'text-body-m-bold text-status-warning-emphasis'
                                  : 'text-body-m text-text-primary'
                            }
                          >
                            {t('step3.diskCurrentAvail', {
                              avail: formatBytes(systemDiff.diskAvailableBytes),
                            })}
                          </td>
                          <td className="text-body-m text-text-primary">
                            {t('step3.diskBundleReq', {
                              req: formatBytes(systemDiff.diskRequiredBytes),
                            })}
                          </td>
                          <td>
                            <Badge
                              tone={
                                systemDiff.diskInsufficient
                                  ? 'error'
                                  : systemDiff.diskLowWarning
                                    ? 'warning'
                                    : 'success'
                              }
                            >
                              {systemDiff.diskInsufficient
                                ? t('step3.diskInsufficientBadge')
                                : systemDiff.diskLowWarning
                                  ? t('step3.diskLow')
                                  : t('step3.diskEnough')}
                            </Badge>
                          </td>
                        </tr>

                        {/* 8. 車輛運行狀態 */}
                        <tr>
                          <td className="text-body-m-bold text-text-secondary">
                            {t('step3.rowVehicles')}
                          </td>
                          <td
                            className={
                              systemDiff.activeVehicles.length > 0
                                ? 'text-body-m-bold text-status-warning-emphasis'
                                : 'text-body-m text-text-primary'
                            }
                          >
                            {systemDiff.activeVehicles.length > 0
                              ? `${t('step3.vehiclesActive', {
                                  count: systemDiff.activeVehicles.length,
                                })}（${systemDiff.activeVehicles.join('、')}）`
                              : t('step3.vehiclesZeroIdle')}
                          </td>
                          <td className="text-body-m text-text-secondary">
                            {targetState?.installed ? t('step3.vehiclesPauseInfo') : t('step3.vehiclesFreshInfo')}
                          </td>
                          <td>
                            <Badge
                              tone={systemDiff.activeVehicles.length > 0 ? 'warning' : 'success'}
                            >
                              {systemDiff.activeVehicles.length > 0
                                ? t('step3.vehiclesNeedConfirmBadge')
                                : targetState?.installed
                                  ? t('step3.vehiclesReadyBadge')
                                  : t('step3.vehiclesReadyInstallBadge')}
                            </Badge>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                ) : null}

                {/* ── 步驟三：系統更新 (§5.5) ── */}
                {viewingStep === 3 ? (
                  <div className="flex flex-col gap-5">
                    <h2 className="text-headline-4 text-text-primary">
                      {targetState?.installed ? t('step4.heading') : t('step4.freshInstallHeading')}
                    </h2>

                    {updateRollbackError ? (
                      <div className="flex flex-col gap-4 rounded-xl border border-border-danger-light bg-status-error-light p-5">
                        <div className="flex items-center gap-3">
                          <Badge tone="error" size="md" dot>
                            {updateRollbackError.code === 'ROLLBACK_FAILED_MANUAL_REQUIRED'
                              ? t('step4.manualRequiredTitle')
                              : t('step4.rolledBackTitle', {
                                  version: String(
                                    updateRollbackError.extra?.rolledBackTo ??
                                      targetState?.appVersion ??
                                      '',
                                  ),
                                })}
                          </Badge>
                        </div>
                        <table className="t3-table w-full">
                          <tbody>
                            {updateRollbackError.extra?.failedStage ? (
                              <tr>
                                <td className="w-36 text-body-s text-text-tertiary">
                                  {t('step4.failedStage')}
                                </td>
                                <td className="text-body-s text-text-primary">
                                  {String(updateRollbackError.extra.failedStage)}
                                </td>
                              </tr>
                            ) : null}
                            <tr>
                              <td className="w-36 text-body-s text-text-tertiary">
                                {t('step4.failedReason')}
                              </td>
                              <td className="text-body-s text-status-error-emphasis">
                                {String(
                                  updateRollbackError.extra?.reason ?? updateRollbackError.message,
                                )}
                              </td>
                            </tr>
                            {updateRollbackError.extra?.backupDir ? (
                              <tr>
                                <td className="text-body-s text-text-tertiary">
                                  {t('step4.backupLocation')}
                                </td>
                                <td className="text-body-xs text-text-secondary">
                                  {String(updateRollbackError.extra.backupDir)}
                                </td>
                              </tr>
                            ) : null}
                            {updateRollbackError.extra?.logPath ? (
                              <tr>
                                <td className="text-body-s text-text-tertiary">
                                  {t('step4.logLocation')}
                                </td>
                                <td className="text-body-xs text-text-secondary">
                                  {String(updateRollbackError.extra.logPath)}
                                </td>
                              </tr>
                            ) : null}
                          </tbody>
                        </table>
                      </div>
                    ) : updateResult ? (
                      <div className="flex flex-col gap-4">
                        <div className="flex items-center gap-3">
                          <Badge tone="success" size="md" dot>
                            {targetState?.installed ? t('step4.updateSucceeded') : t('step4.installSucceeded')}
                          </Badge>
                        </div>
                        <table className="t3-table w-full">
                          <tbody>
                            <tr>
                              <td className="w-40 text-body-s text-text-tertiary">
                                {t('step3.rowVersion')}
                              </td>
                              <td className="text-body-s-bold text-text-primary">
                                {updateResult.previousVersion
                                  ? `${updateResult.previousVersion} → ${updateResult.newVersion}`
                                  : updateResult.newVersion}
                              </td>
                            </tr>
                            <tr>
                              <td className="text-body-s text-text-tertiary">
                                {t('step7.rowHealthcheck')}
                              </td>
                              <td className="text-body-s text-status-success-emphasis">
                                {t('step4.passedChecks', {
                                  count: updateResult.healthcheckPassed,
                                })}
                              </td>
                            </tr>
                            {updateResult.backupDir ? (
                              <tr>
                                <td className="text-body-s text-text-tertiary">
                                  {t('step4.backupLocation')}
                                </td>
                                <td className="text-body-xs text-text-secondary">
                                  {updateResult.backupDir}
                                </td>
                              </tr>
                            ) : null}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <>
                        <table className="t3-table w-full">
                          <tbody>
                            <tr>
                              <td className="w-40 text-body-s text-text-tertiary">
                                {t('step3.rowVersion')}
                              </td>
                              <td className="text-body-s-bold text-text-primary">
                                {targetState?.installed
                                  ? `${targetState.appVersion ?? '—'} → ${bundleSummary?.manifest.appVersion ?? ''}`
                                  : (bundleSummary?.manifest.appVersion ?? '')}
                              </td>
                            </tr>
                            <tr>
                              <td className="text-body-s text-text-tertiary">
                                {t('step3.rowVehicles')}
                              </td>
                              <td
                                className={
                                  (targetState?.activeVehicles.length ?? 0) > 0
                                    ? 'text-body-s-bold text-status-warning-emphasis'
                                    : 'text-body-s text-text-secondary'
                                }
                              >
                                {(targetState?.activeVehicles.length ?? 0) > 0
                                  ? `${t('step3.vehiclesActive', {
                                      count: targetState!.activeVehicles.length,
                                    })}（${targetState!.activeVehicles.join('、')}）`
                                  : t('step3.vehiclesIdle')}
                              </td>
                            </tr>
                            {targetMode === 'remote' && bundlePath ? (
                              <tr>
                                <td className="text-body-s text-text-tertiary">
                                  {t('step4.remoteUploadRow')}
                                </td>
                                <td className="flex items-center justify-between gap-3">
                                  <span
                                    className={
                                      remoteUpload.status === 'ready'
                                        ? 'text-body-s text-status-success-emphasis'
                                        : remoteUpload.status === 'error'
                                          ? 'text-body-s text-status-error-emphasis'
                                          : remoteUpload.status === 'retrying'
                                            ? 'text-body-s text-status-warning-emphasis'
                                            : 'text-body-s text-text-primary'
                                    }
                                  >
                                    {remoteUpload.status === 'ready'
                                      ? t('step4.uploadReady')
                                      : remoteUpload.status === 'verifying'
                                        ? t('step4.uploadVerifying')
                                        : remoteUpload.status === 'retrying'
                                          ? t('step4.uploadRetrying', {
                                              percent: Math.round(
                                                remoteUpload.totalBytes > 0
                                                  ? (remoteUpload.uploadedBytes /
                                                      remoteUpload.totalBytes) *
                                                      100
                                                  : 0,
                                              ),
                                            })
                                          : remoteUpload.status === 'error'
                                            ? (remoteUpload.message ?? 'Error')
                                            : t('step4.uploadProgress', {
                                                percent: Math.round(
                                                  remoteUpload.totalBytes > 0
                                                    ? (remoteUpload.uploadedBytes /
                                                        remoteUpload.totalBytes) *
                                                        100
                                                    : 0,
                                                ),
                                              })}
                                  </span>
                                  {remoteUpload.status === 'error' ? (
                                    <Button
                                      hierarchy="subordinate"
                                      variant="tonal"
                                      onClick={() => {
                                        void retryRemoteUpload().then(setRemoteUpload);
                                      }}
                                    >
                                      {t('actions.retry')}
                                    </Button>
                                  ) : null}
                                </td>
                              </tr>
                            ) : null}
                          </tbody>
                        </table>
                        {targetMode === 'remote' && targetState?.installed && (!loggedIn || updateAuthError) ? (
                          <div className="grid max-w-md grid-cols-1 gap-2">
                            <label className="flex flex-col gap-1">
                              <span className="text-body-s-bold text-text-tertiary">
                                {t('step2.token')}
                              </span>
                              <TextInput
                                type="password"
                                value={remoteToken}
                                disabled={isReadOnlyHistoryView}
                                onChange={(ev) => {
                                  setRemoteToken(ev.target.value);
                                  setUpdateAuthError(null);
                                }}
                                onBlur={() => {
                                  if (targetMode === 'remote' && remoteToken.trim()) {
                                    void submitRemoteToken(remoteToken.trim()).then(() =>
                                      fetchRemoteUploadStatus().then(setRemoteUpload),
                                    );
                                  }
                                }}
                              />
                            </label>
                            {updateAuthError ? (
                              <div
                                data-testid="update-auth-error"
                                className="text-body-s-bold text-status-error-emphasis"
                              >
                                {updateAuthError}
                              </div>
                            ) : null}
                          </div>
                        ) : null}
                      </>
                    )}
                  </div>
                ) : null}

                {/* ── 步驟四：結構比對 (§5.6) ── */}
                {viewingStep === 4 && schemaDiff ? (
                  <div className="flex flex-col gap-5">
                    <h2 className="text-headline-4 text-text-primary">{t('step5.heading')}</h2>

                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3">
                        <Badge
                          tone={
                            schemaDiff.consistent
                              ? 'success'
                              : schemaDiff.blocking
                                ? 'error'
                                : 'warning'
                          }
                          size="md"
                          dot
                        >
                          {schemaDiff.consistent
                            ? t('step5.consistent')
                            : `${t('step5.inconsistent')}　${t('step5.diffSummary', schemaDiff.summary)}`}
                        </Badge>
                        <span className="text-body-s text-text-secondary">
                          {t('step5.countsSummary', schemaDiff.counts)}
                        </span>
                      </div>

                      {!schemaDiff.consistent && !isReadOnlyHistoryView ? (
                        <div className="flex items-center gap-2">
                          <Button
                            hierarchy="subordinate"
                            variant="tonal"
                            onClick={handleDownloadSchemaReport}
                          >
                            {t('actions.downloadReport')}
                          </Button>
                          {schemaDiff.blocking ? (
                            <Button
                              hierarchy="superior"
                              variant="outlined"
                              onClick={() => void handleReapplyMigrations()}
                            >
                              {t('actions.reapplyMigrations')}
                            </Button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    {schemaDiff.items.length > 0 ? (
                      <div className="max-h-96 shrink-0 overflow-y-auto rounded-lg border border-border-quaternary">
                        <table className="t3-table w-full">
                          <thead>
                            <tr>
                              <th className="w-24">{t('step5.colKind')}</th>
                              <th>{t('step5.colObject')}</th>
                              <th>{t('step5.colExpected')}</th>
                              <th>{t('step5.colActual')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {schemaDiff.items.map((it) => (
                              <tr key={`${it.kind}-${it.objectType}-${it.objectName}`}>
                                <td>
                                  <Badge
                                    tone={
                                      it.kind === 'missing'
                                        ? 'error'
                                        : it.kind === 'different'
                                          ? 'error'
                                          : 'warning'
                                    }
                                  >
                                    {it.kind === 'missing'
                                      ? t('step5.kindMissing')
                                      : it.kind === 'different'
                                        ? t('step5.kindDifferent')
                                        : t('step5.kindExtra')}
                                  </Badge>
                                </td>
                                <td className="text-body-s text-text-primary">{it.objectName}</td>
                                <td className="text-body-xs text-text-secondary">{it.expected}</td>
                                <td className="text-body-xs text-text-secondary">{it.actual}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                {/* ── 步驟五：資料同步選擇 (§5.7) ── */}
                {viewingStep === 5 && dataDiff ? (
                  <div className="flex min-h-0 flex-1 flex-col gap-4">
                    <div className="flex items-center justify-between">
                      <h2 className="text-headline-4 text-text-primary">{t('step6.heading')}</h2>
                      <span className="text-body-m-bold text-text-theme">
                        {t('step6.selectedCount', {
                          count: selectionState.effectiveIds.length,
                        })}
                      </span>
                    </div>

                    {syncError ? (
                      <div className="flex flex-col gap-3 rounded-xl border border-border-danger-light bg-status-error-light p-4">
                        <div className="flex items-center justify-between">
                          <Badge tone="error" size="md" dot>
                            {t('step6.syncFailedTitle')}
                          </Badge>
                        </div>
                        <div className="text-body-s text-status-error-emphasis">
                          {syncError.extra?.failedItem
                            ? `${String(syncError.extra.failedItem)}：${String(syncError.extra.reason ?? syncError.message)}`
                            : syncError.message}
                        </div>
                      </div>
                    ) : null}

                    <div className="installer-sync-grid">
                      {/* 左欄：分類清單 + 顯示相同項目 */}
                      <div className="flex min-h-0 flex-col justify-between rounded-xl border border-border-quaternary bg-surface-primary p-3">
                        <div className="flex flex-col gap-1 overflow-y-auto">
                          {dataDiff.categories.map((cat) => {
                            const selectableInCat = cat.items
                              .filter(isSelectableSyncItem)
                              .map((i) => i.itemId);
                            const selectedInCat = selectableInCat.filter((id) =>
                              selectionState.effectiveIds.includes(id),
                            );
                            const checkVal =
                              selectableInCat.length === 0
                                ? false
                                : headerCheckState(selectedInCat.length, selectableInCat.length);
                            const isCurrentCat = cat.id === currentCategory?.id;

                            return (
                              <div
                                key={cat.id}
                                className={
                                  isCurrentCat
                                    ? 'flex items-center justify-between rounded-lg bg-surface-theme-light px-2.5 py-2'
                                    : 'flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 hover:bg-surface-gray-light'
                                }
                                onClick={() => setSelectedCategoryId(cat.id)}
                              >
                                <div
                                  className="flex min-w-0 items-center gap-2"
                                  onClick={(ev) => ev.stopPropagation()}
                                >
                                  <Checkbox
                                    aria-label={cat.label[locale]}
                                    checked={checkVal}
                                    disabled={isReadOnlyHistoryView || selectableInCat.length === 0}
                                    onCheckedChange={(next) => {
                                      setSelectionState((prev) =>
                                        toggleCategorySelection(
                                          dataDiff,
                                          prev.explicitIds,
                                          cat.id,
                                          Boolean(next),
                                        ),
                                      );
                                    }}
                                  />
                                  <span
                                    className="cursor-pointer truncate text-body-s text-text-primary"
                                    onClick={() => setSelectedCategoryId(cat.id)}
                                  >
                                    {cat.label[locale]}
                                  </span>
                                </div>
                                <span className="shrink-0 text-body-xs text-text-tertiary">
                                  {cat.addedCount} │ {cat.updatedCount}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        <div className="border-t border-border-quaternary pt-3">
                          <Checkbox
                            label={t('step6.showIdentical')}
                            checked={showIdentical}
                            onCheckedChange={(v) => setShowIdentical(Boolean(v))}
                          />
                        </div>
                      </div>

                      {/* 右欄：目前分類的項目清單 */}
                      <div className="flex min-h-0 flex-col rounded-xl border border-border-quaternary bg-surface-primary">
                        <div className="flex items-center justify-between border-b border-border-quaternary px-4 py-3">
                          <span className="text-body-m-bold text-text-primary">
                            {currentCategory?.label[locale]}
                          </span>
                          {!isReadOnlyHistoryView && currentCategory ? (
                            <div className="flex items-center gap-2">
                              <Button
                                hierarchy="subordinate"
                                variant="tonal"
                                onClick={() => {
                                  const nextExplicit = new Set(selectionState.explicitIds);
                                  for (const it of currentCategory.items) {
                                    if (it.status === 'added') nextExplicit.add(it.itemId);
                                  }
                                  setSelectionState(
                                    resolveSelectionWithDependencies(dataDiff, nextExplicit),
                                  );
                                }}
                              >
                                {t('actions.selectAllAdded')}
                              </Button>
                              <Button
                                hierarchy="subordinate"
                                variant="tonal"
                                onClick={() => {
                                  setSelectionState((prev) =>
                                    toggleCategorySelection(
                                      dataDiff,
                                      prev.explicitIds,
                                      currentCategory.id,
                                      false,
                                    ),
                                  );
                                }}
                              >
                                {t('actions.clearAll')}
                              </Button>
                            </div>
                          ) : null}
                        </div>

                        <div className="min-h-0 flex-1 overflow-y-auto">
                          <table className="t3-table w-full">
                            <tbody>
                              {visibleSyncItems.length === 0 ? (
                                <tr>
                                  <td className="py-8 text-center text-body-s text-text-quaternary">
                                    {t('step6.emptyItems')}
                                  </td>
                                </tr>
                              ) : (
                                visibleSyncItems.flatMap((item: SyncDiffItem) => {
                                  const selectable = isSelectableSyncItem(item);
                                  const isChecked = selectionState.effectiveIds.includes(
                                    item.itemId,
                                  );
                                  const isAutoLinked = selectionState.autoLinkedIds.includes(
                                    item.itemId,
                                  );
                                  const canExpand = item.fieldChanges.length > 0;
                                  const isExpanded = expandedItemIds.has(item.itemId);

                                  const mainRow = (
                                    <tr
                                      key={item.itemId}
                                      data-selected={isChecked ? 'true' : undefined}
                                      tabIndex={selectable && !isReadOnlyHistoryView ? 0 : -1}
                                      onKeyDown={(ev) => {
                                        if (
                                          ev.key === ' ' &&
                                          selectable &&
                                          !isReadOnlyHistoryView
                                        ) {
                                          ev.preventDefault();
                                          setSelectionState((prev) =>
                                            toggleItemSelection(
                                              dataDiff,
                                              prev.explicitIds,
                                              item.itemId,
                                              !isChecked,
                                            ),
                                          );
                                        }
                                      }}
                                    >
                                      <td className="w-12">
                                        {selectable ? (
                                          <Checkbox
                                            aria-label={item.label}
                                            checked={isChecked}
                                            disabled={isReadOnlyHistoryView}
                                            onCheckedChange={(v) => {
                                              setSelectionState((prev) =>
                                                toggleItemSelection(
                                                  dataDiff,
                                                  prev.explicitIds,
                                                  item.itemId,
                                                  Boolean(v),
                                                ),
                                              );
                                            }}
                                          />
                                        ) : null}
                                      </td>
                                      <td>
                                        <div
                                          className={
                                            canExpand
                                              ? 'flex cursor-pointer items-center gap-1.5'
                                              : 'flex items-center gap-1.5'
                                          }
                                          onClick={() => {
                                            if (!canExpand) return;
                                            setExpandedItemIds((prev) => {
                                              const next = new Set(prev);
                                              if (next.has(item.itemId)) next.delete(item.itemId);
                                              else next.add(item.itemId);
                                              return next;
                                            });
                                          }}
                                        >
                                          {canExpand ? (
                                            isExpanded ? (
                                              <ChevronDown className="size-4 shrink-0 text-text-tertiary" />
                                            ) : (
                                              <ChevronRight className="size-4 shrink-0 text-text-tertiary" />
                                            )
                                          ) : null}
                                          <span
                                            className={
                                              selectable
                                                ? 'text-body-s text-text-primary'
                                                : 'text-body-s text-text-disabled'
                                            }
                                          >
                                            {item.label}
                                          </span>
                                        </div>
                                      </td>
                                      <td className="text-right">
                                        <div className="inline-flex items-center justify-end gap-2">
                                          {isAutoLinked ? (
                                            <Badge tone="info">{t('step6.badgeAutoLinked')}</Badge>
                                          ) : null}
                                          {item.targetNewer ? (
                                            <Badge tone="warning">
                                              {t('step6.badgeTargetNewer')}
                                            </Badge>
                                          ) : null}
                                          <Badge
                                            tone={
                                              item.status === 'added'
                                                ? 'success'
                                                : item.status === 'updated'
                                                  ? 'info'
                                                  : item.status === 'target_only'
                                                    ? 'inactive'
                                                    : 'neutral'
                                            }
                                          >
                                            {item.status === 'added'
                                              ? t('step6.statusAdded')
                                              : item.status === 'updated'
                                                ? t('step6.statusUpdated')
                                                : item.status === 'target_only'
                                                  ? t('step6.statusTargetOnly')
                                                  : t('step6.statusIdentical')}
                                          </Badge>
                                        </div>
                                      </td>
                                    </tr>
                                  );

                                  if (!isExpanded || !canExpand) {
                                    return [mainRow];
                                  }

                                  const detailRow = (
                                    <tr
                                      key={`${item.itemId}__diff`}
                                      className="bg-surface-secondary"
                                    >
                                      <td />
                                      <td colSpan={2} className="py-2">
                                        <table className="t3-table w-full">
                                          <thead>
                                            <tr>
                                              <th className="w-36">{t('step6.colField')}</th>
                                              <th>{t('step6.colCurrentVal')}</th>
                                              <th>{t('step6.colNextVal')}</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {item.fieldChanges.map((fc) => (
                                              <tr key={fc.field}>
                                                <td className="text-body-xs-bold text-text-secondary">
                                                  {fc.field}
                                                </td>
                                                <td className="max-w-xs truncate text-body-xs text-text-tertiary">
                                                  {fc.changedTopKeys
                                                    ? `${t('step6.changedKeysPrefix')}${fc.changedTopKeys.join(', ')}`
                                                    : formatFieldVal(fc.currentValue)}
                                                </td>
                                                <td className="max-w-xs truncate text-body-xs text-text-primary">
                                                  {fc.changedTopKeys
                                                    ? `${t('step6.changedKeysPrefix')}${fc.changedTopKeys.join(', ')}`
                                                    : formatFieldVal(fc.nextValue)}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </td>
                                    </tr>
                                  );

                                  return [mainRow, detailRow];
                                })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* ── 步驟六：完成 (§5.8) ── */}
                {viewingStep === 6 ? (
                  <div className="flex flex-col gap-6">
                    <div className="flex items-center gap-4">
                      <span className="installer-done-mark" aria-hidden>
                        <Check className="size-7" />
                      </span>
                      <div className="flex flex-col gap-1">
                        <h2 className="text-headline-2 text-text-primary">{t('step7.heading')}</h2>
                        <span className="installer-data text-body-m text-text-secondary">
                          {updateResult?.freshInstall
                            ? t('step7.freshVersion', {
                                version: updateResult.newVersion,
                              })
                            : updateResult
                              ? `v${updateResult.previousVersion ?? '—'} → v${updateResult.newVersion}`
                              : `v${targetState?.appVersion ?? bundleSummary?.manifest.appVersion ?? '—'}`}
                        </span>
                      </div>
                    </div>

                    <table className="t3-table w-full">
                      <tbody>
                        {updateResult?.portalUrl ? (
                          <tr>
                            <td className="w-44 text-body-s text-text-tertiary">
                              {t('step7.portalUrl')}
                            </td>
                            <td>
                              <a
                                className="installer-data text-body-m-bold text-text-theme"
                                href={updateResult.portalUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {updateResult.portalUrl}
                              </a>
                            </td>
                          </tr>
                        ) : null}
                        <tr>
                          <td className="w-44 text-body-s text-text-tertiary">
                            {t('step7.rowSchema')}
                          </td>
                          {schemaDiff && !schemaDiff.consistent ? (
                            <td className="text-body-s text-status-warning-emphasis">
                              {t('step5.inconsistent')}　
                              {' '}
                              {t('step5.diffSummary', schemaDiff.summary)}
                            </td>
                          ) : (
                            <td className="text-body-s text-status-success-emphasis">
                              {t('step5.consistent')}
                            </td>
                          )}
                        </tr>
                        <tr>
                          <td className="text-body-s text-text-tertiary">
                            {t('step7.rowDataSync')}
                          </td>
                          <td className="text-body-s text-text-primary">
                            {applyResult && applyResult.addedCount + applyResult.updatedCount > 0
                              ? t('step7.syncCounts', {
                                  added: applyResult.addedCount,
                                  updated: applyResult.updatedCount,
                                })
                              : t('step7.syncSkipped')}
                          </td>
                        </tr>
                        <tr>
                          <td className="text-body-s text-text-tertiary">
                            {t('step7.rowHealthcheck')}
                          </td>
                          {applyResult?.healthcheckPassed || updateResult?.healthcheckPassed ? (
                            <td className="text-body-s text-status-success-emphasis">
                              {t('step4.passedChecks', {
                                count:
                                  applyResult?.healthcheckPassed || updateResult?.healthcheckPassed,
                              })}
                            </td>
                          ) : (
                            <td className="text-body-s text-text-tertiary">
                              {t('step7.healthcheckNotRun')}
                            </td>
                          )}
                        </tr>
                        {updateResult?.backupDir || applyResult?.backupDir ? (
                          <tr>
                            <td className="text-body-s text-text-tertiary">
                              {t('step7.rowBackup')}
                            </td>
                            <td className="installer-data text-body-s text-text-secondary">
                              {updateResult?.backupDir ?? applyResult?.backupDir}
                            </td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>

                    {targetMode === 'local' && (updateResult || targetState?.installed) ? (
                      <div className="flex items-center gap-3">
                        <Button
                          leadingIcon={<Activity className="size-4" />}
                          onClick={() => {
                            setCheckAutoRun(true);
                            setPage('check');
                          }}
                        >
                          {t('online.doneToCheck')}
                        </Button>
                        <Button hierarchy="subordinate" variant="tonal" onClick={() => setPage('guide')}>
                          {t('online.doneToGuide')}
                        </Button>
                      </div>
                    ) : null}

                    {updateResult?.freshInstall && updateResult.agentToken ? (
                      <div className="rounded-xl border border-border-theme bg-surface-primary p-4">
                        <table className="t3-table w-full">
                          <tbody>
                            {updateResult.portalUrl ? (
                              <tr>
                                <td className="w-48 text-body-s text-text-tertiary">
                                  {t('step7.portalUrl')}
                                </td>
                                <td className="installer-data text-body-s-bold text-text-theme">
                                  {updateResult.portalUrl}
                                </td>
                                <td className="w-28" />
                              </tr>
                            ) : null}
                            <tr>
                              <td className="text-body-s text-text-tertiary">
                                {t('step7.agentToken')}
                              </td>
                              <td className="installer-data text-body-s text-text-primary">
                                {updateResult.agentToken}
                              </td>
                              <td className="text-right">
                                <Button
                                  hierarchy="subordinate"
                                  variant="tonal"
                                  leadingIcon={
                                    copiedToken ? (
                                      <Check className="size-3.5" />
                                    ) : (
                                      <Copy className="size-3.5" />
                                    )
                                  }
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(
                                      updateResult.agentToken ?? '',
                                    );
                                    setCopiedToken(true);
                                    setTimeout(() => setCopiedToken(false), 2000);
                                  }}
                                >
                                  {copiedToken ? t('actions.copied') : t('actions.copy')}
                                </Button>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
          </div>

          {/* 底部固定按鈕列 */}
          {!panel ? (
            <footer className="mt-6 flex items-center justify-between border-t border-border-quaternary pt-4">
              <div>
                {isReadOnlyHistoryView ? null : viewingStep === 2 ? (
                  <Button
                    hierarchy="subordinate"
                    variant="tonal"
                    onClick={() => {
                      setViewingStep(1);
                    }}
                  >
                    {t('actions.back')}
                  </Button>
                ) : viewingStep === 3 && !updateResult ? (
                  <Button
                    hierarchy="subordinate"
                    variant="tonal"
                    onClick={() => {
                      setViewingStep(2);
                    }}
                  >
                    {t('actions.back')}
                  </Button>
                ) : null}
              </div>

              <div className="flex items-center gap-3">
                {isReadOnlyHistoryView ? (
                  <Button onClick={() => setViewingStep(activeStep)}>
                    {t('actions.returnBtn')}
                  </Button>
                ) : viewingStep === 1 ? (
                  <Button
                    disabled={!targetState || !systemDiff}
                    onClick={() => {
                      setActiveStep((prev) => (prev < 2 ? 2 : prev));
                      setViewingStep(2);
                    }}
                  >
                    {t('actions.nextViewDiff')}
                  </Button>
                ) : viewingStep === 2 ? (
                  systemDiff?.installed &&
                  systemDiff.currentVersion === systemDiff.nextVersion &&
                  targetState?.schema ? (
                    <>
                      <Button
                        hierarchy="subordinate"
                        variant="tonal"
                        disabled={!systemDiff?.canProceed}
                        onClick={() => {
                          setActiveStep(3);
                          setViewingStep(3);
                        }}
                      >
                        {t('actions.redeployProgram')}
                      </Button>
                      <Button
                        onClick={() => {
                          setActiveStep(4);
                          setViewingStep(4);
                          void handleCompareSchema();
                        }}
                      >
                        {t('actions.nextCompareAndSync')}
                      </Button>
                    </>
                  ) : (
                    <>
                      {systemDiff?.installed && targetState?.schema ? (
                        <Button
                          hierarchy="subordinate"
                          variant="tonal"
                          onClick={() => {
                            setActiveStep(4);
                            setViewingStep(4);
                            void handleCompareSchema();
                          }}
                        >
                          {t('actions.nextCompareAndSync')}
                        </Button>
                      ) : null}
                      <Button
                        disabled={!systemDiff?.canProceed}
                        onClick={() => {
                          setActiveStep(3);
                          setViewingStep(3);
                        }}
                      >
                        {systemDiff && !systemDiff.installed
                          ? t('actions.nextFreshInstall')
                          : t('actions.next')}
                      </Button>
                    </>
                  )
                ) : viewingStep === 3 ? (
                  updateRollbackError ? (
                    <>
                      <a href={buildLogDownloadUrl()} {...buttonAttributes('subordinate', 'tonal')}>
                        {t('actions.downloadLog')}
                      </a>
                      {updateRollbackError.code !== 'ROLLBACK_FAILED_MANUAL_REQUIRED' ? (
                        <Button onClick={handleRequestStartUpdate}>{t('actions.retry')}</Button>
                      ) : null}
                    </>
                  ) : updateResult ? (
                    <Button
                      onClick={() => {
                        setActiveStep(4);
                        setViewingStep(4);
                        void handleCompareSchema();
                      }}
                    >
                      {t('actions.nextCompareSchema')}
                    </Button>
                  ) : (
                    <Button
                      disabled={isRemoteUploadPending || isUpdateTokenRequiredButEmpty}
                      onClick={handleRequestStartUpdate}
                    >
                      {targetState?.installed ? t('actions.startUpdate') : t('actions.startInstall')}
                    </Button>
                  )
                ) : viewingStep === 4 ? (
                  <Button
                    disabled={!schemaDiff || schemaDiff.blocking}
                    onClick={() => {
                      setActiveStep(5);
                      setViewingStep(5);
                      void handleDiffData();
                    }}
                  >
                    {t('actions.nextSelectData')}
                  </Button>
                ) : viewingStep === 5 ? (
                  syncError ? (
                    <>
                      <a href={buildLogDownloadUrl()} {...buttonAttributes('subordinate', 'tonal')}>
                        {t('actions.downloadLog')}
                      </a>
                      <Button onClick={() => void handleApplyData(selectionState.effectiveIds)}>
                        {t('actions.retry')}
                      </Button>
                    </>
                  ) : selectionState.effectiveIds.length === 0 ? (
                    <Button onClick={() => void handleApplyData([])}>
                      {t('actions.skipAndFinish')}
                    </Button>
                  ) : (
                    <>
                      <Button
                        hierarchy="subordinate"
                        variant="tonal"
                        onClick={() => setPreviewOpen(true)}
                      >
                        {t('actions.preview')}
                      </Button>
                      <Button onClick={() => void handleApplyData(selectionState.effectiveIds)}>
                        {t('actions.startSync')}
                      </Button>
                    </>
                  )
                ) : viewingStep === 6 ? (
                  <>
                    <a href={buildLogDownloadUrl()} {...buttonAttributes('subordinate', 'tonal')}>
                      {t('actions.downloadLog')}
                    </a>
                    <Button
                      leadingIcon={<RotateCcw className="size-4" />}
                      onClick={() => {
                        void handleResetSession();
                      }}
                    >
                      {t('actions.close')}
                    </Button>
                  </>
                ) : null}
              </div>
            </footer>
          ) : null}
        </div>
      </main>
        </>
      ) : page === 'simulator' ? (
        <SimulatorPage status={simStatus} onChanged={refreshSimulator} />
      ) : (
        <div className="installer-page-scroll">
          {page === 'host' ? <HostDashboard /> : null}
          {page === 'check' ? (
            <SystemCheckPage autoRun={checkAutoRun} onResult={setLastCheck} />
          ) : null}
          {page === 'guide' ? (
            <GuidePage
              publicHost={simStatus?.publicHost ?? lastCheck?.publicHost ?? window.location.hostname}
              simulatorUrl={simStatus?.url ?? null}
            />
          ) : null}
          {page.startsWith('delete-') ? (
            <DangerPage
              kind={page.slice('delete-'.length) as DangerKind}
              disabledReason={
                page === 'delete-simulator' && !simStatus?.installed
                  ? t('sim.notInstalled')
                  : page === 'delete-database' && simStatus && !simStatus.systemInstalled
                    ? t('danger.database.noSystem')
                    : undefined
              }
              onDone={handleDangerDone}
            />
          ) : null}
        </div>
      )}
      </div>

      {/* 伺服端檔案瀏覽器對話框 */}
      {fileBrowserOpen ? (
        <FileBrowserDialog
          onClose={() => setFileBrowserOpen(false)}
          onSelectBundlePath={(picked) => {
            setFileBrowserOpen(false);
            setAdvancedMode(true);
            setSourceMode('offline');
            void handleAnalyzeBundle(picked);
          }}
        />
      ) : null}

      {/* 遠端第一次連線憑證指紋信任對話框 */}
      {tofuPrompt ? (
        <Dialog
          title={t('step2.tofuTitle')}
          size="md"
          onClose={() => setTofuPrompt(null)}
          footer={
            <>
              <Button hierarchy="subordinate" variant="tonal" onClick={() => setTofuPrompt(null)}>
                {t('actions.cancel')}
              </Button>
              <Button
                onClick={() => {
                  const p = tofuPrompt;
                  setTofuPrompt(null);
                  void (async () => {
                    await trustRemoteHostFingerprint({
                      host: p.host,
                      port: p.port,
                      fingerprint256: p.fingerprint256,
                      hostname: p.hostname,
                    });
                    await handleAnalyzeTarget('remote');
                  })();
                }}
              >
                {t('actions.trust')}
              </Button>
            </>
          }
        >
          <table className="t3-table w-full">
            <tbody>
              <tr>
                <td className="w-32 text-body-s text-text-tertiary">{t('step2.hostname')}</td>
                <td className="text-body-s-bold text-text-primary">{tofuPrompt.hostname}</td>
              </tr>
              <tr>
                <td className="text-body-s text-text-tertiary">{t('step2.fingerprint')}</td>
                <td className="break-all font-mono text-body-xs text-text-primary">
                  {tofuPrompt.fingerprint256}
                </td>
              </tr>
            </tbody>
          </table>
        </Dialog>
      ) : null}

      {/* 有車營運中確認對話框 */}
      {vehicleConfirmOpen && targetState ? (
        <Dialog
          title={t('step4.activeVehiclesTitle', {
            count: targetState.activeVehicles.length,
            list: targetState.activeVehicles.join('、'),
          })}
          description={t('step4.interruptDuration')}
          onClose={() => setVehicleConfirmOpen(false)}
          onSubmit={(ev) => {
            ev.preventDefault();
            const trimmed = vehicleConfirmInput.trim();
            if (trimmed === '更新' || trimmed.toUpperCase() === 'UPDATE') {
              setVehicleConfirmOpen(false);
              void executeUpdateJob(trimmed);
            }
          }}
          footer={
            <>
              <Button
                hierarchy="subordinate"
                variant="tonal"
                onClick={() => setVehicleConfirmOpen(false)}
              >
                {t('actions.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={
                  vehicleConfirmInput.trim() !== '更新' &&
                  vehicleConfirmInput.trim().toUpperCase() !== 'UPDATE'
                }
              >
                {t('actions.startUpdate')}
              </Button>
            </>
          }
        >
          <label className="flex flex-col gap-2">
            <span className="text-body-s-bold text-text-secondary">
              {t('step4.typeUpdateToContinue')}
            </span>
            <TextInput
              autoFocus
              aria-label={t('step4.typeUpdateToContinue')}
              value={vehicleConfirmInput}
              onChange={(ev) => setVehicleConfirmInput(ev.target.value)}
            />
          </label>
        </Dialog>
      ) : null}

      {/* 步驟五同步預覽對話框 */}
      {previewOpen && previewSummary ? (
        <Dialog
          title={t('step6.previewTitle')}
          size="md"
          onClose={() => setPreviewOpen(false)}
          footer={
            <>
              <Button hierarchy="subordinate" variant="tonal" onClick={() => setPreviewOpen(false)}>
                {t('actions.returnBtn')}
              </Button>
              <Button onClick={() => void handleApplyData(selectionState.effectiveIds)}>
                {t('actions.startSync')}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <table className="t3-table w-full">
              <tbody>
                {previewSummary.categories.map((cat) => (
                  <tr key={cat.categoryId}>
                    <td className="text-body-s text-text-primary">{cat.label[locale]}</td>
                    <td className="text-right text-body-s text-status-success-emphasis">
                      {t('step6.previewAdded', { count: cat.addedCount })}
                    </td>
                    <td className="text-right text-body-s text-status-info-emphasis">
                      {t('step6.previewUpdated', { count: cat.updatedCount })}
                    </td>
                  </tr>
                ))}
                {previewSummary.mapFileBytes > 0 ? (
                  <tr>
                    <td className="text-body-s text-text-tertiary">{t('step6.previewMapSize')}</td>
                    <td colSpan={2} className="text-right text-body-s text-text-secondary">
                      {formatBytes(previewSummary.mapFileBytes)}
                    </td>
                  </tr>
                ) : null}
                {previewSummary.mediaFileBytes > 0 ? (
                  <tr>
                    <td className="text-body-s text-text-tertiary">
                      {t('step6.previewMediaSize')}
                    </td>
                    <td colSpan={2} className="text-right text-body-s text-text-secondary">
                      {formatBytes(previewSummary.mediaFileBytes)}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}

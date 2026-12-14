import { useRef, useEffect, useLayoutEffect, useState, useCallback, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { DashboardPlane, CanvasElementProps, ChildWidget, WidgetType, CanvasKind } from './types';
import { CanvasElement } from './CanvasElement';
import { useFormatPainter } from './context/FormatPainterContext';
import { ZoomIn, ZoomOut, Crosshair, Paintbrush, Lock, LockOpen, ChevronsDownUp, ChevronsUpDown } from 'lucide-react';
import { useModifierHeld } from './hooks/useModifierHeld';
import {
  marqueeRectsIntersect,
  normalizeMarqueeRect,
  type MarqueeRect,
} from './utils/marqueeSelect';
import {
  readPlaneScaleLock,
  readZoomToolbarCollapsed,
  stepPlaneZoom,
  writePlaneScaleLock,
  writeZoomToolbarCollapsed,
} from './utils/planeViewScaleLock';
import { FONT_FAMILY_PRIMARY } from '../../styles/tokens';
import { translateDashboardText } from './utils/translateDashboardDisplay';
const zoomBtnStyle: CSSProperties = {
  background: 'none',
  border: 'none',
  cursor: 'pointer',
  color: '#99A1AF',
  padding: '4px 6px',
  borderRadius: 6,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition: 'all 0.15s ease',
};

interface Props {
  plane: DashboardPlane;
  selectedElementId: string | null;
  selectedElementIds: string[];
  selectedChildId: string | null;
  selectedChildIds: string[];
  isEditMode: boolean;
  onSelectElement: (id: string | null, opts?: { additive?: boolean }) => void;
  onSelectElements: (ids: string[], opts?: { additive?: boolean }) => void;
  onSelectChild: (canvasId: string, childId: string, opts?: { additive?: boolean }) => void;
  onSelectChildren: (canvasId: string, childIds: string[], opts?: { additive?: boolean }) => void;
  onUpdateElement: (id: string, patch: Partial<CanvasElementProps>) => void;
  onBatchUpdateElements: (updates: Array<{ elementId: string; patch: Partial<CanvasElementProps> }>) => void;
  onDeleteElement: (id: string) => void;
  onAddChild: (canvasId: string, widgetType: WidgetType, x: number, y: number) => void;
  onUpdateChild: (canvasId: string, childId: string, patch: Partial<ChildWidget>) => void;
  onBatchUpdateChildren: (canvasId: string, updates: Array<{ childId: string; patch: Partial<ChildWidget> }>) => void;
  onDeleteChild: (canvasId: string, childId: string) => void;
  onAddCanvas: (isGroup: boolean, x: number, y: number, canvasKind?: CanvasKind, initialWidgetType?: WidgetType) => void;
  onEnterEditGroupMode?: (groupId: string) => void;
  onEnterTabCanvasMode?: (canvasId: string, tabId: string) => void;
  /** 拖曳／縮放開始前寫入復原快照 */
  onEditSessionStart?: () => void;
  /** 子畫布：執行時範本裁切區（虛線標示，小於編輯平面） */
  subcanvasDesignBounds?: { width: number; height: number };
  /** 雙畫板子畫布：左右畫板 + 中間閘道設定區 */
  dualCanvasEdit?: {
    laneW: number;
    laneH: number;
    gapW: number;
    designW: number;
    designH: number;
    gateSelected: boolean;
    onSelectGate: () => void;
  };
}

export function PlaneWorkspace({
  plane, selectedElementId, selectedElementIds, selectedChildIds, isEditMode,
  onSelectElement, onSelectElements, onSelectChild, onSelectChildren,
  onUpdateElement, onBatchUpdateElements, onDeleteElement,
  onAddChild, onUpdateChild, onBatchUpdateChildren, onDeleteChild,
  onAddCanvas,
  onEnterEditGroupMode,
  onEnterTabCanvasMode,
  onEditSessionStart,
  subcanvasDesignBounds,
  dualCanvasEdit,
}: Props) {
  const { t, i18n } = useTranslation();
  const fp = useFormatPainter();
  const painterActive = !!fp?.armed;
  const { modifier: modifierHeld } = useModifierHeld();

  const containerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null); // 内容區域 ref
  const [fitScale, setFitScale] = useState(1);
  const [userZoom, setUserZoom] = useState(1.0);
  const [scaleLocked, setScaleLocked] = useState(false);
  const [zoomToolsCollapsed, setZoomToolsCollapsed] = useState(readZoomToolbarCollapsed);
  const [isPanning, setIsPanning] = useState(false);
  const [isDraggingAny, setIsDraggingAny] = useState(false);
  const [planeMarquee, setPlaneMarquee] = useState<MarqueeRect | null>(null);
  const [canvasGroupDrag, setCanvasGroupDrag] = useState<{
    anchorId: string;
    origins: Record<string, { x: number; y: number }>;
    delta: { x: number; y: number };
  } | null>(null);
  const canvasGroupDragRef = useRef(canvasGroupDrag);
  canvasGroupDragRef.current = canvasGroupDrag;
  const lastMousePos = useRef({ x: 0, y: 0 });
  const scaleLockedRef = useRef(scaleLocked);
  scaleLockedRef.current = scaleLocked;
  const horizontalPanOnlyRef = useRef(!isEditMode);
  horizontalPanOnlyRef.current = !isEditMode;

  const totalScale = fitScale * userZoom;

  /**
   * 平移位移不進 React state，只存在 ref、直接寫外層的 transform。
   *
   * 以前滾輪／滑鼠每個事件都 setPanOffset，整張平面（圖台、所有數值卡、群組）跟著重畫一次；
   * 2026-10-29 本機實測即時圖台拖拉 10 秒主執行緒 55% 忙碌、p95 一幀 50ms，熱點全是元件重畫。
   * 位移只影響這一層的 transform，沒有任何子元件用到，所以不需要經過 render：平移中每幀最多寫
   * 一次；平移期間加 will-change 讓瀏覽器只做合成，停下 150ms 後拿掉（縮放後文字才會重新清晰）。
   * 縮放（userZoom／fitScale）仍是 state，render 後由 layout effect 套上同一個位移。
   */
  const transformRef = useRef<HTMLDivElement>(null);
  const panRef = useRef({ x: 0, y: 0 });
  const panFrameRef = useRef(0);
  const panIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const totalScaleRef = useRef(totalScale);
  /** 滾輪縮放同一幀內的多格合併成一次 setUserZoom */
  const zoomStepsRef = useRef(0);
  const zoomFrameRef = useRef(0);

  const writeTransform = useCallback(() => {
    panFrameRef.current = 0;
    const el = transformRef.current;
    const pan = panRef.current;
    if (el) el.style.transform = `translate(${pan.x}px, ${pan.y}px) scale(${totalScaleRef.current})`;
  }, []);
  const movePan = useCallback((update: (prev: { x: number; y: number }) => { x: number; y: number }) => {
    panRef.current = update(panRef.current);
    const el = transformRef.current;
    if (el) el.style.willChange = 'transform';
    if (panIdleTimerRef.current) clearTimeout(panIdleTimerRef.current);
    panIdleTimerRef.current = setTimeout(() => {
      panIdleTimerRef.current = null;
      if (transformRef.current) transformRef.current.style.willChange = '';
    }, 150);
    if (!panFrameRef.current) panFrameRef.current = requestAnimationFrame(writeTransform);
  }, [writeTransform]);
  const resetPan = useCallback(() => {
    panRef.current = { x: 0, y: 0 };
    writeTransform();
  }, [writeTransform]);
  // 縮放或其他原因重畫後，套上目前的位移與倍率
  useLayoutEffect(() => {
    totalScaleRef.current = totalScale;
    writeTransform();
  });
  useEffect(() => () => {
    cancelAnimationFrame(panFrameRef.current);
    cancelAnimationFrame(zoomFrameRef.current);
    if (panIdleTimerRef.current) clearTimeout(panIdleTimerRef.current);
  }, []);

  // 計算 fitScale：讓整個平面等比縮放以適應容器（容器從 display:none 顯示時需重算）
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      const { width, height } = el.getBoundingClientRect();
      if (width < 8 || height < 8) return;
      const isFitWidth = plane.viewportMode === 'fit-width';
      if (!isEditMode && isFitWidth) {
        const sx = width / plane.width;
        if (!Number.isFinite(sx)) return;
        setFitScale(Math.max(0.05, sx));
      } else {
        const pad = isEditMode ? 48 : 0;
        const sx = (width - pad) / plane.width;
        const sy = (height - pad) / plane.height;
        if (!Number.isFinite(sx) || !Number.isFinite(sy)) return;
        setFitScale(isEditMode ? Math.max(0.05, Math.min(sx, sy, 1)) : Math.max(0.05, Math.min(sx, sy)));
      }
    };

    measure();
    // 初次量測若容器尚未排版（寬高為 0），下一幀再試
    let raf = 0;
    const scheduleRetry = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    scheduleRetry();

    const ro = new ResizeObserver(() => {
      measure();
      scheduleRetry();
    });
    ro.observe(el);

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) measure();
            },
            { threshold: 0.01 },
          )
        : null;
    io?.observe(el);

    const onWindowResize = () => measure();
    window.addEventListener('resize', onWindowResize);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io?.disconnect();
      window.removeEventListener('resize', onWindowResize);
    };
  }, [plane.width, plane.height, plane.viewportMode, isEditMode]);

  /** 切換平面：還原鎖定縮放，否則重置；平移每次歸零（鎖定仍可再拖） */
  useEffect(() => {
    const pref = readPlaneScaleLock(plane.id);
    resetPan();
    if (pref?.locked) {
      setUserZoom(pref.userZoom);
      setScaleLocked(true);
    } else {
      setUserZoom(1);
      setScaleLocked(false);
    }
  }, [plane.id, plane.width, plane.height, resetPan]);

  // 滾輪與觸控板事件 (縮放與平移)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        // 縮放 (Ctrl + Scroll / Pinch)；鎖定時略過，仍可平移
        e.preventDefault();
        if (scaleLockedRef.current) return;
        zoomStepsRef.current += e.deltaY < 0 ? 1 : -1;
        if (!zoomFrameRef.current) {
          zoomFrameRef.current = requestAnimationFrame(() => {
            zoomFrameRef.current = 0;
            const steps = zoomStepsRef.current;
            zoomStepsRef.current = 0;
            if (!steps) return;
            setUserZoom((prev) => {
              let next = prev;
              for (let i = 0; i < Math.abs(steps); i += 1) next = stepPlaneZoom(next, steps > 0 ? 1 : -1);
              return next;
            });
          });
        }
      } else {
        // 檢視模式：僅橫向平移（縱向滾輪改為左右移動）
        const horizontalOnly = horizontalPanOnlyRef.current;
        const dx = horizontalOnly
          ? -(Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY)
          : -e.deltaX;
        const dy = horizontalOnly ? 0 : -e.deltaY;
        movePan(prev => ({
          x: prev.x + dx,
          y: horizontalOnly ? 0 : prev.y + dy,
        }));
      }
    };
    el.addEventListener('wheel', handler, { passive: false });
    return () => el.removeEventListener('wheel', handler);
  }, [movePan]);

  // 平移處理 (Panning)
  const handleMouseDown = (e: React.MouseEvent) => {
    // 只有在點擊空白處或未在編輯模式拖曳物件時才允許平移
    if (e.button !== 0) return; // 只允許左鍵
    const isTargetContainer = e.target === containerRef.current || (e.target as HTMLElement).classList.contains('workspace-bg');
    
    if (isTargetContainer && !isDraggingAny) {
      setIsPanning(true);
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    }
  };

  useEffect(() => {
    if (!isPanning) return;

    const handleMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - lastMousePos.current.x;
      const dy = e.clientY - lastMousePos.current.y;
      const horizontalOnly = horizontalPanOnlyRef.current;
      movePan(prev => ({
        x: prev.x + dx,
        y: horizontalOnly ? 0 : prev.y + dy,
      }));
      lastMousePos.current = { x: e.clientX, y: e.clientY };
    };

    const handleMouseUp = () => {
      setIsPanning(false);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isPanning, movePan]);

  // 進入檢視模式時清掉縱向偏移
  useEffect(() => {
    if (!isEditMode && panRef.current.y !== 0) {
      panRef.current = { ...panRef.current, y: 0 };
      writeTransform();
    }
  }, [isEditMode, writeTransform]);

  const zoomIn = () => {
    if (scaleLocked) return;
    setUserZoom((p) => stepPlaneZoom(p, 1));
  };
  const zoomOut = () => {
    if (scaleLocked) return;
    setUserZoom((p) => stepPlaneZoom(p, -1));
  };
  const zoomReset = () => {
    resetPan();
    if (scaleLocked) return;
    setUserZoom(1.0);
  };
  const toggleScaleLock = () => {
    if (scaleLocked) {
      writePlaneScaleLock(plane.id, { locked: false, userZoom });
      setScaleLocked(false);
      return;
    }
    writePlaneScaleLock(plane.id, { locked: true, userZoom });
    setScaleLocked(true);
  };

  const handleDragActiveChange = useCallback((active: boolean) => {
    setIsDraggingAny(active);
    if (!active) setTimeout(() => setIsDraggingAny(false), 50);
  }, []);

  const handlePlaneBackgroundMouseDown = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!isEditMode || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('.child-widget-container')) return;
    if (target.closest('.dashboard-canvas-rnd')) return;
    if (target.closest('[data-canvas-child-list]')) return;
    if (target.closest('[data-canvas-child-list-root]')) return;

    if (e.shiftKey || e.altKey || modifierHeld) {
      e.preventDefault();
      e.stopPropagation();
      const rect = innerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const startX = (e.clientX - rect.left) / totalScale;
      const startY = (e.clientY - rect.top) / totalScale;
      let endX = startX;
      let endY = startY;
      let marqueeStarted = false;

      const onMove = (ev: MouseEvent) => {
        if (!innerRef.current) return;
        const r = innerRef.current.getBoundingClientRect();
        endX = (ev.clientX - r.left) / totalScale;
        endY = (ev.clientY - r.top) / totalScale;
        if (!marqueeStarted && (Math.abs(endX - startX) > 4 || Math.abs(endY - startY) > 4)) {
          marqueeStarted = true;
        }
        if (marqueeStarted) {
          setPlaneMarquee(normalizeMarqueeRect(startX, startY, endX, endY));
        }
      };

      const onUp = () => {
        setPlaneMarquee(null);
        if (marqueeStarted) {
          const marquee = normalizeMarqueeRect(startX, startY, endX, endY);
          const hits = plane.elements
            .filter(el => marqueeRectsIntersect(
              marquee,
              { x: el.x, y: el.y, width: el.width, height: el.height },
            ))
            .map(el => el.id);
          onSelectElements(hits, { additive: true });
        }
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      return;
    }

    onSelectElement(null);
  }, [isEditMode, modifierHeld, onSelectElement, onSelectElements, plane.elements, totalScale]);

  const handleCanvasGroupDragStart = useCallback((anchorId: string) => {
    if (selectedElementIds.length <= 1 || !selectedElementIds.includes(anchorId)) return;
    const origins = Object.fromEntries(
      plane.elements
        .filter(el => selectedElementIds.includes(el.id))
        .map(el => [el.id, { x: el.x, y: el.y }]),
    );
    setCanvasGroupDrag({ anchorId, origins, delta: { x: 0, y: 0 } });
  }, [plane.elements, selectedElementIds]);

  const handleCanvasGroupDragMove = useCallback((anchorId: string, x: number, y: number) => {
    setCanvasGroupDrag(prev => {
      if (!prev || prev.anchorId !== anchorId) return prev;
      const origin = prev.origins[anchorId];
      return { ...prev, delta: { x: x - origin.x, y: y - origin.y } };
    });
  }, []);

  const handleCanvasGroupDragStop = useCallback((anchorId: string, x: number, y: number) => {
    const group = canvasGroupDragRef.current;
    const round = (n: number) => Math.round(n * 2) / 2;
    if (!group || group.anchorId !== anchorId || selectedElementIds.length <= 1) {
      onUpdateElement(anchorId, { x: round(x), y: round(y) });
      setCanvasGroupDrag(null);
      return;
    }
    const origin = group.origins[anchorId];
    const delta = { x: x - origin.x, y: y - origin.y };
    onBatchUpdateElements(
      selectedElementIds.map(id => {
        const o = group.origins[id];
        return {
          elementId: id,
          patch: { x: round(o.x + delta.x), y: round(o.y + delta.y) },
        };
      }),
    );
    setCanvasGroupDrag(null);
  }, [onBatchUpdateElements, onUpdateElement, selectedElementIds]);

  // ─── Workspace Drop 處理（接受画布元件 & 画布群組的拖放） ─────────────
  const [isCanvasDragOver, setIsCanvasDragOver] = useState(false);

  const handleWorkspaceDragOver = useCallback((e: React.DragEvent) => {
    if (!isEditMode) return;
    e.preventDefault();
    setIsCanvasDragOver(true);
  }, [isEditMode]);

  const handleWorkspaceDragLeave = useCallback((e: React.DragEvent) => {
    // 只有离開內容區域時才清除
    if (!innerRef.current?.contains(e.relatedTarget as Node)) {
      setIsCanvasDragOver(false);
    }
  }, []);

  const handleWorkspaceDrop = useCallback((e: React.DragEvent) => {
    if (!isEditMode) return;
    e.preventDefault();
    e.stopPropagation();
    setIsCanvasDragOver(false);
    const canvasType = e.dataTransfer.getData('canvasType') || e.dataTransfer.getData('canvastype');
    const widgetType = (e.dataTransfer.getData('widgetType') || e.dataTransfer.getData('widgettype')) as WidgetType;
    if (!innerRef.current) return;
    const rect = innerRef.current.getBoundingClientRect();
    const rawX = (e.clientX - rect.left) / totalScale;
    const rawY = (e.clientY - rect.top) / totalScale;
    const x = Math.max(0, Math.round(rawX / 5) * 5);
    const y = Math.max(0, Math.round(rawY / 5) * 5);

    if (canvasType) {
      if (canvasType === 'canvas-tab-list') {
        onAddCanvas(false, x, y, 'standard', 'tab-list');
        return;
      }
      const isGroup = canvasType === 'canvas-group';
      const isMapPlatform = canvasType === 'canvas-map-platform';
      onAddCanvas(isGroup, x, y, isMapPlatform ? 'map-platform' : 'standard');
      return;
    }

    if (widgetType) {
      onAddCanvas(false, x, y, 'standard', widgetType);
    }
  }, [isEditMode, totalScale, onAddCanvas]);

  const isFitWidth = plane.viewportMode === 'fit-width';
  const isRuntimeFitWidth = !isEditMode && isFitWidth;

  return (
    <div
      ref={containerRef}
      className={`flex-1 relative workspace-bg ${isRuntimeFitWidth ? 'overflow-y-auto overflow-x-hidden' : 'overflow-hidden flex items-center justify-center'}`}
      style={{ 
        background: '#030712',
        cursor: painterActive
          ? 'crosshair'
          : isPanning
            ? 'grabbing'
            : (!isEditMode || !selectedElementId)
              ? 'grab'
              : 'default',
      }}
      onMouseDown={handleMouseDown}
    >
      {/* 縮放與平移控制（鎖定後固定 scale，仍可平移） */}
      <div
        className="transition-all duration-200 motion-reduce:transition-none"
        aria-hidden={zoomToolsCollapsed}
        style={{ position: isRuntimeFitWidth ? 'fixed' : 'absolute', bottom: 16, right: 16, zIndex: 200,
                 display: 'flex', alignItems: 'center', gap: 6,
                 background: 'rgba(16, 24, 40, 0.9)', border: '1px solid rgba(255,255,255,0.1)',
                 borderRadius: 10, padding: '6px 10px', boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                 opacity: zoomToolsCollapsed ? 0 : 1,
                 transform: zoomToolsCollapsed ? 'translateY(18px) scale(0.9)' : 'none',
                 pointerEvents: zoomToolsCollapsed ? 'none' : 'auto' }}
        onClick={e => e.stopPropagation()}
      >
        <button
          onClick={zoomOut}
          disabled={scaleLocked}
          style={{
            ...zoomBtnStyle,
            opacity: scaleLocked ? 0.35 : 1,
            cursor: scaleLocked ? 'not-allowed' : 'pointer',
          }}
          title={scaleLocked ? t('dashboard.planeWorkspace.zoomLocked') : t('dashboard.planeWorkspace.zoomOut')}
        >
          <ZoomOut size={14} />
        </button>
        <div style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.1)', margin: '0 2px' }} />
        <button onClick={zoomReset}
          style={{ ...zoomBtnStyle, gap: 6, padding: '2px 8px', fontSize: 11, fontFamily: FONT_FAMILY_PRIMARY, color: '#99A1AF' }}
          title={scaleLocked ? t('dashboard.planeWorkspace.resetLocked') : t('dashboard.planeWorkspace.reset')}>
          <Crosshair size={14} className="text-text-theme" />
          {Math.round(userZoom * 100)}%
        </button>
        <div style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.1)', margin: '0 2px' }} />
        <button
          onClick={zoomIn}
          disabled={scaleLocked}
          style={{
            ...zoomBtnStyle,
            opacity: scaleLocked ? 0.35 : 1,
            cursor: scaleLocked ? 'not-allowed' : 'pointer',
          }}
          title={scaleLocked ? t('dashboard.planeWorkspace.zoomLocked') : t('dashboard.planeWorkspace.zoomIn')}
        >
          <ZoomIn size={14} />
        </button>
        <div style={{ width: 1, height: 16, background: 'rgba(255,255,255,0.1)', margin: '0 2px' }} />
        <button
          onClick={toggleScaleLock}
          style={{
            ...zoomBtnStyle,
            color: scaleLocked ? '#00BCFF' : '#99A1AF',
          }}
          title={scaleLocked ? t('dashboard.planeWorkspace.unlockScale') : t('dashboard.planeWorkspace.lockScale')}
          aria-pressed={scaleLocked}
          aria-label={scaleLocked ? t('dashboard.planeWorkspace.unlockScaleAria') : t('dashboard.planeWorkspace.lockScaleAria')}
        >
          {scaleLocked ? <Lock size={14} /> : <LockOpen size={14} />}
        </button>
        <button
          type="button"
          onClick={() => { setZoomToolsCollapsed(true); writeZoomToolbarCollapsed(true); }}
          style={zoomBtnStyle}
          title={t('dashboardExt.workspace.collapseZoom', { defaultValue: '收起縮放工具' })}
          aria-label={t('dashboardExt.workspace.collapseZoom', { defaultValue: '收起縮放工具' })}
        >
          <ChevronsDownUp size={14} />
        </button>
      </div>
      {zoomToolsCollapsed && (
        <button
          type="button"
          className="transition-all duration-200 motion-reduce:transition-none"
          onClick={(e) => { e.stopPropagation(); setZoomToolsCollapsed(false); writeZoomToolbarCollapsed(false); }}
          style={{ ...zoomBtnStyle, position: isRuntimeFitWidth ? 'fixed' : 'absolute', bottom: 16, right: 16, zIndex: 201,
            width: 34, height: 28, background: 'rgba(16, 24, 40, 0.94)', border: '1px solid rgba(255,255,255,0.14)',
            borderRadius: 8, boxShadow: '0 4px 12px rgba(0,0,0,0.5)' }}
          title={t('dashboardExt.workspace.expandZoom', { defaultValue: '展開縮放工具' })}
          aria-label={t('dashboardExt.workspace.expandZoom', { defaultValue: '展開縮放工具' })}
        >
          <ChevronsUpDown size={15} />
        </button>
      )}

      {/* 平面容器（刻度尺僅編輯模式；自適應模式使用頂端對齊撐滿寬度） */}
      <div
        style={{
          width: isRuntimeFitWidth ? '100%' : undefined,
          height: isRuntimeFitWidth ? Math.ceil(plane.height * totalScale) : undefined,
          position: isRuntimeFitWidth ? 'relative' : undefined,
          overflow: isRuntimeFitWidth ? 'hidden' : undefined,
          flexShrink: 0,
        }}
      >
        <div
          ref={transformRef}
          style={{
            width: plane.width,
            height: plane.height,
            // transform 由 writeTransform 管（位移在 panRef），這裡不寫，免得 render 蓋回舊位移
            transformOrigin: isRuntimeFitWidth ? 'top left' : 'center center',
            position: isRuntimeFitWidth ? 'absolute' : 'relative',
            left: isRuntimeFitWidth ? 0 : undefined,
            top: isRuntimeFitWidth ? 0 : undefined,
            flexShrink: 0,
            paddingTop: isEditMode ? 20 : 0,
            paddingLeft: isEditMode ? 20 : 0,
          }}
        >
        {isEditMode ? (
          <>
            {/* 頂部刻度 */}
            <div style={{ position: 'absolute', top: 0, left: 30, right: 0, height: 30, overflow: 'hidden', pointerEvents: 'none' }}>
              {Array.from({ length: Math.ceil(plane.width / 10) + 1 }).map((_, i) => {
                const x = i * 10;
                const is50 = x % 50 === 0;
                const is100 = x % 100 === 0;
                return (
                  <div key={i} style={{
                    position: 'absolute', left: x, bottom: 0,
                    borderLeft: `1px solid ${is50 ? '#6A7282' : 'rgba(98, 116, 142, 0.3)'}`,
                    height: is50 ? 12 : 5,
                  }}>
                    {is50 && (
                      <span style={{
                        position: 'absolute', left: 4, bottom: 4,
                        fontSize: is100 ? 12 : 10,
                        fontWeight: is100 ? 'bold' : 'normal',
                        color: is100 ? '#D1D5DC' : '#99A1AF',
                        fontFamily: FONT_FAMILY_PRIMARY,
                      }}>{x}</span>
                    )}
                  </div>
                );
              })}
            </div>
            {/* 左側刻度 */}
            <div style={{ position: 'absolute', top: 30, left: 0, bottom: 0, width: 30, overflow: 'hidden', pointerEvents: 'none' }}>
              {Array.from({ length: Math.ceil(plane.height / 10) + 1 }).map((_, i) => {
                const y = i * 10;
                const is50 = y % 50 === 0;
                const is100 = y % 100 === 0;
                return (
                  <div key={i} style={{
                    position: 'absolute', top: y, right: 0,
                    borderTop: `1px solid ${is50 ? '#6A7282' : 'rgba(98, 116, 142, 0.3)'}`,
                    width: is50 ? 12 : 5,
                  }}>
                    {is50 && (
                      <span style={{
                        position: 'absolute', right: 4, top: 2,
                        fontSize: is100 ? 12 : 10,
                        fontWeight: is100 ? 'bold' : 'normal',
                        color: is100 ? '#D1D5DC' : '#99A1AF',
                        fontFamily: FONT_FAMILY_PRIMARY,
                        textAlign: 'right', width: 30,
                      }}>{y}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : null}

        {/* 內容區域 */}
        <div style={{
          position: 'absolute',
          top: isEditMode ? 30 : 0,
          left: isEditMode ? 30 : 0,
          width: plane.width, height: plane.height,
          backgroundColor: '#101828',
          backgroundImage: isEditMode
            ? `
                linear-gradient(rgba(0, 184, 219, 0.12) 1px, transparent 1px),
                linear-gradient(90deg, rgba(0, 184, 219, 0.12) 1px, transparent 1px),
                linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px),
                linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px)
              `
            : 'none',
          backgroundSize: isEditMode
            ? '100px 100px, 100px 100px, 5px 5px, 5px 5px'
            : undefined,
          border: isCanvasDragOver
            ? '2px solid rgba(0, 201, 81, 0.7)'
            : isEditMode ? '1px solid rgba(0, 184, 219, 0.35)' : 'none',
          borderRadius: isEditMode ? 2 : 0,
          overflow: 'hidden',
          transition: isPanning ? 'none' : 'border-color 0.2s ease',
          boxShadow: isEditMode ? '0 0 40px rgba(0,0,0,0.4)' : 'none',
        }}
        ref={innerRef}
        data-dashboard-plane="workspace"
        onMouseDown={handlePlaneBackgroundMouseDown}
        onDragOver={handleWorkspaceDragOver}
        onDragLeave={handleWorkspaceDragLeave}
        onDrop={handleWorkspaceDrop}
      >
        {dualCanvasEdit ? (
          <>
            {[0, dualCanvasEdit.laneW + dualCanvasEdit.gapW].map((left, i) => (
              <div
                key={i}
                style={{
                  position: 'absolute',
                  left,
                  top: 0,
                  width: dualCanvasEdit.designW,
                  height: dualCanvasEdit.designH,
                  border: '2px dashed rgba(173, 70, 255, 0.55)',
                  borderRadius: 4,
                  background: 'rgba(142, 81, 255, 0.04)',
                  pointerEvents: 'none',
                  zIndex: 2,
                  boxSizing: 'border-box',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: 4,
                    left: 6,
                    fontSize: 9,
                    fontFamily: FONT_FAMILY_PRIMARY,
                    fontWeight: 700,
                    color: 'rgba(173, 70, 255, 0.85)',
                  }}
                >
                  {i === 0 ? t('dashboard.planeWorkspace.defaultTemplate') : t('dashboard.planeWorkspace.normalTemplate')} {dualCanvasEdit.designW}×{dualCanvasEdit.designH}
                </div>
              </div>
            ))}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                dualCanvasEdit.onSelectGate();
              }}
              style={{
                position: 'absolute',
                left: dualCanvasEdit.laneW,
                top: 0,
                width: dualCanvasEdit.gapW,
                height: dualCanvasEdit.laneH,
                zIndex: 15,
                border: dualCanvasEdit.gateSelected
                  ? '2px solid rgba(0, 211, 242, 0.7)'
                  : '1px dashed rgba(98, 116, 142, 0.45)',
                borderRadius: 6,
                background: dualCanvasEdit.gateSelected
                  ? 'rgba(0, 184, 219, 0.12)'
                  : 'rgba(15, 23, 43, 0.65)',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                padding: 4,
              }}
              title={t('dashboard.planeWorkspace.gateSettingsTitle')}
            >
              <span
                style={{
                  writingMode: 'vertical-rl',
                  fontSize: 9,
                  fontFamily: FONT_FAMILY_PRIMARY,
                  fontWeight: 700,
                  color: dualCanvasEdit.gateSelected ? '#00D3F2' : '#99A1AF',
                  letterSpacing: '0.08em',
                }}
              >
                {t('dashboard.planeWorkspace.gateSettings')}
              </span>
            </button>
          </>
        ) : subcanvasDesignBounds
          && (subcanvasDesignBounds.width < plane.width || subcanvasDesignBounds.height < plane.height) ? (
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: subcanvasDesignBounds.width,
              height: subcanvasDesignBounds.height,
              border: '2px dashed rgba(173, 70, 255, 0.55)',
              borderRadius: 4,
              background: 'rgba(142, 81, 255, 0.04)',
              pointerEvents: 'none',
              zIndex: 2,
              boxSizing: 'border-box',
            }}
          >
            <div
              style={{
                position: 'absolute',
                top: 4,
                left: 6,
                fontSize: 9,
                fontFamily: FONT_FAMILY_PRIMARY,
                fontWeight: 700,
                color: 'rgba(173, 70, 255, 0.85)',
                letterSpacing: '0.04em',
              }}
            >
              {t('dashboard.planeWorkspace.runtimeTemplate', { w: subcanvasDesignBounds.width, h: subcanvasDesignBounds.height })}
            </div>
          </div>
        ) : null}

        {/* 拖曳時的暗色遮罩 */}
        {isDraggingAny && (
          <div style={{
            position: 'absolute', inset: 0, zIndex: 90,
            background: 'rgba(0,0,0,0.15)',
            pointerEvents: 'none',
          }} />
        )}

        {/* Canvas 拖放高亮提示 */}
        {isCanvasDragOver && (
          <div style={{
            position: 'absolute', inset: 0, zIndex: 95,
            background: 'rgba(0, 201, 81, 0.04)',
            pointerEvents: 'none',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            <div style={{
              background: 'rgba(16, 24, 40, 0.9)', color: '#00C951',
              border: '1px solid rgba(0, 201, 81, 0.4)',
              borderRadius: 8, padding: '8px 20px',
              fontSize: 13, fontFamily: FONT_FAMILY_PRIMARY, fontWeight: 'bold',
              boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
            }}>
              {t('dashboard.planeWorkspace.releaseToAdd')}
            </div>
          </div>
        )}

        {/* 平面名稱浮水印 */}
        <div style={{
          position: 'absolute', top: 8, left: 12, fontSize: 11,
          fontFamily: FONT_FAMILY_PRIMARY, color: 'rgba(0, 184, 219, 0.25)', pointerEvents: 'none', zIndex: 0,
        }}>
          {!isEditMode ? translateDashboardText(plane.name, i18n.language) : plane.name} — {plane.width} × {plane.height}
        </div>

        {/* 編輯模式提示標籤 */}
        {isEditMode && painterActive && fp?.armed && (
          <div style={{
            position: 'absolute', top: 8, right: 10, zIndex: 320,
            display: 'flex', alignItems: 'center', gap: 6,
            fontSize: 10, fontFamily: FONT_FAMILY_PRIMARY, fontWeight: 'bold',
            color: '#F4A8FF',
            background: 'rgba(225, 42, 251, 0.12)',
            border: '1px solid rgba(225, 42, 251, 0.45)',
            padding: '4px 10px', borderRadius: 6, pointerEvents: 'none',
            boxShadow: '0 4px 12px rgba(225, 42, 251, 0.2)',
          }}>
            <Paintbrush size={12} />
            {t('dashboard.planeWorkspace.formatPainter', { type: fp.armed.sourceType })}
          </div>
        )}
        {isEditMode && !painterActive && (
          <div style={{
            position: 'absolute', top: 8, right: 10, zIndex: 300,
            fontSize: 9, fontFamily: FONT_FAMILY_PRIMARY,
            color: 'rgba(0, 184, 219, 0.5)',
            background: 'rgba(0, 184, 219, 0.08)',
            border: '1px solid rgba(0, 184, 219, 0.2)',
            padding: '2px 6px', borderRadius: 4, pointerEvents: 'none',
          }}>
            {t('dashboard.planeWorkspace.editHint')}
          </div>
        )}

        {plane.elements.length === 0 ? (
          <div
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 text-center"
            style={{ top: 30, left: 30, width: plane.width, height: plane.height }}
          >
            <p className="text-body-s-bold text-text-secondary">{t('dashboard.planeWorkspace.emptyTitle')}</p>
            <p className="max-w-md text-body-xs text-text-quaternary">
              {t('dashboard.planeWorkspace.emptyHint')}
            </p>
          </div>
        ) : null}

        {/* Canvas 元件列表 */}
        {planeMarquee && (
          <div
            style={{
              position: 'absolute',
              left: planeMarquee.x,
              top: planeMarquee.y,
              width: planeMarquee.width,
              height: planeMarquee.height,
              border: '1px dashed rgba(0, 211, 242, 0.9)',
              background: 'rgba(0, 211, 242, 0.12)',
              pointerEvents: 'none',
              zIndex: 4000,
            }}
          />
        )}

        {plane.elements.map(el => {
          const groupOrigin = canvasGroupDrag?.origins[el.id];
          const canvasPositionOverride = groupOrigin && canvasGroupDrag
            ? { x: groupOrigin.x + canvasGroupDrag.delta.x, y: groupOrigin.y + canvasGroupDrag.delta.y }
            : null;
          const isSubcanvasPlane = plane.id.startsWith('template-plane');
          const showChildSelection = isSubcanvasPlane
            ? (plane.elements.length === 1 || el.id === selectedElementId)
            : selectedElementIds.includes(el.id);

          return (
          <CanvasElement
            key={el.id}
            element={el}
            isSelected={selectedElementIds.includes(el.id) || (isSubcanvasPlane && showChildSelection)}
            selectedChildIds={showChildSelection ? selectedChildIds : []}
            canvasPositionOverride={canvasPositionOverride}
            scale={totalScale}
            planeWidth={plane.width}
            planeHeight={plane.height}
            otherElements={plane.elements
              .filter(e => e.id !== el.id && !selectedElementIds.includes(e.id))
              .map(e => ({ id: e.id, x: e.x, y: e.y, width: e.width, height: e.height }))}
            isDimmed={isDraggingAny}
            isEditMode={isEditMode}
            onDragActiveChange={handleDragActiveChange}
            onSelect={(opts) => { if (isEditMode) onSelectElement(el.id, opts); }}
            onUpdate={(patch) => onUpdateElement(el.id, patch)}
            onDelete={() => onDeleteElement(el.id)}
            onAddChild={(type, x, y) => onAddChild(el.id, type, x, y)}
            onSelectChild={(childId, opts) => { if (isEditMode) onSelectChild(el.id, childId, opts); }}
            onSelectChildren={(childIds, opts) => { if (isEditMode) onSelectChildren(el.id, childIds, opts); }}
            onUpdateChild={(childId, patch) => onUpdateChild(el.id, childId, patch)}
            onBatchUpdateChildren={(updates) => onBatchUpdateChildren(el.id, updates)}
            onDeleteChild={(childId) => onDeleteChild(el.id, childId)}
            onEnterEditGroupMode={onEnterEditGroupMode}
            onEnterTabCanvasMode={onEnterTabCanvasMode}
            onEditSessionStart={onEditSessionStart}
            onCanvasGroupDragStart={handleCanvasGroupDragStart}
            onCanvasGroupDragMove={handleCanvasGroupDragMove}
            onCanvasGroupDragStop={handleCanvasGroupDragStop}
          />
          );
        })}
      </div>
      </div>
      </div>
    </div>
  );
}

import { Crosshair, Lock, LockOpen, ZoomIn, ZoomOut } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import "../../i18n";
import { stepPlaneZoom } from "../dashboard/utils/planeViewScaleLock";
import { IconButton } from '../../components/ui';

type ViewState = { zoom: number; x: number; y: number; locked: boolean };

const DEFAULT_VIEW: ViewState = { zoom: 1, x: 0, y: 0, locked: false };
const STORAGE_PREFIX = "syncdrive_degraded_map_view:";
const DRAG_THRESHOLD_PX = 4;

function readView(key: string): ViewState {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return DEFAULT_VIEW;
    const parsed = JSON.parse(raw) as Partial<ViewState>;
    const zoom = Number(parsed.zoom);
    const x = Number(parsed.x);
    const y = Number(parsed.y);
    return {
      zoom: Number.isFinite(zoom) ? Math.max(0.2, Math.min(5, zoom)) : 1,
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
      locked: parsed.locked === true,
    };
  } catch {
    return DEFAULT_VIEW;
  }
}

function writeView(key: string, view: ViewState) {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(view));
  } catch {
    // ignore storage quota errors
  }
}

export function zoomAround(
  view: ViewState,
  nextZoom: number,
  point: { x: number; y: number },
): ViewState {
  if (nextZoom === view.zoom) return view;
  const ratio = nextZoom / view.zoom;
  return {
    ...view,
    zoom: nextZoom,
    x: point.x - (point.x - view.x) * ratio,
    y: point.y - (point.y - view.y) * ratio,
  };
}

export function MapViewport({
  storageKey,
  children,
}: {
  storageKey: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const containerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<ViewState>(() => readView(storageKey));
  const viewRef = useRef(view);
  useLayoutEffect(() => {
    viewRef.current = view;
  });

  useEffect(() => {
    writeView(storageKey, view);
  }, [storageKey, view]);

  const center = () => {
    const rect = containerRef.current?.getBoundingClientRect();
    return rect ? { x: rect.width / 2, y: rect.height / 2 } : { x: 0, y: 0 };
  };
  const step = (direction: 1 | -1) =>
    setView((current) =>
      current.locked
        ? current
        : zoomAround(current, stepPlaneZoom(current.zoom, direction), center()),
    );
  const fit = () =>
    setView((current) =>
      current.locked ? current : { ...DEFAULT_VIEW, locked: false },
    );
  const toggleLock = () =>
    setView((current) => ({ ...current, locked: !current.locked }));

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;
    const onWheel = (event: WheelEvent) => {
      if (viewRef.current.locked) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect();
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      if (event.ctrlKey || event.metaKey) {
        setView((current) =>
          zoomAround(
            current,
            stepPlaneZoom(current.zoom, event.deltaY < 0 ? 1 : -1),
            point,
          ),
        );
        return;
      }
      setView((current) => ({
        ...current,
        x: current.x - event.deltaX,
        y: current.y - event.deltaY,
      }));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, []);

  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    active: boolean;
  } | null>(null);

  const onPointerDown = useCallback((event: React.PointerEvent) => {
    if (viewRef.current.locked || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("[data-map-viewport-controls]"))
      return;
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: viewRef.current.x,
      originY: viewRef.current.y,
      active: false,
    };
  }, []);
  const onPointerMove = useCallback((event: React.PointerEvent) => {
    const state = drag.current;
    if (!state || state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.active) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      state.active = true;
      containerRef.current?.setPointerCapture(event.pointerId);
    }
    setView((current) =>
      current.locked
        ? current
        : { ...current, x: state.originX + dx, y: state.originY + dy },
    );
  }, []);
  const endDrag = useCallback((event: React.PointerEvent) => {
    if (drag.current?.pointerId !== event.pointerId) return;
    if (containerRef.current?.hasPointerCapture(event.pointerId))
      containerRef.current.releasePointerCapture(event.pointerId);
    drag.current = null;
  }, []);

  return (
    <div
      ref={containerRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      className={`relative h-full w-full touch-none overflow-hidden ${view.locked ? "" : "cursor-grab active:cursor-grabbing"}`}
    >
      <div
        className="absolute inset-0"
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`,
          transformOrigin: "0 0",
        }}
      >
        {children}
      </div>
      <div
        data-map-viewport-controls
        className="absolute right-3 bottom-3 z-10 flex items-center gap-0.5 rounded-xl border border-border-quaternary bg-surface-primary p-1 shadow-lg"
      >
        <IconButton
          size="small"
          hierarchy="subordinate"
          variant="standard"
          disabled={view.locked}
          onPress={() => step(-1)}
          label={t("degradedOp.viewport.zoomOut")}
          title={view.locked ? t("degradedOp.viewport.viewLocked") : t("degradedOp.viewport.zoomOut5")}
          icon={<ZoomOut />}
        />
        <span
          className="min-w-12 text-center font-mono text-body-xs text-text-secondary"
          aria-label={t("degradedOp.viewport.zoomRatioAria")}
        >
          {Math.round(view.zoom * 100)}%
        </span>
        <IconButton
          size="small"
          hierarchy="subordinate"
          variant="standard"
          disabled={view.locked}
          onPress={() => step(1)}
          label={t("degradedOp.viewport.zoomIn")}
          title={view.locked ? t("degradedOp.viewport.viewLocked") : t("degradedOp.viewport.zoomIn5")}
          icon={<ZoomIn />}
        />
        <IconButton
          size="small"
          hierarchy="subordinate"
          variant="standard"
          disabled={view.locked}
          onPress={fit}
          label={t("degradedOp.viewport.fitView")}
          title={view.locked ? t("degradedOp.viewport.viewLocked") : t("degradedOp.viewport.fitAndReset")}
          icon={<Crosshair />}
        />
        <IconButton
          size="small"
          hierarchy="subordinate"
          variant="standard"
          className={view.locked ? "text-status-warning" : undefined}
          pressed={view.locked}
          onPress={toggleLock}
          label={view.locked ? t("degradedOp.viewport.unlockView") : t("degradedOp.viewport.lockView")}
          title={view.locked ? t("degradedOp.viewport.unlockView") : t("degradedOp.viewport.lockViewHint")}
          icon={view.locked ? <Lock /> : <LockOpen />}
        />
      </div>
    </div>
  );
}

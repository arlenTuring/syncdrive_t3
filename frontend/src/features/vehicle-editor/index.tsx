import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowLeft, Bus, Copy, Download, Pencil, Redo2, Save, Undo2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import i18n from '../../i18n';
import { VariableProvider } from '../dashboard/VariableContext';
import { ComponentPalette } from './ComponentPalette';
import { VehiclePreviewTestPanel } from './components/VehiclePreviewTestPanel';
import { NewVehicleDialog } from './NewVehicleDialog';
import { PropertiesPanel } from './PropertiesPanel';
import { VehicleList } from './VehicleList';
import { VehicleWorkspace } from './VehicleWorkspace';
import { useVehicleEditor } from './useVehicleEditor';
import { VehicleDefinitionConflictError, type VehicleModelReference } from './api/vehicleDefinitionsApi';
import type { VehicleDefinition } from './types';
import { VEHICLE_NUDGE_SHIFT_STEP, VEHICLE_NUDGE_STEP } from './utils/vehicleNudge';
import { Button, IconButton } from '../../components/ui';

function isTextEditingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/** 引用說明（刪除被擋下時列給使用者看） */
export function describeVehicleModelReference(ref: VehicleModelReference): string {
  if (ref.kind === 'default') return i18n.t('mapFenceExt.vehicleEditorExt.refDefault');
  if (ref.kind === 'map') return i18n.t('mapFenceExt.vehicleEditorExt.refMap', { mapId: ref.mapId });
  return ref.label
    ? i18n.t('mapFenceExt.vehicleEditorExt.refDashboardWithLabel', { plane: ref.planeName, label: ref.label })
    : i18n.t('mapFenceExt.vehicleEditorExt.refDashboard', { plane: ref.planeName });
}

/**
 * 車輛模型管理（圖資管理 → 車輛模型）：模型清單、新增、編輯、複製、刪除、匯入匯出。
 * 編輯器本體、元件、素材、資料綁定、預覽與編輯歷史都是既有的 vehicle-editor。
 */
export default function VehicleEditor({
  renderUsage,
  onModelsChanged,
  initialVehicleId = null,
}: {
  renderUsage?: (vehicle: VehicleDefinition) => ReactNode;
  /** 清單變了（父層重抓引用與預設設定用） */
  onModelsChanged?: (models: VehicleDefinition[]) => void;
  /** 一進來就打開這個模型（從儀表板「前往圖資管理編輯」） */
  initialVehicleId?: string | null;
} = {}) {
  const { t } = useTranslation();
  const {
    vehicles,
    loadState,
    syncState,
    reloadFromServer,
    takeServerVersion,
    activeVehicle,
    activeVehicleId,
    setActiveVehicleId,
    selectedElementId,
    selectedElementIds,
    selectedElement,
    selectElement,
    selectElements,
    createVehicle,
    deleteVehicle,
    duplicateVehicle,
    exportVehiclesJson,
    importVehiclesFromFile,
    flushSave,
    updateVehicle,
    addElement,
    updateElement,
    batchUpdateElements,
    deleteElement,
    deleteSelectedElements,
    nudgeSelectedElements,
    rotateElement,
    beginEditSession,
    copySelectedElement,
    pasteElement,
    undo,
    redo,
    canUndo,
    canRedo,
    hasClipboard,
  } = useVehicleEditor();

  const hasClipboardRef = useRef(hasClipboard);
  hasClipboardRef.current = hasClipboard;

  const [view, setView] = useState<'list' | 'editor'>('list');
  const [showNewDialog, setShowNewDialog] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'ok'>('idle');
  const [importStatus, setImportStatus] = useState<'idle' | 'ok' | 'error'>('idle');
  const [listMessage, setListMessage] = useState<string | null>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);
  const readOnly = loadState !== 'ready';
  const onModelsChangedRef = useRef(onModelsChanged);
  useEffect(() => {
    onModelsChangedRef.current = onModelsChanged;
  });
  const modelKey = vehicles.map((v) => `${v.id}:${v.serverVersion ?? ''}`).join('|');
  useEffect(() => {
    if (loadState === 'ready') onModelsChangedRef.current?.(vehicles);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelKey, loadState]);
  const openedInitial = useRef(false);
  useEffect(() => {
    if (openedInitial.current || !initialVehicleId || loadState !== 'ready') return;
    openedInitial.current = true;
    if (vehicles.some((v) => v.id === initialVehicleId)) {
      setActiveVehicleId(initialVehicleId);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- 後端清單讀到之後只開一次
      setView('editor');
    }
  }, [initialVehicleId, loadState, vehicles, setActiveVehicleId]);

  const handleDelete = async (id: string) => {
    setListMessage(null);
    try {
      await deleteVehicle(id);
    } catch (error) {
      if (error instanceof VehicleDefinitionConflictError && error.references?.length) {
        setListMessage(
          `${error.message}：${error.references.map(describeVehicleModelReference).join(t('common.listSeparator'))}`,
        );
      } else {
        setListMessage(error instanceof Error ? error.message : t('mapFenceExt.vehicleEditorExt.deleteFailed'));
      }
    }
  };

  const toggleEditMode = useCallback(() => {
    setIsEditMode((v) => {
      if (v) selectElement(null);
      return !v;
    });
  }, [selectElement]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'e' || e.key === 'E') {
        if (view === 'editor' && !showNewDialog) toggleEditMode();
      }
      if (e.key === 'Escape' && isEditMode) {
        selectElement(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, showNewDialog, isEditMode, toggleEditMode, selectElement]);

  useEffect(() => {
    if (view !== 'editor' || !isEditMode) return;

    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;

      if (
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown' ||
        e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight'
      ) {
        if (isTextEditingTarget(e.target)) return;
        if (selectedElementIds.length === 0) return;
        if (e.repeat) return;
        e.preventDefault();
        const step = e.shiftKey ? VEHICLE_NUDGE_SHIFT_STEP : VEHICLE_NUDGE_STEP;
        const dx =
          e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy =
          e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        nudgeSelectedElements(dx, dy);
        return;
      }

      if (mod && e.key.toLowerCase() === 'a') {
        if (isTextEditingTarget(e.target)) return;
        if (!activeVehicle?.elements.length) return;
        e.preventDefault();
        selectElements(activeVehicle.elements.map((el) => el.id));
        return;
      }
      if (mod && e.key.toLowerCase() === 'z') {
        if (isTextEditingTarget(e.target)) return;
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        if (isTextEditingTarget(e.target)) return;
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'c') {
        if (isTextEditingTarget(e.target)) return;
        if (!selectedElementId) return;
        e.preventDefault();
        copySelectedElement();
        return;
      }
      if (mod && e.key.toLowerCase() === 'v') {
        if (isTextEditingTarget(e.target)) return;
        if (!hasClipboardRef.current()) return;
        e.preventDefault();
        pasteElement();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (isTextEditingTarget(e.target)) return;
        if (!activeVehicleId) return;
        e.preventDefault();
        if (selectedElementIds.length > 1) {
          deleteSelectedElements(activeVehicleId);
        } else if (selectedElementId) {
          deleteElement(activeVehicleId, selectedElementId);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    view,
    isEditMode,
    selectedElementId,
    selectedElementIds,
    activeVehicleId,
    activeVehicle,
    selectElements,
    undo,
    redo,
    copySelectedElement,
    pasteElement,
    deleteElement,
    deleteSelectedElements,
    nudgeSelectedElements,
  ]);

  const handleSelectVehicle = (id: string) => {
    setActiveVehicleId(id);
    setView('editor');
    setIsEditMode(false);
    selectElement(null);
  };

  const handleCreate = (name: string, width: number, height: number) => {
    createVehicle(name, width, height);
    setShowNewDialog(false);
    setView('editor');
    setIsEditMode(true);
    setSaveStatus('ok');
    setTimeout(() => setSaveStatus('idle'), 1500);
  };

  const handleSaveFeedback = () => {
    flushSave();
    setSaveStatus('ok');
    setTimeout(() => setSaveStatus('idle'), 1500);
  };

  const handleImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const addedIds = await importVehiclesFromFile(file);
      setImportStatus(addedIds.length > 0 ? 'ok' : 'error');
    } catch {
      setImportStatus('error');
    } finally {
      if (importFileInputRef.current) importFileInputRef.current.value = '';
      window.setTimeout(() => setImportStatus('idle'), 2000);
    }
  };

  const handleUpdatePreviewData = useCallback(
    (previewData: Record<string, unknown>) => {
      if (activeVehicleId) updateVehicle(activeVehicleId, { previewData });
    },
    [activeVehicleId, updateVehicle],
  );

  if (view === 'list') {
    return (
      <div className="flex h-full min-h-0 w-full flex-col">
        <VehicleList
          vehicles={vehicles}
          readOnly={readOnly}
          renderUsage={renderUsage}
          banner={
            loadState !== 'ready' || listMessage ? (
              <div
                role="status"
                className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-body-xs ${
                  listMessage || loadState === 'offline'
                    ? 'border-border-danger-light bg-status-error-light text-status-error-emphasis'
                    : 'border-border-quaternary bg-surface-primary text-text-tertiary'
                }`}
              >
                <span>
                  {listMessage ??
                    (loadState === 'loading'
                      ? t('mapFenceExt.vehicleEditorExt.loadingServerReadOnly')
                      : t('mapFenceExt.vehicleEditorExt.offlineReadOnly'))}
                </span>
                {loadState === 'offline' ? (
                  <Button hierarchy="subordinate" variant="text" onPress={() => void reloadFromServer()}>{t('common.retry')}</Button>
                ) : listMessage ? (
                  <Button hierarchy="subordinate" variant="tonal" onPress={() => setListMessage(null)}>{t('common.close')}</Button>
                ) : null}
              </div>
            ) : null
          }
          onSelect={handleSelectVehicle}
          onCreate={() => setShowNewDialog(true)}
          onDelete={handleDelete}
          onDuplicate={duplicateVehicle}
          onExportOne={(id) => exportVehiclesJson([id])}
          onExportAll={() => exportVehiclesJson()}
          onImportFile={async (file) => (await importVehiclesFromFile(file)).length}
        />
        {showNewDialog && (
          <NewVehicleDialog
            onConfirm={handleCreate}
            onCancel={() => setShowNewDialog(false)}
          />
        )}
      </div>
    );
  }

  if (!activeVehicle) {
    return (
      <div className="flex h-full items-center justify-center text-text-quaternary">
        {t('vehicleEditor.editor.notFound')}
      </div>
    );
  }

  return (
    <VariableProvider variables={{}}>
      <div className="flex h-full min-h-0 w-full flex-col">
        <header className="flex shrink-0 items-center gap-3 border-b border-border-quaternary bg-surface-sub-background px-4 py-2.5">
          <Button hierarchy="subordinate" variant="standard" onPress={() => {
              flushSave();
              setView('list');
              setIsEditMode(false);
              selectElement(null);
            }} leadingIcon={<ArrowLeft />}>{t('vehicleEditor.editor.backToList')}</Button>
          <div className="flex items-center gap-2 border-l border-border-quaternary pl-3">
            <Bus size={16} className="text-status-warning" />
            <span className="text-body-s-bold text-text-primary">{activeVehicle.name}</span>
            <span className="font-mono text-caption-2 text-text-disabled">
              {activeVehicle.width}×{activeVehicle.height}
            </span>
          </div>
          <SyncBadge
            state={syncState[activeVehicle.id]}
            unsaved={activeVehicle.serverVersion === undefined}
            onTakeServer={() => takeServerVersion(activeVehicle.id)}
          />
          <div className="ml-auto flex items-center gap-2">
            <Button hierarchy="subordinate" variant="outlined" title={t('vehicleEditor.editor.duplicateTitle')} onPress={() => {
                if (activeVehicleId) duplicateVehicle(activeVehicleId);
              }} leadingIcon={<Copy />}>{t('common.duplicate')}</Button>
            <Button hierarchy="subordinate" variant="outlined" title={t('vehicleEditor.editor.exportTitle')} onPress={() => {
                if (activeVehicleId) exportVehiclesJson([activeVehicleId]);
              }} leadingIcon={<Download />}>{t('vehicleEditor.editor.export')}</Button>
            <Button hierarchy="subordinate" variant="outlined" title={t('vehicleEditor.editor.importTitle')} onPress={() => importFileInputRef.current?.click()} leadingIcon={<Upload />}>{importStatus === 'ok'
                ? t('vehicleEditor.editor.importOk')
                : importStatus === 'error'
                  ? t('vehicleEditor.editor.importFail')
                  : t('vehicleEditor.editor.import')}</Button>
            <input
              ref={importFileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => void handleImportFile(e.target.files?.[0])}
            />
            {isEditMode && (
              <>
                <IconButton hierarchy="subordinate" variant="outlined" onPress={undo} disabled={!canUndo} title={t('vehicleEditor.editor.undoTitle')} label={t('vehicleEditor.editor.undoTitle')} icon={<Undo2 />} />
                <IconButton hierarchy="subordinate" variant="outlined" onPress={redo} disabled={!canRedo} title={t('vehicleEditor.editor.redoTitle')} label={t('vehicleEditor.editor.redoTitle')} icon={<Redo2 />} />
              </>
            )}
            <Button hierarchy={isEditMode ? 'superior' : 'subordinate'} variant={isEditMode ? 'filled' : 'outlined'} leadingIcon={<Pencil />} disabled={readOnly || syncState[activeVehicle.id]?.status === 'conflict'} title={readOnly ? t('mapFenceExt.vehicleEditorExt.notLoadedReadOnlyTitle') : undefined} onPress={toggleEditMode}>{isEditMode ? t('vehicleEditor.editor.editing') : t('vehicleEditor.editor.edit')}</Button>
            <Button hierarchy="subordinate" variant="outlined" onPress={handleSaveFeedback} leadingIcon={<Save />}>{saveStatus === 'ok' ? t('vehicleEditor.editor.autoSaved') : t('vehicleEditor.editor.save')}</Button>
          </div>
        </header>

          <div className="flex min-h-0 flex-1">
            <VehicleWorkspace
              vehicle={activeVehicle}
              selectedElementIds={selectedElementIds}
              isEditMode={isEditMode}
              onSelectElement={selectElement}
              onSelectElements={selectElements}
              onBeginEditSession={beginEditSession}
              onUpdateElement={(id, patch, options) => {
                if (activeVehicleId) updateElement(activeVehicleId, id, patch, options);
              }}
              onBatchUpdateElements={(updates, options) => {
                if (activeVehicleId) batchUpdateElements(activeVehicleId, updates, options);
              }}
              onResizeCanvas={(patch, options) => {
                if (!activeVehicleId) return;
                updateVehicle(
                  activeVehicleId,
                  { width: patch.width, height: patch.height },
                  options,
                );
              }}
              onAddElement={(type, x, y) => {
                if (activeVehicleId) addElement(activeVehicleId, type, x, y);
              }}
              onRotateLeft90={(id) => {
                if (activeVehicleId) rotateElement(activeVehicleId, id, -90);
              }}
              onRotateRight90={(id) => {
                if (activeVehicleId) rotateElement(activeVehicleId, id, 90);
              }}
              onRotateDelta={(id, delta) => {
                if (activeVehicleId) rotateElement(activeVehicleId, id, delta);
              }}
            />
            <PropertiesPanel
              vehicle={activeVehicle}
              selectedElement={selectedElement}
              selectedCount={selectedElementIds.length}
              onUpdateVehicle={(patch) => {
                if (activeVehicleId) updateVehicle(activeVehicleId, patch);
              }}
              onUpdateElement={(id, patch, options) => {
                if (activeVehicleId) updateElement(activeVehicleId, id, patch, options);
              }}
              onDeleteElement={(id) => {
                if (activeVehicleId) deleteElement(activeVehicleId, id);
              }}
            />
          </div>

          <ComponentPalette
            isEditMode={isEditMode}
            onAddAtCenter={(type) => {
              if (!activeVehicleId || !activeVehicle) return;
              const x = Math.round(activeVehicle.width / 2 - 20);
              const y = Math.round(activeVehicle.height / 2 - 20);
              addElement(activeVehicleId, type, x, y);
            }}
          />
          {!isEditMode && (
            <VehiclePreviewTestPanel
              vehicle={activeVehicle}
              onUpdatePreviewData={handleUpdatePreviewData}
            />
          )}
        </div>
      </VariableProvider>
  );
}

function SyncBadge({
  state,
  unsaved,
  onTakeServer,
}: {
  state: ReturnType<typeof useVehicleEditor>['syncState'][string] | undefined;
  unsaved: boolean;
  onTakeServer: () => void;
}) {
  const { t } = useTranslation();
  if (state?.status === 'conflict') {
    return (
      <span className="flex items-center gap-2 rounded-md bg-status-error-light px-2 py-1 text-body-xs text-status-error-emphasis">
        {state.message}
        <Button hierarchy="subordinate" variant="text" onPress={onTakeServer}>
          {state.current
            ? t('mapFenceExt.vehicleEditorExt.takeServerVersion')
            : t('mapFenceExt.vehicleEditorExt.removeLocalCopy')}
        </Button>
      </span>
    );
  }
  if (state?.status === 'error')
    return (
      <span className="rounded-md bg-status-error-light px-2 py-1 text-body-xs text-status-error-emphasis">
        {t('mapFenceExt.vehicleEditorExt.unsavedError', { message: state.message })}
      </span>
    );
  if (state?.status === 'saving')
    return <span className="text-body-xs text-text-quaternary">{t('mapFenceExt.vehicleEditorExt.saving')}</span>;
  if (state?.status === 'saved')
    return <span className="text-body-xs text-status-success">{t('mapFenceExt.vehicleEditorExt.savedToServer')}</span>;
  if (unsaved)
    return <span className="text-body-xs text-status-warning">{t('mapFenceExt.vehicleEditorExt.notSavedYet')}</span>;
  return null;
}

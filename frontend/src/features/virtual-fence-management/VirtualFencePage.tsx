import { SiteSelect } from '../../components/SiteSelect';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Search } from 'lucide-react';
import type { MapAreaObject, MapPixelSize } from '../map-editor/types/area';
import { DEFAULT_MAP_PIXEL_SIZE } from '../map-editor/types/area';
import { FenceFormPanel } from './components/FenceFormPanel';
import { FenceListPanel } from './components/FenceListPanel';
import { FenceMapPanel } from './components/FenceMapPanel';
import { FenceViewPanel } from './components/FenceViewPanel';
import { toListItem } from './fenceModel';
import { loadActiveMapContext } from './loadActiveMapContext';
import {
  draftFromFence,
  emptyFenceDraft,
  type FenceDraft,
  type FenceEnableFilter,
  type FencePageMode,
  type VirtualFence,
} from './types';
import {
  deleteVirtualFence,
  loadVirtualFences,
  upsertVirtualFence,
} from './virtualFenceStore';
import { systemAlert, systemConfirm } from '../../lib/systemDialog';
import { Button, IconButton } from '../../components/ui';
import { useAuth } from '../access-control/AuthContext';

const SELECT =
  'h-9 rounded-lg border border-border-quaternary bg-surface-primary px-3 text-body-s text-text-primary outline-none focus:border-border-theme-light';

export function VirtualFencePage() {
  const { t } = useTranslation();
  // 沒有權限的動作不顯示（BUG-083）
  const { can } = useAuth();
  const canCreate = can('site.virtual-fence.create');
  const canEdit = can('site.virtual-fence.edit');
  const canDelete = can('site.virtual-fence.delete');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mapId, setMapId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [areas, setAreas] = useState<MapAreaObject[]>([]);
  const [pixelSize, setPixelSize] = useState<MapPixelSize>(DEFAULT_MAP_PIXEL_SIZE);
  const [pixelOrigin, setPixelOrigin] = useState({ x: 0, y: 0 });
  const [fences, setFences] = useState<VirtualFence[]>([]);

  const [enableFilter, setEnableFilter] = useState<FenceEnableFilter>('all');
  const [listSearch, setListSearch] = useState('');
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set());
  /**
   * 左側面板預設收合。
   *
   * 進頁面時使用者要看的是<strong>整張地圖</strong>——先看清楚場域全貌，再決定要點
   * 哪一條圍籬。清單展開會把地圖擠掉三分之一，而它在這個時間點還沒有任何資訊價值
   * （使用者 2026-08-23）。要用時按展開鈕即可。
   */
  const [listCollapsed, setListCollapsed] = useState(true);
  const [mode, setMode] = useState<FencePageMode>({ kind: 'browse' });
  const [draft, setDraft] = useState<FenceDraft>(emptyFenceDraft);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setNotice(null);
    void loadActiveMapContext()
      .then(async (result) => {
        if (cancelled) return;
        setMapId(result.mapId);
        setDisplayName(result.displayName);
        setAreas(result.areas);
        setPixelSize(result.pixelSize);
        setPixelOrigin(result.pixelOrigin);
        // 圍籬以後端為準；這台電腦若有舊版存的圍籬，第一次開頁時上傳
        let loaded;
        try {
          loaded = await loadVirtualFences(result.mapId, result.areas);
        } catch (err) {
          throw new Error(
            `${t('virtualFence.fencesLoadFailed')}${err instanceof Error ? `：${err.message}` : ''}`,
          );
        }
        if (cancelled) return;
        setFences(loaded.fences);
        if (loaded.uploaded > 0) setNotice(t('virtualFence.localUploaded', { count: loaded.uploaded }));
        else if (loaded.pending > 0) setNotice(t('virtualFence.localPending', { count: loaded.pending }));
        /**
         * 進頁面時<strong>不預選任何圍籬</strong>。
         *
         * 先前是自動選第一筆，於是右側資訊面板一進來就攤開某一條圍籬的名稱、涵蓋
         * 範圍與速限——那是使用者沒有要求的內容，卻看起來像是「目前生效的那一條」，
         * 容易被誤讀。清單順序也不代表重要性，選第一筆沒有任何依據
         * （使用者 2026-08-23）。維持瀏覽狀態，等使用者自己點。
         */
        setMode({ kind: 'browse' });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : t('virtualFence.loadFailed'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const fenceById = useMemo(() => {
    const map = new Map<string, VirtualFence>();
    for (const f of fences) map.set(f.id, f);
    return map;
  }, [fences]);

  const listItems = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return fences
      .map(toListItem)
      .filter((fence) => {
        if (enableFilter === 'enabled' && !fence.enabled) return false;
        if (enableFilter === 'disabled' && fence.enabled) return false;
        if (!q) return true;
        return fence.name.toLowerCase().includes(q);
      });
  }, [fences, enableFilter, listSearch]);

  const selectedId =
    mode.kind === 'view' || mode.kind === 'edit' ? mode.fenceId : null;
  const viewing = mode.kind === 'view' ? fenceById.get(mode.fenceId) : null;
  const isEditing = mode.kind === 'edit' || mode.kind === 'create';

  /** 眼睛開啟 → 地圖必須畫出該圍籬；編輯中的那筆改由可拖曳覆層顯示 */
  const mapShapes = useMemo(() => {
    const editingId = mode.kind === 'edit' ? mode.fenceId : null;
    return fences
      .filter(
        (f) =>
          !hiddenIds.has(f.id)
          && f.vertices.length >= 3
          && f.id !== editingId,
      )
      .map((f) => ({ id: f.id, vertices: f.vertices }));
  }, [fences, hiddenIds, mode]);

  const toggleHidden = (id: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openView = (id: string) => setMode({ kind: 'view', fenceId: id });

  const startEdit = (fenceId: string) => {
    const fence = fenceById.get(fenceId);
    if (!fence) return;
    setDraft(draftFromFence(fence));
    setMode({ kind: 'edit', fenceId });
  };

  const startCreate = () => {
    setDraft(emptyFenceDraft());
    setMode({ kind: 'create' });
  };

  const cancelEdit = () => {
    if (mode.kind === 'edit') setMode({ kind: 'view', fenceId: mode.fenceId });
    else setMode({ kind: 'browse' });
  };

  const saveDraft = async () => {
    if (!mapId || saving) return;
    if (mode.kind !== 'edit' && mode.kind !== 'create') return;
    setSaving(true);
    try {
      const result = await upsertVirtualFence(
        mapId,
        fences,
        mode.kind === 'edit' ? mode.fenceId : null,
        draft,
      );
      setFences(result.fences);
      setMode({ kind: 'view', fenceId: result.fenceId });
    } catch (err) {
      // 存檔失敗留在編輯畫面，草稿不丟
      await systemAlert(
        `${t('virtualFence.saveFailed')}${err instanceof Error ? `：${err.message}` : ''}`,
        { tone: 'danger' },
      );
    } finally {
      setSaving(false);
    }
  };

  const removeFence = async (fenceId: string) => {
    if (!mapId) return;
    if (!(await systemConfirm(t('virtualFence.confirmDelete'), { tone: 'danger' }))) return;
    try {
      setFences(await deleteVirtualFence(fences, fenceId));
      setMode({ kind: 'browse' });
    } catch (err) {
      await systemAlert(
        `${t('virtualFence.deleteFailed')}${err instanceof Error ? `：${err.message}` : ''}`,
        { tone: 'danger' },
      );
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col text-text-primary">
      <div className="relative flex shrink-0 items-center gap-2 border-b border-border-quaternary px-4 py-3">
        {!isEditing ? (
          <>
            <SiteSelect
              value={enableFilter}
              onChange={(e) => setEnableFilter(e.target.value as FenceEnableFilter)}
              className={SELECT}
              aria-label={t('virtualFence.enableFilterAria')}
            >
              <option value="all">{t('virtualFence.enableFilterAll')}</option>
              <option value="enabled">{t('virtualFence.enableFilterEnabled')}</option>
              <option value="disabled">{t('virtualFence.enableFilterDisabled')}</option>
            </SiteSelect>
            <IconButton size="small" hierarchy="subordinate" variant="standard" title={t('common.search')} onPress={() => {
        document
         .querySelector<HTMLInputElement>('[data-fence-list-search]')
         ?.focus();
       }} label={t('common.search')} icon={<Search />} />
            <div className="ml-auto flex min-w-0 items-center gap-3">
              {mapId ? (
                <p className="hidden truncate text-body-xs text-text-quaternary sm:block">
                  {t('virtualFence.currentMap', { name: displayName || mapId })}
                </p>
              ) : null}
              {canCreate ? <Button className="w-fit shrink-0" onPress={startCreate} leadingIcon={<Plus />}>{t('virtualFence.create')}</Button> : null}
            </div>
          </>
        ) : (
          <p className="absolute inset-x-0 text-center text-body-s tracking-[0.4px] text-text-secondary">
            {t('virtualFence.editing')}
          </p>
        )}
      </div>

      {notice ? (
        <div className="flex shrink-0 items-center gap-3 border-b border-border-quaternary bg-status-info-light px-4 py-2 text-body-s text-text-secondary">
          <p className="min-w-0 flex-1">{notice}</p>
          <Button size="compact" hierarchy="subordinate" variant="standard" className="w-fit shrink-0" onPress={() => setNotice(null)}>
            {t('common.close')}
          </Button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        {loading ? (
          <p className="flex flex-1 items-center justify-center text-body-s text-text-quaternary">
            {t('virtualFence.loading')}
          </p>
        ) : error ? (
          <p className="flex flex-1 items-center justify-center px-6 text-center text-body-s text-status-error-emphasis">
            {error}
          </p>
        ) : (
          <>
            {!isEditing ? (
              <FenceListPanel
                fences={listItems}
                selectedId={selectedId}
                hiddenIds={hiddenIds}
                search={listSearch}
                collapsed={listCollapsed}
                onCollapsedChange={setListCollapsed}
                onSearchChange={setListSearch}
                onSelect={openView}
                onToggleVisible={toggleHidden}
                onEdit={canEdit ? startEdit : undefined}
                onDelete={canDelete ? removeFence : undefined}
              />
            ) : null}

            <div className="min-h-0 min-w-0 flex-1 p-3">
              <FenceMapPanel
                areas={areas}
                pixelSize={pixelSize}
                pixelOrigin={pixelOrigin}
                mapShapes={mapShapes}
                editing={isEditing}
                coverage={isEditing ? draft.coverage : viewing?.coverage ?? []}
                vertices={isEditing ? draft.vertices : []}
                onShapeChange={
                  isEditing
                    ? (next) =>
                        setDraft((prev) => ({
                          ...prev,
                          coverage: next.coverage,
                          vertices: next.vertices,
                        }))
                    : undefined
                }
              />
            </div>

            {mode.kind === 'view' && viewing ? (
              <FenceViewPanel
                detail={viewing}
                onClose={() => setMode({ kind: 'browse' })}
                onEdit={canEdit ? () => startEdit(viewing.id) : undefined}
                onDelete={canDelete ? () => removeFence(viewing.id) : undefined}
              />
            ) : null}

            {mode.kind === 'edit' || mode.kind === 'create' ? (
              <FenceFormPanel
                mode={mode.kind}
                draft={draft}
                onChange={setDraft}
                onClose={cancelEdit}
                onCancel={cancelEdit}
                onSubmit={saveDraft}
              />
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

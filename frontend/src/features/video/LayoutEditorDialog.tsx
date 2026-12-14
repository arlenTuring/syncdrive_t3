import { GripHorizontal, LayoutGrid, Plus, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Rnd } from 'react-rnd';
import { SiteSelect } from '../../components/SiteSelect';
import { ErrorLine } from '../media-groups/dialogs';
import { videoApi, type SourceOption, type Tab } from './api';
import { aspectPresets, CANVAS, MIN_TILE, TILE_MAX, addTile, evenLayout, snapMove, snapRect, validLayout, validRect, type DraftTile, type Rect } from './layout';
import { Button, cn, Dialog, Field, TextInput } from '../../components/ui';
import { tokenVar } from '../../styles/tokens';

let keySeq = 0;
const nextKey = () => `draft-${(keySeq += 1)}`;

/**
 * 新增分頁／編輯版面（設計稿 2026-11-20）。這裡只顯示配置示意，不啟動任何播放器。
 *
 * - 新增時先填名稱、按「新增視窗」：第一個視窗滿版；之後分割選取的視窗（沒選就是最大的一個），其他視窗不動。
 * - 從視窗左上角的拖曳點移動，從邊或角拉伸大小；結束時對齊格線並吸附到畫布邊與其他視窗的邊。
 *   放開的位置不合法（越界、太小、重疊）就回到上一次合法的位置。
 * - 「均分版面」要使用者按下才會重新排列；取消不會寫入任何東西。
 */
export function LayoutEditorDialog({
  tab,
  options,
  onClose,
  onSaved,
}: {
  tab: Tab | null;
  options: SourceOption[];
  onClose: () => void;
  onSaved: (tab: Tab) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(() => (tab ? (tab.name === '監控總覽' ? t('video.monitor.defaultTabName') : tab.name) : ''));
  const [aspect, setAspect] = useState(tab?.canvasAspectRatio ?? 16 / 9);
  const [tiles, setTiles] = useState<DraftTile[]>(() => (tab ? [...tab.tiles].sort((a, b) => a.position - b.position).map((t) => ({ key: t.id, tileId: t.id, sourceId: t.sourceId, x: t.x, y: t.y, w: t.w, h: t.h })) : []));
  const [selected, setSelected] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // 放開位置不合法時強制重畫，讓 Rnd 回到最後合法的位置
  const [nonce, setNonce] = useState(0);
  const areaRef = useRef<HTMLDivElement>(null);
  const [areaWidth, setAreaWidth] = useState(800);

  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return undefined;
    const update = () => setAreaWidth(el.clientWidth);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // 畫布固定可用區：寬度依對話框、高度最多 58vh，依長寬比 fit
  const maxH = typeof window === 'undefined' ? 480 : Math.max(240, window.innerHeight * 0.58);
  const W = Math.max(200, Math.min(areaWidth, maxH * aspect));
  const H = W / aspect;
  const px = (v: number, total: number) => (v / CANVAS) * total;
  const norm = (v: number, total: number) => Math.round((v / total) * CANVAS);
  const sourceName = useMemo(() => new Map(options.map((o) => [o.id, o])), [options]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = window.setTimeout(() => setNotice(''), 2600);
    return () => window.clearTimeout(t);
  }, [notice]);

  const commit = (key: string, rect: Rect, mode: 'move' | 'resize') => {
    const others = tiles.filter((tItem) => tItem.key !== key);
    const snapped = mode === 'move' ? snapMove(rect, others) : snapRect(rect, others);
    if (!validRect(snapped, others)) {
      setNotice(snapped.w < MIN_TILE || snapped.h < MIN_TILE ? t('video.layoutEditor.tileTooSmallRevert') : t('video.layoutEditor.tileOverlapOrOutRevert'));
      setNonce((n) => n + 1);
      return;
    }
    setTiles((list) => list.map((tItem) => (tItem.key === key ? { ...tItem, ...snapped } : tItem)));
  };

  const add = () => {
    const next = addTile(tiles, selected, nextKey());
    if (!next) {
      setNotice(tiles.length >= TILE_MAX ? t('video.layoutEditor.maxTilesPerTab', { max: TILE_MAX }) : t('video.layoutEditor.selectedTileTooSmallToSplit'));
      return;
    }
    setTiles(next);
    setSelected(next[next.length - 1]?.key ?? null);
  };

  const remove = () => {
    if (!selected) return;
    setTiles((list) => list.filter((tItem) => tItem.key !== selected));
    setSelected(null);
  };

  const save = async () => {
    setError('');
    if (!name.trim()) return setError(t('video.layoutEditor.tabNameRequired'));
    if (!tiles.length) return setError(t('video.layoutEditor.atLeastOneTile'));
    if (!validLayout(tiles)) return setError(t('video.layoutEditor.invalidLayoutError'));
    setSaving(true);
    try {
      const rects = tiles.map((tItem) => ({ tileId: tItem.tileId, x: tItem.x, y: tItem.y, w: tItem.w, h: tItem.h }));
      const saved = tab
        ? await videoApi.saveLayout(tab.id, { expectedVersion: tab.version, name: name.trim(), canvasAspectRatio: aspect, tiles: rects })
        : await videoApi.createTab({ name: name.trim(), canvasAspectRatio: aspect, tiles: rects });
      onSaved(saved);
    } catch (reason) {
      setError((reason as Error).message);
      setSaving(false);
    }
  };

  const presets = aspectPresets();
  const aspectOptions = presets.some((p) => Math.abs(p.value - aspect) < 0.001) ? presets : [...presets, { value: aspect, label: t('video.aspectPresets.current', { ratio: aspect.toFixed(2) }) }];

  const ready = Boolean(name.trim()) && tiles.length > 0;

  return (
    <Dialog
      title={tab ? t('video.layoutEditor.editLayoutTitle') : t('video.layoutEditor.addTabTitle')}
      widthClassName="max-w-2xl"
      busy={saving}
      onClose={onClose}
      footer={
        <>
          <Button hierarchy="subordinate" variant="standard" onPress={onClose} disabled={saving}>{t('video.layoutEditor.cancel')}</Button>
          <Button onPress={() => void save()} disabled={saving || !ready}>{saving ? t('video.layoutEditor.saving') : tab ? t('video.layoutEditor.save') : t('video.layoutEditor.add')}</Button>
        </>
      }
    >
      <div className="grid gap-3 border-b border-border-quaternary pb-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
        <Field label={t('video.layoutEditor.tabNameLabel')} required>
          {(id) => <TextInput id={id} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={t('video.layoutEditor.inputPlaceholder')} />}
        </Field>
        <Field label={t('video.layoutEditor.aspectRatioLabel')}>
          {(id) => (
            <SiteSelect
              id={id}
              aria-label={t('video.layoutEditor.aspectRatioLabel')}
              value={String(aspect)}
              options={aspectOptions.map((p) => ({ value: String(p.value), label: p.label }))}
              onChange={(e) => setAspect(Number(e.target.value))}
              size="md"
              className="w-full"
            />
          )}
        </Field>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          onPress={add}
          disabled={tiles.length >= TILE_MAX}
          leadingIcon={<Plus />}
          title={selected ? t('video.layoutEditor.splitSelectedTitle', { count: tiles.length, max: TILE_MAX }) : t('video.layoutEditor.splitLargestTitle', { count: tiles.length, max: TILE_MAX })}
        >
          {t('video.layoutEditor.addTileBtn')}
        </Button>
        <Button hierarchy="subordinate" variant="tonal" onPress={() => setTiles((list) => evenLayout(list, aspect))} disabled={tiles.length < 2} leadingIcon={<LayoutGrid />}>{t('video.layoutEditor.evenLayoutBtn')}</Button>
        <Button hierarchy="danger" variant="standard" onPress={remove} disabled={!selected} leadingIcon={<Trash2 />} title={t('video.layoutEditor.deleteTileTitle')}>{t('video.layoutEditor.deleteBtn')}</Button>
      </div>
      <div ref={areaRef} className="mt-4 flex w-full justify-center">
        <div
          className="relative border border-dashed border-border-theme-light bg-surface-sub-background"
          style={{ width: W, height: H }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) setSelected(null);
          }}
        >
          {tiles.length === 0 ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-body-m text-text-secondary">{t('video.layoutEditor.noTilesYet')}</div>
          ) : null}
          {tiles.map((tItem, index) => {
            const src = tItem.sourceId ? sourceName.get(tItem.sourceId) : undefined;
            const isSel = selected === tItem.key;
            return (
              <Rnd
                key={`${tItem.key}-${nonce}`}
                bounds="parent"
                position={{ x: px(tItem.x, W), y: px(tItem.y, H) }}
                size={{ width: px(tItem.w, W), height: px(tItem.h, H) }}
                minWidth={px(MIN_TILE, W)}
                minHeight={px(MIN_TILE, H)}
                dragHandleClassName="layout-tile-handle"
                onDragStart={() => setSelected(tItem.key)}
                onResizeStart={() => setSelected(tItem.key)}
                onDragStop={(_e, d) => commit(tItem.key, { x: norm(d.x, W), y: norm(d.y, H), w: tItem.w, h: tItem.h }, 'move')}
                onResizeStop={(_e, _dir, ref, _delta, pos) => commit(tItem.key, { x: norm(pos.x, W), y: norm(pos.y, H), w: norm(ref.offsetWidth, W), h: norm(ref.offsetHeight, H) }, 'resize')}
                className="p-0.5"
                resizeHandleStyles={isSel ? { bottomRight: { width: 10, height: 10, right: -5, bottom: -5, background: tokenVar('link-theme-filled'), borderRadius: 999 } } : undefined}
              >
                <div
                  onPointerDown={() => setSelected(tItem.key)}
                  aria-label={t('video.layoutEditor.tileAria', { index: index + 1 })}
                  className={cn('relative h-full w-full overflow-hidden rounded border', isSel ? 'border-border-theme bg-surface-theme' : 'border-border-tertiary bg-surface-sub-background')}
                >
                  <div className="layout-tile-handle absolute left-0 top-0 flex size-7 cursor-move items-center justify-center" title={t('video.layoutEditor.dragToMoveTitle')}>
                    <GripHorizontal className={cn('size-4', isSel ? 'text-text-theme' : 'text-text-primary')} aria-hidden />
                  </div>
                  <div className={cn('flex h-full items-center justify-center px-6 text-center text-body-m', isSel ? 'text-text-theme' : 'text-text-primary')}>
                    <span className="truncate">{src ? src.name : tItem.sourceId ? t('video.layoutEditor.sourceDeleted') : t('video.layoutEditor.unassignedSource')}</span>
                  </div>
                </div>
              </Rnd>
            );
          })}
        </div>
      </div>
      {notice ? <p className="mt-2 text-center text-body-xs text-status-warning" role="status">{notice}</p> : null}
      {error ? <ErrorLine text={error} /> : null}
    </Dialog>
  );
}

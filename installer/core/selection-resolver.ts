import type { DataDiff, SyncDiffItem } from './types';

export interface ResolvedSelectionState {
  explicitIds: string[];
  autoLinkedIds: string[];
  effectiveIds: string[];
}

export interface SyncPreviewCategoryRow {
  categoryId: string;
  label: { 'zh-TW': string; 'en-US': string };
  addedCount: number;
  updatedCount: number;
}

export interface SyncPreviewSummary {
  categories: SyncPreviewCategoryRow[];
  totalAdded: number;
  totalUpdated: number;
  mapFileBytes: number;
  mediaFileBytes: number;
}

export function isSelectableSyncItem(item: SyncDiffItem): boolean {
  return item.status === 'added' || item.status === 'updated';
}

function indexItemsById(diff: DataDiff): Map<string, SyncDiffItem> {
  const map = new Map<string, SyncDiffItem>();
  for (const cat of diff.categories) {
    for (const item of cat.items) {
      map.set(item.itemId, item);
    }
  }
  return map;
}

export function resolveSelectionWithDependencies(
  diff: DataDiff,
  explicitIds: Iterable<string>,
): ResolvedSelectionState {
  const itemById = indexItemsById(diff);
  const explicitSet = new Set<string>();
  for (const id of explicitIds) {
    const item = itemById.get(id);
    if (item && isSelectableSyncItem(item)) {
      explicitSet.add(id);
    }
  }

  const autoLinkedSet = new Set<string>();
  const effectiveSet = new Set<string>(explicitSet);
  const queue = Array.from(explicitSet);

  while (queue.length > 0) {
    const currId = queue.shift()!;
    const curr = itemById.get(currId);
    if (!curr) continue;
    for (const depId of curr.dependencies) {
      const depItem = itemById.get(depId);
      if (!depItem || !isSelectableSyncItem(depItem)) continue;
      if (!effectiveSet.has(depId)) {
        effectiveSet.add(depId);
        if (!explicitSet.has(depId)) {
          autoLinkedSet.add(depId);
        }
        queue.push(depId);
      }
    }
  }

  return {
    explicitIds: Array.from(explicitSet).sort(),
    autoLinkedIds: Array.from(autoLinkedSet).sort(),
    effectiveIds: Array.from(effectiveSet).sort(),
  };
}

export function createDefaultSelectionState(diff: DataDiff): ResolvedSelectionState {
  const addedIds: string[] = [];
  for (const cat of diff.categories) {
    for (const item of cat.items) {
      if (item.status === 'added') {
        addedIds.push(item.itemId);
      }
    }
  }
  return resolveSelectionWithDependencies(diff, addedIds);
}

export function toggleItemSelection(
  diff: DataDiff,
  currentExplicitIds: Iterable<string>,
  targetItemId: string,
  checked: boolean,
): ResolvedSelectionState {
  const itemById = indexItemsById(diff);
  const target = itemById.get(targetItemId);
  const explicitSet = new Set<string>(currentExplicitIds);

  if (!target || !isSelectableSyncItem(target)) {
    return resolveSelectionWithDependencies(diff, explicitSet);
  }

  if (checked) {
    explicitSet.add(targetItemId);
    return resolveSelectionWithDependencies(diff, explicitSet);
  }

  // 取消勾選時：移除該項目本身，並遞迴取消所有直接或間接依賴它的項目 (§5.7 第 410 行)
  const reverseDeps = new Map<string, string[]>();
  for (const item of itemById.values()) {
    for (const depId of item.dependencies) {
      const arr = reverseDeps.get(depId) ?? [];
      arr.push(item.itemId);
      reverseDeps.set(depId, arr);
    }
  }

  const toRemove = new Set<string>([targetItemId]);
  const queue = [targetItemId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    for (const dependentId of reverseDeps.get(id) ?? []) {
      if (!toRemove.has(dependentId)) {
        toRemove.add(dependentId);
        queue.push(dependentId);
      }
    }
  }

  for (const remId of toRemove) {
    explicitSet.delete(remId);
  }

  return resolveSelectionWithDependencies(diff, explicitSet);
}

export function toggleCategorySelection(
  diff: DataDiff,
  currentExplicitIds: Iterable<string>,
  categoryId: string,
  checked: boolean,
): ResolvedSelectionState {
  const cat = diff.categories.find((c) => c.id === categoryId);
  if (!cat) return resolveSelectionWithDependencies(diff, currentExplicitIds);

  let state = resolveSelectionWithDependencies(diff, currentExplicitIds);
  if (checked) {
    const nextExplicit = new Set(state.explicitIds);
    for (const item of cat.items) {
      if (isSelectableSyncItem(item)) {
        nextExplicit.add(item.itemId);
      }
    }
    return resolveSelectionWithDependencies(diff, nextExplicit);
  }

  for (const item of cat.items) {
    if (isSelectableSyncItem(item)) {
      state = toggleItemSelection(diff, state.explicitIds, item.itemId, false);
    }
  }
  return state;
}

export function buildSyncPreviewSummary(
  diff: DataDiff,
  effectiveIds: Iterable<string>,
): SyncPreviewSummary {
  const selectedSet = new Set(effectiveIds);
  const categories: SyncPreviewCategoryRow[] = [];
  let totalAdded = 0;
  let totalUpdated = 0;
  let mapFileBytes = 0;
  let mediaFileBytes = 0;

  for (const cat of diff.categories) {
    let addedCount = 0;
    let updatedCount = 0;
    for (const item of cat.items) {
      if (!selectedSet.has(item.itemId)) continue;
      if (item.status === 'added') addedCount += 1;
      else if (item.status === 'updated') updatedCount += 1;

      if (cat.id === 'maps') mapFileBytes += item.fileBytes;
      else if (cat.id === 'media') mediaFileBytes += item.fileBytes;
    }
    if (addedCount > 0 || updatedCount > 0) {
      categories.push({
        categoryId: cat.id,
        label: cat.label,
        addedCount,
        updatedCount,
      });
      totalAdded += addedCount;
      totalUpdated += updatedCount;
    }
  }

  return {
    categories,
    totalAdded,
    totalUpdated,
    mapFileBytes,
    mediaFileBytes,
  };
}

import { useMemo, useState } from 'react';
import { FolderOpen, ImageIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  DASHBOARD_ICON_LIBRARY,
  PRESET_DASHBOARD_ICONS,
  getIconCategoryDescription,
  getIconCategoryLabel,
  getIconSetDescription,
  getIconSetLabel,
  getLibraryIconLabel,
  getPresetIconLabel,
  iconUrlFromSet,
  presetIconUrl,
  presetIconsForCategory,
  resolvePresetIconPath,
  type IconLibrarySet,
} from '../constants/iconLibrary';

export type IconPickerScope = 'presets' | 'vehicle-operations' | 'all';

export function DashboardIconPicker({
  value,
  setId,
  scope = 'all',
  onSelect,
  compact,
}: {
  value?: string;
  setId?: string;
  scope?: IconPickerScope;
  onSelect: (file: string, url: string, set: IconLibrarySet) => void;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const sets = useMemo(() => {
    if (scope === 'all') return DASHBOARD_ICON_LIBRARY;
    return DASHBOARD_ICON_LIBRARY.filter((s) => s.id === scope);
  }, [scope]);

  const initialSetId = setId ?? sets[0]?.id ?? 'presets';
  const [activeSetId, setActiveSetId] = useState(initialSetId);
  const activeSet = sets.find((s) => s.id === activeSetId) ?? sets[0];

  const selectedPath = resolvePresetIconPath(value);
  const initialCategory =
    PRESET_DASHBOARD_ICONS.find((i) => i.path === selectedPath)?.categoryId
    ?? 'navigation';
  const [activeCategoryId, setActiveCategoryId] = useState(initialCategory);

  if (!activeSet) return null;

  const isPresetSet = activeSet.id === 'presets' && activeSet.categories?.length;
  const activeCategory = activeSet.categories?.find((c) => c.id === activeCategoryId);
  const categoryDesc = getIconCategoryDescription(activeCategory, t);
  const setDesc = getIconSetDescription(activeSet, t);

  return (
    <div className={`rounded-lg border border-border-quaternary bg-surface-primary ${compact ? 'p-2' : 'p-2.5'}`}>
      {sets.length > 1 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {sets.map((set) => (
            <button
              key={set.id}
              type="button"
              onClick={() => setActiveSetId(set.id)}
              className={`px-2 py-0.5 rounded text-caption-2 font-semibold transition-colors ${
                activeSetId === set.id
                  ? 'bg-surface-theme text-text-theme border border-border-theme-light'
                  : 'bg-surface-secondary text-text-quaternary border border-border-quaternary hover:text-text-secondary'
              }`}
            >
              {getIconSetLabel(set, t)}
            </button>
          ))}
        </div>
      )}

      {isPresetSet ? (
        <>
          <div className="flex items-center gap-1 mb-2 text-caption-2 text-text-quaternary">
            <FolderOpen size={11} />
            <span>{t('dashboardExt.iconPicker.selectCategory', { defaultValue: '選擇分類' })}</span>
          </div>
          <div className="flex flex-wrap gap-1 mb-2">
            {activeSet.categories!.map((cat) => {
              const count = presetIconsForCategory(cat.id).length;
              if (count === 0) return null;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategoryId(cat.id)}
                  className={`px-2 py-0.5 rounded text-caption-2 font-semibold transition-colors ${
                    activeCategoryId === cat.id
                      ? 'bg-violet-600/25 text-violet-300 border border-violet-500/40'
                      : 'bg-surface-secondary text-text-quaternary border border-border-quaternary hover:text-text-secondary'
                  }`}
                >
                  {getIconCategoryLabel(cat, t)}
                </button>
              );
            })}
          </div>
          {categoryDesc && (
            <p className="text-caption-2 text-text-quaternary mb-2">
              {categoryDesc}
            </p>
          )}
          <PresetIconGrid
            icons={presetIconsForCategory(activeCategoryId)}
            selectedPath={selectedPath}
            onSelect={(path, url) => onSelect(path, url, activeSet)}
          />
        </>
      ) : (
        <>
          {setDesc && (
            <p className="text-caption-2 text-text-quaternary mb-2">{setDesc}</p>
          )}
          {activeSet.icons.length === 0 ? (
            <div className="flex items-center gap-2 py-4 text-caption-2 text-text-quaternary justify-center">
              <ImageIcon size={14} />
              {t('dashboardExt.iconPicker.noIcons', { defaultValue: '尚無圖示' })}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto">
              {activeSet.icons.map((icon) => {
                const url = iconUrlFromSet(activeSet, icon.file);
                const selected = value === icon.file || value === url || value?.endsWith(`/${icon.file}`);
                return (
                  <IconThumb
                    key={`${activeSet.id}-${icon.file}`}
                    url={url}
                    label={getLibraryIconLabel(icon, t)}
                    selected={!!selected}
                    onClick={() => onSelect(icon.file, url, activeSet)}
                  />
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PresetIconGrid({
  icons,
  selectedPath,
  onSelect,
}: {
  icons: { path: string; label: string }[];
  selectedPath: string;
  onSelect: (path: string, url: string) => void;
}) {
  const { t } = useTranslation();
  if (icons.length === 0) {
    return (
      <div className="flex items-center gap-2 py-4 text-caption-2 text-text-quaternary justify-center">
        <ImageIcon size={14} />
        {t('dashboardExt.iconPicker.noCategoryIcons', { defaultValue: '此分類尚無圖示' })}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-4 gap-1.5 max-h-40 overflow-y-auto">
      {icons.map((icon) => {
        const url = presetIconUrl(icon.path);
        return (
          <IconThumb
            key={icon.path}
            url={url}
            label={getPresetIconLabel(icon, t)}
            selected={selectedPath === icon.path}
            onClick={() => onSelect(icon.path, url)}
          />
        );
      })}
    </div>
  );
}

function IconThumb({
  url,
  label,
  selected,
  onClick,
}: {
  url: string;
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={label}
      onClick={onClick}
      className={`flex flex-col items-center gap-0.5 p-1.5 rounded border transition-all ${
        selected
          ? 'border-border-theme bg-surface-theme ring-1 ring-border-theme-light'
          : 'border-border-quaternary bg-surface-secondary hover:border-border-primary'
      }`}
    >
      <img
        src={url}
        alt=""
        className="w-8 h-8 object-contain"
        onError={(e) => {
          (e.target as HTMLImageElement).style.opacity = '0.25';
        }}
      />
      <span className="text-caption-3 text-text-tertiary truncate w-full text-center">
        {label}
      </span>
    </button>
  );
}

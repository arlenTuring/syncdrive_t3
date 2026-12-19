import { Button, Dialog, TextInput } from '@ui';
import { Folder, HardDrive, Package } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FsEntryItem, FsRootItem } from '../../server/fs-browser';
import { fetchFsDirectory, fetchFsRoots } from '../api/client';

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let v = bytes;
  while (v >= 1024 && idx < units.length - 1) {
    v /= 1024;
    idx += 1;
  }
  return `${v >= 100 || idx === 0 ? Math.round(v) : v.toFixed(1)} ${units[idx]}`;
}

export function FileBrowserDialog({
  onClose,
  onSelectBundlePath,
}: {
  onClose: () => void;
  onSelectBundlePath: (filePath: string) => void;
}) {
  const { t } = useTranslation();
  const [roots, setRoots] = useState<FsRootItem[]>([]);
  const [currentDir, setCurrentDir] = useState('');
  const [parentDir, setParentDir] = useState<string | null>(null);
  const [entries, setEntries] = useState<FsEntryItem[]>([]);
  const [selectedPath, setSelectedPath] = useState('');
  const [errorText, setErrorText] = useState<string | null>(null);

  const loadDir = async (dir: string) => {
    try {
      setErrorText(null);
      const listing = await fetchFsDirectory(dir);
      setCurrentDir(listing.currentDir);
      setParentDir(listing.parentDir);
      setEntries(listing.entries);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    }
  };

  useEffect(() => {
    void (async () => {
      try {
        const loadedRoots = await fetchFsRoots();
        setRoots(loadedRoots);
        const preferred =
          loadedRoots.find((r) => r.label === 'dist-releases') ?? loadedRoots[0];
        if (preferred) {
          await loadDir(preferred.fullPath);
        }
      } catch (err) {
        setErrorText(err instanceof Error ? err.message : String(err));
      }
    })();
  }, []);

  return (
    <Dialog
      title={t('step1.browserTitle')}
      size="xl"
      onClose={onClose}
      footer={
        <>
          <Button hierarchy="subordinate" variant="tonal" onClick={onClose}>
            {t('actions.cancel')}
          </Button>
          <Button
            disabled={!selectedPath.toLowerCase().endsWith('.sdpkg')}
            onClick={() => {
              if (selectedPath) onSelectBundlePath(selectedPath);
            }}
          >
            {t('actions.selectThisBundle')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          {roots.map((r) => (
            <Button
              key={r.fullPath}
              hierarchy={currentDir === r.fullPath ? 'superior' : 'subordinate'}
              variant="tonal"
              leadingIcon={<HardDrive className="size-3.5" />}
              onClick={() => void loadDir(r.fullPath)}
            >
              {r.label}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="flex-1">
            <TextInput
              aria-label={t('step1.filePath')}
              value={selectedPath || currentDir}
              onChange={(ev) => setSelectedPath(ev.target.value)}
            />
          </div>
          {parentDir ? (
            <Button
              hierarchy="subordinate"
              variant="outlined"
              onClick={() => void loadDir(parentDir)}
            >
              {t('actions.parentFolder')}
            </Button>
          ) : null}
        </div>

        {errorText ? (
          <div className="text-body-s text-status-error-emphasis">{errorText}</div>
        ) : null}

        <div className="max-h-80 overflow-y-auto rounded-lg border border-border-quaternary">
          <table className="t3-table w-full">
            <thead>
              <tr>
                <th>{t('step1.colName')}</th>
                <th className="w-32 text-right">{t('step1.colSize')}</th>
                <th className="w-28 text-right" />
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={3} className="text-center text-body-s text-text-quaternary">
                    {t('step1.emptyDir')}
                  </td>
                </tr>
              ) : (
                entries.map((entry) => {
                  const isSelected = selectedPath === entry.fullPath;
                  return (
                    <tr
                      key={entry.fullPath}
                      data-selected={isSelected ? 'true' : undefined}
                      className="cursor-pointer"
                      onClick={() => {
                        if (entry.kind === 'dir') {
                          void loadDir(entry.fullPath);
                        } else {
                          setSelectedPath(entry.fullPath);
                        }
                      }}
                      onDoubleClick={() => {
                        if (entry.kind === 'sdpkg') {
                          onSelectBundlePath(entry.fullPath);
                        }
                      }}
                    >
                      <td>
                        <div className="flex items-center gap-2.5">
                          {entry.kind === 'dir' ? (
                            <Folder className="size-4 shrink-0 text-text-tertiary" />
                          ) : (
                            <Package className="size-4 shrink-0 text-text-theme" />
                          )}
                          <span className="truncate text-body-s text-text-primary">
                            {entry.name}
                          </span>
                        </div>
                      </td>
                      <td className="text-right text-body-s text-text-tertiary">
                        {entry.kind === 'sdpkg' ? formatBytes(entry.sizeBytes) : '—'}
                      </td>
                      <td className="text-right">
                        {entry.kind === 'dir' ? (
                          <Button
                            hierarchy="subordinate"
                            variant="text"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              void loadDir(entry.fullPath);
                            }}
                          >
                            {t('actions.openFolder')}
                          </Button>
                        ) : (
                          <Button
                            hierarchy="superior"
                            variant="text"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              onSelectBundlePath(entry.fullPath);
                            }}
                          >
                            {t('actions.selectThisBundle')}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Dialog>
  );
}

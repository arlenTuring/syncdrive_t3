import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export interface FsEntryItem {
  name: string;
  fullPath: string;
  kind: 'dir' | 'sdpkg';
  sizeBytes: number;
  mtimeIso: string;
}

export interface FsRootItem {
  label: string;
  fullPath: string;
}

export function listFsRoots(): FsRootItem[] {
  const candidates: FsRootItem[] = [];
  const seen = new Set<string>();

  const pushIfDir = (label: string, dirPath: string) => {
    try {
      const resolved = path.resolve(dirPath);
      if (seen.has(resolved)) return;
      if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) {
        seen.add(resolved);
        candidates.push({ label, fullPath: resolved });
      }
    } catch {
      // ignore inaccessible mounts
    }
  };

  pushIfDir(process.cwd(), process.cwd());
  pushIfDir('dist-releases', path.join(process.cwd(), 'dist-releases'));
  pushIfDir('Home', os.homedir());
  pushIfDir('Desktop', path.join(os.homedir(), 'Desktop'));
  pushIfDir('Downloads', path.join(os.homedir(), 'Downloads'));

  for (const mountParent of ['/media', '/run/media', '/mnt', '/Volumes']) {
    if (!fs.existsSync(mountParent)) continue;
    pushIfDir(mountParent, mountParent);
    try {
      for (const sub of fs.readdirSync(mountParent, { withFileTypes: true })) {
        if (sub.isDirectory()) {
          const subPath = path.join(mountParent, sub.name);
          pushIfDir(subPath, subPath);
        }
      }
    } catch {
      // ignore
    }
  }
  pushIfDir('/', '/');

  return candidates;
}

export function listDirectorySdpkg(dirPath: string): {
  currentDir: string;
  parentDir: string | null;
  entries: FsEntryItem[];
} {
  const resolved = path.resolve(dirPath);
  const st = fs.statSync(resolved);
  if (!st.isDirectory()) {
    throw new Error(`不是資料夾：${resolved}`);
  }

  const parsed = path.parse(resolved);
  const parentDir = resolved === parsed.root ? null : path.dirname(resolved);

  const entries: FsEntryItem[] = [];
  for (const dirent of fs.readdirSync(resolved, { withFileTypes: true })) {
    if (dirent.name.startsWith('.')) continue;
    const fullPath = path.join(resolved, dirent.name);
    try {
      const itemStat = fs.statSync(fullPath);
      if (itemStat.isDirectory()) {
        entries.push({
          name: dirent.name,
          fullPath,
          kind: 'dir',
          sizeBytes: 0,
          mtimeIso: itemStat.mtime.toISOString(),
        });
      } else if (itemStat.isFile() && dirent.name.toLowerCase().endsWith('.sdpkg')) {
        entries.push({
          name: dirent.name,
          fullPath,
          kind: 'sdpkg',
          sizeBytes: itemStat.size,
          mtimeIso: itemStat.mtime.toISOString(),
        });
      }
    } catch {
      // skip unreadable entry
    }
  }

  entries.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'sdpkg' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return { currentDir: resolved, parentDir, entries };
}

export function locateDroppedSdpkgFile(fileName: string, sizeBytes?: number): string | null {
  if (!fileName.toLowerCase().endsWith('.sdpkg')) return null;
  const roots = listFsRoots().map((r) => r.fullPath);

  const checkDir = (dir: string, depth: number): string | null => {
    if (depth > 2) return null;
    try {
      const candidate = path.join(dir, fileName);
      if (fs.existsSync(candidate)) {
        const st = fs.statSync(candidate);
        if (st.isFile() && (sizeBytes === undefined || st.size === sizeBytes)) {
          return candidate;
        }
      }
      if (depth < 2) {
        for (const sub of fs.readdirSync(dir, { withFileTypes: true })) {
          if (sub.name.startsWith('.') || sub.name === 'node_modules') continue;
          if (sub.isDirectory()) {
            const hit = checkDir(path.join(dir, sub.name), depth + 1);
            if (hit) return hit;
          }
        }
      }
    } catch {
      // ignore
    }
    return null;
  };

  for (const r of roots) {
    if (r === '/') continue;
    const hit = checkDir(r, 0);
    if (hit) return hit;
  }
  return null;
}

let cachedCore: Record<string, any> | null = null;

export function loadServerScheduleModule(slug: string): Record<string, any> {
  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    throw new Error(
      `[@syncdrive/schedule-engine-core] Server-only solver module "${slug}" is not available in the browser; use POST /syncdrive-api/operation-shift/engine/generate.`,
    );
  }
  if (!cachedCore) {
    const proc = (globalThis as Record<string, any>).process as {
      getBuiltinModule?: (id: string) => any;
      cwd: () => string;
    };
    const nodeMod = proc.getBuiltinModule?.('node:module');
    const nodePath = proc.getBuiltinModule?.('node:path');
    const nodeFs = proc.getBuiltinModule?.('node:fs');
    const req = nodeMod.createRequire(nodePath.join(proc.cwd(), 'package.json'));
    const candidates = [
      nodePath.resolve(proc.cwd(), '../backend/vendor/schedule-engine-core'),
      nodePath.resolve(proc.cwd(), 'backend/vendor/schedule-engine-core'),
    ];
    for (const cand of candidates) {
      if (nodeFs.existsSync(cand)) {
        cachedCore = req(cand) as Record<string, any>;
        break;
      }
    }
    if (!cachedCore) {
      throw new Error('Cannot locate @syncdrive/schedule-engine-core binary package');
    }
  }
  const mod = cachedCore.modules?.[slug];
  if (!mod) {
    throw new Error(`Module "${slug}" not found in @syncdrive/schedule-engine-core`);
  }
  return mod;
}

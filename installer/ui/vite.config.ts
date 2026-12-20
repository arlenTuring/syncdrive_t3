import { createRequire } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendPkgJson = path.resolve(__dirname, '..', '..', 'frontend', 'package.json');
const req = createRequire(frontendPkgJson);

const frontendNodeModules = path.resolve(__dirname, '..', '..', 'frontend', 'node_modules');
const frontendSrc = path.resolve(__dirname, '..', '..', 'frontend', 'src');
const installerI18n = path.resolve(__dirname, 'i18n', 'index.ts');

const resolveFromFrontendModules = {
  name: 'resolve-from-frontend-node-modules',
  resolveId(source: string) {
    if (
      source.startsWith('.') ||
      source.startsWith('/') ||
      source.startsWith('\0') ||
      source.startsWith('virtual:') ||
      source === '@ui' ||
      source.startsWith('@ui/')
    ) {
      return null;
    }
    try {
      return req.resolve(source);
    } catch {
      return null;
    }
  },
};

export default async () => {
  const reactMod = (await import(
    pathToFileURL(req.resolve('@vitejs/plugin-react')).href
  )) as { default: () => unknown };
  const tailwindMod = (await import(
    pathToFileURL(req.resolve('@tailwindcss/vite')).href
  )) as { default: () => unknown };

  return {
    root: __dirname,
    // 相對路徑：內嵌在主系統時畫面不在網站根目錄
    base: './',
    plugins: [
      resolveFromFrontendModules as never,
      reactMod.default() as never,
      tailwindMod.default() as never,
    ],
    resolve: {
      alias: [
        {
          find: path.join(frontendSrc, 'components', 'ensureAuthLogsI18n'),
          replacement: installerI18n,
        },
        {
          find: '../../ensureAuthLogsI18n',
          replacement: installerI18n,
        },
        {
          find: '@ui',
          replacement: path.join(frontendSrc, 'components', 'ui'),
        },
        {
          find: '@fontsource-variable/noto-sans-tc',
          replacement: path.join(frontendNodeModules, '@fontsource-variable', 'noto-sans-tc'),
        },
        {
          find: 'tailwindcss',
          replacement: path.join(frontendNodeModules, 'tailwindcss'),
        },
      ],
    },
    server: {
      fs: {
        allow: [path.resolve(__dirname, '..', '..')],
      },
    },
    build: {
      outDir: path.resolve(__dirname, '..', 'dist', 'ui'),
      emptyOutDir: true,
    },
  };
};

import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildStaticReleaseRepository } from '../core/release-repo';

function main(): void {
  const repoRoot = path.resolve(__dirname, '..', '..');
  const distReleasesDir = path.join(repoRoot, 'dist-releases');
  const installerBinDir = path.join(repoRoot, 'installer', 'dist-bin');

  let repoOutDir = path.join(distReleasesDir, 'repo');
  const explicitBundles: string[] = [];

  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--repo-dir' && argv[i + 1]) {
      repoOutDir = path.resolve(argv[i + 1]);
      i += 1;
    } else if (!a.startsWith('-')) {
      explicitBundles.push(path.resolve(a));
    }
  }

  const bundles: string[] = [...explicitBundles];
  if (bundles.length === 0 && fs.existsSync(distReleasesDir)) {
    for (const ent of fs.readdirSync(distReleasesDir, { withFileTypes: true })) {
      if (ent.isFile() && ent.name.endsWith('.sdpkg') && !ent.name.includes('壞掉')) {
        bundles.push(path.join(distReleasesDir, ent.name));
      }
    }
  }

  if (bundles.length === 0) {
    console.error('找不到任何 .sdpkg 發行更新包（請先執行 ./tools/build-update-bundle.sh）');
    process.exit(1);
  }

  const index = buildStaticReleaseRepository({
    sourceBundles: bundles,
    repoOutDir,
    installerBinDir: fs.existsSync(installerBinDir) ? installerBinDir : undefined,
  });

  console.log(`==> 更新倉庫索引建置完成：${path.join(repoOutDir, 'index.json')}`);
  console.log(`    最新版次：v${index.latestVersion ?? '無'}`);
  for (const r of index.releases) {
    const mb = (r.totalBytes / (1024 * 1024)).toFixed(1);
    console.log(
      `    - v${r.appVersion} (${r.gitSha}) | ${r.builtAt} | ${mb} MiB | Migration ${r.migrationCount} 支 | 可同步資料 ${r.syncRowCount} 筆`,
    );
  }
}

main();

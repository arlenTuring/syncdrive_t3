import { execFileSync, spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { BundleReader } from './bundle';
import { resolveDockerBin } from './docker-bin';
import type { UpdaterLogger } from './logger';

// 跟 Docker 官方服務設定一致，不設 LimitNOFILE=infinity（新核心上容器檔案上限會變約 21 億）
const CONTAINERD_UNIT = `[Unit]
Description=containerd container runtime
After=network.target local-fs.target

[Service]
ExecStartPre=-/sbin/modprobe overlay
ExecStart=/usr/local/bin/containerd
Type=notify
Delegate=yes
KillMode=process
Restart=always
RestartSec=5
LimitNPROC=infinity
LimitCORE=infinity
TasksMax=infinity
OOMScoreAdjust=-999

[Install]
WantedBy=multi-user.target
`;

const DOCKER_UNIT = `[Unit]
Description=Docker Application Container Engine
After=network-online.target containerd.service
Wants=network-online.target
Requires=containerd.service

[Service]
Type=notify
ExecStart=/usr/local/bin/dockerd --containerd=/run/containerd/containerd.sock
ExecReload=/bin/kill -s HUP $MAINPID
TimeoutStartSec=0
RestartSec=2
Restart=always
StartLimitBurst=3
StartLimitInterval=60s
LimitNPROC=infinity
LimitCORE=infinity
TasksMax=infinity
Delegate=yes
KillMode=process
OOMScoreAdjust=-500

[Install]
WantedBy=multi-user.target
`;

function sleepSync(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function commandExists(cmd: string): boolean {
  const res = spawnSync('sh', ['-c', `command -v ${cmd} >/dev/null 2>&1`]);
  return res.status === 0;
}

export function extractTarEntryToFile(bundle: BundleReader, entryPath: string, destPath: string, mode = 0o644): void {
  const entry = bundle.tar.get(entryPath);
  if (!entry) {
    throw new Error(`更新包缺少檔案：${entryPath}`);
  }
  fs.mkdirSync(path.dirname(destPath), { recursive: true });
  const inFd = fs.openSync(bundle.filePath, 'r');
  const outFd = fs.openSync(destPath, 'w', mode);
  const buf = Buffer.allocUnsafe(1024 * 1024);
  let remaining = entry.size;
  let pos = entry.dataOffset;
  try {
    while (remaining > 0) {
      const toRead = Math.min(buf.length, remaining);
      const n = fs.readSync(inFd, buf, 0, toRead, pos);
      if (n <= 0) throw new Error(`讀取更新包檔案提前結束：${entryPath}`);
      fs.writeSync(outFd, buf, 0, n);
      remaining -= n;
      pos += n;
    }
  } finally {
    fs.closeSync(outFd);
    fs.closeSync(inFd);
  }
  try {
    fs.chmodSync(destPath, mode);
  } catch {
    // ignore
  }
}

/** 更新包附的 Docker 靜態檔（runtime/docker-<版本>.tgz），版本最新的那個。 */
export function bundledDockerTgz(bundle: BundleReader): string {
  const found = bundle.tar
    .list()
    .map((e) => e.path)
    .filter((p) => /^runtime\/docker-\d+\.\d+\.\d+\.tgz$/.test(p))
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (found.length === 0) throw new Error('更新包缺少 runtime/docker-<版本>.tgz');
  return found[found.length - 1];
}

export function ensureOfflineDockerRuntime(bundle: BundleReader, logger: UpdaterLogger): void {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncdrive-runtime-'));
  try {
    if (!commandExists('docker')) {
      const dockerEntry = bundledDockerTgz(bundle);
      logger.info(`主機尚未安裝 Docker，由更新包 ${dockerEntry} 離線安裝...`);
      const tgzPath = path.join(tmpDir, path.basename(dockerEntry));
      extractTarEntryToFile(bundle, dockerEntry, tgzPath, 0o644);
      execFileSync('tar', ['-xzf', tgzPath, '-C', tmpDir]);
      const dockerExtractDir = path.join(tmpDir, 'docker');
      for (const binName of fs.readdirSync(dockerExtractDir)) {
        const src = path.join(dockerExtractDir, binName);
        const dst = path.join('/usr/local/bin', binName);
        fs.copyFileSync(src, dst);
        fs.chmodSync(dst, 0o755);
      }
      spawnSync('groupadd', ['-f', 'docker']);
      if (process.env.SUDO_USER) {
        spawnSync('usermod', ['-aG', 'docker', process.env.SUDO_USER]);
      }

      if (commandExists('systemctl') && fs.existsSync('/run/systemd/system')) {
        fs.writeFileSync('/etc/systemd/system/containerd.service', CONTAINERD_UNIT, 'utf8');
        fs.writeFileSync('/etc/systemd/system/docker.service', DOCKER_UNIT, 'utf8');
        execFileSync('systemctl', ['daemon-reload']);
        execFileSync('systemctl', ['enable', '--now', 'containerd']);
        execFileSync('systemctl', ['enable', '--now', 'docker']);
      } else {
        spawnSync('sh', ['-c', 'nohup /usr/local/bin/containerd >/var/log/containerd.log 2>&1 &']);
        sleepSync(2000);
        spawnSync('sh', ['-c', 'nohup /usr/local/bin/dockerd >/var/log/dockerd.log 2>&1 &']);
      }
    } else if (commandExists('systemctl') && fs.existsSync('/run/systemd/system')) {
      spawnSync('systemctl', ['start', 'docker']);
    }

    const docker = resolveDockerBin();
    let dockerReady = false;
    for (let i = 0; i < 30; i += 1) {
      const check = spawnSync(docker, ['info'], { stdio: 'ignore' });
      if (check.status === 0) {
        dockerReady = true;
        break;
      }
      sleepSync(1000);
    }
    if (!dockerReady) {
      throw new Error('Docker 服務無法啟動');
    }

    const composeCheck = spawnSync(docker, ['compose', 'version'], { stdio: 'ignore' });
    if (composeCheck.status !== 0) {
      logger.info('主機尚未安裝 docker compose plugin，由更新包 runtime/ 離線安裝...');
      const composeTmp = path.join(tmpDir, 'docker-compose');
      extractTarEntryToFile(bundle, 'runtime/docker-compose-linux-x86_64', composeTmp, 0o755);
      for (const pluginDir of [
        '/usr/local/lib/docker/cli-plugins',
        '/usr/libexec/docker/cli-plugins',
      ]) {
        fs.mkdirSync(pluginDir, { recursive: true });
        const dst = path.join(pluginDir, 'docker-compose');
        fs.copyFileSync(composeTmp, dst);
        fs.chmodSync(dst, 0o755);
      }
    }
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

/**
 * 問題三修正：若極簡 Linux 主機缺少 curl 或 openssl，建立容器替代指令，
 * 同時將 /tmp 與 /opt 原路徑掛載進容器（-v /:/host -v /tmp:/tmp -v /opt:/opt -w "$(pwd)"），
 * 確保 healthcheck.sh 以 mktemp 建立的 cookie 暫存檔及憑證路徑在容器內外完全一致。
 */
export function ensureHostCurlAndOpensslShims(
  backendImageRef: string,
  logger: UpdaterLogger,
): void {
  const shims: Array<{ name: 'openssl' | 'curl'; extraArgs: string }> = [
    { name: 'openssl', extraArgs: '' },
    { name: 'curl', extraArgs: '--network host ' },
  ];

  for (const { name, extraArgs } of shims) {
    const shimPath = `/usr/local/bin/${name}`;
    const isExistingShim =
      fs.existsSync(shimPath) &&
      fs.readFileSync(shimPath, 'utf8').includes('--entrypoint ' + name);

    if (!commandExists(name) || isExistingShim) {
      logger.info(`建立或更新主機 ${shimPath} 容器橋接指令 -> ${backendImageRef}`);
      const script =
        `#!/usr/bin/env bash\n` +
        `# Managed by SyncDrive T3 Installer\n` +
        `exec docker run --rm -i --platform linux/amd64 ${extraArgs}--user 0:0 -v /:/host -v /tmp:/tmp -v /opt:/opt -w "$(pwd)" --entrypoint ${name} "${backendImageRef}" "$@"\n`;
      fs.mkdirSync(path.dirname(shimPath), { recursive: true });
      fs.writeFileSync(shimPath, script, { mode: 0o755 });
      fs.chmodSync(shimPath, 0o755);
    }
  }
}

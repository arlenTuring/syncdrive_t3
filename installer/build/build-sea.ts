import { execFileSync } from 'node:child_process';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

const NODE_VER = 'v20.18.1';
const SEA_FUSE = 'NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2';

const LINUX_STUB_C_SOURCE = `
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <unistd.h>

struct Footer {
  char magic[8];
  uint64_t manifest_offset;
  uint64_t manifest_length;
};

static int copy_range(int in_fd, uint64_t offset, uint64_t size, const char *out_path, mode_t mode) {
  if (lseek(in_fd, (off_t)offset, SEEK_SET) < 0) return -1;
  int out_fd = open(out_path, O_CREAT | O_TRUNC | O_WRONLY, mode);
  if (out_fd < 0) return -1;
  char buf[65536];
  uint64_t rem = size;
  while (rem > 0) {
    size_t chunk = rem > sizeof(buf) ? sizeof(buf) : (size_t)rem;
    ssize_t r = read(in_fd, buf, chunk);
    if (r <= 0) { close(out_fd); return -1; }
    char *p = buf;
    ssize_t left = r;
    while (left > 0) {
      ssize_t w = write(out_fd, p, (size_t)left);
      if (w <= 0) { close(out_fd); return -1; }
      p += w;
      left -= w;
    }
    rem -= (uint64_t)r;
  }
  fchmod(out_fd, mode);
  close(out_fd);
  return 0;
}

static void rm_rf_flat(const char *dir) {
  char p[1024];
  const char *files[] = { "ld-musl-x86_64.so.1", "libstdc++.so.6", "libgcc_s.so.1", "syncdrive-sea-node", ".ready", NULL };
  for (int i = 0; files[i]; i++) {
    snprintf(p, sizeof(p), "%s/%s", dir, files[i]);
    unlink(p);
  }
  rmdir(dir);
}

int main(int argc, char **argv) {
  char self_path[1024];
  ssize_t slen = readlink("/proc/self/exe", self_path, sizeof(self_path) - 1);
  if (slen <= 0) {
    fprintf(stderr, "Cannot resolve /proc/self/exe\\n");
    return 1;
  }
  self_path[slen] = '\\0';
  setenv("SYNCDRIVE_SEA_WRAPPER_PATH", self_path, 1);

  int fd = open(self_path, O_RDONLY);
  if (fd < 0) {
    perror("open self");
    return 1;
  }

  off_t file_size = lseek(fd, 0, SEEK_END);
  if (file_size < (off_t)sizeof(struct Footer)) {
    fprintf(stderr, "Invalid SEA binary size\\n");
    close(fd);
    return 1;
  }

  struct Footer footer;
  if (lseek(fd, file_size - (off_t)sizeof(struct Footer), SEEK_SET) < 0 ||
      read(fd, &footer, sizeof(footer)) != sizeof(footer) ||
      memcmp(footer.magic, "SDSEA001", 8) != 0) {
    fprintf(stderr, "Missing SDSEA001 footer\\n");
    close(fd);
    return 1;
  }

  if (footer.manifest_length == 0 || footer.manifest_length > 65536) {
    fprintf(stderr, "Invalid SEA manifest length\\n");
    close(fd);
    return 1;
  }

  char *manifest = (char *)malloc((size_t)footer.manifest_length + 1);
  if (!manifest) return 1;
  if (lseek(fd, (off_t)footer.manifest_offset, SEEK_SET) < 0 ||
      read(fd, manifest, (size_t)footer.manifest_length) != (ssize_t)footer.manifest_length) {
    fprintf(stderr, "Failed to read SEA manifest\\n");
    return 1;
  }
  manifest[footer.manifest_length] = '\\0';

  char bundle_hash[128] = "default";
  char *saveptr = NULL;
  char *line = strtok_r(manifest, "\\n", &saveptr);
  if (line && strncmp(line, "HASH\\t", 5) == 0) {
    strncpy(bundle_hash, line + 5, sizeof(bundle_hash) - 1);
    bundle_hash[sizeof(bundle_hash) - 1] = '\\0';
    line = strtok_r(NULL, "\\n", &saveptr);
  }

  const char *base_tmp = "/var/tmp";
  if (access(base_tmp, W_OK | X_OK) != 0) {
    base_tmp = "/tmp";
  }

  char cache_dir[1024];
  char ready_file[1024];
  snprintf(cache_dir, sizeof(cache_dir), "%s/.syncdrive-sea-%s", base_tmp, bundle_hash);
  snprintf(ready_file, sizeof(ready_file), "%s/.ready", cache_dir);

  if (access(ready_file, F_OK) != 0) {
    char stage_dir[1024];
    snprintf(stage_dir, sizeof(stage_dir), "%s/.syncdrive-sea-%s.%d", base_tmp, bundle_hash, (int)getpid());
    rm_rf_flat(stage_dir);
    if (mkdir(stage_dir, 0755) != 0) {
      perror("mkdir stage_dir");
      close(fd);
      return 1;
    }

    while (line) {
      char name[256];
      unsigned long long off = 0, sz = 0;
      unsigned int mode = 0755;
      if (sscanf(line, "%255[^\\t]\\t%llu\\t%llu\\t%o", name, &off, &sz, &mode) == 4) {
        char out_file[1024];
        snprintf(out_file, sizeof(out_file), "%s/%s", stage_dir, name);
        if (copy_range(fd, (uint64_t)off, (uint64_t)sz, out_file, (mode_t)mode) != 0) {
          fprintf(stderr, "Failed extracting %s\\n", name);
          rm_rf_flat(stage_dir);
          close(fd);
          return 1;
        }
      }
      line = strtok_r(NULL, "\\n", &saveptr);
    }

    char stage_ready[1024];
    snprintf(stage_ready, sizeof(stage_ready), "%s/.ready", stage_dir);
    int rfd = open(stage_ready, O_CREAT | O_TRUNC | O_WRONLY, 0644);
    if (rfd >= 0) close(rfd);

    if (rename(stage_dir, cache_dir) != 0) {
      if (access(ready_file, F_OK) == 0) {
        rm_rf_flat(stage_dir);
      } else {
        rm_rf_flat(cache_dir);
        if (rename(stage_dir, cache_dir) != 0) {
          perror("rename cache_dir");
          rm_rf_flat(stage_dir);
          close(fd);
          return 1;
        }
      }
    }
  }

  close(fd);
  free(manifest);

  char loader_path[1024];
  char node_path[1024];
  snprintf(loader_path, sizeof(loader_path), "%s/ld-musl-x86_64.so.1", cache_dir);
  snprintf(node_path, sizeof(node_path), "%s/syncdrive-sea-node", cache_dir);

  char **new_argv = (char **)calloc((size_t)argc + 5, sizeof(char *));
  if (!new_argv) return 1;
  new_argv[0] = loader_path;
  new_argv[1] = "--library-path";
  new_argv[2] = cache_dir;
  new_argv[3] = node_path;
  for (int i = 1; i < argc; i++) {
    new_argv[3 + i] = argv[i];
  }
  new_argv[3 + argc] = NULL;

  execv(loader_path, new_argv);
  perror("execv sea runtime");
  return 1;
}
`;

function resolveDockerBin(): string {
  const candidates = ['/Applications/Docker.app/Contents/Resources/bin/docker', '/usr/local/bin/docker', 'docker'];
  for (const c of candidates) {
    if (c === 'docker' || fs.existsSync(c)) return c;
  }
  return 'docker';
}

function ensureSeaToolchainCache(seaCacheDir: string): {
  darwinNode: string;
  linuxMuslNode: string;
  postjectBin: string;
  muslLibsDir: string;
  linuxStubElf: string;
} {
  fs.mkdirSync(seaCacheDir, { recursive: true });
  const darwinNode = path.join(seaCacheDir, `node-${NODE_VER}-darwin-arm64`, 'bin', 'node');
  const linuxMuslNode = path.join(seaCacheDir, `node-${NODE_VER}-linux-x64-musl`, 'bin', 'node');
  const postjectBin = path.join(seaCacheDir, 'node_modules', '.bin', 'postject');
  const muslLibsDir = path.join(seaCacheDir, 'musl-libs');
  const linuxStubElf = path.join(seaCacheDir, 'linux-x64-sea-stub');

  if (!fs.existsSync(darwinNode)) {
    console.log(`  → 下載 Node ${NODE_VER} (darwin-arm64)...`);
    execFileSync(
      'bash',
      ['-c', `curl -fsSL "https://nodejs.org/dist/${NODE_VER}/node-${NODE_VER}-darwin-arm64.tar.gz" | tar -xz -C "${seaCacheDir}"`],
      { stdio: 'inherit' },
    );
  }

  if (!fs.existsSync(linuxMuslNode)) {
    console.log(`  → 下載 Node ${NODE_VER} (linux-x64-musl)...`);
    execFileSync(
      'bash',
      ['-c', `curl -fsSL "https://unofficial-builds.nodejs.org/download/release/${NODE_VER}/node-${NODE_VER}-linux-x64-musl.tar.gz" | tar -xz -C "${seaCacheDir}"`],
      { stdio: 'inherit' },
    );
  }

  if (!fs.existsSync(postjectBin)) {
    console.log('  → 安裝 postject...');
    execFileSync('npm', ['--prefix', seaCacheDir, 'install', '--no-save', 'postject@1.0.0-alpha.6'], {
      stdio: 'inherit',
    });
  }

  const docker = resolveDockerBin();
  if (
    !fs.existsSync(path.join(muslLibsDir, 'ld-musl-x86_64.so.1')) ||
    !fs.existsSync(path.join(muslLibsDir, 'libstdc++.so.6')) ||
    !fs.existsSync(path.join(muslLibsDir, 'libgcc_s.so.1'))
  ) {
    console.log('  → 擷取 x86_64 離線執行時期函式庫...');
    fs.mkdirSync(muslLibsDir, { recursive: true });
    execFileSync(
      docker,
      [
        'run',
        '--rm',
        '--platform',
        'linux/amd64',
        '-v',
        `${muslLibsDir}:/out`,
        'alpine:latest',
        'sh',
        '-c',
        'apk add --no-cache libstdc++ libgcc >/dev/null && cp -L /lib/ld-musl-x86_64.so.1 /usr/lib/libstdc++.so.6 /usr/lib/libgcc_s.so.1 /out/ && chmod 755 /out/*',
      ],
      { stdio: 'inherit' },
    );
  }

  const stubSrcPath = path.join(seaCacheDir, 'linux-x64-sea-stub.c');
  const prevSrc = fs.existsSync(stubSrcPath) ? fs.readFileSync(stubSrcPath, 'utf8') : '';
  if (!fs.existsSync(linuxStubElf) || prevSrc !== LINUX_STUB_C_SOURCE) {
    console.log('  → 編譯 x86_64 靜態 ELF 單一執行檔啟動器...');
    fs.writeFileSync(stubSrcPath, LINUX_STUB_C_SOURCE, 'utf8');
    execFileSync(
      docker,
      [
        'run',
        '--rm',
        '--platform',
        'linux/amd64',
        '-v',
        `${seaCacheDir}:/work`,
        'alpine:latest',
        'sh',
        '-c',
        'apk add --no-cache build-base >/dev/null && gcc -static -O2 -s -Wall /work/linux-x64-sea-stub.c -o /work/linux-x64-sea-stub && chmod 755 /work/linux-x64-sea-stub',
      ],
      { stdio: 'inherit' },
    );
  }

  return {
    darwinNode,
    linuxMuslNode,
    postjectBin,
    muslLibsDir,
    linuxStubElf,
  };
}

function packLinuxStaticSelfContainedElf(args: {
  stubElfPath: string;
  muslLibsDir: string;
  injectedNodeSeaPath: string;
  outputPath: string;
}): void {
  const stubBuf = fs.readFileSync(args.stubElfPath);
  const filesToPack: Array<{ name: string; filePath: string; mode: number }> = [
    {
      name: 'ld-musl-x86_64.so.1',
      filePath: path.join(args.muslLibsDir, 'ld-musl-x86_64.so.1'),
      mode: 0o755,
    },
    {
      name: 'libstdc++.so.6',
      filePath: path.join(args.muslLibsDir, 'libstdc++.so.6'),
      mode: 0o755,
    },
    {
      name: 'libgcc_s.so.1',
      filePath: path.join(args.muslLibsDir, 'libgcc_s.so.1'),
      mode: 0o755,
    },
    {
      name: 'syncdrive-sea-node',
      filePath: args.injectedNodeSeaPath,
      mode: 0o755,
    },
  ];

  const payloadBuffers: Buffer[] = [];
  const manifestEntries: Array<{ name: string; offset: number; size: number; mode: number }> = [];
  const hasher = crypto.createHash('sha256');

  let cursor = stubBuf.length;
  for (const item of filesToPack) {
    const buf = fs.readFileSync(item.filePath);
    hasher.update(item.name);
    hasher.update(buf);
    manifestEntries.push({
      name: item.name,
      offset: cursor,
      size: buf.length,
      mode: item.mode,
    });
    payloadBuffers.push(buf);
    cursor += buf.length;
  }

  const shortHash = hasher.digest('hex').slice(0, 16);
  const manifestLines = [
    `HASH\t${shortHash}`,
    ...manifestEntries.map(
      (e) => `${e.name}\t${e.offset}\t${e.size}\t${e.mode.toString(8)}`,
    ),
    '',
  ];
  const manifestBuf = Buffer.from(manifestLines.join('\n'), 'utf8');
  const manifestOffset = cursor;
  const manifestLength = manifestBuf.length;

  const footerBuf = Buffer.alloc(24);
  footerBuf.write('SDSEA001', 0, 8, 'ascii');
  footerBuf.writeBigUInt64LE(BigInt(manifestOffset), 8);
  footerBuf.writeBigUInt64LE(BigInt(manifestLength), 16);

  const fd = fs.openSync(args.outputPath, 'w', 0o755);
  try {
    fs.writeSync(fd, stubBuf);
    for (const b of payloadBuffers) {
      fs.writeSync(fd, b);
    }
    fs.writeSync(fd, manifestBuf);
    fs.writeSync(fd, footerBuf);
  } finally {
    fs.closeSync(fd);
  }
  fs.chmodSync(args.outputPath, 0o755);
}

function main(): void {
  const installerRoot = path.resolve(__dirname, '..');
  const repoRoot = path.resolve(installerRoot, '..');
  const seaCacheDir = path.join(repoRoot, 'tools', '.offline-cache', 'node-sea');
  const distDir = path.join(installerRoot, 'dist');
  const distBinDir = path.join(installerRoot, 'dist-bin');
  const cliCjsPath = path.join(distDir, 'cli.cjs');

  if (!fs.existsSync(cliCjsPath)) {
    throw new Error(`找不到 ${cliCjsPath}，請先執行 npm run build`);
  }

  fs.mkdirSync(distBinDir, { recursive: true });
  const tools = ensureSeaToolchainCache(seaCacheDir);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'syncdrive-sea-build-'));
  try {
    const seaBlobPath = path.join(tmpDir, 'sea-prep.blob');
    const seaConfigPath = path.join(tmpDir, 'sea-config.json');
    fs.writeFileSync(
      seaConfigPath,
      JSON.stringify(
        {
          main: cliCjsPath,
          output: seaBlobPath,
          disableExperimentalSEAWarning: true,
          useCodeCache: false,
        },
        null,
        2,
      ),
      'utf8',
    );

    console.log('==> 產生 Node 20 SEA blob...');
    execFileSync(tools.darwinNode, ['--experimental-sea-config', seaConfigPath], {
      stdio: 'inherit',
    });

    // 1. macOS arm64
    const macOut = path.join(distBinDir, 'syncdrive-installer-macos-arm64');
    fs.copyFileSync(tools.darwinNode, macOut);
    fs.chmodSync(macOut, 0o755);
    if (process.platform === 'darwin') {
      execFileSync('codesign', ['--remove-signature', macOut], { stdio: 'ignore' });
    }
    execFileSync(
      tools.postjectBin,
      [
        macOut,
        'NODE_SEA_BLOB',
        seaBlobPath,
        '--sentinel-fuse',
        SEA_FUSE,
        '--macho-segment-name',
        'NODE_SEA',
      ],
      { stdio: 'pipe' },
    );
    if (process.platform === 'darwin') {
      execFileSync('codesign', ['--sign', '-', '--force', macOut], { stdio: 'ignore' });
    }
    fs.chmodSync(macOut, 0o755);
    console.log(`  ✓ 已產出 ${macOut}`);

    // 2. Linux x64 (Node 20 SEA + static ELF wrapper for universal glibc/musl offline execution)
    const linuxInjectedNode = path.join(tmpDir, 'node-sea-linux-x64');
    fs.copyFileSync(tools.linuxMuslNode, linuxInjectedNode);
    fs.chmodSync(linuxInjectedNode, 0o755);
    execFileSync(
      tools.postjectBin,
      [linuxInjectedNode, 'NODE_SEA_BLOB', seaBlobPath, '--sentinel-fuse', SEA_FUSE],
      { stdio: 'pipe' },
    );
    const linuxOut = path.join(distBinDir, 'syncdrive-installer-linux-x64');
    packLinuxStaticSelfContainedElf({
      stubElfPath: tools.linuxStubElf,
      muslLibsDir: tools.muslLibsDir,
      injectedNodeSeaPath: linuxInjectedNode,
      outputPath: linuxOut,
    });
    console.log(`  ✓ 已產出 ${linuxOut}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();

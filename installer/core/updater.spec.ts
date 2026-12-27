import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import type { BundleReader } from './bundle';
import { UpdaterLogger } from './logger';
import { TarIndex } from './tar-reader';
import { executeSystemUpdate, summarizeOneLineError, UpdateRolledBackError } from './updater';

/** 假 docker：只記錄指令與當下 .env 的 IMAGE_TAG，依 FAIL 決定哪一步失敗 */
const FAKE_DOCKER = `#!/bin/bash
echo "$(sed -n 's/^IMAGE_TAG=//p' "$FAKE_ROOT/deploy/.env") run=\${IMAGE_TAG:-} \${*//$'\\n'/ }" >> "$FAKE_LOG"
case "$1" in
  load) [ "$FAIL" != images ] || { echo "ERROR: load" >&2; exit 1; } ;;
  inspect) case "$*" in *State.Running*) echo false ;; *) echo healthy ;; esac ;;
  cp) case "$2" in *preupdate.dump) echo dump > "$3" ;; esac ;;
  exec) case "$*" in *pg_dump*) [ "$FAIL" != backup ] || exit 1 ;; esac ;;
esac
exit 0
`;

describe('executeSystemUpdate 更新既有系統', () => {
  let tmp: string;
  let root: string;
  const saved = { ...process.env };
  const write = (rel: string, text: string, mode = 0o644) => {
    const file = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text, { mode });
  };
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8').trim();
  const calls = () => fs.readFileSync(path.join(tmp, 'docker.log'), 'utf8').split('\n');

  beforeEach(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'updater-spec-'));
    root = path.join(tmp, 'root');
    write('bin/docker', FAKE_DOCKER, 0o755);
    write('bin/curl', '#!/bin/bash\nexit 0\n', 0o755);
    write('root/deploy/.env', 'IMAGE_TAG=v2.0.0\nUPDATE_AGENT_TOKEN=keep\n');
    write('root/deploy/nginx.conf', 'old');
    write('root/deploy/healthcheck.sh', '#!/bin/bash\necho "通過 1 項，失敗 0 項"\n', 0o755);
    write('src/images/thirdparty.tar', 'x');
    write('src/images/syncdrive.tar', 'x');
    write('src/app/deploy/nginx.conf', 'new');
    write('src/app/deploy/migrate.sh', '#!/bin/bash\n[ "$FAIL" != migration ] || { echo "Migration 失敗：a.sql" >&2; exit 1; }\n', 0o755);
    process.env.FAKE_ROOT = root;
    process.env.FAKE_LOG = path.join(tmp, 'docker.log');
    process.env.PATH = `${path.join(tmp, 'bin')}:/usr/bin:/bin`;
  });
  afterEach(() => {
    process.env = { ...saved };
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const update = (fail: string) => {
    process.env.FAIL = fail;
    const filePath = path.join(tmp, 'bundle.tar');
    execFileSync('tar', ['-cf', filePath, 'images', 'app'], {
      cwd: path.join(tmp, 'src'),
      env: { ...process.env, COPYFILE_DISABLE: '1' },
    });
    const bundle = {
      filePath,
      tar: TarIndex.open(filePath),
      verifyAndAnalyze: () => ({ manifest: { appVersion: '2.1.0' }, totalBytes: 1 }),
    } as unknown as BundleReader;
    return executeSystemUpdate({
      bundle,
      installRoot: root,
      dockerBin: path.join(tmp, 'bin', 'docker'),
      logger: new UpdaterLogger({ installRoot: root }),
    });
  };

  it('先停服務才備份；IMAGE_TAG 到驗收過了才換成新版', () => {
    assert.equal(update('').newVersion, '2.1.0');
    const log = calls();
    const at = (text: string) => log.findIndex((line) => line.includes(text));
    assert.ok(at(' load ') < at(' stop syncdrive_web') && at(' stop syncdrive_web') < at('pg_dump'));
    assert.match(log[at(' up -d')], /^v2\.0\.0 run=v2\.1\.0 /);
    assert.match(read('deploy/.env'), /IMAGE_TAG=v2\.1\.0/);
    assert.match(read('deploy/.env'), /UPDATE_AGENT_TOKEN=keep/);
  });

  it('匯入映像失敗：服務沒停過；備份失敗：只把服務開回來，不留半套備份', () => {
    assert.throws(() => update('images'), (e) => e instanceof UpdateRolledBackError && e.backupDir === null);
    assert.ok(!calls().some((line) => line.includes(' stop ')));

    assert.throws(() => update('backup'), (e) => e instanceof UpdateRolledBackError && e.failedStage === '備份');
    assert.ok(calls().some((line) => line.includes(' start syncdrive_backend')));
    assert.ok(!calls().some((line) => line.includes('dropdb')));
    assert.deepEqual(fs.readdirSync(path.join(root, 'backups')), []);
    assert.equal(read('deploy/nginx.conf'), 'old');
  });

  it('Migration 失敗：還原部署檔、資料庫與舊版本', () => {
    assert.throws(() => update('migration'), /已還原為 2\.0\.0.*Migration 失敗：a\.sql/);
    assert.ok(calls().some((line) => line.includes('dropdb')));
    assert.equal(read('deploy/nginx.conf'), 'old');
    assert.match(read('deploy/.env'), /IMAGE_TAG=v2\.0\.0/);
  });

  it('同時只能跑一個：還活著的擋下，已經不在的（斷電留下）直接接手，跑完解鎖', () => {
    const lock = path.join(root, 'updater', 'update.lock');
    const bootFile = '/proc/sys/kernel/random/boot_id';
    const bootId = fs.existsSync(bootFile) ? fs.readFileSync(bootFile, 'utf8').trim() : '';
    fs.mkdirSync(path.dirname(lock));
    fs.writeFileSync(lock, `${process.ppid} ${bootId}\n`);
    assert.throws(() => update(''), /另一個更新或還原正在執行/);
    assert.ok(!fs.existsSync(path.join(tmp, 'docker.log')));
    assert.ok(fs.existsSync(lock));
    fs.writeFileSync(lock, '999999999 \n');
    assert.equal(update('').newVersion, '2.1.0');
    assert.ok(!fs.existsSync(lock));
  });

  it('失敗原因要看得出是哪一支 Migration', () => {
    assert.equal(
      summarizeOneLineError('Migration 已執行後遭修改：x/a.sql\n資料庫：000\n檔案：  111\n'),
      'Migration 已執行後遭修改：x/a.sql',
    );
    assert.equal(
      summarizeOneLineError('ERROR:  column "b" does not exist\nMigration 失敗：x/a.sql\n'),
      'Migration 失敗：x/a.sql；ERROR:  column "b" does not exist',
    );
    assert.equal(summarizeOneLineError('Migration 順序表有重複：\nx/a.sql\n'), 'Migration 順序表有重複：x/a.sql');
    assert.equal(summarizeOneLineError('第一行\n最後一行'), '最後一行');
  });
});

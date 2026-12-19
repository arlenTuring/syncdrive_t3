import 'reflect-metadata';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { DataSource } from 'typeorm';

async function main(): Promise<void> {
  const entDir = path.resolve(__dirname, 'entities');
  const entities: Array<new (...args: unknown[]) => unknown> = [];
  for (const file of fs.readdirSync(entDir).sort()) {
    if (!file.endsWith('.js') && !file.endsWith('.ts')) continue;
    if (file.endsWith('.d.ts') || file.endsWith('.spec.ts')) continue;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require(path.join(entDir, file)) as Record<string, unknown>;
    for (const val of Object.values(mod)) {
      if (typeof val === 'function') {
        entities.push(val as new (...args: unknown[]) => unknown);
      } else if (Array.isArray(val)) {
        for (const item of val) {
          if (typeof item === 'function') {
            entities.push(item as new (...args: unknown[]) => unknown);
          }
        }
      }
    }
  }

  const ds = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USER ?? 'syncdrive_user',
    password: process.env.DB_PASSWORD ?? 'syncdrive_password',
    database: process.env.DB_NAME ?? 'syncdrive_t3',
    entities,
    synchronize: false,
  });

  await ds.initialize();
  try {
    await ds.query('CREATE EXTENSION IF NOT EXISTS timescaledb CASCADE;');
    await ds.query('CREATE EXTENSION IF NOT EXISTS pgcrypto;');
    await ds.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";');

    const repairMode = process.argv.includes('--repair');
    const [{ existing }] = (await ds.query(
      "SELECT to_regclass('public.vehicles') IS NOT NULL AS existing;",
    )) as Array<{ existing: boolean }>;

    if (existing && !repairMode) {
      console.log('==> 資料庫已有基礎資料表，略過初次建表');
      return;
    }

    if (existing && repairMode) {
      console.log('==> 檢查並補回缺少之基礎資料表與欄位（僅補缺、不刪改既有結構）...');
      const sqlInMemory = await ds.driver.createSchemaBuilder().log();
      let repaired = 0;
      for (const q of sqlInMemory.upQueries) {
        const sql = q.query.trim();
        const isSafeCreate = /^CREATE\s+(TABLE|TYPE|INDEX|UNIQUE\s+INDEX)\b/i.test(sql);
        const isSafeAddCol =
          /^ALTER\s+TABLE\s+\S+\s+ADD\b/i.test(sql) &&
          !/\bDROP\b/i.test(sql) &&
          !/\bALTER\s+COLUMN\b/i.test(sql);
        if (isSafeCreate || isSafeAddCol) {
          await ds.query(q.query, q.parameters);
          repaired += 1;
        }
      }
      console.log(`==> 基礎結構補缺完成（補回 ${repaired} 項）`);
      return;
    }

    console.log(`==> 全新空資料庫：建立基礎資料表（共 ${entities.length} 個 Entity）`);
    await ds.query(`
      CREATE TABLE IF NOT EXISTS vehicle_monitor_demo (
        vehicle_code VARCHAR(32) PRIMARY KEY,
        overall_health VARCHAR(16) NOT NULL DEFAULT 'OK',
        alert_message VARCHAR(128) NOT NULL DEFAULT '',
        card_border_color VARCHAR(16) NOT NULL DEFAULT '#00c897',
        status_computing VARCHAR(16) NOT NULL DEFAULT 'OK',
        status_sensing VARCHAR(16) NOT NULL DEFAULT 'OK',
        status_communication VARCHAR(16) NOT NULL DEFAULT 'OK',
        status_chassis VARCHAR(16) NOT NULL DEFAULT 'OK',
        badge_label VARCHAR(32),
        trip_badge_bg VARCHAR(16),
        trip_badge_color VARCHAR(16),
        badge_outline CHAR(1) NOT NULL DEFAULT '0',
        demo_speed NUMERIC,
        demo_load NUMERIC,
        segment_label VARCHAR(32),
        location_kind VARCHAR(16),
        location_object_id VARCHAR(128),
        position_x DOUBLE PRECISION,
        position_y DOUBLE PRECISION,
        position_updated_at BIGINT
      );
    `);
    await ds.synchronize();
    await ds.query(
      "SELECT create_hypertable('telemetry_logs', 'timestamp', if_not_exists => TRUE);",
    );
    await ds.query(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM timescaledb_information.hypertables
          WHERE hypertable_name = 'telemetry_logs' AND NOT compression_enabled
        ) THEN
          ALTER TABLE telemetry_logs SET (
            timescaledb.compress,
            timescaledb.compress_segmentby = 'vehicle_code'
          );
        END IF;
      END $$;
    `);
    console.log('==> 基礎資料表與 TimescaleDB Hypertable 建立完成');
  } finally {
    await ds.destroy();
  }
}

main().catch((error) => {
  console.error('初始化資料庫基礎結構失敗：', error);
  process.exit(1);
});

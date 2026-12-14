import { Injectable, BadRequestException, Logger, OnApplicationBootstrap, OnModuleDestroy, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { OperatingClockService } from '../operating-day/operating-clock.service';
import { isOperatingDay, operatingDayOf, operatingDayStart } from '../operating-day/operating-day';
import { QUERY_READER_ROLE, planReaderGrants, quoteIdent, readerGrantStatements, type TableColumn } from './query-reader-role';

/** 通用 SQL 查詢的單次執行上限：pg_sleep 之類的查詢不能長時間佔住連線 */
export const QUERY_STATEMENT_TIMEOUT_MS = 15_000;
/** 每隔多久重新整理一次查詢角色的授權（新建的正式表在下一次整理後才可查） */
const READER_REFRESH_MS = 10 * 60_000;

/**
 * 儀表板查詢裡的營運時間（見 operating-day/operating-day.ts）。
 *
 * <code>operating_now_ms()</code>：此刻的營運時刻；<code>operating_day_start_ms()</code>：營運日零點；
 * <code>operating_day()</code>：營運日字串（'YYYY-MM-DD'，對訂單 payload.operating_day）。
 * 計畫時刻（planned_start／planned_end、站序時刻）要跟這兩個比，不能跟 now() 比——加速重播時
 * 營運時間跟實際時間不同。訊息新鮮度（payload.updated_at、slot last_updated）仍跟 now() 比。
 * 執行前換成數值，查詢本身不需要任何資料庫函式。
 */
export function substituteOperatingTime(query: string, operatingNow: number, dayStart: number, day: string): string {
  if (!isOperatingDay(day)) throw new Error(`營運日格式不對：${day}`);
  return query
    .replace(/\boperating_now_ms\(\s*\)/gi, `(${Math.round(operatingNow)}::bigint)`)
    .replace(/\boperating_day_start_ms\(\s*\)/gi, `(${Math.round(dayStart)}::bigint)`)
    .replace(/\boperating_day\(\s*\)/gi, `'${day}'`);
}

/** 通用 SQL 資料來源禁止讀取的表（以字邊界比對，含 schema 前綴或引號寫法） */
export const PROTECTED_TABLES =
  /\b(login_logs|operator_action_logs|permission_change_logs|accounts|account_sessions|account_roles|roles|role_permissions|permissions|partner_api_keys)\b/i;

@Injectable()
export class DatasourceService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(DatasourceService.name);
  private readerTimer?: NodeJS.Timeout;

  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    @Optional() private readonly operatingClock?: OperatingClockService,
  ) {}

  private tzCache: { at: number; value: string | null } | null = null;

  /** 系統時區（語系與時區設定），30 秒內沿用；不是合法 IANA 時區就不設，維持資料庫預設 */
  private async queryTimeZone(): Promise<string | null> {
    if (this.tzCache && Date.now() - this.tzCache.at < 30_000) return this.tzCache.value;
    let value: string | null = null;
    try {
      const tz = this.operatingClock ? await this.operatingClock.timeZone() : null;
      if (tz) {
        new Intl.DateTimeFormat('en-US', { timeZone: tz });
        value = tz;
      }
    } catch {
      value = null;
    }
    this.tzCache = { at: Date.now(), value };
    return value;
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.syncReaderRole();
    this.readerTimer = setInterval(() => void this.syncReaderRole(), READER_REFRESH_MS);
    this.readerTimer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.readerTimer) clearInterval(this.readerTimer);
  }

  /**
   * 建立／更新通用查詢專用的資料庫角色：只授權 planReaderGrants 允許的表與欄位。
   * 失敗時只記錄；查詢仍會切到該角色，角色不存在就查詢失敗（寧可查不到，也不退回全權限）。
   */
  async syncReaderRole(): Promise<void> {
    const role = quoteIdent(QUERY_READER_ROLE);
    try {
      const columns: TableColumn[] = await this.dataSource.query(`
        SELECT c.table_name, c.column_name
        FROM information_schema.columns c
        JOIN information_schema.tables t
          ON t.table_schema = c.table_schema AND t.table_name = c.table_name
        WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
        ORDER BY c.table_name, c.ordinal_position
      `);
      await this.dataSource.transaction(async (manager) => {
        await manager.query(`
          DO $$ BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${QUERY_READER_ROLE}') THEN
              CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
            END IF;
          END $$`);
        for (const sql of readerGrantStatements(planReaderGrants(columns))) await manager.query(sql);
      });
      // 非超級使用者要成為該角色的成員才能 SET ROLE；超級使用者這步可有可無
      await this.dataSource.query(`GRANT ${role} TO CURRENT_USER`).catch(() => undefined);
    } catch (err) {
      this.logger.error(`通用查詢角色授權失敗：${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private withOperatingTime(query: string): string {
    if (!/operating_(now_ms|day_start_ms|day)\s*\(/i.test(query)) return query;
    const now = this.operatingClock?.now() ?? Date.now();
    const day = this.operatingClock?.operatingDay() ?? operatingDayOf(now);
    const start = operatingDayStart(day) ?? new Date(new Date(now).setHours(0, 0, 0, 0)).getTime();
    return substituteOperatingTime(query, now, start, day);
  }

  /** 取得所有 public schema 下的資料表清單 */
  async getTables(): Promise<{ table_name: string }[]> {
    return this.dataSource.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name
    `);
  }

  /** 取得指定資料表的欄位結構 */
  async getTableSchema(tableName: string): Promise<{ column_name: string; data_type: string; is_nullable: string }[]> {
    // 防止 SQL Injection：只允許合法的表名字元
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(tableName)) {
      throw new BadRequestException('Invalid table name');
    }
    return this.dataSource.query(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = $1
      ORDER BY ordinal_position
    `, [tableName]);
  }

  /** 執行查詢（僅允許 SELECT） */
  async runQuery(query: string, limit = 200): Promise<{ rows: any[]; rowCount: number; columns: string[] }> {
    // 開頭的註解（-- 或 /* */）先略過再看第一個字：內建查詢開頭會寫說明（BUG-093）
    const normalized = query.replace(/^(?:\s+|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*/, '').toUpperCase();

    // 只允許 SELECT（含 WITH … SELECT CTE）
    if (!normalized.startsWith('SELECT') && !normalized.startsWith('WITH')) {
      throw new BadRequestException('只允許 SELECT 查詢');
    }

    // 禁止分號（防止多語句注入：SELECT 1; DROP TABLE ...）
    if (query.includes(';')) {
      throw new BadRequestException('查詢中不允許包含分號（禁止多語句）');
    }

    // 禁止危險的 PostgreSQL 函數與 DDL 關鍵字（防止 pg_read_file 等攻擊）
    const FORBIDDEN = /\b(pg_read_file|pg_ls_dir|pg_stat_file|lo_import|lo_export|copy|dblink)\b/i;
    if (FORBIDDEN.test(query)) {
      throw new BadRequestException('查詢包含禁止使用的函數或關鍵字');
    }

    // 稽核日誌、帳號與金鑰不能經由通用 SQL 讀取：它們各自有專屬權限的 API（日誌管理模組、帳號管理），
    // 不能讓有資料來源權限的人繞過（含 password_hash、session、API 金鑰）
    if (PROTECTED_TABLES.test(query)) {
      throw new BadRequestException('此查詢涉及受保護的資料表（稽核日誌、帳號、權限或金鑰），請改用對應的管理頁面');
    }

    // 若查詢中沒有 LIMIT，自動加上防護上限
    const resolved = this.withOperatingTime(query);
    const safeQuery = /\bLIMIT\b/i.test(resolved)
      ? resolved.trim()
      : `${resolved.trim()} LIMIT ${limit}`;

    // 一律在唯讀交易裡跑：「WITH x AS (DELETE …) SELECT …」這類會寫資料的 CTE 開頭也是 WITH，
    // 字串檢查擋不住，交易設成 READ ONLY 由資料庫拒絕任何寫入
    const runner = this.dataSource.createQueryRunner();
    let rows: any[];
    try {
      await runner.connect();
      await runner.query('BEGIN TRANSACTION READ ONLY');
      try {
        // 切到只授權白名單表與欄位的角色；備份表、帳號、密碼／密文欄位由資料庫拒絕
        await runner.query(`SET LOCAL ROLE ${quoteIdent(QUERY_READER_ROLE)}`);
        await runner.query(`SET LOCAL statement_timeout = ${QUERY_STATEMENT_TIMEOUT_MS}`);
        // 時間文字（to_char、::timestamptz）照系統時區，不是資料庫的 UTC（BUG-006）
        const timeZone = await this.queryTimeZone();
        if (timeZone) await runner.query(`SELECT set_config('TimeZone', $1, true)`, [timeZone]);
        rows = await runner.query(safeQuery).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          if (/permission denied/i.test(msg)) {
            throw new BadRequestException('此查詢涉及受保護的資料表或欄位（帳號、權限、稽核日誌、金鑰、備份表或密碼欄位），請改用對應的管理頁面');
          }
          if (/statement timeout/i.test(msg)) {
            throw new BadRequestException(`查詢超過 ${QUERY_STATEMENT_TIMEOUT_MS / 1000} 秒，已中止`);
          }
          throw err;
        });
      } finally {
        await runner.query('ROLLBACK');
      }
    } finally {
      await runner.release();
    }
    const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

    return { rows, rowCount: rows.length, columns };
  }

  /** 快速連線測試 */
  async ping(): Promise<{ ok: boolean; latencyMs: number }> {
    const start = Date.now();
    await this.dataSource.query('SELECT 1');
    return { ok: true, latencyMs: Date.now() - start };
  }
}

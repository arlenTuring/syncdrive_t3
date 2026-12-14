import { SetMetadata } from '@nestjs/common';
import type { Request } from 'express';
import type { AuditActionCode } from './audit-catalog';

export const AUDIT_ACTION = 'audit:action';

export type AuditTarget = { id?: string | null; name?: string | null; vehicle?: string | null };

export type AuditActionOptions = {
  /** 目標 ID 取自哪個路由參數（預設 id） */
  param?: string;
  /** 由請求與回應決定目標（ID、當時名稱、相關載具） */
  target?: (request: Request, result: unknown) => AuditTarget | null | undefined;
  /** 要保存的內容摘要（會再經遮蔽）；預設只記錄有變更的欄位名稱 */
  detail?: (request: Request, result: unknown) => Record<string, unknown> | undefined;
  /** 連結的業務紀錄 ID（command／order／degraded 等） */
  correlation?: (request: Request, result: unknown) => string | null | undefined;
};

/**
 * 標註「這個 API 是需要稽核的修改操作」。全域 AuditInterceptor 在處理完成後寫一筆系統／營運操作紀錄：
 * 成功 SUCCESS；400／403／404／409 等被拒 REJECTED；其他錯誤 FAILED。
 * GET 與輪詢不要標註（查詢不產生日誌）。
 */
export const AuditAction = (code: AuditActionCode, options: AuditActionOptions = {}) =>
  SetMetadata(AUDIT_ACTION, { code, options });

/** 從後端驗證過的請求取得操作者、IP、裝置（不接受 body 宣告的 operatorId） */
export function auditActor(request: Request & { authUser?: { id: string; display_name: string } }) {
  return {
    operatorId: request.authUser?.id ?? (request.header('x-api-key') ? 'external-api' : 'system'),
    operatorName: request.authUser?.display_name ?? null,
    sourceIp: request.ip,
    userAgent: request.header('user-agent') ?? null,
  };
}

/** 處理函式在執行當下補給稽核的資訊（例如刪除前的名稱、修改前後的內容） */
export type AuditContext = {
  /** 實際做的事和標註的不同時改用這個代碼（例如整批儲存其實只新增了一份） */
  action?: AuditActionCode;
  /** 沒有登入身分的入口（例如協力廠商取得金鑰）由處理函式指定操作者 */
  operatorId?: string;
  operatorName?: string | null;
  id?: string | null;
  name?: string | null;
  vehicle?: string | null;
  /** 修改前的內容；和 after 一起給時，紀錄會列出有變的欄位與改前改後的值 */
  before?: unknown;
  after?: unknown;
  /** 額外要記的內容（會和改前改後合併） */
  detail?: Record<string, unknown>;
};

const AUDIT_CONTEXT = Symbol('auditContext');

/** 在請求上留下稽核資訊；同一個請求多次呼叫會合併 */
export function setAuditContext(request: unknown, context: AuditContext): void {
  if (!request || typeof request !== 'object') return;
  const holder = request as Record<symbol, AuditContext | undefined>;
  holder[AUDIT_CONTEXT] = { ...(holder[AUDIT_CONTEXT] ?? {}), ...context };
}

export function getAuditContext(request: unknown): AuditContext | undefined {
  if (!request || typeof request !== 'object') return undefined;
  return (request as Record<symbol, AuditContext | undefined>)[AUDIT_CONTEXT];
}

const MAX_CHANGES = 40;

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function isPlain(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/**
 * 比對改前改後，列出有變的欄位（路徑用「.」串起來）。
 * 物件往下比；陣列或值不同就整個列出（值之後會再經遮蔽與截斷）。最多 40 筆。
 */
export function auditChanges(before: unknown, after: unknown, path = '', out: Array<{ field: string; before: unknown; after: unknown }> = []) {
  if (out.length >= MAX_CHANGES || same(before, after)) return out;
  if (isPlain(before) && isPlain(after) && path.split('.').length < 4) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (['updated_at', 'updatedAt', 'revision', 'version', 'expected_version', 'expected_revision'].includes(key)) continue;
      auditChanges(before[key], after[key], path ? `${path}.${key}` : key, out);
      if (out.length >= MAX_CHANGES) break;
    }
    return out;
  }
  out.push({ field: path || '(全部)', before: before ?? null, after: after ?? null });
  return out;
}

/** 從物件取顯示名稱（name、display_name、title 等常見欄位） */
export function auditNameOf(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  for (const key of ['name', 'display_name', 'displayName', 'title', 'shift_name', 'shiftName', 'template_name', 'templateName', 'plan_name']) {
    if (typeof v[key] === 'string' && v[key]) return String(v[key]);
  }
  return null;
}

/** 刪除前先記下當時名稱，紀錄才不會只剩 ID。查不到就略過（刪除本身會回 404） */
export async function rememberAuditName(request: unknown, load: () => Promise<unknown>): Promise<void> {
  try {
    const name = auditNameOf(await load());
    if (name) setAuditContext(request, { name });
  } catch {
    /* 查不到：交給後面的刪除回報錯誤 */
  }
}

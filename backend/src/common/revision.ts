import { ConflictException } from '@nestjs/common';

/**
 * 同時編輯的版本比對（BUG-075）。
 *
 * 讀取時回傳 revision（資料的 updated_at 原始值），儲存時把當初讀到的 revision 帶回來；
 * 期間有別人存過，revision 就對不上，回 409，不默默覆蓋前一個人的修改。
 * 沒帶 revision 的舊呼叫端照舊可以存（相容），畫面一律會帶。
 */
export function hasExpectedRevision(expected: unknown): expected is string | number {
  return (typeof expected === 'string' && expected.trim() !== '') || (typeof expected === 'number' && Number.isFinite(expected));
}

export function staleRevision(label: string): ConflictException {
  return new ConflictException({
    statusCode: 409,
    code: 'STALE_REVISION',
    message: `${label}已被其他人修改，請重新整理後再改（你這次的修改沒有存）`,
  });
}

export function assertRevision(current: string | number | null | undefined, expected: unknown, label: string): void {
  if (!hasExpectedRevision(expected)) return;
  if (String(current ?? '') !== String(expected)) throw staleRevision(label);
}

import { ConflictException } from '@nestjs/common';
import { assertRevision, hasExpectedRevision } from './revision';

describe('同時編輯的版本比對（BUG-075）', () => {
  it('沒帶版本時照舊可以存（相容舊呼叫端）', () => {
    expect(hasExpectedRevision(undefined)).toBe(false);
    expect(hasExpectedRevision('')).toBe(false);
    expect(() => assertRevision('100', undefined, '這份時間模板')).not.toThrow();
  });

  it('版本相同可以存；不同回 409 並說明沒有存', () => {
    expect(() => assertRevision('100', '100', '這份時間模板')).not.toThrow();
    expect(() => assertRevision(100, '100', '這份時間模板')).not.toThrow();
    try {
      assertRevision('101', '100', '這份時間模板');
      throw new Error('should throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ConflictException);
      expect(JSON.stringify((error as ConflictException).getResponse())).toContain('這份時間模板已被其他人修改');
    }
  });
});

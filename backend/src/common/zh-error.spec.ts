import { translateErrorMessage } from './zh-error';

describe('translateErrorMessage', () => {
  it.each([
    ['role_ids must contain at least 1 elements', 'role_ids 至少要有 1 項'],
    ['File too large', '檔案太大，超過上傳上限'],
    ['Invalid table name', '資料表名稱不正確'],
    ["Invalid state transition: 'END' → 'PROCESSING'.", '訂單狀態不能從「已結束」改成「執行中」'],
    ['each value in role_ids must be a string', 'role_ids 的每一項必須是文字'],
    ['property foo should not exist', '不支援的欄位：foo'],
  ])('%s', (input, expected) => {
    expect(translateErrorMessage(input)).toBe(expected);
  });

  it('keeps Chinese and unknown messages', () => {
    expect(translateErrorMessage('帳號已存在')).toBe('帳號已存在');
    expect(translateErrorMessage('something odd')).toBe('something odd');
  });
});
